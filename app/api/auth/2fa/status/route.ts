import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

/**
 * GET /api/auth/2fa/status
 * Get 2FA status for current user
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient()

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    }

    const { data: twoFaData } = await supabase
      .from('two_factor_auth')
      .select('is_enabled')
      .eq('user_id', user.id)
      .single()

    return NextResponse.json({
      is_enabled: twoFaData?.is_enabled || false,
    })
  } catch (error) {
    console.error('[v0] Error fetching 2FA status:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/auth/2fa/disable
 * Disable 2FA for current user
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    }

    const { action } = await request.json()

    if (action === 'disable') {
      console.log('[v0] Disabling 2FA for user:', user.id)

      const { error: updateError } = await supabase
        .from('two_factor_auth')
        .update({
          is_enabled: false,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', user.id)

      if (updateError) {
        console.error('[v0] Error disabling 2FA:', updateError)
        return NextResponse.json({ error: 'Failed to disable 2FA' }, { status: 500 })
      }

      console.log('[v0] 2FA disabled for user:', user.id)

      return NextResponse.json({
        success: true,
        message: '2FA disabled successfully',
      })
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
  } catch (error) {
    console.error('[v0] 2FA disable error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
