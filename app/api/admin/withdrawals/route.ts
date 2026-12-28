import { createClient, createAdminClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { verifyAdminSession } from '@/app/api/admin/auth/route'

export async function GET(request: NextRequest) {
  if (!(await verifyAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const adminSupabase = await createAdminClient()

    // Fetch all withdrawals using admin client to bypass RLS policies
    // Admin must see all withdrawals regardless of user ownership
    const { data: withdrawals, error: fetchError } = await adminSupabase
      .from('withdrawals')
      .select('*')
      .order('created_at', { ascending: false })

    if (fetchError) {
      console.error('Error fetching withdrawals:', fetchError)
      return NextResponse.json({ error: fetchError.message }, { status: 400 })
    }

    // Get all unique user IDs from withdrawals
    const userIds = [...new Set((withdrawals || []).map((w: any) => w.user_id).filter(Boolean))]
    
    // Fetch user data from public.users AND auth.users using a raw query to get emails
    // The email is stored in auth.users, not public.users
    let userDataMap: Record<string, { email: string; username: string; full_name: string }> = {}
    
    if (userIds.length > 0) {
      // Use raw SQL to join public.users with auth.users to get email
      const { data: usersWithEmails, error: usersError } = await adminSupabase.rpc('get_users_with_emails', {
        user_ids: userIds
      })
      
      if (usersError) {
        // RPC not available, fetch from public.users and auth.users separately
        
        // Fallback: fetch from public.users for username
        const { data: publicUsers } = await adminSupabase
          .from('users')
          .select('id, username, full_name')
          .in('id', userIds)
        
        // Fetch from auth.users for email using admin client
        const { data: authData } = await adminSupabase.auth.admin.listUsers()
        const authUsers = authData?.users || []
        
        // Build user data map
        userIds.forEach((userId: string) => {
          const publicUser = publicUsers?.find((u: any) => u.id === userId)
          const authUser = authUsers.find((u: any) => u.id === userId)
          
          userDataMap[userId] = {
            email: authUser?.email || 'N/A',
            username: publicUser?.username || authUser?.email?.split('@')[0] || 'Unknown',
            full_name: publicUser?.full_name || ''
          }
        })
      } else if (usersWithEmails) {
        // RPC worked, use that data
        usersWithEmails.forEach((u: any) => {
          userDataMap[u.id] = {
            email: u.email || 'N/A',
            username: u.username || u.email?.split('@')[0] || 'Unknown',
            full_name: u.full_name || ''
          }
        })
      }
    }

    // Enrich withdrawals with user data
    const enrichedWithdrawals = (withdrawals || []).map((w: any) => {
      const userData = userDataMap[w.user_id] || { email: 'N/A', username: 'Unknown', full_name: '' }
      return {
        ...w,
        userEmail: userData.email,
        userName: userData.full_name || userData.username || 'Unknown',
      }
    })

    return NextResponse.json(enrichedWithdrawals || [])
  } catch (error) {
    console.error('Error in GET withdrawals:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  if (!(await verifyAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const adminSupabase = await createAdminClient()
    const { withdrawalId, status } = await request.json()

    if (!withdrawalId || !status) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    // Try fetching the withdrawal first to verify it exists using ADMIN CLIENT
    const { data: existingWithdrawal, error: fetchError } = await adminSupabase
      .from('withdrawals')
      .select('*')
      .eq('id', withdrawalId)
      .maybeSingle()

    if (fetchError) {
      console.error('Error fetching withdrawal:', fetchError)
      return NextResponse.json({ error: `Fetch error: ${fetchError.message}` }, { status: 400 })
    }

    if (!existingWithdrawal) {
      return NextResponse.json({ error: 'Withdrawal not found' }, { status: 404 })
    }

    // Update withdrawal status using ADMIN CLIENT to bypass RLS
    const { data: updates, error: updateError } = await adminSupabase
      .from('withdrawals')
      .update({ status, processed_at: new Date().toISOString() })
      .eq('id', withdrawalId)
      .select()

    if (updateError) {
      console.error('Error updating withdrawal:', updateError)
      return NextResponse.json({ error: `Update error: ${updateError.message}` }, { status: 400 })
    }

    const withdrawal = updates?.[0]
    if (!withdrawal) {
      return NextResponse.json({ error: 'Failed to update withdrawal' }, { status: 400 })
    }

    // If approved, deduct from user balance
    if (status === 'approved') {
      // Get the trading account using admin client to bypass RLS
      const { data: account, error: accountError } = await adminSupabase
        .from('trading_accounts')
        .select('id, balance')
        .eq('id', withdrawal.account_id)
        .maybeSingle()

      if (accountError) {
        return NextResponse.json({ error: `Account fetch error: ${accountError.message}` }, { status: 400 })
      }

      if (!account) {
        return NextResponse.json({ error: 'Trading account not found' }, { status: 404 })
      }

      // Deduct withdrawal amount from balance (protected from going negative)
      const newBalance = Math.max(0, account.balance - withdrawal.amount)

      const { error: balanceError } = await adminSupabase
        .from('trading_accounts')
        .update({ balance: newBalance })
        .eq('id', withdrawal.account_id)

      if (balanceError) {
        return NextResponse.json({ error: balanceError.message }, { status: 400 })
      }
    }

    return NextResponse.json({ 
      success: true, 
      withdrawal,
      message: `Withdrawal ${status} successfully`
    })
  } catch (error) {
    console.error('Error processing withdrawal:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
