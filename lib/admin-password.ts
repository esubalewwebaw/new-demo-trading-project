import { randomBytes, scrypt, timingSafeEqual } from 'crypto'
import { promisify } from 'util'
import { createAdminClient } from '@/lib/supabase/server'

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>

const KEY_LENGTH = 64
const HASH_PREFIX = 'scrypt'
const DEFAULT_ROW_ID = 'admin'

export async function hashAdminPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const derived = await scryptAsync(password, salt, KEY_LENGTH)
  return `${HASH_PREFIX}$${salt.toString('hex')}$${derived.toString('hex')}`
}

function isScryptHash(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.startsWith(`${HASH_PREFIX}$`)
}

async function verifyScryptHash(password: string, stored: string): Promise<boolean> {
  const [, saltHex, hashHex] = stored.split('$')
  if (!saltHex || !hashHex) return false
  const expected = Buffer.from(hashHex, 'hex')
  const derived = await scryptAsync(password, Buffer.from(saltHex, 'hex'), expected.length)
  return derived.length === expected.length && timingSafeEqual(derived, expected)
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) {
    timingSafeEqual(bufA, bufA)
    return false
  }
  return timingSafeEqual(bufA, bufB)
}

type AdminSettingsRow = { id: string; password_hash: string | null }

async function loadSettingsRow(): Promise<AdminSettingsRow | null> {
  const supabase = await createAdminClient()
  const { data, error } = await supabase
    .from('admin_settings')
    .select('id, password_hash')
    .order('updated_at', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle()
  if (error) {
    console.error('[admin-password] Failed to read admin_settings:', error.message)
    return null
  }
  return data
}

/**
 * Whether an admin password is configured at all: a hash saved from the admin
 * panel, or the ADMIN_PASSWORD environment variable.
 */
export async function isAdminPasswordConfigured(): Promise<boolean> {
  const row = await loadSettingsRow()
  return isScryptHash(row?.password_hash) || Boolean(process.env.ADMIN_PASSWORD)
}

/**
 * A password saved from the admin panel (scrypt hash in admin_settings) takes
 * precedence. Hashes in any other format were written by the previous platform
 * with an unknown algorithm, so they are ignored and ADMIN_PASSWORD is used.
 */
export async function verifyAdminPassword(password: string): Promise<boolean> {
  const row = await loadSettingsRow()
  if (isScryptHash(row?.password_hash)) {
    return verifyScryptHash(password, row.password_hash)
  }
  const envPassword = process.env.ADMIN_PASSWORD
  if (!envPassword) return false
  return safeEqual(password, envPassword)
}

export async function saveAdminPassword(password: string): Promise<{ error: string | null }> {
  const supabase = await createAdminClient()
  const passwordHash = await hashAdminPassword(password)
  const row = await loadSettingsRow()
  const updatedAt = new Date().toISOString()

  const { error } = row
    ? await supabase
        .from('admin_settings')
        .update({ password_hash: passwordHash, updated_at: updatedAt })
        .eq('id', row.id)
    : await supabase.from('admin_settings').insert({
        id: DEFAULT_ROW_ID,
        password_hash: passwordHash,
        admin_email: process.env.ADMIN_EMAIL ?? null,
        updated_at: updatedAt,
      })

  return { error: error?.message ?? null }
}
