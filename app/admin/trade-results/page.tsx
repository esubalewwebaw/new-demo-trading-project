'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, TrendingUp, TrendingDown, Clock, Hourglass, Check, ClipboardCheck } from 'lucide-react';

interface ManualTrade {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  pair: string;
  direction: 'up' | 'down';
  amount: number;
  duration: number;
  entryPrice: number;
  status: 'pending' | 'awaiting';
  queued: boolean;
  queuedDecision: 'win' | 'loss' | null;
  queuedAmount: number | null;
  suggestedPercent: number;
  suggestedProfit: number;
  createdAt: string;
}

export default function AdminTradeResultsPage() {
  const [trades, setTrades] = useState<ManualTrade[]>([]);
  const [loading, setLoading] = useState(true);
  const [successMsg, setSuccessMsg] = useState('');
  // Per-trade local UI state: chosen decision and optional override amount.
  const [decisions, setDecisions] = useState<Record<string, 'win' | 'loss'>>({});
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState<Record<string, boolean>>({});

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/trade-decisions', {
        headers: { 'Content-Type': 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        setTrades(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('[v0] Error fetching trade decisions:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load + live auto-refresh every 10s.
  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 10000);
    return () => clearInterval(interval);
  }, [refresh]);

  const awaitingCount = trades.filter((t) => t.status === 'awaiting').length;
  const countingDownCount = trades.filter((t) => t.status === 'pending').length;

  const handleDecide = async (trade: ManualTrade) => {
    const decision = decisions[trade.id] || 'win';
    setSubmitting((prev) => ({ ...prev, [trade.id]: true }));

    try {
      const res = await fetch('/api/admin/trade-decisions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tradeId: trade.id,
          decision,
          amount: overrides[trade.id] !== undefined && overrides[trade.id] !== '' ? overrides[trade.id] : undefined,
        }),
      });

      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data?.queued) {
          // Decision queued while still counting down — it settles automatically
          // when the user's timer ends. Keep the row and reflect the queued state.
          setSuccessMsg(`${decision.toUpperCase()} queued for ${trade.userName} — settles when the timer ends`);
          setTrades((prev) =>
            prev.map((t) =>
              t.id === trade.id
                ? { ...t, queued: true, queuedDecision: decision, queuedAmount: Math.abs(Number(data.profitLoss) || 0) }
                : t,
            ),
          );
        } else {
          setSuccessMsg(`Trade for ${trade.userName} settled as ${decision.toUpperCase()}`);
          // Remove the settled trade from the list immediately.
          setTrades((prev) => prev.filter((t) => t.id !== trade.id));
        }
        setTimeout(() => setSuccessMsg(''), 3000);
      } else {
        const err = await res.json();
        setSuccessMsg(err.error || 'Failed to settle trade');
        setTimeout(() => setSuccessMsg(''), 3000);
        refresh();
      }
    } catch (err) {
      console.error('[v0] Error deciding trade:', err);
    } finally {
      setSubmitting((prev) => ({ ...prev, [trade.id]: false }));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Trade Results</h1>
          <p className="text-muted-foreground text-sm mt-1">Decide the outcome of manual-mode trades</p>
        </div>
        <button
          onClick={() => refresh()}
          className="p-2 hover:bg-primary/10 rounded-lg transition-colors text-muted-foreground hover:text-primary"
        >
          <RefreshCw size={18} />
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-card border border-border rounded-xl p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-orange-500/15 flex items-center justify-center">
            <Hourglass size={22} className="text-orange-400" />
          </div>
          <div>
            <p className="text-xs font-bold text-muted-foreground uppercase">Awaiting Decision</p>
            <p className="text-3xl font-bold text-foreground">{awaitingCount}</p>
          </div>
        </div>
        <div className="bg-card border border-border rounded-xl p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-yellow-500/15 flex items-center justify-center">
            <Clock size={22} className="text-yellow-400" />
          </div>
          <div>
            <p className="text-xs font-bold text-muted-foreground uppercase">Counting Down</p>
            <p className="text-3xl font-bold text-foreground">{countingDownCount}</p>
          </div>
        </div>
      </div>

      {/* Success message */}
      {successMsg && (
        <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-4 flex items-center gap-3 animate-in fade-in slide-in-from-top-2">
          <Check size={18} className="text-green-400 shrink-0" />
          <p className="text-sm font-semibold text-green-400">{successMsg}</p>
        </div>
      )}

      {/* Trades list */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-background/50">
                <th className="px-5 py-3 text-left text-xs font-bold text-muted-foreground uppercase">User</th>
                <th className="px-5 py-3 text-left text-xs font-bold text-muted-foreground uppercase">Trade</th>
                <th className="px-5 py-3 text-center text-xs font-bold text-muted-foreground uppercase">Amount</th>
                <th className="px-5 py-3 text-center text-xs font-bold text-muted-foreground uppercase">Entry</th>
                <th className="px-5 py-3 text-center text-xs font-bold text-muted-foreground uppercase">Placed</th>
                <th className="px-5 py-3 text-center text-xs font-bold text-muted-foreground uppercase">Status</th>
                <th className="px-5 py-3 text-center text-xs font-bold text-muted-foreground uppercase">Decision</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-16 text-center text-muted-foreground">
                    Loading...
                  </td>
                </tr>
              ) : trades.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-16 text-center">
                    <ClipboardCheck size={40} className="text-muted-foreground/30 mx-auto mb-3" />
                    <p className="text-muted-foreground font-semibold">No manual trades right now</p>
                  </td>
                </tr>
              ) : (
                trades.map((trade) => {
                  const chosen = decisions[trade.id] || trade.queuedDecision || 'win';
                  const isAwaiting = trade.status === 'awaiting';
                  return (
                    <tr key={trade.id} className="border-b border-border/30 hover:bg-primary/5 transition-all">
                      <td className="px-5 py-4">
                        <p className="text-sm font-semibold text-foreground">{trade.userName}</p>
                        <p className="text-xs text-muted-foreground">{trade.userEmail}</p>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          {trade.direction === 'up' ? (
                            <TrendingUp size={16} className="text-green-400" />
                          ) : (
                            <TrendingDown size={16} className="text-red-400" />
                          )}
                          <div>
                            <p className="text-sm font-semibold text-foreground">{trade.pair}</p>
                            <p className="text-xs text-muted-foreground">
                              {trade.direction === 'up' ? 'UP' : 'DOWN'} &bull; {trade.duration}s
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-center text-sm font-bold text-foreground">
                        ${trade.amount.toLocaleString()}
                      </td>
                      <td className="px-5 py-4 text-center text-sm text-muted-foreground">
                        ${trade.entryPrice.toFixed(trade.entryPrice > 100 ? 2 : 4)}
                      </td>
                      <td className="px-5 py-4 text-center text-xs text-muted-foreground">
                        {new Date(trade.createdAt).toLocaleString()}
                      </td>
                      <td className="px-5 py-4 text-center">
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-bold ${
                            isAwaiting ? 'bg-orange-500/20 text-orange-400' : 'bg-yellow-500/20 text-yellow-400'
                          }`}
                        >
                          {isAwaiting ? 'AWAITING' : 'PENDING'}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-col items-center gap-2">
                          {trade.queued && (
                            <span
                              className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wide ${
                                trade.queuedDecision === 'win'
                                  ? 'bg-green-500/20 text-green-400'
                                  : 'bg-red-500/20 text-red-400'
                              }`}
                            >
                              {trade.queuedDecision} queued
                              {isAwaiting ? '' : ' · settles at 0s'}
                            </span>
                          )}
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => setDecisions((p) => ({ ...p, [trade.id]: 'win' }))}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                chosen === 'win'
                                  ? 'bg-green-500 text-primary-foreground'
                                  : 'bg-green-500/10 text-green-400 hover:bg-green-500/20 border border-green-500/20'
                              }`}
                            >
                              WIN
                            </button>
                            <button
                              onClick={() => setDecisions((p) => ({ ...p, [trade.id]: 'loss' }))}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                chosen === 'loss'
                                  ? 'bg-red-500 text-primary-foreground'
                                  : 'bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/20'
                              }`}
                            >
                              LOSS
                            </button>
                          </div>
                          <input
                            type="number"
                            value={overrides[trade.id] ?? ''}
                            onChange={(e) => setOverrides((p) => ({ ...p, [trade.id]: e.target.value }))}
                            placeholder={`$${trade.suggestedProfit.toLocaleString()} (${(trade.suggestedPercent * 100).toFixed(1)}%)`}
                            className="w-40 px-2 py-1.5 bg-background border border-border rounded-lg text-xs focus:border-primary outline-none"
                          />
                          <button
                            onClick={() => handleDecide(trade)}
                            disabled={submitting[trade.id]}
                            className="w-full px-3 py-1.5 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-all"
                          >
                            {submitting[trade.id]
                              ? 'Saving...'
                              : isAwaiting
                                ? 'Decide'
                                : trade.queued
                                  ? 'Update decision'
                                  : 'Decide now'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
