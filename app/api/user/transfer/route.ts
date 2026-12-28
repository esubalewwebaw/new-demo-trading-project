import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'

/**
 * POST /api/user/transfer
 * Transfers balance between a user's own live <-> demo accounts.
 * Requires the user's funds password for verification.
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { fromAccountType, toAccountType, amount, fundPassword } = await request.json()

    // Basic validation
    if (!fromAccountType || !toAccountType || !amount || !fundPassword) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    const transferAmount = Number(amount)
    if (isNaN(transferAmount) || transferAmount <= 0) {
      return NextResponse.json({ error: 'Invalid transfer amount' }, { status: 400 })
    }

    if (fromAccountType === toAccountType) {
      return NextResponse.json({ error: 'Cannot transfer to the same account' }, { status: 400 })
    }

    // Use admin client so we can read fund_password (RLS may restrict this)
    const adminClient = await createAdminClient()

    // Verify the funds password against the stored value in public.users
    const { data: userRecord, error: userError } = await adminClient
      .from('users')
      .select('fund_password')
      .eq('id', user.id)
      .single()

    if (userError || !userRecord) {
      return NextResponse.json({ error: 'User profile not found' }, { status: 404 })
    }

    if (!userRecord.fund_password || userRecord.fund_password !== fundPassword) {
      return NextResponse.json({ error: 'Incorrect funds password' }, { status: 403 })
    }

    // Fetch both accounts for this user
    const { data: accounts, error: accountsError } = await adminClient
      .from('trading_accounts')
      .select('id, account_type, balance')
      .eq('user_id', user.id)

    if (accountsError || !accounts || accounts.length < 2) {
      return NextResponse.json({ error: 'Could not load trading accounts' }, { status: 500 })
    }

    const fromAccount = accounts.find((a) => a.account_type === fromAccountType)
    const toAccount = accounts.find((a) => a.account_type === toAccountType)

    if (!fromAccount || !toAccount) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 })
    }

    const fromBalance = Number(fromAccount.balance)
    if (fromBalance < transferAmount) {
      return NextResponse.json({ error: 'Insufficient balance' }, { status: 400 })
    }

    // Deduct from source account
    const { error: deductError } = await adminClient
      .from('trading_accounts')
      .update({
        balance: fromBalance - transferAmount,
        equity: fromBalance - transferAmount,
        free_margin: fromBalance - transferAmount,
        updated_at: new Date().toISOString(),
      })
      .eq('id', fromAccount.id)

    if (deductError) {
      return NextResponse.json({ error: 'Failed to deduct from source account' }, { status: 500 })
    }

    // Credit to destination account
    const toBalance = Number(toAccount.balance)
    const { error: creditError } = await adminClient
      .from('trading_accounts')
      .update({
        balance: toBalance + transferAmount,
        equity: toBalance + transferAmount,
        free_margin: toBalance + transferAmount,
        updated_at: new Date().toISOString(),
      })
      .eq('id', toAccount.id)

    if (creditError) {
      // Attempt to rollback the deduction
      await adminClient
        .from('trading_accounts')
        .update({ balance: fromBalance, equity: fromBalance, free_margin: fromBalance })
        .eq('id', fromAccount.id)

      return NextResponse.json({ error: 'Failed to credit destination account' }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      fromBalance: fromBalance - transferAmount,
      toBalance: toBalance + transferAmount,
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
