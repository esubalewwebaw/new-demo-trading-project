'use client';

import React from 'react';
import { useEffect, useState, useCallback } from 'react';
import { ShieldAlert, RefreshCw, LogIn, LogOut, Landmark, AlertTriangle } from 'lucide-react';

interface AuditRow {
  id: string;
  action: string;
  entity: string | null;
  entity_id: string | null;
  actor: string | null;
  ip_address: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

const ACTION_META: Record<string, { label: string; tone: 'danger' | 'warn' | 'neutral' | 'ok'; icon: React.ElementType }> = {
  deposit_address_created: { label: 'Deposit address created', tone: 'warn', icon: Landmark },
  deposit_address_updated: { label: 'Deposit address updated', tone: 'danger', icon: Landmark },
  deposit_address_deleted: { label: 'Deposit address deleted', tone: 'danger', icon: Landmark },
  admin_login_success: { label: 'Admin login', tone: 'ok', icon: LogIn },
  admin_login_challenge: { label: 'Login code sent', tone: 'neutral', icon: LogIn },
  admin_login_failed: { label: 'Failed login', tone: 'danger', icon: AlertTriangle },
  admin_logout: { label: 'Admin logout', tone: 'neutral', icon: LogOut },
};

const TONE_CLASS: Record<string, string> = {
  danger: 'bg-destructive/10 text-destructive border-destructive/30',
  warn: 'bg-amber-500/10 text-amber-600 border-amber-500/30',
  ok: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30',
  neutral: 'bg-muted text-muted-foreground border-border',
};

export default function AuditLogPage() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/audit-log?limit=200');
      if (!res.ok) throw new Error('Failed to load audit log');
      setRows(await res.json());
    } catch {
      setError('Could not load the audit log.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-destructive to-primary flex items-center justify-center">
            <ShieldAlert size={20} className="text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-foreground">Security Audit Log</h1>
            <p className="text-sm text-muted-foreground">Every sensitive admin action, most recent first</p>
          </div>
        </div>
        <button
          onClick={load}
          className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-foreground bg-card border border-border rounded-lg hover:bg-muted transition"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3 mb-4 text-destructive text-sm font-semibold">
          {error}
        </div>
      )}

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        {loading && rows.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground text-sm">Loading...</div>
        ) : rows.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground text-sm">No audit entries yet.</div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => {
              const meta = ACTION_META[r.action] || { label: r.action, tone: 'neutral' as const, icon: ShieldAlert };
              const Icon = meta.icon;
              return (
                <li key={r.id} className="p-4 flex items-start gap-4">
                  <div className={`shrink-0 mt-0.5 w-8 h-8 rounded-lg border flex items-center justify-center ${TONE_CLASS[meta.tone]}`}>
                    <Icon size={16} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-semibold text-foreground text-sm">{meta.label}</span>
                      <span className={`px-2 py-0.5 text-[11px] font-semibold rounded-full border ${TONE_CLASS[meta.tone]}`}>
                        {r.action}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground flex flex-wrap gap-x-4 gap-y-0.5">
                      <span>Actor: <span className="font-mono text-foreground">{r.actor || 'unknown'}</span></span>
                      <span>IP: <span className="font-mono text-foreground">{r.ip_address || 'unknown'}</span></span>
                      <span>{new Date(r.created_at).toLocaleString()}</span>
                    </div>
                    {r.details && Object.keys(r.details).length > 0 && (
                      <pre className="mt-2 text-[11px] bg-muted/60 text-foreground rounded-md p-2 overflow-x-auto whitespace-pre-wrap break-all">
                        {JSON.stringify(r.details, null, 2)}
                      </pre>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
