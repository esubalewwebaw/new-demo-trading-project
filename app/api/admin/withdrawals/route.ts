import { createAdminClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { verifyAdminSession } from '@/app/api/admin/auth/route'
import { recordAudit, getRequestIp } from '@/lib/audit-log'
import { alertWithdrawalDecision } from '@/lib/security-alerts'

const ADMIN_ACTOR = process.env.ADMIN_EMAIL || 'admin'
const ALLOWED_STATUSES = new Set(['approved', 'rejected'])
const BALANCE_UPDATE_ATTEMPTS = 3

type AdminClient = Awaited<ReturnType<typeof createAdminClient>>

export async function GET(request: NextRequest) {
  if (!(await verifyAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const adminSupabase = await createAdminClient()

    // The admin client bypasses RLS so every user's withdrawals are visible.
    const { data: withdrawals, error: fetchError } = await adminSupabase
      .from('withdrawals')
      .select('*')
      .order('created_at', { ascending: false })

    if (fetchError) {
      console.error('Error fetching withdrawals:', fetchError)
      return NextResponse.json({ error: fetchError.message }, { status: 400 })
    }

    const userIds = [...new Set((withdrawals || []).map((w: any) => w.user_id).filter(Boolean))] as string[]

    const userDataMap: Record<string, { email: string; username: string; full_name: string }> = {}

    if (userIds.length > 0) {
      const { data: publicUsers } = await adminSupabase
        .from('users')
        .select('id, username, full_name')
        .in('id', userIds)

      // Emails live in auth.users. Looking each user up by ID works for any
      // number of accounts, unlike a single page of listUsers().
      const authUsers = await Promise.all(
        userIds.map(async (id) => {
          const { data } = await adminSupabase.auth.admin.getUserById(id)
          return data?.user ?? null
        })
      )

      userIds.forEach((userId, index) => {
        const publicUser = publicUsers?.find((u: any) => u.id === userId)
        const authUser = authUsers[index]
        userDataMap[userId] = {
          email: authUser?.email || 'N/A',
          username: publicUser?.username || authUser?.email?.split('@')[0] || 'Unknown',
          full_name: publicUser?.full_name || '',
        }
      })
    }

    const enrichedWithdrawals = (withdrawals || []).map((w: any) => {
      const userData = userDataMap[w.user_id] || { email: 'N/A', username: 'Unknown', full_name: '' }
      return {
        ...w,
        userEmail: userData.email,
        userName: userData.full_name || userData.username || 'Unknown',
      }
    })

    return NextResponse.json(enrichedWithdrawals)
  } catch (error) {
    console.error('Error in GET withdrawals:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}

type DeductResult =
  | { ok: true; before: number; after: number }
  | { ok: false; status: number; error: string }

// Compare-and-swap: the update only applies if the balance hasn't changed
// since it was read, so a concurrent trade or deposit can't be overwritten.
async function deductBalance(admin: AdminClient, accountId: string, amount: number): Promise<DeductResult> {
  for (let attempt = 0; attempt < BALANCE_UPDATE_ATTEMPTS; attempt++) {
    const { data: account, error: readError } = await admin
      .from('trading_accounts')
      .select('id, balance')
      .eq('id', accountId)
      .maybeSingle()

    if (readError) return { ok: false, status: 500, error: `Account fetch error: ${readError.message}` }
    if (!account) return { ok: false, status: 404, error: 'Trading account not found' }

    const before = Number(account.balance || 0)
    if (before + 1e-9 < amount) {
      return {
        ok: false,
        status: 409,
        error: `Insufficient balance: the user has $${before.toFixed(2)}, the withdrawal is $${amount.toFixed(2)}`,
      }
    }

    const after = Number((before - amount).toFixed(8))
    const { data: updated, error: updateError } = await admin
      .from('trading_accounts')
      .update({ balance: after, last_balance_update: new Date().toISOString() })
      .eq('id', accountId)
      .eq('balance', account.balance)
      .select('id')

    if (updateError) return { ok: false, status: 500, error: `Balance update error: ${updateError.message}` }
    if (updated && updated.length > 0) return { ok: true, before, after }
  }

  return { ok: false, status: 409, error: 'The balance changed while approving. Please try again.' }
}

export async function POST(request: NextRequest) {
  if (!(await verifyAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const adminSupabase = await createAdminClient()
    const body = await request.json().catch(() => null)
    const withdrawalId = typeof body?.withdrawalId === 'string' ? body.withdrawalId : null
    const status = typeof body?.status === 'string' ? body.status : null

    if (!withdrawalId || !status) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }
    if (!ALLOWED_STATUSES.has(status)) {
      return NextResponse.json({ error: 'Status must be approved or rejected' }, { status: 400 })
    }

    const ip = getRequestIp(request)

    // Only a pending withdrawal can be processed. The status filter makes this
    // a single atomic claim, so a double click or a second admin tab gets
    // nothing back instead of taking the money twice.
    const { data: claimed, error: claimError } = await adminSupabase
      .from('withdrawals')
      .update({ status, processed_at: new Date().toISOString() })
      .eq('id', withdrawalId)
      .eq('status', 'pending')
      .select()

    if (claimError) {
      console.error('Error updating withdrawal:', claimError)
      return NextResponse.json({ error: `Update error: ${claimError.message}` }, { status: 400 })
    }

    const withdrawal = claimed?.[0]
    if (!withdrawal) {
      const { data: existing } = await adminSupabase
        .from('withdrawals')
        .select('status')
        .eq('id', withdrawalId)
        .maybeSingle()
      if (!existing) {
        return NextResponse.json({ error: 'Withdrawal not found' }, { status: 404 })
      }
      return NextResponse.json(
        { error: `This withdrawal was already ${existing.status}` },
        { status: 409 }
      )
    }

    const amount = Number(withdrawal.amount || 0)
    let balanceBefore: number | null = null
    let balanceAfter: number | null = null

    if (status === 'approved') {
      const result = await deductBalance(adminSupabase, withdrawal.account_id, amount)

      if (!result.ok) {
        // Put the withdrawal back to pending so it never shows as approved
        // without the money being taken.
        const { error: revertError } = await adminSupabase
          .from('withdrawals')
          .update({ status: 'pending', processed_at: null })
          .eq('id', withdrawalId)
          .eq('status', 'approved')

        if (revertError) {
          console.error('[withdrawals] Failed to revert withdrawal to pending:', revertError.message)
        }

        await recordAudit({
          action: 'withdrawal_approval_failed',
          entity: 'withdrawal',
          entityId: withdrawalId,
          actor: ADMIN_ACTOR,
          ipAddress: ip,
          details: { user_id: withdrawal.user_id, amount, reason: result.error, reverted: !revertError },
        })

        return NextResponse.json({ error: result.error }, { status: result.status })
      }

      balanceBefore = result.before
      balanceAfter = result.after
    }

    await recordAudit({
      action: `withdrawal_${status}`,
      entity: 'withdrawal',
      entityId: withdrawalId,
      actor: ADMIN_ACTOR,
      ipAddress: ip,
      details: {
        user_id: withdrawal.user_id,
        account_id: withdrawal.account_id,
        amount,
        coin: withdrawal.coin,
        network: withdrawal.network,
        wallet_address: withdrawal.wallet_address,
        balance_before: balanceBefore,
        balance_after: balanceAfter,
      },
    })

    await alertWithdrawalDecision({
      decision: status as 'approved' | 'rejected',
      amount,
      coin: withdrawal.coin,
      network: withdrawal.network,
      walletAddress: withdrawal.wallet_address,
      userId: withdrawal.user_id,
      actor: ADMIN_ACTOR,
      ip,
    })

    return NextResponse.json({
      success: true,
      withdrawal,
      message: `Withdrawal ${status} successfully`,
    })
  } catch (error) {
    console.error('Error processing withdrawal:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
