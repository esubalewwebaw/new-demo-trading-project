import { createAdminClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { verifyAdminSession } from '@/app/api/admin/auth/route'

export async function GET(request: NextRequest) {
  if (!(await verifyAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const supabase = await createAdminClient()

    console.log('[v0] Admin dashboard API called')

    // Get all auth users using admin client
    const { data: { users: authUsers }, error: authError } = await supabase.auth.admin.listUsers()

    if (authError) {
      console.error('[v0] Error fetching auth users:', authError)
      return NextResponse.json({ error: authError.message }, { status: 400 })
    }

    console.log('[v0] Found auth users:', authUsers?.length)

    // Get all trading accounts with RLS disabled (admin context)
    const { data: accounts, error: accountsError } = await supabase
      .from('trading_accounts')
      .select('user_id, balance, account_type')

    if (accountsError) {
      console.error('[v0] Error fetching trading accounts:', accountsError)
      console.error('[v0] Full error details:', JSON.stringify(accountsError))
      
      // Still continue with partial data
      const totalUsers = authUsers?.length || 0
      const recentUsers = (authUsers || [])
        .slice(0, 5)
        .map(user => ({
          email: user.email || 'Unknown',
          liveBalance: 0,
          createdAt: user.created_at,
        }))

      return NextResponse.json({
        totalUsers,
        totalLiveBalance: 0,
        unreadChats: 0,
        activeChats: 0,
        recentUsers,
      })
    }

    // Calculate totals
    const totalLiveBalance = (accounts || [])
      .filter(acc => acc.account_type === 'live')
      .reduce((sum, account) => sum + (account.balance || 0), 0)
    
    const totalUsers = authUsers?.length || 0

    // Get recent users
    const recentUsers = (authUsers || [])
      .slice(0, 5)
      .map(user => {
        const userAccounts = (accounts || []).filter(acc => acc.user_id === user.id)
        const liveAccount = userAccounts.find(acc => acc.account_type === 'live')
        return {
          email: user.email || 'Unknown',
          liveBalance: liveAccount?.balance || 0,
          createdAt: user.created_at,
        }
      })

    console.log('[v0] Dashboard stats - Users:', totalUsers, 'Balance:', totalLiveBalance)

    return NextResponse.json({
      totalUsers,
      totalLiveBalance,
      unreadChats: 0,
      activeChats: 0,
      recentUsers,
    })
  } catch (error) {
    console.error('[v0] Dashboard error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
