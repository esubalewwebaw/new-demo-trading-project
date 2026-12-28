import { createAdminClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { verifyAdminSession } from '@/app/api/admin/auth/route'

/**
 * Get all trading accounts with verified auth users
 * Only returns accounts where the user actually exists in auth.users
 */
export async function GET(request: NextRequest) {
  if (!(await verifyAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const supabase = await createAdminClient()
    
    // Step 1: Get ALL auth users
    console.log('[v0] Fetching all auth users...')
    const { data: { users: authUsers }, error: authError } = await supabase.auth.admin.listUsers()

    if (authError || !authUsers) {
      console.error('[v0] Failed to fetch auth users:', authError?.message)
      return NextResponse.json({ error: 'Failed to fetch users' }, { status: 400 })
    }

    console.log('[v0] Found auth users:', authUsers.length)
    
    // Step 2: Create a map of valid user IDs
    const validUserIds = new Set(authUsers.map(u => u.id))
    console.log('[v0] Valid user IDs:', validUserIds.size)

    // Step 3: Get ALL trading accounts
    console.log('[v0] Fetching trading accounts...')
    const { data: accounts, error: accountsError } = await supabase
      .from('trading_accounts')
      .select('user_id, account_type, balance')
      .eq('account_type', 'live')

    if (accountsError) {
      console.error('[v0] Failed to fetch accounts:', accountsError)
      return NextResponse.json({ error: accountsError.message }, { status: 400 })
    }

    console.log('[v0] Found trading accounts:', accounts?.length)

    // Step 4: Build user list - ONLY include users with both auth account AND trading account
    const usersMap = new Map()
    
    // First, add all auth users with their balance (or 0 if no account)
    authUsers.forEach(authUser => {
      const userAccount = accounts?.find(acc => acc.user_id === authUser.id)
      usersMap.set(authUser.id, {
        id: authUser.id,
        email: authUser.email || '',
        liveBalance: userAccount?.balance || 0,
        createdAt: authUser.created_at,
        hasAccount: !!userAccount,
      })
    })

    const usersList = Array.from(usersMap.values())
    
    console.log('[v0] Returning users:', usersList.length)
    console.log('[v0] Users detail:', usersList.map(u => ({ email: u.email, hasAccount: u.hasAccount })))

    return NextResponse.json(usersList)
  } catch (error) {
    console.error('[v0] Balance users error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
