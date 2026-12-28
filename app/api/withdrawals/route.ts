import { createClient } from '@/lib/supabase/server'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'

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

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const {
      account_id,
      amount,
      wallet_address,
      address,
      coin,
      network,
      networkId,
      description,
      fundPassword,
    } = body

    // Require login password on every withdrawal request
    if (!fundPassword) {
      return NextResponse.json({ error: 'Login password is required' }, { status: 400 })
    }

    // Get the user's email directly from the authenticated auth user object —
    // this is always reliable and does not depend on the public users table.
    const userEmail = user.email
    if (!userEmail) {
      return NextResponse.json({ error: 'Unable to verify user identity' }, { status: 400 })
    }

    // Use a fresh anon client to verify credentials without affecting the session
    const verifyClient = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    )
    const { error: signInError } = await verifyClient.auth.signInWithPassword({
      email: userEmail,
      password: fundPassword,
    })

    if (signInError) {
      return NextResponse.json({ error: 'Incorrect password' }, { status: 403 })
    }

    // Get user's live trading account if account_id not provided
    let accountId = account_id
    if (!accountId) {
      const { data: accounts } = await supabase
        .from('trading_accounts')
        .select('id')
        .eq('user_id', user.id)
        .eq('account_type', 'live')
        .single()

      accountId = accounts?.id
    }

    if (!accountId) {
      return NextResponse.json({ error: 'Trading account not found' }, { status: 404 })
    }

    const withdrawalAddress = wallet_address || address
    const withdrawalAmount = amount

    if (!withdrawalAddress || !withdrawalAmount) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    if (Number(withdrawalAmount) < 1) {
      return NextResponse.json({ error: 'Minimum withdrawal amount is $1 USD' }, { status: 400 })
    }

    const { data: withdrawal, error } = await supabase
      .from('withdrawals')
      .insert({
        user_id: user.id,
        account_id: accountId,
        amount: withdrawalAmount,
        wallet_address: withdrawalAddress,
        coin: coin || 'USDT',
        network: network || networkId || 'unknown',
        status: 'pending',
        requested_at: new Date().toISOString(),
        notes: description || `Withdrawal via ${network || networkId}`,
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
