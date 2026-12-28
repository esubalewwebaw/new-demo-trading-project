import { createClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Fetch user profile from auth metadata
    return NextResponse.json({
      id: user.id,
      email: user.email,
      full_name: user.user_metadata?.full_name || '',
      phone: user.user_metadata?.phone || '',
      avatar_url: user.user_metadata?.avatar_url || '',
    })
  } catch (error) {
    console.error('[v0] Profile fetch error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { full_name, phone } = body

    // Update user metadata
    const { data: updatedUser, error: updateError } = await supabase.auth.updateUser({
      data: {
        full_name,
        phone,
      },
    })

    if (updateError) {
      console.error('[v0] Update user error:', updateError)
      return NextResponse.json({ error: updateError.message }, { status: 400 })
    }

    // Also sync profile data to the users table for admin queries
    const syncData: any = {}
    if (phone) syncData.phone_number = phone
    if (full_name) syncData.full_name = full_name
    
    // If this is first time (user just signed up), set password_set_at
    if (!user.user_metadata?.password_set_at) {
      syncData.password_set_at = new Date().toISOString()
    }

    if (Object.keys(syncData).length > 0) {
      const { error: syncError } = await supabase
        .from('users')
        .update(syncData)
        .eq('id', user.id)

      if (syncError) {
        console.error('[v0] Error syncing profile to users table:', syncError)
        // Continue - this is not critical, metadata is already updated
      }
    }

    return NextResponse.json({
      id: updatedUser.user?.id,
      email: updatedUser.user?.email,
      full_name,
      phone,
    })
  } catch (error) {
    console.error('[v0] Profile update error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
