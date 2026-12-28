import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    console.log('[v0] GET /api/user/transactions called for user:', user?.id)

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const type = request.nextUrl.searchParams.get('type') || 'all'

    console.log('[v0] Fetching transactions for user:', user.id, 'type:', type)

    let query = supabase
      .from('transactions')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    if (type !== 'all') {
      query = query.eq('type', type)
    }

    const { data: transactions, error } = await query

    console.log('[v0] Transactions query result:', { count: transactions?.length, error: error?.message })

    if (error) {
      console.error('[v0] Query error details:', error)
      throw error
    }

    return NextResponse.json(transactions || [])
  } catch (error) {
    console.error('[v0] Transactions fetch error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    console.log('[v0] POST /api/user/transactions called for user:', user?.id)

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { type, amount, status, description, method } = body

    console.log('[v0] Creating transaction:', { type, amount, status, description, method })

    const { data, error } = await supabase
      .from('transactions')
      .insert([
        {
          user_id: user.id,
          type,
          amount,
          status,
          description,
          method,
        },
      ])
      .select()

    if (error) {
      console.error('[v0] Insert error:', error)
      throw error
    }

    console.log('[v0] Transaction created successfully:', data?.[0]?.id)

    return NextResponse.json(data?.[0] || {})
  } catch (error) {
    console.error('[v0] Transaction creation error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
