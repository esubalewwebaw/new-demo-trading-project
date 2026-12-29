const RESEND_ENDPOINT = 'https://api.resend.com/emails'

type SendResult = { success: true; emailId?: string; logged?: boolean } | { success: false; error: string }

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function renderEmail(code: string, userName: string): string {
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; background: #f9fafb; }
          .card { background: white; border-radius: 8px; padding: 32px; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1); }
          .header { text-align: center; margin-bottom: 24px; }
          .logo { font-size: 28px; font-weight: bold; color: #0f172a; margin-bottom: 8px; }
          .title { font-size: 24px; font-weight: bold; color: #1e293b; margin-bottom: 16px; }
          .code-box { background: #f1f5f9; border: 2px solid #e2e8f0; border-radius: 8px; padding: 24px; text-align: center; margin: 32px 0; }
          .code { font-size: 48px; font-weight: bold; letter-spacing: 8px; color: #0f172a; font-family: 'Courier New', monospace; }
          .expiry { text-align: center; font-size: 12px; color: #94a3b8; margin: 16px 0; }
          .footer { font-size: 12px; color: #64748b; text-align: center; margin-top: 24px; border-top: 1px solid #e2e8f0; padding-top: 16px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="card">
            <div class="header">
              <div class="logo">BitTrading</div>
            </div>
            <div class="title">Two-Factor Authentication</div>
            <p style="color: #475569; margin-bottom: 16px;">Hello ${escapeHtml(userName)},</p>
            <p style="color: #475569; margin-bottom: 24px;">You requested a verification code to secure your account. Use the code below to continue:</p>
            <div class="code-box">
              <div class="code">${escapeHtml(code)}</div>
            </div>
            <div class="expiry">This code will expire in 10 minutes</div>
            <p style="color: #475569; margin: 24px 0;">If you didn't request this code, you can safely ignore this email. Your account remains secure.</p>
            <div class="footer">
              <p>BitTrading Security • This is an automated message, please do not reply</p>
              <p>© 2026 BitTrading. All rights reserved.</p>
            </div>
          </div>
        </div>
      </body>
    </html>
  `
}

/**
 * Sends a 2FA code directly through Resend. Server code should call this
 * instead of fetching /api/email/send-2fa-code, because a server-to-self HTTP
 * request is blocked by Vercel Deployment Protection (401).
 */
export async function sendTwoFactorEmail({
  email,
  code,
  userName = 'User',
}: {
  email: string
  code: string
  userName?: string
}): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY

  if (!apiKey) {
    console.warn('[2fa-email] RESEND_API_KEY not configured - logging code for testing')
    console.log('[2fa-email] 2FA Code for', email + ':', code)
    return { success: true, logged: true }
  }

  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev',
        to: email,
        subject: 'Your 2FA Verification Code - BitTrading',
        html: renderEmail(code, userName),
      }),
    })

    const result = await response.json().catch(() => ({}))
    if (!response.ok) {
      console.error('[2fa-email] Resend API error:', result)
      return { success: false, error: result?.message || `Resend returned ${response.status}` }
    }

    return { success: true, emailId: result?.id }
  } catch (err) {
    console.error('[2fa-email] Email service error:', err)
    return { success: false, error: err instanceof Error ? err.message : 'Failed to send email' }
  }
}
