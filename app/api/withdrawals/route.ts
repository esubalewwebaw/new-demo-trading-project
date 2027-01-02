import { createClient, createAdminClient } from '@/lib/supabase/server'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { recordAudit, getRequestIp } from '@/lib/audit-log'

const MIN_AMOUNT = 1
const MAX_AMOUNT = 1_000_000
const MAX_PASSWORD_FAILURES = 5
const PASSWORD_FAILURE_WINDOW_MS = 15 * 60 * 1000
const WALLET_ADDRESS_PATTERN = /^[A-Za-z0-9:_.-]{10,128}$/

export async function GET() {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data, error } = await supabase
      .from('withdrawals')
      .select()
      .eq('user_id', user.id)

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json(data)
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}

function parseAmount(value: unknown): number | null {
  const amount = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  if (!Number.isFinite(amount)) return null
  // Reject more than 2 decimal places (cents).
  if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) return null
  return amount
}

function shortText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > maxLength) return null
  return trimmed
}

// Failed password attempts are stored in the audit log so the limit holds
// across serverless instances. A lookup failure doesn't block withdrawals,
// because the password itself is still required.
async function countRecentPasswordFailures(userId: string): Promise<number> {
  try {
    const admin = await createAdminClient()
    const since = new Date(Date.now() - PASSWORD_FAILURE_WINDOW_MS).toISOString()
    const { count, error } = await admin
      .from('admin_audit_log')
      .select('id', { count: 'exact', head: true })
      .eq('action', 'withdrawal_password_failed')
      .eq('details->>user_id', userId)
      .gte('created_at', since)
    if (error) {
      console.error('[withdrawals] Password-failure lookup failed:', error.message)
      return 0
    }
    return count ?? 0
  } catch (err) {
    console.error('[withdrawals] Password-failure lookup failed:', err)
    return 0
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const userEmail = user.email
    if (!userEmail) {
      return NextResponse.json({ error: 'Unable to verify user identity' }, { status: 400 })
    }

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }

    const { amount, wallet_address, address, coin, network, networkId, description, fundPassword } =
      body as Record<string, unknown>

    if (typeof fundPassword !== 'string' || !fundPassword) {
      return NextResponse.json({ error: 'Login password is required' }, { status: 400 })
    }

    const withdrawalAmount = parseAmount(amount)
    if (withdrawalAmount === null) {
      return NextResponse.json({ error: 'Enter a valid amount (up to 2 decimal places)' }, { status: 400 })
    }
    if (withdrawalAmount < MIN_AMOUNT) {
      return NextResponse.json({ error: 'Minimum withdrawal amount is $1 USD' }, { status: 400 })
    }
    if (withdrawalAmount > MAX_AMOUNT) {
      return NextResponse.json({ error: 'Amount exceeds the maximum single withdrawal' }, { status: 400 })
    }

    const withdrawalAddress = shortText(wallet_address ?? address, 128)
    if (!withdrawalAddress || !WALLET_ADDRESS_PATTERN.test(withdrawalAddress)) {
      return NextResponse.json({ error: 'Enter a valid wallet address' }, { status: 400 })
    }

    const withdrawalCoin = shortText(coin, 20) ?? 'USDT'
    const withdrawalNetwork = shortText(network, 64) ?? shortText(networkId, 64) ?? 'unknown'
    const notes = shortText(description, 200) ?? `Withdrawal via ${withdrawalNetwork}`

    const ip = getRequestIp(request)

    if ((await countRecentPasswordFailures(user.id)) >= MAX_PASSWORD_FAILURES) {
      return NextResponse.json(
        { error: 'Too many incorrect password attempts. Please wait 15 minutes and try again.' },
        { status: 429 }
      )
    }

    // A separate client so verifying the password doesn't touch the session.
    const verifyClient = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } }
    )
    const { error: signInError } = await verifyClient.auth.signInWithPassword({
      email: userEmail,
      password: fundPassword,
    })

    if (signInError) {
      await recordAudit({
        action: 'withdrawal_password_failed',
        entity: 'withdrawal',
        actor: userEmail,
        ipAddress: ip,
        details: { user_id: user.id },
      })
      return NextResponse.json({ error: 'Incorrect password' }, { status: 403 })
    }

    // The account always comes from the server, never from the request body.
    const { data: accounts, error: accountError } = await supabase
      .from('trading_accounts')
      .select('id, balance')
      .eq('user_id', user.id)
      .eq('account_type', 'live')
      .order('created_at', { ascending: true })
      .limit(1)

    if (accountError) {
      return NextResponse.json({ error: 'Could not load your trading account' }, { status: 500 })
    }

    const account = accounts?.[0]
    if (!account) {
      return NextResponse.json({ error: 'Trading account not found' }, { status: 404 })
    }

    // Pending requests count against the balance, so several requests
    // can't add up to more than the user has.
    const { data: pending, error: pendingError } = await supabase
      .from('withdrawals')
      .select('amount')
      .eq('account_id', account.id)
      .eq('status', 'pending')

    if (pendingError) {
      return NextResponse.json({ error: 'Could not verify your balance' }, { status: 500 })
    }

    const pendingTotal = (pending ?? []).reduce((sum, w) => sum + Number(w.amount || 0), 0)
    const available = Number(account.balance || 0) - pendingTotal

    if (withdrawalAmount > available + 1e-9) {
      const shown = Math.max(0, available).toFixed(2)
      return NextResponse.json(
        {
          error:
            pendingTotal > 0
              ? `Insufficient balance. Available: $${shown} (after $${pendingTotal.toFixed(2)} in pending withdrawals)`
              : `Insufficient balance. Available: $${shown}`,
        },
        { status: 400 }
      )
    }

    const { data: withdrawal, error } = await supabase
      .from('withdrawals')
      .insert({
        user_id: user.id,
        account_id: account.id,
        amount: withdrawalAmount,
        wallet_address: withdrawalAddress,
        coin: withdrawalCoin,
        network: withdrawalNetwork,
        status: 'pending',
        requested_at: new Date().toISOString(),
        notes,
      })
      .select()
      .single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json(withdrawal)
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
