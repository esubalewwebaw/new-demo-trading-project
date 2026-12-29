import { NextRequest, NextResponse } from 'next/server'
import { SignJWT, jwtVerify } from 'jose'
import { timingSafeEqual, randomInt, randomUUID, createHash } from 'crypto'
import { recordAudit, getRequestIp } from '@/lib/audit-log'
import { alertAdminLogin } from '@/lib/security-alerts'
import { isAdminPasswordConfigured, verifyAdminPassword } from '@/lib/admin-password'

// Admin credentials MUST come from the environment — there are no fallbacks.
// A hardcoded JWT secret would let anyone forge a valid admin session, and a
// hardcoded password is a public backdoor. If any of these are missing the
// admin auth endpoint refuses to operate (fail closed).
const ADMIN_EMAIL = process.env.ADMIN_EMAIL
const ADMIN_JWT_SECRET = process.env.ADMIN_JWT_SECRET

const CODE_TTL_MS = 10 * 60 * 1000 // 10 minutes

function assertConfigured(): { email: string; secret: string } {
  if (!ADMIN_EMAIL || !ADMIN_JWT_SECRET) {
    throw new Error(
      'Admin auth is not configured: set ADMIN_EMAIL, ADMIN_PASSWORD and ADMIN_JWT_SECRET.',
    )
  }
  return { email: ADMIN_EMAIL, secret: ADMIN_JWT_SECRET }
}

/** Constant-time string comparison that never short-circuits on length. */
function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) {
    timingSafeEqual(bufA, bufA)
    return false
  }
  return timingSafeEqual(bufA, bufB)
}

function hashCode(code: string): string {
  // Bind the hash to the JWT secret so a leaked admin_settings row can't be
  // reversed without the server secret.
  return createHash('sha256').update(`${ADMIN_JWT_SECRET}:${code}`).digest('hex')
}

async function storeCode(adminEmail: string, codeHash: string, expiresAt: number): Promise<void> {
  const { createAdminClient } = await import('@/lib/supabase/server')
  const supabase = await createAdminClient()
  await clearCode(adminEmail)
  const { error } = await supabase.from('admin_login_codes').insert({
    id: randomUUID(),
    email: adminEmail,
    code_hash: codeHash,
    expires_at: new Date(expiresAt).toISOString(),
    consumed: false,
    created_at: new Date().toISOString(),
  })
  if (error) throw new Error(`Failed to store admin login code: ${error.message}`)
}

async function readCode(
  adminEmail: string,
): Promise<{ codeHash: string; expiresAt: number } | null> {
  const { createAdminClient } = await import('@/lib/supabase/server')
  const supabase = await createAdminClient()
  const { data, error } = await supabase
    .from('admin_login_codes')
    .select('code_hash, expires_at')
    .eq('email', adminEmail)
    .eq('consumed', false)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error || !data?.code_hash || !data.expires_at) return null
  return { codeHash: data.code_hash, expiresAt: new Date(data.expires_at).getTime() }
}

async function clearCode(adminEmail: string): Promise<void> {
  const { createAdminClient } = await import('@/lib/supabase/server')
  const supabase = await createAdminClient()
  await supabase
    .from('admin_login_codes')
    .update({ consumed: true })
    .eq('email', adminEmail)
    .eq('consumed', false)
}

const COOKIE_NAME = 'admin_session'
const COOKIE_MAX_AGE = 60 * 60 * 8 // 8 hours

function getSecretKey() {
  const { secret } = assertConfigured()
  return new TextEncoder().encode(secret)
}

/**
 * Verifies the admin session cookie and returns true if valid.
 * Call this at the top of every admin API route handler.
 */
export async function verifyAdminSession(request: NextRequest): Promise<boolean> {
  try {
    const cookie = request.cookies.get(COOKIE_NAME)
    if (!cookie?.value) return false

    await jwtVerify(cookie.value, getSecretKey(), {
      audience: 'admin-panel',
      issuer: 'bittrading',
    })
    return true
  } catch {
    return false
  }
}

async function issueSessionResponse(adminEmail: string): Promise<NextResponse> {
  const token = await new SignJWT({ role: 'admin', email: adminEmail })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setIssuer('bittrading')
    .setAudience('admin-panel')
    .setExpirationTime('8h')
    .sign(getSecretKey())

  const response = NextResponse.json({ success: true })
  response.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: COOKIE_MAX_AGE,
    path: '/',
  })
  return response
}

/**
 * POST /api/admin/auth  — Step 1 of login.
 * Validates credentials, then emails a 6-digit code. Does NOT issue a session.
 */
