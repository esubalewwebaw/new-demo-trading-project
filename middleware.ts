import { NextRequest, NextResponse } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'

export async function middleware(request: NextRequest) {
  const host = request.headers.get('host') || ''
  const pathname = request.nextUrl.pathname

  // ── Admin subdomain rewriting ─────────────────────────────────────────────
  if (host.startsWith('admin.')) {
    if (pathname === '/' || pathname === '') {
      return NextResponse.rewrite(new URL('/admin', request.url))
    }
    if (pathname.startsWith('/admin')) {
      return NextResponse.next()
    }
    return NextResponse.rewrite(new URL('/admin' + pathname, request.url))
  }

  // ── Dashboard route protection ────────────────────────────────────────────
  // Refresh the Supabase session cookie on every request so tokens stay fresh.
  // If the user is not authenticated on a /dashboard/* route, redirect to sign-in.
  if (pathname.startsWith('/dashboard')) {
    const { response, user } = await updateSession(request)

    if (!user) {
      // Preserve the intended destination so sign-in can redirect back after login
      const redirectUrl = new URL('/auth/signin', request.url)
      redirectUrl.searchParams.set('next', pathname)
      return NextResponse.redirect(redirectUrl)
    }

    // User is authenticated — return the response (which carries refreshed cookies)
    return response
  }

  // For all other routes (public pages, API, auth pages) proceed normally.
  // The session cookie is refreshed only for /dashboard so we don't slow down
  // every public page request.
  return NextResponse.next()
}

export const config = {
  matcher: [
    // Match all requests except Next.js internals and static assets
    '/((?!_next/static|_next/image|favicon.ico|.*\\.png|.*\\.jpg|.*\\.svg|.*\\.ico).*)',
  ],
}
