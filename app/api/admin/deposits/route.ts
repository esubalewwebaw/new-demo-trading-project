import { createAdminClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { verifyAdminSession } from '@/app/api/admin/auth/route'

const BUCKET = 'deposit-proofs'
const SIGNED_URL_TTL = 60 * 60 // 1 hour

export async function GET(request: NextRequest) {
  if (!(await verifyAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const adminSupabase = await createAdminClient()

    const { data: deposits, error: fetchError } = await adminSupabase
      .from('deposits')
      .select('*')
      .order('created_at', { ascending: false })

    if (fetchError) {
      console.error('Error fetching deposits:', fetchError)
      return NextResponse.json({ error: fetchError.message }, { status: 400 })
    }

    // Enrich with user info (email / name)
    const userIds = [...new Set((deposits || []).map((d: any) => d.user_id).filter(Boolean))]
    const userDataMap: Record<string, { email: string; username: string; full_name: string }> = {}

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
          username: publicUser?.username || authUser?.email?.split('@')[0] || 'Unknown',
          full_name: publicUser?.full_name || '',
        }
      })
    }

    // Generate short-lived signed URLs for proof images
    const enriched = await Promise.all(
      (deposits || []).map(async (d: any) => {
        const userData = userDataMap[d.user_id] || { email: 'N/A', username: 'Unknown', full_name: '' }
        let proofSignedUrl: string | null = null

        if (d.proof_url) {
          const { data: signed } = await adminSupabase.storage
            .from(BUCKET)
            .createSignedUrl(d.proof_url, SIGNED_URL_TTL)
          proofSignedUrl = signed?.signedUrl || null
        }

        return {
          ...d,
          userEmail: userData.email,
          userName: userData.full_name || userData.username || 'Unknown',
          proofSignedUrl,
        }
      })
    )

    return NextResponse.json(enriched)
  } catch (error) {
    console.error('Error in GET deposits:', error)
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
    const { depositId, status, amount } = await request.json()

    if (!depositId || !status) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    if (status !== 'approved' && status !== 'rejected') {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
    }

    // Map the admin decision to an allowed DB status value.
    // The deposits.status check constraint allows: pending | verified | rejected | completed
    const dbStatus = status === 'approved' ? 'completed' : 'rejected'

    // Atomic guard: only transition rows that are still 'pending'.
    // This prevents double-crediting if Approve is clicked twice.
    const { data: updatedRows, error: updateError } = await adminSupabase
      .from('deposits')
      .update({ status: dbStatus })
      .eq('id', depositId)
      .eq('status', 'pending')
      .select()

    if (updateError) {
      console.error('Error updating deposit:', updateError)
      return NextResponse.json({ error: updateError.message }, { status: 400 })
    }

    const deposit = updatedRows?.[0]
    if (!deposit) {
      return NextResponse.json(
        { error: 'Deposit not found or already processed' },
        { status: 409 }
      )
    }

    // On approval, credit the user's trading account balance
    if (status === 'approved') {
      const creditAmount = amount !== undefined && amount !== null ? Number(amount) : Number(deposit.amount)

      if (!creditAmount || isNaN(creditAmount) || creditAmount <= 0) {
        return NextResponse.json({ error: 'Invalid credit amount' }, { status: 400 })
      }

      const { data: account, error: accountError } = await adminSupabase
        .from('trading_accounts')
        .select('id, balance')
        .eq('id', deposit.account_id)
        .maybeSingle()

      if (accountError) {
        return NextResponse.json({ error: `Account fetch error: ${accountError.message}` }, { status: 400 })
      }

      if (!account) {
        return NextResponse.json({ error: 'Trading account not found' }, { status: 404 })
      }

      const newBalance = Number(account.balance || 0) + creditAmount

      const { error: balanceError } = await adminSupabase
        .from('trading_accounts')
        .update({ balance: newBalance })
        .eq('id', deposit.account_id)

      if (balanceError) {
        return NextResponse.json({ error: balanceError.message }, { status: 400 })
      }
    }

    // Keep the transactions ledger in sync with the deposit decision. The row was
    // created (status 'pending') when the user submitted the proof and is linked
    // via description = "deposit_id:<id>".
    {
      const txStatus = status === 'approved' ? 'completed' : 'failed'
      const txPatch: Record<string, any> = { status: txStatus }
      if (status === 'approved' && amount !== undefined && amount !== null) {
        txPatch.amount = Number(amount)
      }
      const { error: txSyncError } = await adminSupabase
        .from('transactions')
        .update(txPatch)
        .eq('user_id', deposit.user_id)
        .eq('description', `deposit_id:${deposit.id}`)
      if (txSyncError) {
        console.log('[v0] Could not sync deposit transaction status:', txSyncError.message)
      }
    }

    // Cleanup: remove the proof image and clear proof_url (non-fatal if it fails)
    if (deposit.proof_url) {
      try {
        await adminSupabase.storage.from(BUCKET).remove([deposit.proof_url])
        await adminSupabase.from('deposits').update({ proof_url: null }).eq('id', deposit.id)
      } catch (cleanupErr) {
        console.error('Proof cleanup failed (non-fatal):', cleanupErr)
      }
    }

    return NextResponse.json({
      success: true,
      message: `Deposit ${status} successfully`,
    })
  } catch (error) {
    console.error('Error processing deposit:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
