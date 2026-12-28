import { createBrowserClient } from '@supabase/ssr'

export function createClient() {
  const client = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  )

  // Listen for auth changes to sync across tabs
  client.auth.onAuthStateChange((event, session) => {
    console.log('[v0] Auth state changed:', event, session?.user?.email)
  })

  return client
}
