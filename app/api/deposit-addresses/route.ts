import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';

// GET - Fetch active deposit addresses for the user deposit page
export async function GET() {
  try {
    // Use admin client to bypass RLS and reliably read active addresses
    const supabase = await createAdminClient();

    const { data, error } = await supabase
      .from('deposit_addresses')
      .select('id, coin, network, address')
      .eq('enabled', true)
      .order('sort_order', { ascending: true, nullsFirst: false })
      .order('coin', { ascending: true })
      .order('network', { ascending: true });

    if (error) {
      console.error('[API] Error fetching deposit addresses:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(data || []);
  } catch (error) {
    console.error('[API] Error in GET deposit-addresses:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
