import { NextRequest, NextResponse } from 'next/server'
import { verifyAdminSession } from '@/app/api/admin/auth/route'
import { saveAdminPassword, verifyAdminPassword } from '@/lib/admin-password'

/**
 * POST /api/admin/change-password
 * Lets the authenticated admin change the admin password. Vercel env vars
 * cannot be changed at runtime, so the new password is stored as a salted
 * scrypt hash in `admin_settings.password_hash`, which takes precedence over
 * the ADMIN_PASSWORD environment variable.
 */
export async function POST(request: NextRequest) {
  const isAdmin = await verifyAdminSession(request)
  if (!isAdmin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { currentPassword, newPassword } = await request.json()

    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || !currentPassword || !newPassword) {
      return NextResponse.json({ error: 'Both current and new password are required' }, { status: 400 })
    }

    if (newPassword.length < 8 || newPassword.length > 200) {
      return NextResponse.json({ error: 'New password must be 8 to 200 characters' }, { status: 400 })
    }

    if (currentPassword === newPassword) {
      return NextResponse.json({ error: 'New password must be different from the current password' }, { status: 400 })
    }

    // Artificial delay to slow any brute-force attempts
    await new Promise(r => setTimeout(r, 600))

    if (!(await verifyAdminPassword(currentPassword))) {
      return NextResponse.json({ error: 'Current password is incorrect' }, { status: 403 })
    }

    const { error } = await saveAdminPassword(newPassword)
    if (error) {
      console.error('[admin-change-password] save error:', error)
      return NextResponse.json({ error: 'Failed to save new password. Please try again.' }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}
