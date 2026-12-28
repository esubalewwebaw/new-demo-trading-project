'use client';

import React from "react"
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  TrendingUp,
  BarChart3,
  Newspaper,
  Wallet,
  Menu,
  X,
  Bell,
  Settings,
  LogOut,
  ChevronDown,
  HelpCircle,
  CreditCard,
  History,
  Monitor,
  MessageCircle,
  Check,
  AlertCircle,
  Info,
} from 'lucide-react';
import LiveChat from '@/components/LiveChat';
import { findUserByEmail, ensureDemoUserInRegistry } from '@/lib/admin-store';
import { getCurrentSession } from '@/lib/session';

interface SystemMessage {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  timestamp: Date;
  read: boolean;
}

interface AdminMessage {
  id: string;
  content: string;
  created_at: string;
  role: 'admin' | 'user';
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isAuthed, setIsAuthed] = useState(false);
  const [userInitial, setUserInitial] = useState('U');
  const pathname = usePathname();
  const [systemMessages, setSystemMessages] = useState<SystemMessage[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [adminMessages, setAdminMessages] = useState<AdminMessage[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [readMessageIds, setReadMessageIds] = useState<Set<string>>(new Set());

  const navItems = [
    { href: '/dashboard/home', label: 'Home', icon: Home },
    { href: '/dashboard/market', label: 'Market', icon: BarChart3 },
    { href: '/dashboard/trade', label: 'Trade', icon: TrendingUp },
    { href: '/dashboard/demo-trade', label: 'Demo Trade', icon: Monitor },
    { href: '/dashboard/deposit', label: 'Deposit', icon: Wallet },
    { href: '/dashboard/withdraw', label: 'Withdraw', icon: CreditCard },
    
    { href: '/dashboard/transactions', label: 'Transactions', icon: CreditCard },
    { href: '/dashboard/trade-history', label: 'Trade History', icon: History },
    { href: '/dashboard/news', label: 'News', icon: Newspaper },
    { href: '/dashboard/settings', label: 'Settings', icon: Settings },
    { href: '/dashboard/help', label: 'Help', icon: HelpCircle },
  ];

  // Fetch admin messages for notifications
  const fetchAdminMessages = async (userId: string) => {
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'get_thread',
          userId,
        }),
      });
      
      if (response.ok) {
        const data = await response.json();
        const messages = (data.messages || []).filter(
          (m: AdminMessage) => m.role === 'admin'
        );
        setAdminMessages(messages);
      }
    } catch (error) {
      console.error('[v0] Error fetching admin messages:', error);
    }
  };

  // Load read message IDs from localStorage
  useEffect(() => {
    const stored = localStorage.getItem('readMessageIds');
    if (stored) {
      try {
        setReadMessageIds(new Set(JSON.parse(stored)));
      } catch {
        // ignore
      }
    }
  }, []);

  // Save read message IDs to localStorage
  const markMessageAsRead = (id: string) => {
    setReadMessageIds(prev => {
      const newSet = new Set(prev);
      newSet.add(id);
      localStorage.setItem('readMessageIds', JSON.stringify([...newSet]));
      return newSet;
    });
  };

  // Periodically refresh admin messages (every 30 seconds)
  useEffect(() => {
    if (!currentUserId) return;
    
    const interval = setInterval(() => {
      fetchAdminMessages(currentUserId);
    }, 30000);

    return () => clearInterval(interval);
  }, [currentUserId]);

  useEffect(() => {
    const initSession = async () => {
      try {
        // Try to get authenticated session first
        const authSession = await getCurrentSession();
        
        if (authSession && authSession.isAuthenticated) {
          // Authenticated with Supabase
          setIsAuthed(true);
          setUserInitial(authSession.user.email.charAt(0).toUpperCase());
          setCurrentUserId(authSession.user.id);
          fetchAdminMessages(authSession.user.id);
        } else {
          // Use demo mode
          ensureDemoUserInRegistry();
          const authRaw = localStorage.getItem('bittrading_auth');
          if (!authRaw) {
            router.push('/auth/signin');
            return;
          }
          try {
            const auth = JSON.parse(authRaw);
            if (!auth.isAuthenticated) {
              router.push('/auth/signin');
              return;
            }
            setIsAuthed(true);
            // Get user initial
            if (auth.email) {
              const user = findUserByEmail(auth.email);
              if (user) {
                setUserInitial(user.firstName.charAt(0).toUpperCase());
              }
            }
          } catch {
            router.push('/auth/signin');
          }
        }
      } catch (error) {
        console.error('[v0] Session init error:', error);
        // Fall back to localStorage
        ensureDemoUserInRegistry();
        const authRaw = localStorage.getItem('bittrading_auth');
        if (!authRaw) {
          router.push('/auth/signin');
          return;
        }
        try {
          const auth = JSON.parse(authRaw);
          if (auth.isAuthenticated) {
            setIsAuthed(true);
          } else {
            router.push('/auth/signin');
          }
        } catch {
          router.push('/auth/signin');
        }
      }
    };

    initSession();
  }, [router]);

  const isActive = (href: string) => {
    return pathname === href || pathname?.startsWith(href);
  };

  const handleLogout = async () => {
    try {
      console.log('[v0] Starting logout process...');
      
      // Clear Tawk.to session before logging out
      const tawkWindow = window as any;
      if (tawkWindow.Tawk_API) {
        try {
          console.log('[v0] Clearing Tawk session');
          tawkWindow.Tawk_API.logout?.();
        } catch (err) {
          console.error('[v0] Error clearing Tawk:', err);
        }
      }
      
      // Clear Supabase session on the server
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) {
        console.error('[v0] Logout API failed:', response.status);
      } else {
        console.log('[v0] Logout API succeeded');
      }
    } catch (err) {
      console.error('[v0] Logout error:', err);
    } finally {
      // Clear local storage
      localStorage.removeItem('bittrading_auth');
      localStorage.removeItem('demo_session_id');
      console.log('[v0] Cleared localStorage, redirecting to signin');
      // Navigate to signin page with full reload
      router.push('/auth/signin');
      // Force a hard refresh to clear all state and Tawk
      setTimeout(() => {
        window.location.href = '/auth/signin';
      }, 100);
    }
  };

  if (!isAuthed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="inline-block animate-spin">
            <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full flex items-center justify-center text-white font-bold">
              ₿
            </div>
          </div>
          <p className="mt-4 text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-background">
      {/* Sidebar */}
      <aside
        className={`w-64 bg-card border-r border-border transform transition-transform duration-300 fixed md:relative md:translate-x-0 z-40 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-6 border-b border-border">
          <div className="flex items-center gap-2 mb-8">
            <div className="w-8 h-8 bg-gradient-to-r from-primary to-secondary rounded-lg flex items-center justify-center text-white font-bold">
              ₿
            </div>
            <h1 className="text-xl font-bold bg-gradient-to-r from-primary via-secondary to-accent bg-clip-text text-transparent">
              BIT TRADING
            </h1>
          </div>
        </div>

        <nav className="p-4 space-y-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-300 group ${
                  active
                    ? 'bg-primary text-white font-semibold shadow-lg shadow-primary/20'
                    : 'text-muted-foreground hover:bg-card hover:text-primary hover:font-semibold hover:shadow-md'
                }`}
              >
                <Icon
                  size={20}
                  className={`transition-transform duration-300 ${
                    active ? 'scale-110' : 'group-hover:scale-110'
                  }`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col w-full">
        {/* Top Header */}
        <header className="border-b border-border bg-card shadow-sm sticky top-0 z-30">
          <div className="flex items-center justify-between h-16 px-6">
            {/* Left */}
            <div className="flex items-center gap-4">
              <button
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="md:hidden p-2 hover:bg-muted rounded-lg transition-colors duration-300"
              >
                {sidebarOpen ? <X size={24} /> : <Menu size={24} />}
              </button>
              <div className="text-xl font-bold bg-gradient-to-r from-primary via-secondary to-accent bg-clip-text text-transparent hidden md:block">
                BitTrading Dashboard
              </div>
            </div>

            {/* Right - Icons and Profile */}
            <div className="flex items-center gap-6">
              {/* Notifications */}
              <div className="relative">
                <button 
                  onClick={() => setShowNotifications(!showNotifications)}
                  className="p-2 hover:bg-muted rounded-lg transition-all duration-300 relative group"
                >
                  <Bell size={20} className="text-muted-foreground group-hover:text-primary transition-colors" />
                  {adminMessages.filter(m => !readMessageIds.has(m.id)).length > 0 && (
                    <div className="absolute -top-0.5 -right-0.5 w-5 h-5 bg-destructive rounded-full flex items-center justify-center text-[10px] font-bold text-destructive-foreground animate-pulse">
                      {adminMessages.filter(m => !readMessageIds.has(m.id)).length}
                    </div>
                  )}
                </button>

                {/* Notifications Dropdown */}
                {showNotifications && (
                  <div className="fixed md:absolute left-2 right-2 md:left-auto md:right-0 md:w-80 mt-2 top-14 md:top-auto bg-card border border-border rounded-xl shadow-xl z-50 max-h-[60vh] md:max-h-[400px] overflow-hidden">
                    <div className="p-4 border-b border-border bg-muted/50">
                      <h3 className="font-semibold text-foreground">System Messages</h3>
                      <p className="text-xs text-muted-foreground">From Support Team</p>
                    </div>
                    {adminMessages.length === 0 ? (
                      <div className="p-6 text-center text-muted-foreground text-sm">
                        <MessageCircle className="w-8 h-8 mx-auto mb-2 opacity-50" />
                        No messages yet
                      </div>
                    ) : (
                      <div className="max-h-64 overflow-y-auto">
                        {adminMessages.slice().reverse().map(msg => {
                          const isUnread = !readMessageIds.has(msg.id);
                          return (
                            <div
                              key={msg.id}
                              className={`p-4 flex items-start gap-3 cursor-pointer hover:bg-muted/50 transition border-b border-border last:border-b-0 ${
                                isUnread ? 'bg-primary/5' : ''
                              }`}
                              onClick={() => {
                                markMessageAsRead(msg.id);
                                router.push('/dashboard/messages');
                                setShowNotifications(false);
                              }}
                            >
                              <div className="w-9 h-9 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0">
                                <MessageCircle size={18} className="text-primary" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="font-semibold text-sm text-foreground">New message from Support</p>
                                  {isUnread && (
                                    <span className="w-2 h-2 bg-destructive rounded-full flex-shrink-0"></span>
                                  )}
                                </div>
                                <p className="text-xs text-muted-foreground mt-0.5 truncate">{msg.content}</p>
                                <p className="text-xs text-muted-foreground mt-1">
                                  {new Date(msg.created_at).toLocaleString()}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <div className="p-3 border-t border-border bg-muted/30">
                      <Link 
                        href="/dashboard/messages"
                        onClick={() => setShowNotifications(false)}
                        className="block text-center text-sm text-primary hover:text-primary/80 font-medium"
                      >
                        View all messages
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              {/* Settings */}
              <Link href="/dashboard/settings" className="p-2 hover:bg-muted rounded-lg transition-all duration-300 group">
                <Settings
                  size={20}
                  className="text-muted-foreground group-hover:text-primary group-hover:rotate-90 transition-all duration-300"
                />
              </Link>

              {/* Profile Dropdown */}
              <div className="relative group">
                <button className="flex items-center gap-3 pl-4 border-l border-border group cursor-pointer hover:bg-muted rounded-lg px-3 py-2 transition-all duration-300">
                  <div className="w-8 h-8 bg-gradient-to-br from-primary to-secondary rounded-full flex items-center justify-center text-white font-semibold">
                    {userInitial}
                  </div>
                  <ChevronDown
                    size={18}
                    className="text-muted-foreground group-hover:text-primary group-hover:rotate-180 transition-all duration-300"
                  />
                </button>
                <div className="absolute right-0 mt-2 w-48 bg-card border border-border rounded-lg shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 z-50">
                  <button
                    onClick={handleLogout}
                    className="w-full flex items-center gap-3 px-4 py-3 text-destructive hover:bg-destructive/10 rounded-lg transition-colors first:rounded-t-lg last:rounded-b-lg"
                  >
                    <LogOut size={18} />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-auto pb-20 md:pb-0">
          <div className="p-6 md:p-8">
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 md:hidden z-30"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-card border-t border-border flex items-end pb-safe">
        <div className="flex items-center justify-around w-full relative h-16">
          {/* Home */}
          <Link
            href="/dashboard/home"
            onClick={() => setSidebarOpen(false)}
            className="flex flex-col items-center justify-center gap-0.5 flex-1 h-full"
          >
            <Home
              size={22}
              className={isActive('/dashboard/home') ? 'text-primary' : 'text-muted-foreground'}
            />
            <span className={`text-[10px] font-medium ${isActive('/dashboard/home') ? 'text-primary' : 'text-muted-foreground'}`}>
              Home
            </span>
            {isActive('/dashboard/home') && (
              <span className="absolute bottom-1 w-1 h-1 bg-primary rounded-full" style={{ left: 'calc(10% - 2px)' }} />
            )}
          </Link>

          {/* Market */}
          <Link
            href="/dashboard/market"
            onClick={() => setSidebarOpen(false)}
            className="flex flex-col items-center justify-center gap-0.5 flex-1 h-full"
          >
            <BarChart3
              size={22}
              className={isActive('/dashboard/market') ? 'text-primary' : 'text-muted-foreground'}
            />
            <span className={`text-[10px] font-medium ${isActive('/dashboard/market') ? 'text-primary' : 'text-muted-foreground'}`}>
              Market
            </span>
          </Link>

          {/* Center Trade Button */}
          <div className="flex flex-col items-center justify-center flex-1 h-full relative">
            <Link
              href="/dashboard/trade"
              onClick={() => setSidebarOpen(false)}
              className="absolute -top-5 w-14 h-14 bg-primary rounded-full flex items-center justify-center shadow-lg shadow-primary/40 border-4 border-background"
            >
              <TrendingUp size={26} className="text-white" />
            </Link>
          </div>

          {/* Messages / Bell */}
          <button
            onClick={() => {
              setSidebarOpen(false);
              router.push('/dashboard/messages');
            }}
            className="flex flex-col items-center justify-center gap-0.5 flex-1 h-full relative"
          >
            <div className="relative">
              <Bell
                size={22}
                className={isActive('/dashboard/messages') ? 'text-primary' : 'text-muted-foreground'}
              />
              {adminMessages.filter(m => !readMessageIds.has(m.id)).length > 0 && (
                <div className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-destructive rounded-full flex items-center justify-center text-[9px] font-bold text-white">
                  {adminMessages.filter(m => !readMessageIds.has(m.id)).length}
                </div>
              )}
            </div>
            <span className={`text-[10px] font-medium ${isActive('/dashboard/messages') ? 'text-primary' : 'text-muted-foreground'}`}>
              Messages
            </span>
          </button>

          {/* Account */}
          <Link
            href="/dashboard/settings"
            onClick={() => setSidebarOpen(false)}
            className="flex flex-col items-center justify-center gap-0.5 flex-1 h-full"
          >
            <div className={`w-7 h-7 bg-gradient-to-br from-primary to-secondary rounded-full flex items-center justify-center text-white text-xs font-bold ring-2 ${isActive('/dashboard/settings') ? 'ring-primary' : 'ring-transparent'}`}>
              {userInitial}
            </div>
            <span className={`text-[10px] font-medium ${isActive('/dashboard/settings') ? 'text-primary' : 'text-muted-foreground'}`}>Account</span>
          </Link>
        </div>
      </nav>

      {/* Spacer so content doesn't hide behind mobile bottom nav */}
      <div className="h-16 md:hidden" />

      {/* Live Chat Widget */}
      <LiveChat />
    </div>
  );
}
