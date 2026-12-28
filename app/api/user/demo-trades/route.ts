import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

// Demo trades use the same trades table with account_type = 'demo'.
// No admin trade control — always 50/50 random outcome.

export async function GET() {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { data: accounts } = await supabase
      .from('trading_accounts')
      .select('id')
      .eq('user_id', user.id)
      .eq('account_type', 'demo')

    if (!accounts || accounts.length === 0) return NextResponse.json([])

    const accountId = accounts[0].id

    const { data: trades, error } = await supabase
      .from('trades')
      .select()
      .eq('account_id', accountId)
      .order('created_at', { ascending: false })

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    const transformed = (trades || []).map((trade: any) => {
      const durationSec = Math.floor(
        (new Date(trade.exit_time).getTime() - new Date(trade.entry_time).getTime()) / 1000
      )
      const isExpired = new Date() >= new Date(trade.exit_time)
      let result = 'pending'
      if (isExpired || trade.status === 'closed') {
        result = (trade.profit_loss && Number(trade.profit_loss) > 0) ? 'win' : 'loss'
      }
      return {
        id: trade.id,
        pair: trade.symbol,
        direction: trade.type === 'buy' ? 'up' : 'down',
        amount: trade.quantity,
        entry_price: trade.entry_price,
        exit_price: trade.current_price,
        result,
        profit: trade.profit_loss,
        duration: durationSec,
        status: isExpired && trade.status === 'pending' ? 'closed' : trade.status,
        created_at: trade.created_at,
        exit_time: trade.exit_time,
      }
    })

    return NextResponse.json(transformed)
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const body = await request.json()
    const { pair, market, direction, amount, duration, entryPrice, exitPrice } = body

    // Get or create demo account
    let { data: accounts } = await supabase
      .from('trading_accounts')
      .select('id, balance')
      .eq('user_id', user.id)
      .eq('account_type', 'demo')

    if (!accounts || accounts.length === 0) {
      const { data: newAcct, error: createError } = await supabase
        .from('trading_accounts')
        .insert({
          user_id: user.id,
          account_type: 'demo',
          balance: 10000,
          initial_balance: 10000,
          equity: 10000,
          free_margin: 10000,
        })
        .select()
      if (createError) return NextResponse.json({ error: createError.message }, { status: 400 })
      accounts = newAcct
    }

    const accountId = accounts[0].id
    const currentBalance = Number(accounts[0].balance) || 0

    if (amount > currentBalance) {
      return NextResponse.json({ error: 'Insufficient demo balance for this trade' }, { status: 400 })
    }

    const getProfitPct = (d: number): number => {
      if (d <= 30) return 0.075
      if (d <= 60) return 0.115
      if (d <= 120) return 0.15
      if (d <= 180) return 0.18
      return 0.24
    }
    const profitPct = getProfitPct(duration)
    const calculatedResult: 'win' | 'loss' = Math.random() < 0.5 ? 'win' : 'loss'
    // profit_loss = the actual dollar gain/loss (percentage of bet only, not full bet)
    // Win:  +amount * profitPct  (e.g. +$7.50 on $100 at 7.5%)
    // Loss: -amount * profitPct  (e.g. -$7.50 on $100 at 7.5%)
    const profitLossAmount = calculatedResult === 'win' ? amount * profitPct : -(amount * profitPct)

    const entryTime = new Date()
    const exitTime = new Date(entryTime.getTime() + duration * 1000)

    // Do NOT deduct balance on entry — balance only changes at settlement via PUT.
    const { data: newTrade, error: insertError } = await supabase
      .from('trades')
      .insert({
        user_id: user.id,
        account_id: accountId,
        symbol: pair,
        type: direction === 'up' ? 'buy' : 'sell',
        entry_price: entryPrice,
        current_price: exitPrice,
        quantity: amount,
        entry_time: entryTime.toISOString(),
        exit_time: exitTime.toISOString(),
        profit_loss: profitLossAmount,
        status: 'pending',
      })
      .select()
      .single()

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 400 })
    }

    return NextResponse.json({
      id: newTrade.id,
      pair: newTrade.symbol,
      market,
      direction: newTrade.type === 'buy' ? 'up' : 'down',
      amount: Number(newTrade.quantity),
      duration,
      entry_price: newTrade.entry_price,
      exit_price: newTrade.current_price,
      result: calculatedResult,
      profit: Number(newTrade.profit_loss),
      profit_pct: profitPct,
      account_type: 'demo',
      status: 'pending',
      created_at: newTrade.created_at,
    })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Server error' }, { status: 500 })
  }
}

// PUT — settle expired demo trades by applying profit_loss delta to balance.
export async function PUT(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const now = new Date().toISOString()

    // Client passes the tradeId it just finished so we settle it even if
    // exit_time is a few milliseconds in the future due to timer drift.
    let forcedTradeId: string | null = null
    try { forcedTradeId = (await request.json())?.tradeId ?? null } catch { /* no body */ }

    const { data: trades } = await supabase
      .from('trades')
      .select('id, account_id, profit_loss, status, exit_time')
      .eq('user_id', user.id)
      .eq('status', 'pending')

    if (!trades || trades.length === 0) return NextResponse.json({ success: true })

    const expiredTrades = trades.filter((t: any) =>
      new Date() >= new Date(t.exit_time) || t.id === forcedTradeId
    )
    if (expiredTrades.length === 0) return NextResponse.json({ success: true, reason: 'no_expired_trades' })

    const byAccount: Record<string, { totalProfitLoss: number; ids: string[] }> = {}
    for (const t of expiredTrades) {
      if (!byAccount[t.account_id]) byAccount[t.account_id] = { totalProfitLoss: 0, ids: [] }
      byAccount[t.account_id].totalProfitLoss += Number(t.profit_loss) || 0
      byAccount[t.account_id].ids.push(t.id)
    }

    for (const [accountId, { totalProfitLoss, ids }] of Object.entries(byAccount)) {
      // Step 1: Mark trades closed — .select('id') returns rows actually updated.
      // The .eq('status','pending') guard prevents double-settlement.
      const { error: closeErr, data: closedRows } = await supabase
        .from('trades')
        .update({ status: 'closed', updated_at: now })
        .in('id', ids)
        .eq('status', 'pending')
        .select('id')

      if (closeErr || !closedRows || closedRows.length === 0) continue

      // Step 2: Fetch current balance
      const { data: acct } = await supabase
        .from('trading_accounts')
        .select('balance')
        .eq('id', accountId)
        .single()

      if (!acct) continue

      // Step 3: Apply the profit/loss delta
      const newBalance = Math.max(0, Number(acct.balance) + totalProfitLoss)

      await supabase
        .from('trading_accounts')
        .update({ balance: newBalance, equity: newBalance, free_margin: newBalance, last_balance_update: now })
        .eq('id', accountId)
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Server error' }, { status: 500 })
  }
}
