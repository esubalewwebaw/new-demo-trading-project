import { createAdminClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { verifyAdminSession } from '@/app/api/admin/auth/route'

// This endpoint allows updating a user's trading account balance
// It's called by admin functions to persist balance changes to the database
export async function PATCH(request: NextRequest) {
  // Verify admin session before doing anything
  if (!(await verifyAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const supabase = await createAdminClient()
    console.log('[v0] Admin supabase client created')
    
    // Get request body
    const body = await request.json()
    console.log('[v0] Request body:', body)
    
    const { userId, amount, operation } = body

    if (!userId || amount === undefined || !operation) {
      return NextResponse.json(
        { error: 'Missing required fields: userId, amount, operation' },
        { status: 400 }
      )
    }

    // Validate operation
    if (!['add', 'subtract', 'set'].includes(operation)) {
      return NextResponse.json(
        { error: 'Invalid operation. Must be: add, subtract, or set' },
        { status: 400 }
      )
    }

    // Validate amount is not negative
    if (amount < 0) {
      return NextResponse.json(
        { error: 'Amount cannot be negative' },
        { status: 400 }
      )
    }

    console.log('[v0] Updating balance for user:', userId, 'Operation:', operation, 'Amount:', amount)

    // Get the user's live trading account
    console.log('[v0] Fetching trading account for user:', userId)
    
    const { data: accounts, error: fetchError } = await supabase
      .from('trading_accounts')
      .select()
      .eq('user_id', userId)
      .eq('account_type', 'live')

    if (fetchError) {
      console.error('[v0] Fetch error:', fetchError)
      return NextResponse.json({ error: fetchError.message }, { status: 400 })
    }

    console.log('[v0] Found accounts:', accounts?.length)

    let account = accounts?.[0]

    // If no live account exists, we need to create one - BUT ONLY if user is real in auth
    if (!account) {
      console.log('[v0] No live account found. Checking if user exists in auth...')
      
      // Verify user exists in auth before creating account
      const { data: { user: authUser }, error: authError } = await supabase.auth.admin.getUserById(userId)
      
      if (authError || !authUser) {
        console.error('[v0] User not found in auth system:', authError?.message || 'No auth user')
        return NextResponse.json(
          { error: 'This user does not have a valid Supabase auth account. Cannot create trading account without proper authentication.' },
          { status: 404 }
        )
      }

      console.log('[v0] User exists in auth. Now ensuring user exists in public.users...')
      console.log('[v0] Auth user details:', { id: authUser.id, email: authUser.email })
      
      // First, ensure user exists in public.users table
      const { data: publicUser, error: checkUserError } = await supabase
        .from('users')
        .select('id')
        .eq('id', userId)
        .single()
      
      if (!publicUser || checkUserError) {
        console.log('[v0] User not in public.users table, creating entry...')
        
        // Create a public.users entry if it doesn't exist
        const { error: createUserError } = await supabase
          .from('users')
          .insert({
            id: userId,
            username: authUser.email || `user_${userId.slice(0, 8)}`,
            fund_password: 'temp_password', // Placeholder, users should set their own
          })
          .select()
        
        if (createUserError) {
          console.error('[v0] Failed to create public user entry:', createUserError)
          // Continue anyway - this might fail due to unique constraint on username
          // but that's okay if the user already exists
        } else {
          console.log('[v0] Created public.users entry for user')
        }
      }
      
      const initialBalance = operation === 'set' ? amount : operation === 'add' ? amount : 0
      
      console.log('[v0] Attempting to insert trading account with balance:', initialBalance)
      
      // Service role key bypasses RLS automatically
      // If this still fails, it's a table schema or constraint issue, not RLS
      const { data: newAccount, error: createError } = await supabase
        .from('trading_accounts')
        .insert({
          user_id: userId,
          account_type: 'live',
          balance: initialBalance,
          initial_balance: initialBalance,
          equity: initialBalance,
          free_margin: initialBalance,
        })
        .select()
        .single()

      if (createError) {
        console.error('[v0] Insert failed. Error details:')
        console.error('[v0] - Message:', createError.message)
        console.error('[v0] - Code:', createError.code)
        console.error('[v0] - Details:', JSON.stringify(createError))
        
        return NextResponse.json({ 
          error: createError.message,
          hint: 'The user_id must exist in public.users table (which references auth.users)',
          code: createError.code,
        }, { status: 400 })
      }

      console.log('[v0] Created live trading account successfully')
      
      // Create transaction record for the account initialization
      try {
        const transactionType = 'deposit'
        
        console.log('[v0] Creating initial transaction record - type:', transactionType, 'amount:', initialBalance)
        
        const { data: transData, error: transactionError } = await supabase
          .from('transactions')
          .insert({
            user_id: userId,
            account_id: newAccount?.id,
            type: transactionType,
            amount: initialBalance,
            status: 'completed',
            method: 'crypto',
            currency: 'USD',
            description: `${initialBalance} USDT`,
          })
          .select()

        if (transactionError) {
          console.log('[v0] Warning: Could not create transaction record:', transactionError.message)
          console.log('[v0] Transaction error details:', JSON.stringify(transactionError))
        } else {
          console.log('[v0] Initial transaction record created successfully:', transData)
        }
      } catch (e) {
        console.log('[v0] Transaction creation exception:', e)
      }
      
      return NextResponse.json(newAccount)
    }

    // Update the account balance based on operation
    let newBalance = account.balance

    if (operation === 'add') {
      newBalance = account.balance + amount
    } else if (operation === 'subtract') {
      newBalance = Math.max(0, account.balance - amount)
    } else if (operation === 'set') {
      newBalance = Math.max(0, amount) // Prevent negative balance on set operation
    }

    // Ensure balance never goes negative
    newBalance = Math.max(0, newBalance)

    console.log('[v0] New balance will be:', newBalance, '(from operation:', operation, 'with amount:', amount, ')')

    // Update the trading account
    const { data: updatedAccount, error: updateError } = await supabase
      .from('trading_accounts')
      .update({
        balance: newBalance,
        equity: newBalance,
        free_margin: newBalance,
      })
      .eq('id', account.id)
      .eq('user_id', userId)
      .select()
      .single()

    if (updateError) {
      console.error('[v0] Update account error:', updateError)
      return NextResponse.json({ error: updateError.message }, { status: 400 })
    }

    console.log('[v0] Updated balance for user:', userId, 'New balance:', newBalance)

    // Create transaction record for the balance change
    try {
      const transactionType = operation === 'subtract' ? 'withdrawal' : 'deposit'
      const transactionAmount = operation === 'subtract' ? amount : amount
      
      console.log('[v0] Creating transaction record - type:', transactionType, 'amount:', transactionAmount)
      
      const { data: transData, error: transactionError } = await supabase
        .from('transactions')
        .insert({
          user_id: userId,
          account_id: account?.id || updatedAccount?.id,
          type: transactionType,
          amount: transactionAmount,
          status: 'completed',
          method: 'crypto',
          currency: 'USD',
          description: `${transactionAmount} USDT`,
        })
        .select()

      if (transactionError) {
        console.log('[v0] Warning: Could not create transaction record:', transactionError.message)
        console.log('[v0] Transaction error details:', JSON.stringify(transactionError))
      } else {
        console.log('[v0] Transaction record created successfully:', transData)
      }
    } catch (e) {
      console.log('[v0] Transaction creation exception:', e)
    }

    return NextResponse.json(updatedAccount)
  } catch (error) {
    console.error('[v0] Balance update error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
