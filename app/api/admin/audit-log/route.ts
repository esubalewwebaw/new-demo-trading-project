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

    const rows = (data || []).map((row) => {
      const details = (row.details ?? {}) as Record<string, unknown>;
      const { entity, entity_id, ...rest } = details;
      return {
        id: row.id,
        action: row.action,
        entity: typeof entity === 'string' ? entity : null,
        entity_id: typeof entity_id === 'string' ? entity_id : null,
        actor: row.actor_email ?? null,
        ip_address: row.ip ?? null,
        details: rest,
        created_at: row.created_at,
      };
    });

    return NextResponse.json(rows);
  } catch (error) {
    console.error('[Admin] Error in GET audit-log:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
