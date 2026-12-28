'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, TrendingUp, TrendingDown, Shuffle, Check, BarChart3, Settings2 } from 'lucide-react';
import { RegisteredUser, getRegisteredUsers, ensureDemoUserInRegistry } from '@/lib/admin-store';

export default function AdminTradesPage() {
  const [users, setUsers] = useState<RegisteredUser[]>([]);
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(true);

  // Simplified refresh - fetch all users from auth and database
  const refresh = useCallback(async () => {
    console.log('[v0] REFRESH: Starting user refresh...');
    setLoading(true);

    try {
      // Fetch all users from the API (which pulls from auth.users)
      const response = await fetch('/api/admin/users', {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      });
      
      if (!response.ok) {
        throw new Error('Failed to fetch users');
      }

      const allUsers = await response.json();
      console.log('[v0] REFRESH: Loaded', allUsers.length, 'users from database');

      // For each user, fetch their trade mode
      const enrichedUsers = await Promise.all(
        allUsers.map(async (user: any) => {
          try {
            const tradeRes = await fetch(`/api/admin/trade-control?userId=${user.id}`, {
              method: 'GET',
              headers: { 'Content-Type': 'application/json' },
            });
            const tradeData = await tradeRes.json();
            const mode = tradeData.mode || 'auto';
            console.log('[v0] REFRESH: Fetched trade mode for user', user.email, ':', mode);
            
            return {
              id: user.id,
              firstName: user.firstName || user.email?.split('@')[0] || 'User',
              lastName: user.lastName || '',
              email: user.email,
              totalTrades: user.totalTrades || 0,
              tradeControl: mode,
            };
          } catch (err) {
            console.error('[v0] REFRESH: Error fetching mode for', user.email, ':', err);
            return {
              id: user.id,
              firstName: user.firstName || user.email?.split('@')[0] || 'User',
              lastName: user.lastName || '',
              email: user.email,
              totalTrades: user.totalTrades || 0,
              tradeControl: 'auto',
            };
          }
        })
      );

      console.log('[v0] REFRESH: All users enriched, setting state');
      setUsers(enrichedUsers);
    } catch (error) {
      console.error('[v0] REFRESH: Error:', error);
      // Fallback to registry if API fails
      ensureDemoUserInRegistry();
      const registeredUsers = getRegisteredUsers();
      const enriched = await Promise.all(
        registeredUsers.map(async (user) => {
          try {
            const res = await fetch(`/api/admin/trade-control?userId=${user.id}`);
            const data = await res.json();
            return { ...user, tradeControl: data.mode || 'auto' };
          } catch {
            return { ...user, tradeControl: 'auto' };
          }
        })
      );
      setUsers(enriched);
    }

    setLoading(false);
  }, []);

  // Initial load only - NO auto-refresh
  useEffect(() => {
    console.log('[v0] useEffect: Initial load');
    refresh();
  }, [refresh]);

  // Handle setting trade control mode
  const handleSetControl = async (user: RegisteredUser, control: 'auto' | 'win' | 'lose' | 'manual') => {
    console.log('[v0] CLICK: Button clicked for user', user.email, 'mode:', control);

    // 1. Immediately update UI optimistically
    setUsers((prev) => {
      const updated = prev.map((u) =>
        u.id === user.id ? { ...u, tradeControl: control } : u
      );
      console.log('[v0] CLICK: Updated UI for user', user.email, 'to:', control);
      return updated;
    });

    // 2. Show success message
    const msg = `Trade mode set to ${control.toUpperCase()} for ${user.email}`;
    setSuccessMsg(msg);
    console.log('[v0] CLICK: Success message displayed:', msg);

    // 3. Send to server immediately
    console.log('[v0] CLICK: Posting to /api/admin/trade-control');
    try {
      const response = await fetch('/api/admin/trade-control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          mode: control,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        console.log('[v0] CLICK: Server response successful:', data);
        
        // 3.5: Immediately verify the set value from the server
        setTimeout(async () => {
          try {
            const verifyRes = await fetch(`/api/admin/trade-control?userId=${user.id}`, {
              method: 'GET',
              headers: { 'Content-Type': 'application/json' },
            });
            const verifyData = await verifyRes.json();
            console.log('[v0] CLICK: Verified trade mode is now:', verifyData.mode);
          } catch (err) {
            console.error('[v0] CLICK: Error verifying mode:', err);
          }
        }, 500);
      } else {
        console.error('[v0] CLICK: Server error:', response.status);
        const errorData = await response.json();
        console.error('[v0] CLICK: Error details:', errorData);
      }
    } catch (error) {
      console.error('[v0] CLICK: Fetch error:', error);
    }

    // 4. Clear success message after 3 seconds
    setTimeout(() => {
      setSuccessMsg('');
      console.log('[v0] CLICK: Cleared success message');
    }, 3000);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Trade Control</h1>
          <p className="text-muted-foreground text-sm mt-1">Control trade outcomes for each user</p>
        </div>
        <button
          onClick={() => refresh()}
          className="p-2 hover:bg-primary/10 rounded-lg transition-colors text-muted-foreground hover:text-primary"
        >
          <RefreshCw size={18} />
        </button>
      </div>

      {/* Info Banner */}
      <div className="bg-secondary/5 border border-secondary/20 rounded-xl p-4">
        <p className="text-sm text-muted-foreground">
          <span className="font-bold text-secondary">How it works:</span> Set a user&apos;s trade mode to force their next trades to{' '}
          <span className="font-bold text-green-400">WIN</span> or <span className="font-bold text-red-400">LOSE</span>. Set to{' '}
          <span className="font-bold text-muted-foreground">AUTO</span> for normal random outcome based on market simulation. Set to{' '}
          <span className="font-bold text-blue-400">MANUAL</span> to decide each trade&apos;s result yourself from the{' '}
          <span className="font-bold text-blue-400">Trade Results</span> page after the countdown ends.
        </p>
      </div>

      {/* Success Message */}
      {successMsg && (
        <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-4 flex items-center gap-3 animate-in fade-in slide-in-from-top-2">
          <Check size={18} className="text-green-400 shrink-0" />
          <p className="text-sm font-semibold text-green-400">{successMsg}</p>
        </div>
      )}

      {/* Users Table */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-background/50">
                <th className="px-5 py-3 text-left text-xs font-bold text-muted-foreground uppercase">User</th>
                <th className="px-5 py-3 text-center text-xs font-bold text-muted-foreground uppercase">Total Trades</th>
                <th className="px-5 py-3 text-center text-xs font-bold text-muted-foreground uppercase">Current Mode</th>
                <th className="px-5 py-3 text-center text-xs font-bold text-muted-foreground uppercase">Set Trade Result</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-16 text-center">
                    <BarChart3 size={40} className="text-muted-foreground/30 mx-auto mb-3" />
                    <p className="text-muted-foreground font-semibold">No users registered yet</p>
                  </td>
                </tr>
              ) : (
                users.map((user) => (
                  <tr key={user.id} className="border-b border-border/30 hover:bg-primary/5 transition-all">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 bg-primary/20 rounded-full flex items-center justify-center text-primary font-bold text-xs">
                          {user.firstName.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-foreground">
                            {user.firstName} {user.lastName}
                          </p>
                          <p className="text-xs text-muted-foreground">{user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-center">
                      <span className="text-sm font-bold text-foreground">{user.totalTrades}</span>
                    </td>
                    <td className="px-5 py-4 text-center">
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-bold ${
                          user.tradeControl === 'win'
                            ? 'bg-green-500/20 text-green-400'
                            : user.tradeControl === 'lose'
                              ? 'bg-red-500/20 text-red-400'
                              : user.tradeControl === 'manual'
                                ? 'bg-blue-500/20 text-blue-400'
                                : 'bg-muted/30 text-muted-foreground'
                        }`}
                      >
                        {user.tradeControl.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          onClick={() => handleSetControl(user, 'win')}
                          className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
                            user.tradeControl === 'win'
                              ? 'bg-green-500 text-primary-foreground shadow-lg shadow-green-500/30'
                              : 'bg-green-500/10 text-green-400 hover:bg-green-500/20 border border-green-500/20'
                          }`}
                        >
                          <TrendingUp size={14} />
                          WIN
                        </button>
                        <button
                          onClick={() => handleSetControl(user, 'lose')}
                          className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
                            user.tradeControl === 'lose'
                              ? 'bg-red-500 text-primary-foreground shadow-lg shadow-red-500/30'
                              : 'bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/20'
                          }`}
                        >
                          <TrendingDown size={14} />
                          LOSE
                        </button>
                        <button
                          onClick={() => handleSetControl(user, 'auto')}
                          className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
                            user.tradeControl === 'auto'
                              ? 'bg-muted text-foreground shadow-lg'
                              : 'bg-muted/20 text-muted-foreground hover:bg-muted/30 border border-border'
                          }`}
                        >
                          <Shuffle size={14} />
                          AUTO
                        </button>
                        <button
                          onClick={() => handleSetControl(user, 'manual')}
                          className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
                            user.tradeControl === 'manual'
                              ? 'bg-blue-500 text-primary-foreground shadow-lg shadow-blue-500/30'
                              : 'bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 border border-blue-500/20'
                          }`}
                        >
                          <Settings2 size={14} />
                          MANUAL
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
