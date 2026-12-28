import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies()
    
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll()
          },
          setAll(cookiesToSet) {
            try {
              cookiesToSet.forEach(({ name, value, options }) => {
                cookieStore.set(name, value, options)
              })
            } catch (err) {
              console.error('[v0] Cookie set error:', err)
            }
          },
        },
      },
    )

    console.log('[v0] API logout: Signing out from Supabase...')

    // Sign out from Supabase - this clears the session
    const { error } = await supabase.auth.signOut()

    if (error) {
      console.error('[v0] Logout error:', error.message)
    }

    console.log('[v0] API logout: Logout complete')

    // Create response that clears auth cookies and redirects
    const response = NextResponse.json({ success: true }, { status: 200 })
    
    // Clear Supabase auth cookies
    response.cookies.delete('sb-access-token')
    response.cookies.delete('sb-refresh-token')

    return response
  } catch (error) {
    console.error('[v0] Logout API error:', error)
    // Return success anyway to allow client-side cleanup
    const response = NextResponse.json(
      { success: true },
      { status: 200 }
    )
    response.cookies.delete('sb-access-token')
    response.cookies.delete('sb-refresh-token')
    return response
  }
}
