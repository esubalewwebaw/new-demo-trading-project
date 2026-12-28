import { createClient } from '@/lib/supabase/client'
import { getCurrentSession } from '@/lib/session'

// Flag to enable/disable Supabase database usage - ENABLED to use real database
const USE_DATABASE = true

// Helper function to get localStorage fallback data
function getLocalStorageData(key: string, defaultValue: any = null) {
  if (typeof window === 'undefined') return defaultValue
  const data = localStorage.getItem(key)
  return data ? JSON.parse(data) : defaultValue
}

// Helper function to set localStorage fallback data
function setLocalStorageData(key: string, value: any) {
  if (typeof window === 'undefined') return
  localStorage.setItem(key, JSON.stringify(value))
}

export async function createOrGetUser(username: string, fund_password: string) {
  const session = await getCurrentSession()

  // If authenticated and database enabled, use API
  if (USE_DATABASE && session?.isAuthenticated) {
    try {
      const response = await fetch('/api/user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, fund_password }),
      })
      if (!response.ok) throw new Error('Failed to create user')
      return await response.json()
    } catch (error) {
      console.error('[v0] Error creating user via API, falling back to localStorage:', error)
    }
  }

  // Fallback to localStorage
  const user = {
    id: 'demo-' + Math.random().toString(36).substr(2, 9),
    username,
    fund_password,
    created_at: new Date().toISOString(),
  }
  setLocalStorageData('bittrading_auth', { ...user, username, fund_password })
  return user
}

export async function getUser() {
  const session = await getCurrentSession()

  // If authenticated and database enabled, use API
  if (USE_DATABASE && session?.isAuthenticated) {
    try {
      const response = await fetch('/api/user')
      if (!response.ok) throw new Error('Failed to get user')
      return await response.json()
    } catch (error) {
      console.error('[v0] Error getting user via API, falling back to localStorage:', error)
    }
  }

  // Fallback to localStorage
  const user = getLocalStorageData('bittrading_auth')
  return user || { username: 'Demo User', id: session?.user.id }
}

export async function getTradingAccounts() {
  const session = await getCurrentSession()

  // If authenticated and database enabled, use API
  if (USE_DATABASE && session?.isAuthenticated) {
    try {
      const response = await fetch('/api/trading-accounts')
      if (!response.ok) throw new Error('Failed to get trading accounts')
      return await response.json()
    } catch (error) {
      console.error('[v0] Error getting accounts via API, falling back to localStorage:', error)
    }
  }

  // Fallback to localStorage
  const accounts = getLocalStorageData('accounts_db', [])
  return accounts || []
}

export async function createTradingAccount(account_type: string, balance: number) {
  const session = await getCurrentSession()

  // If authenticated and database enabled, use API
  if (USE_DATABASE && session?.isAuthenticated) {
    try {
      const response = await fetch('/api/trading-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account_type, balance }),
      })
      if (!response.ok) throw new Error('Failed to create trading account')
      return await response.json()
    } catch (error) {
      console.error('[v0] Error creating account via API, falling back to localStorage:', error)
    }
  }

  // Fallback to localStorage
  const account = {
    id: 'acc-' + Math.random().toString(36).substr(2, 9),
    account_type,
    balance,
    initial_balance: balance,
    equity: balance,
    margin_used: 0,
    free_margin: balance,
    profit_loss: 0,
    created_at: new Date().toISOString(),
  }
  const accounts = getLocalStorageData('accounts_db', [])
  accounts.push(account)
  setLocalStorageData('accounts_db', accounts)
  return account
}

export async function getTrades(accountId: string) {
  const session = await getCurrentSession()

  // If authenticated and database enabled, use the correct API endpoint
  if (USE_DATABASE && session?.isAuthenticated) {
    try {
      // Correct endpoint: /api/user/trades (scoped to the authenticated user)
      const response = await fetch(`/api/user/trades?account_id=${accountId}`)
      if (!response.ok) throw new Error('Failed to get trades')
      return await response.json()
    } catch (error) {
      console.error('[v0] Error getting trades via API, falling back to localStorage:', error)
    }
  }

  // Fallback to localStorage (preserves data for unauthenticated / demo users)
  const trades = getLocalStorageData('trades', [])
  return trades.filter((t: any) => t.account_id === accountId) || []
}

