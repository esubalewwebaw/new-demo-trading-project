import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data: withdrawals, error: fetchError } = await supabase
      .from('withdrawals')
      .select()
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    if (fetchError) {
      console.error('Withdrawals fetch error:', fetchError.message)
      return NextResponse.json([])
    }

    // Transform withdrawals to transaction format
    const transformedWithdrawals = (withdrawals || []).map((w: any) => ({
      id: w.id,
      type: 'withdrawal',
      amount: w.amount,
      status: w.status === 'approved' ? 'completed' : w.status === 'pending' ? 'pending' : 'failed',
      method: w.network || 'unknown',
      description: w.status === 'approved' 
        ? `Withdrawal approved: ${w.amount} ${w.coin || 'USDT'} to ${w.network || 'Unknown Network'} (${w.network})`
        : w.status === 'rejected'
        ? `Withdrawal rejected: ${w.amount} ${w.coin || 'USDT'} to ${w.network || 'Unknown Network'}`
        : `Withdrawal pending: ${w.amount} ${w.coin || 'USDT'} to ${w.network || 'Unknown Network'}`,
      created_at: w.created_at,
    }))

    return NextResponse.json(transformedWithdrawals)
  } catch (error) {
    console.error('Error fetching withdrawals:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
