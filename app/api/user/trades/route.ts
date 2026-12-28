import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  try {
    console.log('[v0] Fetching trades...')
    
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Get account type from query params (default: live)
    const accountType = request.nextUrl.searchParams.get('type') || 'live'
    console.log('[v0] Fetching trades for account type:', accountType)

    // First get the trading account ID for the specified type
    const { data: accounts, error: accountError } = await supabase
      .from('trading_accounts')
      .select('id')
      .eq('user_id', user.id)
      .eq('account_type', accountType)

    if (accountError || !accounts || accounts.length === 0) {
      console.log('[v0] No trading account found for user:', user.id)
      return NextResponse.json([])
    }

    const accountId = accounts[0].id
    console.log('[v0] Found account ID:', accountId)

    // Now fetch trades for that account - fetch ALL trades (pending and closed)
    const { data: trades, error: fetchError } = await supabase
      .from('trades')
      .select()
      .eq('account_id', accountId)
      .order('created_at', { ascending: false })

    if (fetchError) {
      console.error('[v0] Fetch trades error:', fetchError)
      return NextResponse.json({ error: fetchError.message }, { status: 400 })
    }

    console.log('[v0] Fetched trades:', trades?.length)

    // Transform trades to match UI format
    const transformedTrades = (trades || []).map((trade: any) => {
      const durationSec = Math.floor((new Date(trade.exit_time).getTime() - new Date(trade.entry_time).getTime()) / 1000);
      const isCompleted = new Date() >= new Date(trade.exit_time);
      const isManual = trade.control_mode === 'manual';

      // MANUAL trades are never auto-settled. Until the admin closes them:
      //   - exit_time elapsed  -> 'awaiting' (waiting on admin decision)
      //   - still counting down -> 'pending'
      // Once the admin closes the trade the DB status is 'closed' and we report
      // the result based on the admin-set profit_loss.
      if (isManual && trade.status !== 'closed') {
        return {
          id: trade.id,
          pair: trade.symbol,
          direction: trade.type === 'buy' ? 'up' : 'down',
          amount: trade.quantity,
          entry_price: trade.entry_price,
          exit_price: trade.current_price,
          result: 'pending',
          profit: trade.profit_loss,
          duration: durationSec,
          status: isCompleted ? 'awaiting' : 'pending',
          control_mode: 'manual',
          created_at: trade.created_at,
        };
      }

      // Determine result: if trade is closed (explicitly marked in DB), use that status
      // Otherwise calculate from profit_loss value with clear logic
      let result = 'pending';
      if (isCompleted || trade.status === 'closed') {
        // Use explicit logic: positive = win, zero or negative = loss
        // This matches the database calculation in POST endpoint
        result = (trade.profit_loss && Number(trade.profit_loss) > 0) ? 'win' : 'loss';
      }
      
      return {
        id: trade.id,
        pair: trade.symbol,
        direction: trade.type === 'buy' ? 'up' : 'down',
        amount: trade.quantity,
        entry_price: trade.entry_price,
        exit_price: trade.current_price,
        result: result,
        profit: trade.profit_loss,
        duration: durationSec,
        status: isCompleted ? 'closed' : trade.status,
        control_mode: trade.control_mode ?? null,
        created_at: trade.created_at,
      };
    })

    return NextResponse.json(transformedTrades)
  } catch (error) {
    console.error('[v0] Trades fetch error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { pair, market, direction, amount, duration, entryPrice, accountType } = body

    // Validate input
    if (!pair || !direction || !amount || !duration) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    // Get the trading account
    const { data: accounts, error: accountError } = await supabase
      .from('trading_accounts')
      .select('id, balance')
      .eq('user_id', user.id)
      .eq('account_type', accountType || 'live')
      .single()

    if (accountError || !accounts) {
      return NextResponse.json({ error: 'Trading account not found' }, { status: 404 })
    }

    // Check balance
    if (accounts.balance < amount) {
      return NextResponse.json({ error: 'Insufficient balance' }, { status: 400 })
    }

    // Determine win/loss outcome. Admin can force the result per-user via the
    // user_trade_control table ('win' | 'lose' | 'auto' | 'manual').
    // 'auto' = 50/50 random. 'manual' = admin decides win/loss after the trade.
    let tradeMode: 'auto' | 'win' | 'lose' | 'manual' = 'auto'
    try {
      const adminClient = await createAdminClient()
      const { data: control } = await adminClient
        .from('user_trade_control')
        .select('trade_mode')
        .eq('user_id', user.id)
        .single()
      if (control?.trade_mode && ['auto', 'win', 'lose', 'manual'].includes(control.trade_mode)) {
        tradeMode = control.trade_mode
      }
    } catch (err) {
      console.log('[v0] Could not read trade control mode, defaulting to auto:', err)
    }

    const exitTime = new Date(Date.now() + duration * 1000)

    // MANUAL mode: do NOT compute an outcome. Insert the trade as pending with
    // profit_loss = NULL and snapshot control_mode = 'manual'. The admin will
    // later settle it via the Trade Results page. Mode changes after placement
    // never affect this in-flight trade because the mode is snapshotted here.
    if (tradeMode === 'manual') {
      const { data: manualTrade, error: manualError } = await supabase
        .from('trades')
        .insert({
          user_id: user.id,
          account_id: accounts.id,
          symbol: pair,
          type: direction === 'up' ? 'buy' : 'sell',
          quantity: amount,
          entry_price: entryPrice,
          current_price: entryPrice,
          entry_time: new Date().toISOString(),
          exit_time: exitTime.toISOString(),
          profit_loss: null,
          status: 'pending',
          control_mode: 'manual',
        })
        .select()

      if (manualError || !manualTrade || manualTrade.length === 0) {
        console.error('[v0] Manual trade creation error:', manualError)
        return NextResponse.json({ error: 'Failed to create trade' }, { status: 400 })
      }

      const manualRecord = manualTrade[0]
      return NextResponse.json({
        id: manualRecord.id,
        pair: manualRecord.symbol,
        direction: manualRecord.type === 'buy' ? 'up' : 'down',
        amount: manualRecord.quantity,
        entry_price: manualRecord.entry_price,
        exit_price: manualRecord.current_price,
        duration: duration,
        result: 'pending',
        profit: null,
        control_mode: 'manual',
        status: 'pending',
        created_at: manualRecord.created_at,
      })
    }

    let isWin: boolean
    if (tradeMode === 'win') {
      isWin = true
    } else if (tradeMode === 'lose') {
      isWin = false
    } else {
      isWin = Math.random() > 0.5
    }
    console.log('[v0] Trade outcome decided - mode:', tradeMode, 'isWin:', isWin)

    // Payout percentage is determined by the trade duration tier:
    //   30s  -> 7.5%   ($100 - $500)
    //   60s  -> 11.5%  ($500 - $5K)
    //   120s -> 15%    ($5K - $20K)
    //   180s -> 18%    ($20K - $50K)
    //   360s -> 24%    (MEGA, $50K+)
    const PAYOUT_BY_DURATION: Record<number, number> = {
      30: 0.075,
      60: 0.115,
      120: 0.15,
      180: 0.18,
      360: 0.24,
    }
    const profitPercent = PAYOUT_BY_DURATION[Number(duration)] ?? 0.075
    // Both win and loss use the same percentage
    const profit = isWin ? amount * profitPercent : -(amount * profitPercent)

    // Create trade record (without market field as it's not in the schema).
    // exitTime was computed above (shared with the manual-mode path).
    // control_mode is snapshotted so later mode changes never affect this trade.
    const { data: trade, error: tradeError } = await supabase
      .from('trades')
      .insert({
        user_id: user.id,
        account_id: accounts.id,
        symbol: pair,
        type: direction === 'up' ? 'buy' : 'sell',
        quantity: amount,
        entry_price: entryPrice,
        current_price: entryPrice,
        entry_time: new Date().toISOString(),
        exit_time: exitTime.toISOString(),
        profit_loss: profit,
        status: 'pending',
        control_mode: tradeMode,
      })
      .select()

    if (tradeError || !trade || trade.length === 0) {
      console.error('[v0] Trade creation error:', tradeError)
      return NextResponse.json({ error: 'Failed to create trade' }, { status: 400 })
    }

    const tradeRecord = trade[0]

    // Balance is NOT deducted here - it will be deducted/credited when trade exits (in PUT endpoint)
    // This maintains the correct flow: place trade -> wait for completion -> update balance based on win/loss

    return NextResponse.json({
      id: tradeRecord.id,
      pair: tradeRecord.symbol,
      direction: tradeRecord.type === 'buy' ? 'up' : 'down',
      amount: tradeRecord.quantity,
      entry_price: tradeRecord.entry_price,
      exit_price: tradeRecord.current_price,
      duration: duration,
      result: isWin ? 'win' : 'loss',
      profit: profit,
      profit_pct: profitPercent,
      control_mode: tradeMode,
      status: 'pending',
      created_at: tradeRecord.created_at,
    })
  } catch (error) {
    console.error('[v0] Trade POST error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}

export async function PUT(request: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const now = new Date().toISOString()

    // Client passes the tradeId it just finished so we settle it even if
    // exit_time is a few milliseconds in the future due to client timer drift.
    let forcedTradeId: string | null = null
    try { forcedTradeId = (await request.json())?.tradeId ?? null } catch { /* no body */ }

    // Only consider pending trades — closed trades have already been settled.
    const { data: trades, error: tradesError } = await supabase
      .from('trades')
      .select('id, account_id, profit_loss, status, exit_time, control_mode')
      .eq('user_id', user.id)
      .eq('status', 'pending')

    if (tradesError) {
      console.error('[v0] Error fetching trades:', tradesError)
      return NextResponse.json({ error: tradesError.message }, { status: 400 })
    }

    if (!trades || trades.length === 0) {
      return NextResponse.json({ success: true })
    }

    // MANUAL trades are never auto-settled by the random/forced logic. For an
    // expired manual trade there are two cases:
    //   - profit_loss IS NULL  -> the admin has not decided yet: flip to 'awaiting'
    //     so it waits for the admin (and is excluded from the settlement loop).
    //   - profit_loss NOT NULL -> the admin already QUEUED a decision during the
    //     countdown: settle it now (handled by the settlement loop below).
    const expiredManualUndecided = trades.filter(
      (t: any) =>
        t.control_mode === 'manual' &&
        new Date() >= new Date(t.exit_time) &&
        (t.profit_loss === null || t.profit_loss === undefined)
    )
    if (expiredManualUndecided.length > 0) {
      const { error: awaitErr } = await supabase
        .from('trades')
        .update({ status: 'awaiting', updated_at: now })
        .in('id', expiredManualUndecided.map((t: any) => t.id))
        .eq('status', 'pending')
      if (awaitErr) {
        console.error('[v0] Error flipping manual trades to awaiting:', awaitErr)
      }
    }

    // A trade is ready to settle if it has expired (or is the one the client just
    // finished). Manual trades are only settled here when the admin already queued
    // a decision (profit_loss NOT NULL); undecided manual trades were flipped to
    // 'awaiting' above and are skipped.
    const expiredTrades = trades.filter((t: any) => {
      const expired = new Date() >= new Date(t.exit_time) || t.id === forcedTradeId
      if (!expired) return false
      if (t.control_mode === 'manual') {
        return t.profit_loss !== null && t.profit_loss !== undefined
      }
      return true
    })

    if (expiredTrades.length === 0) {
      return NextResponse.json({ success: true, reason: 'no_expired_trades' })
    }

    // Group profit/loss and trade ids by account.
    const byAccount: Record<string, { totalProfitLoss: number; ids: string[] }> = {}
    for (const t of expiredTrades) {
      if (!byAccount[t.account_id]) byAccount[t.account_id] = { totalProfitLoss: 0, ids: [] }
      byAccount[t.account_id].totalProfitLoss += Number(t.profit_loss) || 0
      byAccount[t.account_id].ids.push(t.id)
    }

    for (const [accountId, { totalProfitLoss, ids }] of Object.entries(byAccount)) {
      // Step 1: Mark trades closed first. The .eq('status','pending') guard plus
      // .select('id') means we only proceed for rows we actually flipped from
      // pending -> closed, which prevents any double-settlement / double-counting.
      const { error: closeErr, data: closedRows } = await supabase
        .from('trades')
        .update({ status: 'closed', updated_at: now })
        .in('id', ids)
        .eq('status', 'pending')
        .select('id')

      if (closeErr) {
        console.error('[v0] Error marking trades as closed:', closeErr)
        continue
      }
      if (!closedRows || closedRows.length === 0) {
        // Another request already settled these — skip to avoid double-counting.
        continue
      }

      // Step 2: Fetch the current balance.
      const { data: acct, error: acctErr } = await supabase
        .from('trading_accounts')
        .select('balance, profit_loss')
        .eq('id', accountId)
        .single()

      if (acctErr || !acct) {
        console.error('[v0] Error fetching account for settlement:', acctErr)
        continue
      }

      // Step 3: Apply the profit/loss delta (balance floored at 0).
      const newBalance = Math.max(0, Number(acct.balance) + totalProfitLoss)
      const newProfitLoss = (Number(acct.profit_loss) || 0) + totalProfitLoss

      console.log('[v0] Settling account:', accountId, 'current:', acct.balance, 'delta:', totalProfitLoss, 'new:', newBalance)

      const { error: updateError } = await supabase
        .from('trading_accounts')
        .update({
          balance: newBalance,
          equity: newBalance,
          free_margin: newBalance,
          profit_loss: newProfitLoss,
          last_balance_update: now,
        })
        .eq('id', accountId)

      if (updateError) {
        console.error('[v0] Error updating account balance:', updateError)
      }
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[v0] Balance update error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
