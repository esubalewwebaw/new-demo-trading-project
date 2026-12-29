import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'

/**
 * POST /api/auth/register
 * Handles user registration
 */
export async function POST(request: NextRequest) {
  try {
    const { email, password, firstName, lastName, phone } = await request.json()

    if (!email || !password || !firstName || !lastName || !phone) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      )
    }

    const supabase = await createClient()

    // Create user in Supabase Auth
    const fullName = `${firstName} ${lastName}`
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          phone,
        },
      },
    })

    const alreadyRegisteredMessage =
      'This email is already registered. Please sign in instead, or use "Forgot password" if you don\'t remember your password.'

    if (authError) {
      if (authError.code === 'user_already_exists' || /already registered/i.test(authError.message)) {
        return NextResponse.json({ error: alreadyRegisteredMessage }, { status: 409 })
      }
      console.error('[v0] Auth signup error:', authError.message)
      return NextResponse.json({ error: authError.message }, { status: 400 })
    }

    if (!authData.user) {
      return NextResponse.json({ error: 'User creation failed' }, { status: 500 })
    }

    // With email confirmation on, Supabase returns a placeholder user with no identities
    // instead of an error when the email already exists.
    if (authData.user.identities?.length === 0) {
      return NextResponse.json({ error: alreadyRegisteredMessage }, { status: 409 })
    }

    const userId = authData.user.id
    const adminClient = await createAdminClient()

    // Generate username from email
    const username = email.split('@')[0] + '_' + Math.random().toString(36).substring(7)
    
    // Generate funding password
    const fundPassword = Math.random().toString(36).substring(2, 10).toUpperCase()

    console.log('[v0] Creating user in public.users:', { userId, username, email })

    // Create user in public.users table (without email column)
    const { error: dbError } = await adminClient
      .from('users')
      .insert({
        id: userId,
        username,
        fund_password: fundPassword,
      })

    if (dbError) {
      console.error('[v0] Error creating user in public.users:', dbError.message, dbError.code)
      return NextResponse.json(
        { error: 'Failed to create user profile: ' + dbError.message },
        { status: 500 }
      )
    }

    console.log('[v0] User created successfully in public.users')

    // Create trading accounts (demo and live)
    const { error: accountError } = await adminClient
      .from('trading_accounts')
      .insert([
        {
          user_id: userId,
          account_type: 'demo',
          balance: 10000,
          initial_balance: 10000,
          equity: 10000,
          margin_used: 0,
          free_margin: 10000,
          profit_loss: 0,
        },
        {
          user_id: userId,
          account_type: 'live',
          balance: 0,
          initial_balance: 0,
          equity: 0,
          margin_used: 0,
          free_margin: 0,
          profit_loss: 0,
        },
      ])

    if (accountError) {
      console.error('[v0] Error creating trading accounts:', accountError.message)
      // Don't fail - user was created, accounts can be created later
    } else {
      console.log('[v0] Trading accounts created successfully')
    }

    return NextResponse.json({
      success: true,
      user: {
        id: userId,
        email: authData.user.email,
      },
    })
  } catch (error) {
    console.error('[v0] Register error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
