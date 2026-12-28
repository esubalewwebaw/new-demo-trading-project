import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { verifyAdminSession } from '@/app/api/admin/auth/route'

// Profit percentage tier by trade duration (seconds). Mirrors the user-side
// PAYOUT_BY_DURATION table used for auto/win/lose trades.
const PAYOUT_BY_DURATION: Record<number, number> = {
  30: 0.075,
  60: 0.115,
  120: 0.15,
  180: 0.18,
  360: 0.24,
}

function suggestedPercentFor(durationSec: number): number {
  return PAYOUT_BY_DURATION[durationSec] ?? 0.075
}

/**
 * GET /api/admin/trade-decisions
 * Returns all MANUAL trades that still need (or are awaiting) an admin decision
 * — i.e. status IN ('pending','awaiting') — joined with user info, plus a
 * suggestedProfit derived from the duration tier.
 */
export async function GET(request: NextRequest) {
  if (!(await verifyAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const adminSupabase = await createAdminClient()

    const { data: trades, error: fetchError } = await adminSupabase
      .from('trades')
      .select('*')
      .eq('control_mode', 'manual')
      .in('status', ['pending', 'awaiting'])
      .order('created_at', { ascending: false })

    if (fetchError) {
      console.error('[v0] Error fetching manual trades:', fetchError)
      return NextResponse.json({ error: fetchError.message }, { status: 400 })
    }

    const userIds = [...new Set((trades || []).map((t: any) => t.user_id).filter(Boolean))]

    // Build a user-info map (email + display name). Same pattern as withdrawals.
    const userDataMap: Record<string, { email: string; name: string }> = {}
    if (userIds.length > 0) {
      const { data: publicUsers } = await adminSupabase
        .from('users')
        .select('id, username, full_name')
        .in('id', userIds)

      const { data: authData } = await adminSupabase.auth.admin.listUsers()
      const authUsers = authData?.users || []

      userIds.forEach((userId: string) => {
        const publicUser = publicUsers?.find((u: any) => u.id === userId)
        const authUser = authUsers.find((u: any) => u.id === userId)
        userDataMap[userId] = {
          email: authUser?.email || 'N/A',
          name:
            publicUser?.full_name ||
            publicUser?.username ||
            authUser?.email?.split('@')[0] ||
            'Unknown',
        }
      })
    }

    const enriched = (trades || []).map((t: any) => {
      const durationSec = Math.max(
        0,
        Math.floor(
          (new Date(t.exit_time).getTime() - new Date(t.entry_time).getTime()) / 1000
        )
      )
      const isCompleted = new Date() >= new Date(t.exit_time)
      // Derive the effective status the same way the user GET route does.
      const status = t.status === 'awaiting' || isCompleted ? 'awaiting' : 'pending'
      const percent = suggestedPercentFor(durationSec)
      const userData = userDataMap[t.user_id] || { email: 'N/A', name: 'Unknown' }

      // A non-null profit_loss on an open manual trade means the admin has already
      // queued a decision that will settle when the countdown ends.
      const pl = t.profit_loss === null || t.profit_loss === undefined ? null : Number(t.profit_loss)
      const queuedDecision = pl === null ? null : pl >= 0 ? 'win' : 'loss'

      return {
        id: t.id,
        userId: t.user_id,
        userName: userData.name,
        userEmail: userData.email,
        pair: t.symbol,
        direction: t.type === 'buy' ? 'up' : 'down',
        amount: Number(t.quantity),
        duration: durationSec,
        entryPrice: Number(t.entry_price),
        status,
        queued: pl !== null,
        queuedDecision,
        queuedAmount: pl === null ? null : Math.abs(pl),
        suggestedPercent: percent,
        suggestedProfit: Number((Number(t.quantity) * percent).toFixed(2)),
        createdAt: t.created_at,
        entryTime: t.entry_time,
        exitTime: t.exit_time,
      }
    })

    return NextResponse.json(enriched)
  } catch (error) {
    console.error('[v0] Error in GET trade-decisions:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/admin/trade-decisions
 * Body: { tradeId, decision: 'win' | 'loss', amount? }
 * Settles a MANUAL trade that is awaiting a decision: computes profit_loss
 * (positive for win, negative for loss), marks the trade closed, and
 * credits/debits the user's trading_accounts balance.
 */
export async function POST(request: NextRequest) {
  if (!(await verifyAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { tradeId, decision, amount } = await request.json()

    if (!tradeId || !['win', 'loss'].includes(decision)) {
      return NextResponse.json(
        { error: 'Invalid request: tradeId and decision (win/loss) required' },
        { status: 400 }
      )
    }

    const adminSupabase = await createAdminClient()

    const { data: trade, error: fetchError } = await adminSupabase
      .from('trades')
      .select('*')
      .eq('id', tradeId)
      .maybeSingle()

    if (fetchError) {
      return NextResponse.json({ error: fetchError.message }, { status: 400 })
    }
    if (!trade) {
      return NextResponse.json({ error: 'Trade not found' }, { status: 404 })
    }

    // Guard: only MANUAL trades that are not already settled can be decided.
    if (trade.control_mode !== 'manual') {
      return NextResponse.json({ error: 'Trade is not in manual mode' }, { status: 400 })
    }
    if (trade.status === 'closed') {
      return NextResponse.json(
        { error: 'Trade is already settled (status: closed)' },
        { status: 409 }
      )
    }
    const countdownElapsed = new Date() >= new Date(trade.exit_time)

    // Compute the profit/loss magnitude. Use the admin-supplied amount when
    // provided, otherwise fall back to the duration-tier suggestion.
    const durationSec = Math.max(
      0,
      Math.floor(
        (new Date(trade.exit_time).getTime() - new Date(trade.entry_time).getTime()) / 1000
      )
    )
    const percent = suggestedPercentFor(durationSec)
    const overrideAmount = amount !== undefined && amount !== null && amount !== '' ? Number(amount) : null
    const magnitude =
      overrideAmount !== null && !Number.isNaN(overrideAmount) && overrideAmount >= 0
        ? overrideAmount
        : Number(trade.quantity) * percent

    const profitLoss = decision === 'win' ? Math.abs(magnitude) : -Math.abs(magnitude)
    const now = new Date().toISOString()

    // CASE A — the trade is still counting down: QUEUE the decision. We store the
    // chosen profit_loss on the row but keep status = 'pending' and do NOT touch
    // the balance yet. When the user's countdown reaches 0 the close route (or the
    // page-load sweep) sees the non-null profit_loss and settles it automatically,
    // revealing the result to the user the moment the timer ends. The admin can
    // re-queue (change the decision) any time before the timer ends.
    if (!countdownElapsed && trade.status === 'pending') {
      const { data: queuedRows, error: queueErr } = await adminSupabase
        .from('trades')
        .update({ profit_loss: profitLoss, updated_at: now })
        .eq('id', trade.id)
        .eq('status', 'pending')
        .select('id')

      if (queueErr) {
        return NextResponse.json({ error: queueErr.message }, { status: 400 })
      }
      if (!queuedRows || queuedRows.length === 0) {
        return NextResponse.json(
          { error: 'Trade is no longer counting down — please refresh and try again' },
          { status: 409 }
        )
      }
      return NextResponse.json({ success: true, queued: true, decision, profitLoss })
    }

    // CASE B — the countdown has ended (status 'awaiting', or 'pending' past its
    // exit_time): settle immediately and credit/debit the balance now.
    // Atomic settle: flip the row only if it is still open (awaiting OR pending).
    // Filtering on the prior status prevents a double-settle race between two
    // concurrent admin requests.
    const { data: closedRows, error: closeErr } = await adminSupabase
      .from('trades')
      .update({ status: 'closed', profit_loss: profitLoss, updated_at: now })
      .eq('id', trade.id)
      .in('status', ['awaiting', 'pending'])
      .select('id')

    if (closeErr) {
      return NextResponse.json({ error: closeErr.message }, { status: 400 })
    }
    if (!closedRows || closedRows.length === 0) {
      return NextResponse.json(
        { error: 'Trade was already settled by another request' },
        { status: 409 }
      )
    }

    // Credit/debit the user's trading account balance.
    const { data: acct, error: acctErr } = await adminSupabase
      .from('trading_accounts')
      .select('balance, profit_loss')
      .eq('id', trade.account_id)
      .maybeSingle()

    if (acctErr || !acct) {
      return NextResponse.json({ error: 'Trading account not found' }, { status: 404 })
    }

    const newBalance = Math.max(0, Number(acct.balance) + profitLoss)
    const newProfitLoss = (Number(acct.profit_loss) || 0) + profitLoss

    const { error: balErr } = await adminSupabase
      .from('trading_accounts')
      .update({
        balance: newBalance,
        equity: newBalance,
        free_margin: newBalance,
        profit_loss: newProfitLoss,
        last_balance_update: now,
      })
      .eq('id', trade.account_id)

    if (balErr) {
      return NextResponse.json({ error: balErr.message }, { status: 400 })
    }

    return NextResponse.json({
      success: true,
      decision,
      profitLoss,
      balance: newBalance,
    })
  } catch (error) {
    console.error('[v0] Error in POST trade-decisions:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
