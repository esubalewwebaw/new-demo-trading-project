import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

/**
 * GET /api/trades?type=live|demo
 * Returns all trades for the authenticated user, optionally filtered by account type.
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const accountType = request.nextUrl.searchParams.get('type') || 'live'

    // Find the trading account for this user and type to get its ID
    const { data: account } = await supabase
      .from('trading_accounts')
      .select('id')
      .eq('user_id', user.id)
      .eq('account_type', accountType)
      .single()

    if (!account) {
      return NextResponse.json([])
    }

    const { data: trades, error } = await supabase
      .from('trades')
      .select('id, symbol, type, entry_price, current_price, quantity, entry_time, exit_time, profit_loss, status, payout, created_at')
      .eq('user_id', user.id)
      .eq('account_id', account.id)
      .order('created_at', { ascending: false })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json(trades || [])
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
