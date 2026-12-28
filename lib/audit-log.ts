import { createAdminClient } from '@/lib/supabase/server'
import type { NextRequest } from 'next/server'

export interface AuditEntry {
  action: string
  entity?: string
  entityId?: string | null
  actor?: string | null
  ipAddress?: string | null
  details?: Record<string, unknown>
}

/**
 * Best-effort extraction of the caller IP from proxy headers.
 * Vercel sets x-forwarded-for; we take the first hop.
 */
export function getRequestIp(request: NextRequest): string | null {
  const fwd = request.headers.get('x-forwarded-for')
  if (fwd) return fwd.split(',')[0]!.trim()
  return request.headers.get('x-real-ip')
}

/**
 * Writes an append-only audit record. The table is service-role only, so this
 * must run in a server route. Never throws — a logging failure must not block
 * or leak into the primary request.
 */
export async function recordAudit(entry: AuditEntry): Promise<void> {
  try {
    const supabase = await createAdminClient()
    await supabase.from('admin_audit_log').insert({
      action: entry.action,
      entity: entry.entity ?? null,
      entity_id: entry.entityId ?? null,
      actor: entry.actor ?? null,
      ip_address: entry.ipAddress ?? null,
      details: entry.details ?? {},
    })
  } catch (err) {
    console.error('[audit] Failed to record audit entry:', err)
  }
}
