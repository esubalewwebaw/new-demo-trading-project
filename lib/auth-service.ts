import { createClient } from '@/lib/supabase/client'

interface SignUpData {
  email: string
  password: string
  username: string
  fundPassword: string
}

interface SignInData {
  email: string
  password: string
}

export async function signUpWithSupabase(data: SignUpData) {
  try {
    const supabase = createClient()

    // Sign up with Supabase Auth
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email: data.email,
      password: data.password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/signin`,
        data: {
          username: data.username,
        },
      },
    })

    if (authError) throw authError

    // Create user profile in database
    if (authData.user) {
      const { error: profileError } = await supabase.from('users').insert({
        id: authData.user.id,
        username: data.username,
        fund_password: data.fundPassword, // In production, hash this
      })

      if (profileError) throw profileError

      // Create demo trading account for new user
      const { error: accountError } = await supabase
        .from('trading_accounts')
        .insert({
          user_id: authData.user.id,
          account_type: 'demo',
          balance: 10000, // Starting balance
          initial_balance: 10000,
        })

      if (accountError) throw accountError
    }

    return { success: true, user: authData.user }
  } catch (error) {
    console.error('[v0] Signup error:', error)
    throw error
  }
}

export async function signInWithSupabase(data: SignInData) {
  try {
    const supabase = createClient()

    console.log('[v0] Attempting signin with:', data.email);

    // Simply attempt to sign in - don't try to clear existing sessions
    const { data: authData, error } = await supabase.auth.signInWithPassword({
      email: data.email,
      password: data.password,
    })

    if (error) {
      console.error('[v0] Signin error:', error.message, error.status)
      return { success: false, error: error.message || 'Invalid email or password' }
    }

    console.log('[v0] Signin successful for:', authData.user?.email);

    // Verify the user exists in our users table, if not create them
    if (authData.user) {
      try {
        // Check if user profile exists
        const { data: userProfile, error: fetchError } = await supabase
          .from('users')
          .select('id')
          .eq('id', authData.user.id)
          .single()

        // If user doesn't exist, create their profile
        if (fetchError && fetchError.code === 'PGRST116') {
          console.log('[v0] Creating user profile for:', authData.user.email)
          const username = authData.user.email?.split('@')[0] || 'user'
          await supabase.from('users').insert({
            id: authData.user.id,
            username: username,
            fund_password: 'default', // User should update this
          })
        }
      } catch (dbError) {
        console.error('[v0] Database sync error:', dbError)
        // Continue anyway - the user is authenticated
      }

      // Store session info in localStorage as backup
      localStorage.setItem('bittrading_auth', JSON.stringify({
        isAuthenticated: true,
        email: authData.user.email,
        userId: authData.user.id,
        isSupabase: true,
      }))
    }

    return { success: true, user: authData.user, error: null }
  } catch (error: any) {
    console.error('[v0] Signin exception:', error)
    return { success: false, error: error.message || 'Failed to sign in' }
  }
}

export async function signOutWithSupabase() {
  try {
    const supabase = createClient()
    const { error } = await supabase.auth.signOut()

    if (error) throw error

    return { success: true }
  } catch (error) {
    console.error('[v0] Sign out error:', error)
    throw error
  }
}

export async function getCurrentUser() {
  try {
    const supabase = createClient()
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser()

    if (error) throw error

    return user
  } catch (error) {
    console.error('[v0] Get current user error:', error)
    return null
  }
}

export async function resetPassword(email: string) {
  try {
    const supabase = createClient()

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/reset-password`,
    })

    if (error) throw error

    return { success: true }
  } catch (error) {
    console.error('[v0] Reset password error:', error)
    throw error
  }
}
