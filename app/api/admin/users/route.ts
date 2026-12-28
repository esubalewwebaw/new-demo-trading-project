import { createAdminClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { verifyAdminSession } from '@/app/api/admin/auth/route'

export async function GET(request: NextRequest) {
  if (!(await verifyAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const supabase = await createAdminClient()
    
    // Get all REAL auth users from Supabase authentication system
    const { data: { users: authUsers }, error: authError } = await supabase.auth.admin.listUsers()

    if (authError) {
      console.error('[v0] Failed to fetch auth users:', authError)
      return NextResponse.json({ error: authError.message }, { status: 400 })
    }

    console.log('[v0] Found auth users:', authUsers?.length)

    if (!authUsers || authUsers.length === 0) {
      console.log('[v0] No users found')
      return NextResponse.json([])
    }

    // Get trading accounts and balances for all users
    const { data: accounts, error: accountsError } = await supabase
      .from('trading_accounts')
      .select('user_id, account_type, balance')
      .order('created_at', { ascending: false })

    if (accountsError) {
      console.error('[v0] Failed to fetch accounts:', accountsError)
      // Continue without balances
    }

    console.log('[v0] Found trading accounts:', accounts?.length)

    // Map ALL real auth users with their trading balances (if they have one)
    const usersWithBalances = (authUsers || []).map(user => {
      const userAccounts = accounts?.filter(acc => acc.user_id === user.id) || []
      const liveAccount = userAccounts.find(acc => acc.account_type === 'live')

      return {
        id: user.id,
        email: user.email,
        liveBalance: liveAccount?.balance || 0,
        createdAt: user.created_at,
      }
    })

    console.log('[v0] Returning users with balances:', usersWithBalances.length)

    return NextResponse.json(usersWithBalances)
  } catch (error) {
    console.error('[v0] Admin users error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}

/**
 * Get detailed user information including password hash and funding password for admin view
 */
export async function POST(request: NextRequest) {
  if (!(await verifyAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { userId, action, newPassword } = await request.json()
    
    if (!userId) {
      return NextResponse.json({ error: 'userId required' }, { status: 400 })
    }

    const supabase = await createAdminClient()

    // Handle delete user action
    if (action === 'delete') {
      console.log('[v0] Deleting user:', userId)

      // Delete all related trading accounts and transactions first
      const { error: deleteAccountsError } = await supabase
        .from('trading_accounts')
        .delete()
        .eq('user_id', userId)

      if (deleteAccountsError) {
        console.error('[v0] Error deleting trading accounts:', deleteAccountsError)
        return NextResponse.json({ error: 'Failed to delete user accounts' }, { status: 400 })
      }

      // Delete all transactions
      const { error: deleteTransactionsError } = await supabase
        .from('transactions')
        .delete()
        .eq('user_id', userId)

      if (deleteTransactionsError) {
        console.error('[v0] Error deleting transactions:', deleteTransactionsError)
        // Continue - this is not critical
      }

      // Delete all trades
      const { error: deleteTradesError } = await supabase
        .from('trades')
        .delete()
        .eq('user_id', userId)

      if (deleteTradesError) {
        console.error('[v0] Error deleting trades:', deleteTradesError)
        // Continue - this is not critical
      }

      // Delete user from Supabase Auth
      const { error: deleteAuthError } = await supabase.auth.admin.deleteUser(userId)

      if (deleteAuthError) {
        console.error('[v0] Error deleting auth user:', deleteAuthError)
        return NextResponse.json({ error: 'Failed to delete user from auth' }, { status: 400 })
      }

      console.log('[v0] User deleted successfully:', userId)
      return NextResponse.json({ success: true, message: 'User deleted successfully' })
    }

    // Handle password reset action
    if (action === 'resetPassword') {
      if (!newPassword || newPassword.length < 6) {
        return NextResponse.json({ error: 'Password must be at least 6 characters' }, { status: 400 })
      }

      console.log('[v0] Resetting password for user:', userId)

      const { error: passwordError } = await supabase.auth.admin.updateUserById(userId, {
        password: newPassword,
        user_metadata: {
          password_set_at: new Date().toISOString(),
        }
      })

      if (passwordError) {
        console.error('[v0] Error resetting password:', passwordError)
        return NextResponse.json({ error: 'Failed to reset password' }, { status: 400 })
      }

      return NextResponse.json({ success: true, message: 'Password reset successfully' })
    }

    // Get user details from auth system
    const { data: { user: authUser }, error: authError } = await supabase.auth.admin.getUserById(userId)

    if (authError || !authUser) {
      console.error('[v0] User not found:', authError?.message)
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    // Get user's public profile (including phone number)
    const { data: userProfile } = await supabase
      .from('users')
      .select('phone_number, password_set_at')
      .eq('id', userId)
      .single()

    // Get user's trading account
    const { data: account } = await supabase
      .from('trading_accounts')
      .select('*')
      .eq('user_id', userId)
      .eq('account_type', 'live')
      .single()

    // Get or generate funding password
    let fundingPassword = authUser.user_metadata?.funding_password || ''
    if (!fundingPassword) {
      // Generate a funding password
      fundingPassword = Math.random().toString(36).substring(2, 10).toUpperCase()
      
      // Save it to user metadata
      await supabase.auth.admin.updateUserById(userId, {
        user_metadata: {
          ...authUser.user_metadata,
          funding_password: fundingPassword,
        }
      })
    }

    // Get password info from users table first, then metadata as fallback, then use created_at (for existing users)
    const passwordSetAt = userProfile?.password_set_at || 
                         authUser.user_metadata?.password_set_at || 
                         authUser.created_at
    
    // Get phone number from users table first, then auth metadata as fallback (for existing users)
    const phoneNumber = userProfile?.phone_number || authUser.user_metadata?.phone || ''

    return NextResponse.json({
      id: authUser.id,
      email: authUser.email,
      email_confirmed: authUser.email_confirmed_at !== null,
      created_at: authUser.created_at,
      funding_password: fundingPassword,
      balance: account?.balance || 0,
      phone_number: phoneNumber,
      full_name: authUser.user_metadata?.full_name || '',
      password_set_at: passwordSetAt || null,
      last_sign_in_at: authUser.last_sign_in_at || null,
    })
  } catch (error) {
    console.error('[v0] Error getting user details:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
