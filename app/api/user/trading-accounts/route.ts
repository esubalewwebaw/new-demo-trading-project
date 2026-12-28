import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const type = request.nextUrl.searchParams.get('type')

    // If no type param, return ALL accounts for this user (used by transfer page, etc.)
    if (!type) {
      const { data: accounts, error } = await supabase
        .from('trading_accounts')
        .select()
        .eq('user_id', user.id)

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 })
      }

      return NextResponse.json(accounts || [])
    }

    // Single account type requested
    const { data: accounts, error: fetchError } = await supabase
      .from('trading_accounts')
      .select()
      .eq('user_id', user.id)
      .eq('account_type', type)

    if (fetchError) {
      // Gracefully return a default shape on RLS or other errors
      return NextResponse.json({
        user_id: user.id,
        account_type: type,
        balance: type === 'demo' ? 10000 : 0,
        initial_balance: type === 'demo' ? 10000 : 0,
        equity: type === 'demo' ? 10000 : 0,
        free_margin: type === 'demo' ? 10000 : 0,
      })
    }

    if (accounts && accounts.length > 0) {
      return NextResponse.json(accounts[0])
    }

    // No account found — create one
    const { data: newAccount, error: createError } = await supabase
      .from('trading_accounts')
      .insert({
        user_id: user.id,
        account_type: type,
        balance: type === 'demo' ? 10000 : 0,
        initial_balance: type === 'demo' ? 10000 : 0,
        equity: type === 'demo' ? 10000 : 0,
        free_margin: type === 'demo' ? 10000 : 0,
      })
      .select()

    if (createError) {
      return NextResponse.json({
        user_id: user.id,
        account_type: type,
        balance: type === 'demo' ? 10000 : 0,
        initial_balance: type === 'demo' ? 10000 : 0,
        equity: type === 'demo' ? 10000 : 0,
        free_margin: type === 'demo' ? 10000 : 0,
      })
    }

    return NextResponse.json(newAccount?.[0] || newAccount)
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
    const { balance, accountType } = body

    if (balance === undefined || balance < 0) {
      return NextResponse.json({ error: 'Invalid balance value' }, { status: 400 })
    }

    const type = accountType || 'live'

    // Fetch current account to preserve initial_balance
    const { data: accounts, error: fetchError } = await supabase
      .from('trading_accounts')
      .select()
      .eq('user_id', user.id)
      .eq('account_type', type)

    if (fetchError) {
      return NextResponse.json({ error: fetchError.message }, { status: 400 })
    }

    if (!accounts || accounts.length === 0) {
      // Create account if it doesn't exist yet
      const { data: newAccount, error: createError } = await supabase
        .from('trading_accounts')
        .insert({
          user_id: user.id,
          account_type: type,
          balance,
          // initial_balance is set once at creation — use balance as the starting point
          initial_balance: type === 'demo' ? 10000 : balance,
          equity: balance,
          free_margin: balance,
        })
        .select()

      if (createError) {
        return NextResponse.json({ error: createError.message }, { status: 400 })
      }

      return NextResponse.json(newAccount?.[0] || newAccount)
    }

    const account = accounts[0]

    // Update only balance/equity/free_margin — NEVER touch initial_balance here.
    // initial_balance is the reference point for calculating total return and
    // must only be set once when the account is first created or funded.
    const { data: updated, error: updateError } = await supabase
      .from('trading_accounts')
      .update({
        balance,
        equity: balance,
        free_margin: balance,
        updated_at: new Date().toISOString(),
      })
      .eq('id', account.id)
      .eq('user_id', user.id)
      .select()

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 400 })
    }

    return NextResponse.json(updated?.[0] || updated)
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
