/**
 * Security alert emails via Resend. Used to notify the platform owner when a
 * sensitive admin event happens (deposit-address change, admin login, etc.).
 * Never throws — an alert failure must not break the underlying action.
 */

const RESEND_ENDPOINT = 'https://api.resend.com/emails'

function alertRecipient(): string | null {
  // Alerts go to the admin owner. Prefer a dedicated var, fall back to the
  // admin login email.
  return process.env.SECURITY_ALERT_EMAIL || process.env.ADMIN_EMAIL || null
}

async function sendEmail(subject: string, html: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY
  const to = alertRecipient()

  if (!apiKey || !to) {
    console.warn('[security-alert] Skipped — RESEND_API_KEY or recipient missing')
    return
  }

  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev',
        to,
        subject,
        html,
      }),
    })
    if (!res.ok) {
      console.error('[security-alert] Resend responded', res.status, await res.text())
    }
  } catch (err) {
    console.error('[security-alert] Failed to send:', err)
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// Values can come from user input (e.g. a wallet address), so they are escaped.
function row(label: string, value: string): string {
  return `<tr>
    <td style="padding:8px 12px;color:#64748b;font-size:13px;border-bottom:1px solid #e2e8f0;">${escapeHtml(label)}</td>
    <td style="padding:8px 12px;color:#0f172a;font-size:13px;border-bottom:1px solid #e2e8f0;font-family:monospace;">${escapeHtml(value)}</td>
  </tr>`
}

function shell(title: string, accent: string, rows: string): string {
  return `<!DOCTYPE html><html><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f1f5f9;padding:24px;">
    <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
      <div style="background:${accent};padding:20px 24px;">
        <div style="color:#fff;font-size:18px;font-weight:700;">${title}</div>
      </div>
      <div style="padding:24px;">
        <p style="color:#475569;font-size:14px;margin:0 0 16px;">A sensitive event occurred on your platform. If this was not you, treat it as a compromise and rotate your credentials immediately.</p>
        <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;">${rows}</table>
        <p style="color:#94a3b8;font-size:12px;margin:20px 0 0;">FortuneX Security &bull; automated alert</p>
      </div>
    </div>
  </body></html>`
}

export interface DepositAddressAlert {
  event: 'created' | 'updated' | 'deleted'
  coin: string
  network: string
  actor?: string | null
  ip?: string | null
  before?: string | null
  after?: string | null
}

export async function alertDepositAddressChange(a: DepositAddressAlert): Promise<void> {
  const when = new Date().toISOString()
  let rows =
    row('Event', `Deposit address ${a.event}`) +
    row('Coin / Network', `${a.coin} / ${a.network}`) +
    row('Admin', a.actor || 'unknown') +
    row('IP', a.ip || 'unknown') +
    row('Time (UTC)', when)
  if (a.before) rows += row('Old address', a.before)
  if (a.after) rows += row('New address', a.after)

  await sendEmail(
    `[FortuneX Security] Deposit address ${a.event}: ${a.coin}/${a.network}`,
    shell('Deposit Address Changed', '#dc2626', rows),
  )
}

export interface WithdrawalDecisionAlert {
  decision: 'approved' | 'rejected'
  amount: number
  coin?: string | null
  network?: string | null
  walletAddress?: string | null
  userId?: string | null
  actor?: string | null
  ip?: string | null
}

export async function alertWithdrawalDecision(a: WithdrawalDecisionAlert): Promise<void> {
  const coin = a.coin || 'USDT'
  const rows =
    row('Event', `Withdrawal ${a.decision}`) +
    row('Amount', `${a.amount.toFixed(2)} ${coin}`) +
    row('Network', a.network || 'unknown') +
    row('Wallet address', a.walletAddress || 'unknown') +
    row('User ID', a.userId || 'unknown') +
    row('Admin', a.actor || 'unknown') +
    row('IP', a.ip || 'unknown') +
    row('Time (UTC)', new Date().toISOString())

  await sendEmail(
    `[FortuneX Security] Withdrawal ${a.decision}: ${a.amount.toFixed(2)} ${coin}`,
    shell(
      a.decision === 'approved' ? 'Withdrawal Approved' : 'Withdrawal Rejected',
      a.decision === 'approved' ? '#dc2626' : '#0f172a',
      rows,
    ),
  )
}

export interface AdminLoginAlert {
  email: string
  ip?: string | null
  success: boolean
}

export async function alertAdminLogin(a: AdminLoginAlert): Promise<void> {
  const rows =
    row('Event', a.success ? 'Admin signed in' : 'Failed admin login') +
    row('Email', a.email) +
    row('IP', a.ip || 'unknown') +
    row('Time (UTC)', new Date().toISOString())

  await sendEmail(
    `[FortuneX Security] ${a.success ? 'Admin login' : 'Failed admin login attempt'}`,
    shell(a.success ? 'Admin Login' : 'Failed Admin Login', a.success ? '#0f172a' : '#dc2626', rows),
  )
}
