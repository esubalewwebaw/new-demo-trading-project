import { createClient } from '@/lib/supabase/client'
import type { User } from '@supabase/supabase-js'

export interface Session {
  user: {
    id: string
    email: string
    username?: string
  }
  isAuthenticated: boolean
  isDemo: boolean
}

// Demo session for unauthenticated users
export const DEMO_SESSION: Session = {
  user: {
    id: 'demo-user-' + Math.random().toString(36).substr(2, 9),
    email: 'demo@bittrading.com',
    username: 'Demo User',
  },
  isAuthenticated: false,
  isDemo: true,
}

export async function getCurrentSession(): Promise<Session | null> {
  try {
    const supabase = createClient()
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser()

    if (error || !user) {
      return null
    }

    return {
      user: {
        id: user.id,
        email: user.email || '',
        username: user.user_metadata?.username || user.email?.split('@')[0],
      },
      isAuthenticated: true,
      isDemo: false,
    }
  } catch (error) {
    console.error('[v0] Error getting session:', error)
    return null
  }
}

export async function getOrCreateSession(): Promise<Session> {
  const session = await getCurrentSession()
  
  // If authenticated, return real session
  if (session) {
    return session
  }

  // Check for existing demo session in localStorage
  const storedDemoSession = localStorage.getItem('demo_session_id')
  if (storedDemoSession) {
    return {
      ...DEMO_SESSION,
      user: {
        ...DEMO_SESSION.user,
        id: storedDemoSession,
      },
    }
  }

  // Create new demo session
  const demoId = 'demo-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9)
  localStorage.setItem('demo_session_id', demoId)

  return {
    ...DEMO_SESSION,
    user: {
      ...DEMO_SESSION.user,
      id: demoId,
    },
  }
}

export async function isAuthenticated(): Promise<boolean> {
  const session = await getCurrentSession()
  return !!session
}

export async function isDemo(): Promise<boolean> {
  const session = await getCurrentSession()
  return !session
}

export async function getUserId(): Promise<string> {
  const session = await getOrCreateSession()
  return session.user.id
}

export async function getUserEmail(): Promise<string> {
  const session = await getOrCreateSession()
  return session.user.email
}

export async function logout(): Promise<void> {
  try {
    const supabase = createClient()
    await supabase.auth.signOut()
    localStorage.removeItem('demo_session_id')
  } catch (error) {
    console.error('[v0] Error logging out:', error)
    throw error
  }
}

export async function getDemoSession(): Promise<Session> {
  const demoId = localStorage.getItem('demo_session_id') || 'demo-' + Date.now()
  localStorage.setItem('demo_session_id', demoId)

  return {
    ...DEMO_SESSION,
    user: {
      ...DEMO_SESSION.user,
      id: demoId,
    },
  }
}
