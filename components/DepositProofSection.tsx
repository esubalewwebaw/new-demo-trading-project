'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Upload, Loader, X, ImageIcon, CheckCircle2 } from 'lucide-react';

interface DepositProofSectionProps {
  coin: string;
  network: string;
}

interface DepositSubmission {
  id: string;
  amount: number;
  coin: string | null;
  network: string | null;
  tx_hash: string | null;
  status: string;
  created_at: string | null;
}

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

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

export default function DepositProofSection({ coin, network }: DepositProofSectionProps) {
  const [amount, setAmount] = useState('');
  const [txHash, setTxHash] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [submissions, setSubmissions] = useState<DepositSubmission[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchSubmissions = useCallback(async () => {
    try {
      const res = await fetch('/api/deposits');
      if (res.ok) {
        const data = await res.json();
        setSubmissions(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Error fetching deposit submissions:', err);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    fetchSubmissions();
  }, [fetchSubmissions]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileSelect = (selected: File | null) => {
    setError(null);
    if (!selected) return;

    if (!ALLOWED_TYPES.includes(selected.type)) {
      setError('Invalid file type. Only JPG, PNG and WEBP images are allowed.');
      return;
    }
    if (selected.size > MAX_FILE_SIZE) {
      setError('File too large. Maximum size is 5MB.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
  };

  const clearFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    if (!amount || Number(amount) <= 0) {
      setError('Please enter a valid deposit amount.');
      return;
    }
    if (!file) {
      setError('Please upload a proof of payment image.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('amount', amount);
      formData.append('coin', coin);
      formData.append('network', network);
      formData.append('tx_hash', txHash);
      formData.append('proof', file);

      const res = await fetch('/api/deposits', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Submission failed');
      }

      setSuccess(true);
      setAmount('');
      setTxHash('');
      clearFile();
      fetchSubmissions();
      setTimeout(() => setSuccess(false), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-3 gap-6">
      {/* Submit proof form */}
      <div className="lg:col-span-2">
        <div className="bg-card border border-border rounded-xl p-6 md:p-8">
          <h2 className="text-xl font-bold text-foreground mb-1">Submit Proof of Payment</h2>
          <p className="text-sm text-muted-foreground mb-6">
            After sending your transfer, submit a screenshot or photo of the transaction so our team can verify and credit your account.
          </p>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-muted-foreground mb-2">Amount (USD)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-4 py-3 bg-background border border-border rounded-lg text-foreground focus:border-primary focus:outline-none transition-all"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-muted-foreground mb-2">Transaction Hash (optional)</label>
                <input
                  type="text"
                  value={txHash}
                  onChange={(e) => setTxHash(e.target.value)}
                  placeholder="e.g. 0x... / txid"
                  className="w-full px-4 py-3 bg-background border border-border rounded-lg text-foreground font-mono text-sm focus:border-primary focus:outline-none transition-all"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-muted-foreground mb-2">Coin</label>
                <div className="w-full px-4 py-3 bg-muted/40 border border-border rounded-lg text-foreground font-semibold">
                  {coin}
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold text-muted-foreground mb-2">Network</label>
                <div className="w-full px-4 py-3 bg-muted/40 border border-border rounded-lg text-foreground font-semibold truncate">
                  {network}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-muted-foreground mb-2">Proof Image (JPG, PNG, WEBP — max 5MB)</label>
              {previewUrl ? (
                <div className="relative inline-block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl || "/placeholder.svg"}
                    alt="Proof of payment preview"
                    className="max-h-64 rounded-lg border border-border"
                  />
                  <button
                    type="button"
                    onClick={clearFile}
                    className="absolute top-2 right-2 p-1.5 bg-background/90 border border-border rounded-full text-foreground hover:text-destructive transition-colors"
                    aria-label="Remove image"
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full flex flex-col items-center justify-center gap-2 py-10 bg-background border-2 border-dashed border-border rounded-lg text-muted-foreground hover:border-primary/50 hover:text-primary transition-all"
                >
                  <Upload size={28} />
                  <span className="text-sm font-semibold">Click to upload proof image</span>
                  <span className="text-xs">JPG, PNG or WEBP up to 5MB</span>
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                className="hidden"
              />
            </div>

            {error && (
              <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3">
                <p className="text-sm text-red-400 font-semibold">{error}</p>
              </div>
            )}
            {success && (
              <div className="flex items-center gap-2 bg-green-500/10 border border-green-500/30 rounded-lg p-3">
                <CheckCircle2 size={18} className="text-green-400 shrink-0" />
                <p className="text-sm text-green-400 font-semibold">
                  Proof submitted. Your deposit is now pending review.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 py-3 bg-primary text-primary-foreground rounded-lg font-bold hover:opacity-90 transition-all disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader size={18} className="animate-spin" /> Submitting...
                </>
              ) : (
                'Submit Proof of Payment'
              )}
            </button>
          </form>
        </div>
      </div>

      {/* My submissions */}
      <div className="lg:col-span-1">
        <div className="bg-card border border-border rounded-xl p-6 h-full">
          <h3 className="font-bold text-foreground mb-4">My Deposit Submissions</h3>

          {loadingList ? (
            <div className="flex items-center justify-center py-10">
              <Loader size={22} className="text-primary animate-spin" />
            </div>
          ) : submissions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <ImageIcon size={28} className="text-muted-foreground mb-2" />
              <p className="text-sm text-muted-foreground">No submissions yet</p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[28rem] overflow-y-auto pr-1">
              {submissions.map((s) => (
                <div key={s.id} className="bg-background border border-border rounded-lg p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-foreground">
                      ${Number(s.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                    <StatusBadge status={s.status} />
                  </div>
                  <div className="text-xs text-muted-foreground space-y-1">
                    <p>
                      {s.coin || '—'}
                      {s.network ? ` · ${s.network}` : ''}
                    </p>
                    {s.tx_hash && <p className="font-mono truncate">{s.tx_hash}</p>}
                    {s.created_at && <p>{new Date(s.created_at).toLocaleString()}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