export async function createTrade(
  accountId: string,
  symbol: string,
  type: string,
  entry_price: number,
  quantity: number
) {
  const session = await getCurrentSession()

  // If authenticated and database enabled, use the correct API endpoint
  if (USE_DATABASE && session?.isAuthenticated) {
    try {
      // Correct endpoint: POST /api/user/trades
      const response = await fetch('/api/user/trades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          account_id: accountId,
          symbol,
          type,
          entry_price,
          quantity,
          entry_time: new Date().toISOString(),
        }),
      })
      if (!response.ok) throw new Error('Failed to create trade')
      return await response.json()
    } catch (error) {
      console.error('[v0] Error creating trade via API, falling back to localStorage:', error)
    }
  }

  // Fallback to localStorage
  const trade = {
    id: 'trade-' + Math.random().toString(36).substr(2, 9),
    account_id: accountId,
    symbol,
    type,
    entry_price,
    quantity,
    entry_time: new Date().toISOString(),
    status: 'open',
    profit_loss: 0,
    created_at: new Date().toISOString(),
  }
  const trades = getLocalStorageData('trades', [])
  trades.push(trade)
  setLocalStorageData('trades', trades)
  return trade
}

export async function closeTrade(tradeId: string) {
  const session = await getCurrentSession()

  // If authenticated and database enabled, use the correct API endpoint
  if (USE_DATABASE && session?.isAuthenticated) {
    try {
      // Correct endpoint: PUT /api/user/trades/:id with status: 'closed'
      const response = await fetch(`/api/user/trades/${tradeId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'closed' }),
      })
      if (!response.ok) throw new Error('Failed to close trade')
      return await response.json()
    } catch (error) {
      console.error('[v0] Error closing trade via API, falling back to localStorage:', error)
    }
  }

  // Fallback to localStorage
  const trades = getLocalStorageData('trades', [])
  const trade = trades.find((t: any) => t.id === tradeId)
  if (trade) {
    trade.status = 'closed'
    trade.exit_time = new Date().toISOString()
    setLocalStorageData('trades', trades)
  }
  return trade
}

export async function getChatThreads() {
  const session = await getCurrentSession()

  // If authenticated and database enabled, use API
  if (USE_DATABASE && session?.isAuthenticated) {
    try {
      const response = await fetch('/api/chat-threads')
      if (!response.ok) throw new Error('Failed to get chat threads')
      return await response.json()
    } catch (error) {
      console.error('[v0] Error getting threads via API, falling back to localStorage:', error)
    }
  }

  // Fallback to localStorage
  const threads = getLocalStorageData('chat_threads', [])
  return threads || []
}

export async function createChatThread(title: string) {
  const session = await getCurrentSession()

  // If authenticated and database enabled, use API
  if (USE_DATABASE && session?.isAuthenticated) {
    try {
      const response = await fetch('/api/chat-threads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      })
      if (!response.ok) throw new Error('Failed to create chat thread')
      return await response.json()
    } catch (error) {
      console.error('[v0] Error creating thread via API, falling back to localStorage:', error)
    }
  }

  // Fallback to localStorage
  const thread = {
    id: 'thread-' + Math.random().toString(36).substr(2, 9),
    title,
    status: 'open',
    created_at: new Date().toISOString(),
  }
  const threads = getLocalStorageData('chat_threads', [])
  threads.push(thread)
  setLocalStorageData('chat_threads', threads)
  return thread
}

export async function getChatMessages(threadId: string) {
  const session = await getCurrentSession()

  // If authenticated and database enabled, use API
  if (USE_DATABASE && session?.isAuthenticated) {
    try {
      const response = await fetch(`/api/chat-messages/${threadId}`)
      if (!response.ok) throw new Error('Failed to get chat messages')
      return await response.json()
    } catch (error) {
      console.error('[v0] Error getting messages via API, falling back to localStorage:', error)
    }
  }

  // Fallback to localStorage
  const messages = getLocalStorageData('chat_messages', [])
  return messages.filter((m: any) => m.thread_id === threadId) || []
}

export async function sendChatMessage(threadId: string, message: string) {
  const session = await getCurrentSession()

  // If authenticated and database enabled, use API
  if (USE_DATABASE && session?.isAuthenticated) {
    try {
      const response = await fetch(`/api/chat-messages/${threadId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      })
      if (!response.ok) throw new Error('Failed to send chat message')
      return await response.json()
    } catch (error) {
      console.error('[v0] Error sending message via API, falling back to localStorage:', error)
    }
  }

  // Fallback to localStorage
  const msg = {
    id: 'msg-' + Math.random().toString(36).substr(2, 9),
    thread_id: threadId,
    message,
    created_at: new Date().toISOString(),
  }
  const messages = getLocalStorageData('chat_messages', [])
  messages.push(msg)
  setLocalStorageData('chat_messages', messages)
  return msg
}

