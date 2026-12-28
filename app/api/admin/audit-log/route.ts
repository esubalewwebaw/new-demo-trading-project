import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminSession } from '@/app/api/admin/auth/route';
import { createAdminClient } from '@/lib/supabase/server';

// GET - Fetch recent admin audit-log entries (admin only)
export async function GET(request: NextRequest) {
  try {
    const isAdmin = await verifyAdminSession(request);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action');
    const limit = Math.min(Number(searchParams.get('limit')) || 100, 500);

    const supabase = await createAdminClient();
    let query = supabase
      .from('admin_audit_log')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (action) query = query.eq('action', action);

    const { data, error } = await query;

    if (error) {
      console.error('[Admin] Error fetching audit log:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(data || []);
  } catch (error) {
    console.error('[Admin] Error in GET audit-log:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
