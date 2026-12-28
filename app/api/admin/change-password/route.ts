import { NextRequest, NextResponse } from 'next/server'
import { verifyAdminSession } from '@/app/api/admin/auth/route'
import { createAdminClient } from '@/lib/supabase/server'

/**
 * POST /api/admin/change-password
 * Allows the authenticated admin to change the admin password stored in the
 * ADMIN_PASSWORD environment variable.
 *
 * Because Vercel env vars cannot be mutated at runtime, we store the new
 * password in a Supabase table `admin_settings` (key/value) so it persists
 * across deployments. The auth route reads from this table first, falling back
 * to the ADMIN_PASSWORD env var if no override row exists.
 *
 * Security:
 *  - Session cookie is verified before any action.
 *  - Current password is re-verified before accepting a new one.
 *  - Minimum 8-character new password enforced.
 */
export async function POST(request: NextRequest) {
  // Verify admin session first
  const isAdmin = await verifyAdminSession(request)
  if (!isAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { currentPassword, newPassword } = await request.json()

    if (!currentPassword || !newPassword) {
      return NextResponse.json({ error: 'Both current and new password are required' }, { status: 400 })
    }

    if (newPassword.length < 8) {
      return NextResponse.json({ error: 'New password must be at least 8 characters' }, { status: 400 })
    }

    if (currentPassword === newPassword) {
      return NextResponse.json({ error: 'New password must be different from the current password' }, { status: 400 })
    }

    // Use the service-role client so it can bypass RLS on admin_settings
    const supabase = await createAdminClient()

    // Load the current effective password (DB override → env var → default)
    const { data: setting } = await supabase
      .from('admin_settings')
      .select('value')
      .eq('key', 'admin_password')
      .single()

    const effectivePassword = setting?.value || process.env.ADMIN_PASSWORD || 'admin1993'

    // Artificial delay to slow any brute-force attempts
    await new Promise(r => setTimeout(r, 600))

    if (currentPassword !== effectivePassword) {
      return NextResponse.json({ error: 'Current password is incorrect' }, { status: 403 })
    }

    // Persist the new password in admin_settings (upsert) via service role
    const { error: upsertErr } = await supabase
      .from('admin_settings')
      .upsert(
        { key: 'admin_password', value: newPassword, updated_at: new Date().toISOString() },
        { onConflict: 'key' }
      )

    if (upsertErr) {
      console.error('[admin-change-password] upsert error:', upsertErr)
      return NextResponse.json({ error: 'Failed to save new password. Please try again.' }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}
