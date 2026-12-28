import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  try {
    console.log('[v0] Demo account GET called')
    
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Get demo trading account
    const { data: accounts, error: fetchError } = await supabase
      .from('trading_accounts')
      .select()
      .eq('user_id', user.id)
      .eq('account_type', 'demo')

    if (fetchError) {
      console.error('[v0] Fetch account error:', fetchError)
      return NextResponse.json({ error: fetchError.message }, { status: 400 })
    }

    console.log('[v0] Found demo accounts:', accounts?.length)

    // If no demo account exists, create one with $10,000 initial balance
    if (!accounts || accounts.length === 0) {
      console.log('[v0] Creating new demo account with $10,000')
      const { data: newAccount, error: createError } = await supabase
        .from('trading_accounts')
        .insert({
          user_id: user.id,
          account_type: 'demo',
          balance: 10000,
          initial_balance: 10000,
          equity: 10000,
          free_margin: 10000,
        })
        .select()

      if (createError) {
        console.error('[v0] Create account error:', createError)
        return NextResponse.json({ error: createError.message }, { status: 400 })
      }

      console.log('[v0] Created demo trading account')
      return NextResponse.json(newAccount[0] || newAccount)
    }

    return NextResponse.json(accounts[0] || accounts)
  } catch (error) {
    console.error('[v0] Demo account error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { balance } = body

    if (balance === undefined || balance < 0) {
      return NextResponse.json(
        { error: 'Invalid balance value' },
        { status: 400 }
      )
    }

    // Get demo account
    const { data: accounts, error: fetchError } = await supabase
      .from('trading_accounts')
      .select()
      .eq('user_id', user.id)
      .eq('account_type', 'demo')

    if (fetchError) {
      console.error('[v0] Fetch account error:', fetchError)
      return NextResponse.json({ error: fetchError.message }, { status: 400 })
    }

    if (!accounts || accounts.length === 0) {
      return NextResponse.json(
        { error: 'Demo account not found' },
        { status: 404 }
      )
    }

    const account = accounts[0]

    // Update demo account balance
    const { data: updated, error: updateError } = await supabase
      .from('trading_accounts')
      .update({
        balance,
        equity: balance,
        free_margin: balance,
      })
      .eq('id', account.id)
      .eq('user_id', user.id)
      .select()

    if (updateError) {
      console.error('[v0] Update account error:', updateError)
      return NextResponse.json({ error: updateError.message }, { status: 400 })
    }

    return NextResponse.json(updated[0] || updated)
  } catch (error) {
    console.error('[v0] Demo account update error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { operation } = body

    // Reset demo account to initial $10,000
    if (operation === 'reset') {
      const { data: accounts, error: fetchError } = await supabase
        .from('trading_accounts')
        .select()
        .eq('user_id', user.id)
        .eq('account_type', 'demo')

      if (fetchError) {
        console.error('[v0] Fetch account error:', fetchError)
        return NextResponse.json({ error: fetchError.message }, { status: 400 })
      }

      if (!accounts || accounts.length === 0) {
        return NextResponse.json(
          { error: 'Demo account not found' },
          { status: 404 }
        )
      }

      const account = accounts[0]

      const { data: updated, error: updateError } = await supabase
        .from('trading_accounts')
        .update({
          balance: account.initial_balance,
          equity: account.initial_balance,
          free_margin: account.initial_balance,
        })
        .eq('id', account.id)
        .eq('user_id', user.id)
        .select()

      if (updateError) {
        console.error('[v0] Update account error:', updateError)
        return NextResponse.json({ error: updateError.message }, { status: 400 })
      }

      return NextResponse.json(updated[0] || updated)
    }

    return NextResponse.json({ error: 'Invalid operation' }, { status: 400 })
  } catch (error) {
    console.error('[v0] Demo account operation error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
