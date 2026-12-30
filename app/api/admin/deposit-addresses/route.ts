import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminSession } from '@/app/api/admin/auth/route';
import { createAdminClient } from '@/lib/supabase/server';
import { recordAudit, getRequestIp } from '@/lib/audit-log';
import { alertDepositAddressChange } from '@/lib/security-alerts';

const ADMIN_ACTOR = process.env.ADMIN_EMAIL || 'admin';

// The table stores the on/off flag as `enabled`; the admin page reads `is_active`.
function toClient<T extends { enabled?: boolean | null }>(row: T) {
  return { ...row, is_active: row.enabled !== false };
}

// GET - Fetch all deposit addresses (admin sees all, including inactive)
export async function GET(request: NextRequest) {
  try {
    const isAdmin = await verifyAdminSession(request);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = await createAdminClient();

    const { data, error } = await supabase
      .from('deposit_addresses')
      .select('*')
      .order('sort_order', { ascending: true, nullsFirst: false })
      .order('coin', { ascending: true })
      .order('network', { ascending: true });

    if (error) {
      console.error('[Admin] Error fetching deposit addresses:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json((data || []).map(toClient));
  } catch (error) {
    console.error('[Admin] Error in GET deposit-addresses:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// POST - Add a new deposit address
export async function POST(request: NextRequest) {
  try {
    const isAdmin = await verifyAdminSession(request);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const ip = getRequestIp(request);
    const body = await request.json();
    const { coin, network, address } = body;

    if (!coin || !network || !address) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const supabase = await createAdminClient();

    const { data, error } = await supabase
      .from('deposit_addresses')
      .insert({
        coin: coin.toUpperCase(),
        network,
        address,
        enabled: true,
      })
      .select()
      .single();

    if (error) {
      console.error('[Admin] Error creating deposit address:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await recordAudit({
      action: 'deposit_address_created',
      entity: 'deposit_addresses',
      entityId: data.id,
      actor: ADMIN_ACTOR,
      ipAddress: ip,
      details: { coin: data.coin, network: data.network, address: data.address },
    });
    await alertDepositAddressChange({
      event: 'created',
      coin: data.coin,
      network: data.network,
      actor: ADMIN_ACTOR,
      ip,
      after: data.address,
    });

    return NextResponse.json(toClient(data));
  } catch (error) {
    console.error('[Admin] Error in POST deposit-addresses:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// PATCH - Update an existing deposit address
export async function PATCH(request: NextRequest) {
  try {
    const isAdmin = await verifyAdminSession(request);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const ip = getRequestIp(request);
    const body = await request.json();
    const { id, coin, network, address, is_active } = body;

    if (!id) {
      return NextResponse.json({ error: 'Missing address ID' }, { status: 400 });
    }

    const supabase = await createAdminClient();

    // Capture the current row so we can log the before → after diff.
    const { data: existing } = await supabase
      .from('deposit_addresses')
      .select('*')
      .eq('id', id)
      .single();

    const updateData: Record<string, unknown> = {};
    if (coin !== undefined) updateData.coin = coin.toUpperCase();
    if (network !== undefined) updateData.network = network;
    if (address !== undefined) updateData.address = address;
    if (is_active !== undefined) updateData.enabled = Boolean(is_active);

    const { data, error } = await supabase
      .from('deposit_addresses')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('[Admin] Error updating deposit address:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await recordAudit({
      action: 'deposit_address_updated',
      entity: 'deposit_addresses',
      entityId: id,
      actor: ADMIN_ACTOR,
      ipAddress: ip,
      details: {
        before: existing
          ? { coin: existing.coin, network: existing.network, address: existing.address, is_active: existing.enabled }
          : null,
        after: { coin: data.coin, network: data.network, address: data.address, is_active: data.enabled },
      },
    });

    // Only alert on a real address change, not an is_active toggle.
    if (existing && address !== undefined && existing.address !== data.address) {
      await alertDepositAddressChange({
        event: 'updated',
        coin: data.coin,
        network: data.network,
        actor: ADMIN_ACTOR,
        ip,
        before: existing.address,
        after: data.address,
      });
    }

    return NextResponse.json(toClient(data));
  } catch (error) {
    console.error('[Admin] Error in PATCH deposit-addresses:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// DELETE - Remove a deposit address
export async function DELETE(request: NextRequest) {
  try {
    const isAdmin = await verifyAdminSession(request);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const ip = getRequestIp(request);
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Missing address ID' }, { status: 400 });
    }

    const supabase = await createAdminClient();

    const { data: existing } = await supabase
      .from('deposit_addresses')
      .select('*')
      .eq('id', id)
      .single();

    const { error } = await supabase
      .from('deposit_addresses')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('[Admin] Error deleting deposit address:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await recordAudit({
      action: 'deposit_address_deleted',
      entity: 'deposit_addresses',
      entityId: id,
      actor: ADMIN_ACTOR,
      ipAddress: ip,
      details: existing
        ? { coin: existing.coin, network: existing.network, address: existing.address }
        : {},
    });
    if (existing) {
      await alertDepositAddressChange({
        event: 'deleted',
        coin: existing.coin,
        network: existing.network,
        actor: ADMIN_ACTOR,
        ip,
        before: existing.address,
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[Admin] Error in DELETE deposit-addresses:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