export async function POST(request: NextRequest) {
  try {
    const { email: adminEmail } = assertConfigured()
    const ip = getRequestIp(request)

    const { email, password } = await request.json()
    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password required' }, { status: 400 })
    }

    if (typeof email !== 'string' || typeof password !== 'string') {
      return NextResponse.json({ error: 'Email and password required' }, { status: 400 })
    }

    if (!(await isAdminPasswordConfigured())) {
      return NextResponse.json({ error: 'Admin auth is not configured' }, { status: 503 })
    }

    const emailMatch = safeEqual(email.trim().toLowerCase(), adminEmail.trim().toLowerCase())
    const passwordMatch = await verifyAdminPassword(password)

    if (!emailMatch || !passwordMatch) {
      await new Promise(r => setTimeout(r, 800))
      await recordAudit({
        action: 'admin_login_failed',
        entity: 'admin_session',
        actor: email,
        ipAddress: ip,
        details: { reason: 'bad_credentials' },
      })
      await alertAdminLogin({ email, ip, success: false })
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 })
    }

    // Credentials OK — generate and email a one-time code.
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
    const expiresAt = Date.now() + CODE_TTL_MS
    await storeCode(adminEmail, hashCode(code), expiresAt)

    // Send via the existing email route so we reuse its Resend template.
    // We MUST inspect the result: if Resend rejects the send (unverified
    // domain, recipient not allowed in test mode, etc.) we surface it instead
    // of falsely telling the user a code was sent.
    const origin = new URL(request.url).origin
    let emailSent = false
    let emailError: string | null = null
    try {
      const sendRes = await fetch(`${origin}/api/email/send-2fa-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: adminEmail, code, userName: 'Administrator' }),
      })
      const sendJson = await sendRes.json().catch(() => ({}))
      emailSent = sendRes.ok && sendJson?.success === true
      if (!emailSent) {
        emailError = sendJson?.error || `Email service returned ${sendRes.status}`
        console.error('[admin-auth] 2FA email not delivered:', emailError)
      }
    } catch (err) {
      emailError = err instanceof Error ? err.message : 'Email request failed'
      console.error('[admin-auth] Failed to send 2FA email:', err)
    }

    await recordAudit({
      action: 'admin_login_challenge',
      entity: 'admin_session',
      actor: adminEmail,
      ipAddress: ip,
      details: { emailSent, emailError },
    })

    if (!emailSent) {
      // Do not pretend the code was sent. Clear it so the user starts clean.
      await clearCode(adminEmail)
      return NextResponse.json(
        {
          error:
            'Could not send the verification email. Check the Resend sender domain and admin email address.',
          detail: emailError,
        },
        { status: 502 },
      )
    }

    return NextResponse.json({ challenge: true, message: 'Verification code sent to admin email' })
  } catch (error) {
    console.error('[admin-auth] Login error:', error)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}

/**
 * PUT /api/admin/auth  — Step 2 of login.
 * Verifies the emailed 6-digit code and issues the session cookie.
 */
export async function PUT(request: NextRequest) {
  try {
    const { email: adminEmail } = assertConfigured()
    const ip = getRequestIp(request)

    const { code } = await request.json()
    if (!code || typeof code !== 'string') {
      return NextResponse.json({ error: 'Verification code required' }, { status: 400 })
    }

    const stored = await readCode(adminEmail)
    if (!stored) {
      return NextResponse.json({ error: 'No pending login. Start again.' }, { status: 400 })
    }
    if (Date.now() > stored.expiresAt) {
      await clearCode(adminEmail)
      return NextResponse.json({ error: 'Code expired. Start again.' }, { status: 400 })
    }

    if (!safeEqual(hashCode(code), stored.codeHash)) {
      await new Promise(r => setTimeout(r, 500))
      await recordAudit({
        action: 'admin_login_failed',
        entity: 'admin_session',
        actor: adminEmail,
        ipAddress: ip,
        details: { reason: 'bad_2fa_code' },
      })
      return NextResponse.json({ error: 'Invalid verification code' }, { status: 401 })
    }

    // Success — consume the code and issue the session.
    await clearCode(adminEmail)
    await recordAudit({
      action: 'admin_login_success',
      entity: 'admin_session',
      actor: adminEmail,
      ipAddress: ip,
    })
    await alertAdminLogin({ email: adminEmail, ip, success: true })

    return await issueSessionResponse(adminEmail)
  } catch (error) {
    console.error('[admin-auth] Verify error:', error)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}

export async function GET(request: NextRequest) {
  const valid = await verifyAdminSession(request)
  if (!valid) {
    return NextResponse.json({ authenticated: false }, { status: 401 })
  }
  return NextResponse.json({ authenticated: true })
}

export async function DELETE() {
  const response = NextResponse.json({ success: true })
  response.cookies.set(COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 0,
    path: '/',
  })
  return response
}
