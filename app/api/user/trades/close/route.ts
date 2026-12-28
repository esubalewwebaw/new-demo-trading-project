import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

/**
 * POST /api/user/trades/close
 *
 * Settles a single expired trade for the authenticated user. For MANUAL-mode
 * trades that have not yet been decided by an admin (profit_loss IS NULL), this
 * route refuses to settle and returns { awaiting: true } so the client knows to
 * wait for the admin decision instead.
 *
 * Non-manual trades are settled here: marked closed and the profit/loss applied
 * to the user's trading account balance (atomic guard via status='pending').
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    let tradeId: string | null = null
    try {
      tradeId = (await request.json())?.tradeId ?? null
    } catch {
      /* no body */
    }

    if (!tradeId) {
      return NextResponse.json({ error: 'tradeId required' }, { status: 400 })
    }

    const { data: trade, error: tradeErr } = await supabase
      .from('trades')
      .select('id, account_id, profit_loss, status, control_mode')
      .eq('id', tradeId)
      .eq('user_id', user.id)
      .single()

    if (tradeErr || !trade) {
      return NextResponse.json({ error: 'Trade not found' }, { status: 404 })
    }

    // MANUAL trade with no admin decision yet (profit_loss IS NULL) — do NOT
    // settle. The user waits ("Awaiting result...") until the admin decides.
    // If the admin already QUEUED a decision during the countdown, profit_loss is
    // set and we fall through to settle it now, revealing the result immediately.
    if (trade.control_mode === 'manual' && trade.profit_loss === null) {
      return NextResponse.json({ awaiting: true })
    }

    if (trade.status === 'closed') {
      const closedPl = Number(trade.profit_loss) || 0
      return NextResponse.json({
        success: true,
        alreadyClosed: true,
        profit: closedPl,
        result: closedPl >= 0 ? 'win' : 'loss',
      })
    }

    const now = new Date().toISOString()
    const profitLoss = Number(trade.profit_loss) || 0

    // Atomic guard: only proceed if we actually flip pending -> closed.
    const { data: closedRows, error: closeErr } = await supabase
      .from('trades')
      .update({ status: 'closed', updated_at: now })
      .eq('id', trade.id)
      .eq('status', 'pending')
      .select('id')

    if (closeErr) {
      console.error('[v0] close route error marking closed:', closeErr)
      return NextResponse.json({ error: closeErr.message }, { status: 400 })
    }
    if (!closedRows || closedRows.length === 0) {
      // Already settled by another request.
      return NextResponse.json({ success: true, alreadyClosed: true })
    }

    const { data: acct, error: acctErr } = await supabase
      .from('trading_accounts')
      .select('balance, profit_loss')
      .eq('id', trade.account_id)
      .single()

    if (acctErr || !acct) {
      console.error('[v0] close route error fetching account:', acctErr)
      return NextResponse.json({ error: 'Account not found' }, { status: 404 })
    }

    const newBalance = Math.max(0, Number(acct.balance) + profitLoss)
    const newProfitLoss = (Number(acct.profit_loss) || 0) + profitLoss

    const { error: updateErr } = await supabase
      .from('trading_accounts')
      .update({
        balance: newBalance,
        equity: newBalance,
        free_margin: newBalance,
        profit_loss: newProfitLoss,
        last_balance_update: now,
      })
      .eq('id', trade.account_id)

    if (updateErr) {
      console.error('[v0] close route error updating balance:', updateErr)
      return NextResponse.json({ error: updateErr.message }, { status: 400 })
    }

    return NextResponse.json({
      success: true,
      balance: newBalance,
      profit: profitLoss,
      result: profitLoss >= 0 ? 'win' : 'loss',
    })
  } catch (error) {
    console.error('[v0] close route error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