export async function getWithdrawals() {
  const session = await getCurrentSession()

  // If authenticated and database enabled, use API
  if (USE_DATABASE && session?.isAuthenticated) {
    try {
      const response = await fetch('/api/withdrawals')
      if (!response.ok) throw new Error('Failed to get withdrawals')
      return await response.json()
    } catch (error) {
      console.error('[v0] Error getting withdrawals via API, falling back to localStorage:', error)
    }
  }

  // Fallback to localStorage
  const withdrawals = getLocalStorageData('withdrawals', [])
  return withdrawals || []
}

export async function createWithdrawal(account_id: string, amount: number, wallet_address: string) {
  const session = await getCurrentSession()

  // If authenticated and database enabled, use API
  if (USE_DATABASE && session?.isAuthenticated) {
    try {
      const response = await fetch('/api/withdrawals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account_id, amount, wallet_address }),
      })
      if (!response.ok) throw new Error('Failed to create withdrawal')
      return await response.json()
    } catch (error) {
      console.error('[v0] Error creating withdrawal via API, falling back to localStorage:', error)
    }
  }

  // Fallback to localStorage
  const withdrawal = {
    id: 'wd-' + Math.random().toString(36).substr(2, 9),
    account_id,
    amount,
    wallet_address,
    status: 'pending',
    requested_at: new Date().toISOString(),
  }
  const withdrawals = getLocalStorageData('withdrawals', [])
  withdrawals.push(withdrawal)
  setLocalStorageData('withdrawals', withdrawals)
  return withdrawal
}

export async function getDeposits() {
  const session = await getCurrentSession()

  // If authenticated and database enabled, use API
  if (USE_DATABASE && session?.isAuthenticated) {
    try {
      const response = await fetch('/api/deposits')
      if (!response.ok) throw new Error('Failed to get deposits')
      return await response.json()
    } catch (error) {
      console.error('[v0] Error getting deposits via API, falling back to localStorage:', error)
    }
  }

  // Fallback to localStorage
  const deposits = getLocalStorageData('deposits', [])
  return deposits || []
}

export async function createDeposit(account_id: string, amount: number, proof_url?: string) {
  const session = await getCurrentSession()

  // If authenticated and database enabled, use API
  if (USE_DATABASE && session?.isAuthenticated) {
    try {
      const response = await fetch('/api/deposits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account_id, amount, proof_url }),
      })
      if (!response.ok) throw new Error('Failed to create deposit')
      return await response.json()
    } catch (error) {
      console.error('[v0] Error creating deposit via API, falling back to localStorage:', error)
    }
  }

  // Fallback to localStorage
  const deposit = {
    id: 'dep-' + Math.random().toString(36).substr(2, 9),
    account_id,
    amount,
    proof_url,
    status: 'pending',
    requested_at: new Date().toISOString(),
  }
  const deposits = getLocalStorageData('deposits', [])
  deposits.push(deposit)
  setLocalStorageData('deposits', deposits)
  return deposit
}
