import { NextRequest, NextResponse } from 'next/server'
import { sendTwoFactorEmail } from '@/lib/send-2fa-email'

/**
 * POST /api/email/send-2fa-code
 * Sends 2FA verification code email using Resend
 */
export async function POST(request: NextRequest) {
  try {
    const { email, code, userName } = await request.json()

    if (!email || !code || typeof email !== 'string' || typeof code !== 'string') {
      return NextResponse.json({ error: 'Missing email or code' }, { status: 400 })
    }

    const result = await sendTwoFactorEmail({
      email,
      code,
      userName: typeof userName === 'string' ? userName : undefined,
    })

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      message: result.logged
        ? 'Code sent (API key not configured - check server logs)'
        : 'Verification code sent to your email',
      emailId: result.emailId,
    })
  } catch (error) {
    console.error('[2fa-email] Email sending error:', error)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}
