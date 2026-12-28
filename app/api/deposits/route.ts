import { createClient, createAdminClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

const BUCKET = 'deposit-proofs'
const MAX_FILE_SIZE = 5 * 1024 * 1024 // 5MB
const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']

export async function GET() {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data, error } = await supabase
      .from('deposits')
      .select()
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json(data || [])
  } catch (error) {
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

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const formData = await request.formData()
    const amountRaw = formData.get('amount')
    const coin = (formData.get('coin') as string | null)?.trim() || null
    const network = (formData.get('network') as string | null)?.trim() || null
    const txHash = (formData.get('tx_hash') as string | null)?.trim() || null
    const file = formData.get('proof') as File | null

    const amount = Number(amountRaw)
    if (!amount || isNaN(amount) || amount <= 0) {
      return NextResponse.json({ error: 'A valid deposit amount is required' }, { status: 400 })
    }

    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'A proof of payment image is required' }, { status: 400 })
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: 'Invalid file type. Only JPG, PNG and WEBP images are allowed.' },
        { status: 400 }
      )
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'File too large. Maximum size is 5MB.' }, { status: 400 })
    }

    // Resolve the user's live trading account (create one if it doesn't exist yet)
    let accountId: string | null = null
    const { data: liveAccounts } = await supabase
      .from('trading_accounts')
      .select('id')
      .eq('user_id', user.id)
      .eq('account_type', 'live')

    if (liveAccounts && liveAccounts.length > 0) {
      accountId = liveAccounts[0].id
    } else {
      const { data: createdAccount } = await supabase
        .from('trading_accounts')
        .insert({
          user_id: user.id,
          account_type: 'live',
          balance: 0,
          initial_balance: 0,
          equity: 0,
          free_margin: 0,
        })
        .select('id')
        .single()
      accountId = createdAccount?.id ?? null
    }

    if (!accountId) {
      return NextResponse.json({ error: 'Could not resolve a trading account' }, { status: 400 })
    }

    // Upload the proof image to the private bucket using the service-role client
    const adminSupabase = await createAdminClient()
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
    const filePath = `${user.id}/${Date.now()}.${ext}`
    const arrayBuffer = await file.arrayBuffer()

    const { error: uploadError } = await adminSupabase.storage
      .from(BUCKET)
      .upload(filePath, arrayBuffer, {
        contentType: file.type,
        upsert: false,
      })

    if (uploadError) {
      return NextResponse.json({ error: `Upload failed: ${uploadError.message}` }, { status: 400 })
    }

    // Insert the pending deposit row
    const { data, error } = await supabase
      .from('deposits')
      .insert({
        user_id: user.id,
        account_id: accountId,
        amount,
        coin,
        network,
        tx_hash: txHash,
        proof_url: filePath,
        status: 'pending',
      })
      .select()
      .single()

    if (error) {
      // Roll back the storage upload if the DB insert fails
      await adminSupabase.storage.from(BUCKET).remove([filePath])
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    // Mirror the deposit into the transactions ledger so it shows up on the
    // user's Transactions page. It stays 'pending' until the admin approves it,
    // at which point the admin route flips this row to 'completed'. We link the
    // two records via deposit_id stored in the description.
    const { error: txError } = await supabase.from('transactions').insert({
      user_id: user.id,
      account_id: accountId,
      type: 'deposit',
      amount,
      status: 'pending',
      method: coin ? `${coin}${network ? ` (${network})` : ''}` : 'Crypto deposit',
      currency: coin || null,
      network: network || null,
      description: `deposit_id:${data.id}`,
    })
    if (txError) {
      console.log('[v0] Could not create deposit transaction row:', txError.message)
    }

    return NextResponse.json(data)
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Server error' },
      { status: 500 }
    )
  }
}
