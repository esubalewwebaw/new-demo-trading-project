'use client';

import { useState, useEffect, useCallback } from 'react';
import { Loader, RefreshCw, Check, X, ImageIcon } from 'lucide-react';

interface AdminDeposit {
  id: string;
  user_id: string;
  account_id: string;
  amount: number;
  coin: string | null;
  network: string | null;
  tx_hash: string | null;
  status: string;
  proof_url: string | null;
  proofSignedUrl: string | null;
  created_at: string | null;
  userEmail: string;
  userName: string;
}

function StatusBadge({ status }: { status: string }) {
  const normalized = status?.toLowerCase();
  let label = 'Pending';
  let classes = 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30';

  if (normalized === 'completed' || normalized === 'verified' || normalized === 'approved') {
    label = 'Approved';
    classes = 'bg-green-500/15 text-green-400 border-green-500/30';
  } else if (normalized === 'rejected') {
    label = 'Rejected';
    classes = 'bg-red-500/15 text-red-400 border-red-500/30';
  }

  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${classes}`}>
      {label}
    </span>
  );
}

export default function AdminDepositsPage() {
  const [deposits, setDeposits] = useState<AdminDeposit[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [creditAmounts, setCreditAmounts] = useState<Record<string, string>>({});
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchDeposits = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/deposits');
      if (!res.ok) {
        throw new Error('Failed to load deposits');
      }
      const data = await res.json();
      const list: AdminDeposit[] = Array.isArray(data) ? data : [];
      setDeposits(list);
      // Pre-fill credit amounts for pending rows
      setCreditAmounts((prev) => {
        const next = { ...prev };
        list.forEach((d) => {
          if (next[d.id] === undefined) next[d.id] = String(d.amount ?? '');
        });
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load deposits');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDeposits();
  }, [fetchDeposits]);

  const handleDecision = async (deposit: AdminDeposit, decision: 'approved' | 'rejected') => {
    setProcessingId(deposit.id);
    setError(null);
    try {
      const body: Record<string, unknown> = { depositId: deposit.id, status: decision };
      if (decision === 'approved') {
        body.amount = Number(creditAmounts[deposit.id] ?? deposit.amount);
      }

      const res = await fetch('/api/admin/deposits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Action failed');
      }
      await fetchDeposits();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setProcessingId(null);
    }
  };

  const isPending = (status: string) => status?.toLowerCase() === 'pending';

  const visibleDeposits =
    filter === 'pending' ? deposits.filter((d) => isPending(d.status)) : deposits;

  const pendingCount = deposits.filter((d) => isPending(d.status)).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold text-foreground">Deposits</h1>
          <p className="text-muted-foreground">Review and approve user deposit submissions</p>
        </div>
        <button
          onClick={fetchDeposits}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 bg-card border border-border rounded-lg text-sm font-semibold text-foreground hover:border-primary/50 transition-all disabled:opacity-50"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => setFilter('pending')}
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
            filter === 'pending'
              ? 'bg-primary text-primary-foreground'
              : 'bg-card border border-border text-muted-foreground hover:text-foreground'
          }`}
        >
          Pending {pendingCount > 0 && `(${pendingCount})`}
        </button>
        <button
          onClick={() => setFilter('all')}
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
            filter === 'all'
              ? 'bg-primary text-primary-foreground'
              : 'bg-card border border-border text-muted-foreground hover:text-foreground'
          }`}
        >
          All ({deposits.length})
        </button>
      </div>

      {error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3">
          <p className="text-sm text-red-400 font-semibold">{error}</p>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader size={28} className="text-primary animate-spin" />
        </div>
      ) : visibleDeposits.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center bg-card border border-border rounded-xl">
          <ImageIcon size={32} className="text-muted-foreground mb-3" />
          <p className="text-muted-foreground font-semibold">
            {filter === 'pending' ? 'No pending deposits' : 'No deposits found'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleDeposits.map((d) => (
            <div key={d.id} className="bg-card border border-border rounded-xl p-5">
              <div className="flex flex-col lg:flex-row gap-5">
                {/* Thumbnail */}
                <div className="shrink-0">
                  {d.proofSignedUrl ? (
                    <button
                      onClick={() => setPreviewImage(d.proofSignedUrl)}
                      className="block w-28 h-28 rounded-lg overflow-hidden border border-border hover:border-primary transition-all"
                      title="Click to view full size"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={d.proofSignedUrl || "/placeholder.svg"}
                        alt="Deposit proof"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ) : (
                    <div className="w-28 h-28 rounded-lg border border-border bg-background flex items-center justify-center text-muted-foreground">
                      <ImageIcon size={24} />
                    </div>
                  )}
                </div>

                {/* Details */}
                <div className="flex-1 min-w-0 space-y-3">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <p className="font-bold text-foreground">{d.userName}</p>
                      <p className="text-sm text-muted-foreground">{d.userEmail}</p>
                    </div>
                    <StatusBadge status={d.status} />
                  </div>

                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground">Amount</p>
                      <p className="font-bold text-foreground">
                        ${Number(d.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Coin</p>
                      <p className="font-semibold text-foreground">{d.coin || '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Network</p>
                      <p className="font-semibold text-foreground truncate">{d.network || '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Date</p>
                      <p className="font-semibold text-foreground">
                        {d.created_at ? new Date(d.created_at).toLocaleString() : '—'}
                      </p>
                    </div>
                  </div>

                  {d.tx_hash && (
                    <div>
                      <p className="text-xs text-muted-foreground">Transaction Hash</p>
                      <p className="font-mono text-sm text-foreground break-all">{d.tx_hash}</p>
                    </div>
                  )}

                  {/* Actions for pending rows */}
                  {isPending(d.status) && (
                    <div className="flex items-end gap-3 flex-wrap pt-2 border-t border-border">
                      <div>
                        <label className="block text-xs text-muted-foreground mb-1">Credit amount</label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={creditAmounts[d.id] ?? ''}
                          onChange={(e) =>
                            setCreditAmounts((prev) => ({ ...prev, [d.id]: e.target.value }))
                          }
                          className="w-36 px-3 py-2 bg-background border border-border rounded-lg text-foreground text-sm focus:border-primary focus:outline-none"
                        />
                      </div>
                      <button
                        onClick={() => handleDecision(d, 'approved')}
                        disabled={processingId === d.id}
                        className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-bold hover:bg-green-700 transition-all disabled:opacity-50"
                      >
                        {processingId === d.id ? <Loader size={16} className="animate-spin" /> : <Check size={16} />}
                        Approve
                      </button>
                      <button
                        onClick={() => handleDecision(d, 'rejected')}
                        disabled={processingId === d.id}
                        className="flex items-center gap-2 px-4 py-2 bg-destructive text-destructive-foreground rounded-lg text-sm font-bold hover:opacity-90 transition-all disabled:opacity-50"
                      >
                        <X size={16} />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Full-size preview modal */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <button
            onClick={() => setPreviewImage(null)}
            className="absolute top-4 right-4 p-2 bg-card border border-border rounded-full text-foreground hover:text-destructive transition-colors"
            aria-label="Close preview"
          >
            <X size={20} />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewImage || "/placeholder.svg"}
            alt="Deposit proof full size"
            className="max-w-full max-h-[90vh] rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
