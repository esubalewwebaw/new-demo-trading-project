import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { verifyAdminSession } from '@/app/api/admin/auth/route'

export async function POST(request: NextRequest) {
  if (!(await verifyAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await request.json()
    const { userId, mode } = body

    console.log('[v0] POST trade-control: userId=', userId, 'mode=', mode)

    if (!userId || !['auto', 'win', 'lose', 'manual'].includes(mode?.toLowerCase())) {
      console.warn('[v0] Invalid trade control request: userId=', userId, 'mode=', mode)
      return NextResponse.json({ error: 'Invalid request: userId and valid mode (auto/win/lose/manual) required' }, { status: 400 })
    }

    const normalizedMode = mode.toLowerCase().trim() as 'auto' | 'win' | 'lose' | 'manual'
    console.log('[v0] Admin setting trade mode for user:', userId, 'to mode:', normalizedMode)

    // Store in Supabase database for persistence
    const supabase = await createAdminClient()
    
    const { error } = await supabase
      .from('user_trade_control')
      .upsert(
        {
          user_id: userId,
          trade_mode: normalizedMode,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      )

    if (error) {
      console.error('[v0] Error saving trade control to database:', error)
      return NextResponse.json({ error: 'Failed to save trade control', details: error.message }, { status: 400 })
    }

    console.log('[v0] Trade mode successfully saved to database for user:', userId, 'mode:', normalizedMode)
    
    return NextResponse.json({ success: true, stored: 'database', mode: normalizedMode })
  } catch (error) {
    console.error('[v0] Error in trade control POST:', error)
    return NextResponse.json({ success: false, error: 'Server error' }, { status: 500 })
  }
}

export async function GET(request: NextRequest) {
  if (!(await verifyAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const userId = request.nextUrl.searchParams.get('userId')

    console.log('[v0] GET trade-control for userId:', userId)

    if (!userId) {
      console.warn('[v0] No userId provided in GET request')
      return NextResponse.json({ error: 'userId required', mode: 'auto' }, { status: 400 })
    }

    // Retrieve from Supabase database
    const supabase = await createAdminClient()
    
    const { data, error } = await supabase
      .from('user_trade_control')
      .select('trade_mode')
      .eq('user_id', userId)
      .single()

    if (error && error.code !== 'PGRST116') {
      console.error('[v0] Error retrieving trade control:', error)
    }

    const mode = data?.trade_mode || 'auto'
    console.log('[v0] Retrieved trade mode for user', userId, ':', mode)
    
    return NextResponse.json({ mode, found: mode !== 'auto' })
  } catch (error) {
    console.error('[v0] Error in GET trade control:', error)
    return NextResponse.json({ mode: 'auto', error: 'Server error' }, { status: 500 })
  }
}
