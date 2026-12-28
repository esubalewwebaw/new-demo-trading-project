import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

/**
 * POST /api/auth/2fa/enable
 * Initiates 2FA setup by sending a verification code to the user's email via Resend
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()

    // Get authenticated user
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user) {
      console.error('[v0] User not authenticated:', userError?.message)
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    }

    const { email } = await request.json()

    if (!email) {
      return NextResponse.json({ error: 'Email is required' }, { status: 400 })
    }

    // Validate email matches user's email
    if (email !== user.email) {
      return NextResponse.json({ error: 'Email does not match your account' }, { status: 400 })
    }

    console.log('[v0] Initiating 2FA for user:', user.id, 'email:', email)

    // Generate 6-digit verification code
    const code = Math.floor(100000 + Math.random() * 900000).toString()
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString() // 10 minutes

    // Store the code in database
    const { error: insertError } = await supabase.from('two_factor_codes').insert({
      user_id: user.id,
      code,
      expires_at: expiresAt,
      used: false,
    })

    if (insertError) {
      console.error('[v0] Error storing verification code:', insertError)
      return NextResponse.json({ error: 'Failed to generate code' }, { status: 500 })
    }

    // Send email with verification code via Resend
    try {
      const resendApiKey = process.env.RESEND_API_KEY
      
      console.log('[v0] RESEND_API_KEY exists:', !!resendApiKey)
      console.log('[v0] RESEND_API_KEY starts with re_:', resendApiKey?.startsWith('re_'))
      
      if (!resendApiKey) {
        console.error('[v0] RESEND_API_KEY not configured')
        throw new Error('Email service not configured - RESEND_API_KEY missing')
      }

      console.log('[v0] Sending email via Resend API to:', email)
      
      const resendFromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev'
      
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${resendApiKey}`,
        },
        body: JSON.stringify({
          from: resendFromEmail,
          to: email,
          subject: '2FA Verification Code - BitTrading',
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
              <h2 style="color: #333;">Two-Factor Authentication</h2>
              <p>Hello,</p>
              <p>Your verification code is:</p>
              <h1 style="color: #007bff; letter-spacing: 5px; font-size: 32px; text-align: center; margin: 20px 0;">
                ${code}
              </h1>
              <p style="color: #666;">
                This code will expire in <strong>10 minutes</strong>. Please do not share this code with anyone.
              </p>
              <hr style="border: none; border-top: 1px solid #ddd; margin: 20px 0;">
              <p style="color: #999; font-size: 12px;">
                If you didn't request this code, please ignore this email.
              </p>
            </div>
          `,
        }),
      })

      console.log('[v0] Resend API response status:', response.status)

      if (!response.ok) {
        const error = await response.json()
        console.error('[v0] Resend API error details:', error)
        throw new Error(`Email service error: ${error.message || 'Failed to send email'}`)
      }

      const sendResult = await response.json()
      console.log('[v0] Email sent successfully. Message ID:', sendResult.id)
    } catch (emailError) {
      console.error('[v0] Failed to send email via Resend:', emailError)
      
      // Log the full error object
      if (emailError instanceof Error) {
        console.error('[v0] Error message:', emailError.message)
        console.error('[v0] Error stack:', emailError.stack)
      }
      
      // Delete the stored code if email fails
      await supabase
        .from('two_factor_codes')
        .delete()
        .eq('code', code)
        .eq('user_id', user.id)
      
      // Return detailed error to help with debugging
      const errorMessage = emailError instanceof Error ? emailError.message : String(emailError)
      return NextResponse.json(
        { error: `Email service error: ${errorMessage}` },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Verification code sent to your email',
      expiresAt,
    })
  } catch (error) {
    console.error('[v0] 2FA enable error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
