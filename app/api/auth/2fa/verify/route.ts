import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'

/**
 * POST /api/auth/2fa/verify
 * Verifies the 2FA code and enables 2FA for the user
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const adminClient = await createAdminClient()

    // Get authenticated user
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user) {
      console.error('[v0] User not authenticated:', userError?.message)
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    }

    const { code } = await request.json()

    // Ensure code is a string with exactly 6 digits
    const codeStr = String(code).trim()

    if (!codeStr || codeStr.length !== 6 || !/^\d{6}$/.test(codeStr)) {
      return NextResponse.json({ error: 'Invalid code format' }, { status: 400 })
    }

    console.log('[v0] Verifying 2FA code for user:', user.id)
    console.log('[v0] Received code (string):', codeStr, 'type:', typeof codeStr)

    // Use admin client to read codes (bypasses RLS)
    const { data: codeData, error: selectError } = await adminClient
      .from('two_factor_codes')
      .select('*')
      .eq('user_id', user.id)
      .eq('code', codeStr)
      .eq('used', false)
      .gt('expires_at', new Date().toISOString())
      .single()

    console.log('[v0] Code query result:', { codeData, selectError })
    console.log('[v0] Current time:', new Date().toISOString())
    if (codeData) {
      console.log('[v0] Code expiry:', codeData.expires_at)
      console.log('[v0] Code used status:', codeData.used)
    }

    if (selectError || !codeData) {
      console.error('[v0] Invalid or expired code - selectError:', selectError?.message)
      console.error('[v0] Code data found:', !!codeData)
      return NextResponse.json({ error: 'Invalid or expired code' }, { status: 400 })
    }

    // Mark code as used using admin client
    console.log('[v0] Marking code as used, code ID:', codeData.id)
    const { error: updateCodeError } = await adminClient
      .from('two_factor_codes')
      .update({
        used: true,
        used_at: new Date().toISOString(),
      })
      .eq('id', codeData.id)

    if (updateCodeError) {
      console.error('[v0] Error marking code as used:', updateCodeError)
      return NextResponse.json({ error: 'Verification failed' }, { status: 500 })
    }
    
    console.log('[v0] Code marked as used successfully')

    // Check if 2FA record exists using admin client
    const { data: twoFaData } = await adminClient
      .from('two_factor_auth')
      .select('*')
      .eq('user_id', user.id)
      .single()

    if (twoFaData) {
      // Update existing record
      const { error: updateError } = await adminClient
        .from('two_factor_auth')
        .update({
          is_enabled: true,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', user.id)

      if (updateError) {
        console.error('[v0] Error updating 2FA:', updateError)
        return NextResponse.json({ error: 'Failed to enable 2FA' }, { status: 500 })
      }
    } else {
      // Create new 2FA record
      const { error: insertError } = await adminClient.from('two_factor_auth').insert({
        user_id: user.id,
        is_enabled: true,
      })

      if (insertError) {
        console.error('[v0] Error creating 2FA record:', insertError)
        return NextResponse.json({ error: 'Failed to enable 2FA' }, { status: 500 })
      }
    }

    console.log('[v0] 2FA enabled for user:', user.id)

    return NextResponse.json({
      success: true,
      message: '2FA enabled successfully',
    })
  } catch (error) {
    console.error('[v0] 2FA verify error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
