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

const UNAVAILABLE_MESSAGE = 'Withdrawals are temporarily unavailable. Please try again later.'

type AttemptReservation =
  | { status: 'reserved'; attemptId: string }
  | { status: 'limited' }
  | { status: 'unavailable' }

// The attempt is reserved atomically before the password is checked, so
// parallel requests can't get extra guesses. Any lookup failure blocks the
// request instead of skipping the limit.
async function reservePasswordAttempt(userId: string): Promise<AttemptReservation> {
  try {
    const admin = await createAdminClient()
    const { data, error } = await admin.rpc('reserve_withdrawal_password_attempt', {
      p_user_id: userId,
      p_max_attempts: MAX_PASSWORD_FAILURES,
      p_window_seconds: PASSWORD_FAILURE_WINDOW_MS / 1000,
    })
    if (error) {
      console.error('[withdrawals] Password-attempt reservation failed:', error.message)
      return { status: 'unavailable' }
    }
    if (typeof data !== 'string' || !data) return { status: 'limited' }
    return { status: 'reserved', attemptId: data }
  } catch (err) {
    console.error('[withdrawals] Password-attempt reservation failed:', err)
    return { status: 'unavailable' }
  }
}

async function releasePasswordAttempt(attemptId: string) {
  try {
    const admin = await createAdminClient()
    const { error } = await admin.from('withdrawal_password_attempts').delete().eq('id', attemptId)
    if (error) console.error('[withdrawals] Could not clear password attempt:', error.message)
  } catch (err) {
    console.error('[withdrawals] Could not clear password attempt:', err)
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

    const reservation = await reservePasswordAttempt(user.id)
    if (reservation.status === 'unavailable') {
      return NextResponse.json({ error: UNAVAILABLE_MESSAGE }, { status: 503 })
    }
    if (reservation.status === 'limited') {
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

    await releasePasswordAttempt(reservation.attemptId)

    // One database transaction locks the live account, subtracts pending
    // requests from the balance, and inserts, so parallel requests can't
    // overcommit. The account and user always come from the server.
    const admin = await createAdminClient()
    const { data: withdrawal, error } = await admin.rpc('request_withdrawal', {
      p_user_id: user.id,
      p_amount: withdrawalAmount,
      p_wallet_address: withdrawalAddress,
      p_coin: withdrawalCoin,
      p_network: withdrawalNetwork,
      p_notes: notes,
    })

    if (error) {
      const message = error.message ?? ''
      if (message.startsWith('ACCOUNT_NOT_FOUND')) {
        return NextResponse.json({ error: 'Trading account not found' }, { status: 404 })
      }
      if (message.startsWith('INSUFFICIENT_BALANCE')) {
        const [, availableRaw, pendingRaw] = message.split(':')
        const shown = Math.max(0, Number(availableRaw) || 0).toFixed(2)
        const pendingTotal = Number(pendingRaw) || 0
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
      if (message.startsWith('INVALID_AMOUNT')) {
        return NextResponse.json({ error: 'Enter a valid amount' }, { status: 400 })
      }
      console.error('[withdrawals] request_withdrawal failed:', message)
      return NextResponse.json({ error: UNAVAILABLE_MESSAGE }, { status: 503 })
    }

    return NextResponse.json(withdrawal)
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
