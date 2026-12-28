'use client';

import { useState, useEffect } from 'react';
import { ArrowRightLeft, Check, AlertTriangle, RefreshCw } from 'lucide-react';

type AccountType = 'live' | 'demo';

export default function TransferPage() {
  const [fromAccount, setFromAccount] = useState<AccountType>('live');
  const [toAccount, setToAccount] = useState<AccountType>('demo');
  const [amount, setAmount] = useState('');
  const [fundsPassword, setFundsPassword] = useState('');
  const [liveBalance, setLiveBalance] = useState(0);
  const [demoBalance, setDemoBalance] = useState(0);
  const [loadingBalances, setLoadingBalances] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [transferDetails, setTransferDetails] = useState<{
    from: AccountType;
    to: AccountType;
    amount: string;
    txId: string;
    newFromBalance: number;
    newToBalance: number;
  } | null>(null);

  const fromBalance = fromAccount === 'live' ? liveBalance : demoBalance;

  const fetchBalances = async () => {
    try {
      const res = await fetch('/api/user/trading-accounts');
      if (!res.ok) return;
      const accounts: { account_type: string; balance: number }[] = await res.json();
      for (const acc of accounts) {
        if (acc.account_type === 'live') setLiveBalance(Number(acc.balance));
        if (acc.account_type === 'demo') setDemoBalance(Number(acc.balance));
      }
    } catch {
      // ignore
    } finally {
      setLoadingBalances(false);
    }
  };

  useEffect(() => {
    fetchBalances();
  }, []);

  const swapAccounts = () => {
    setFromAccount(toAccount);
    setToAccount(fromAccount);
    setAmount('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!amount || Number(amount) <= 0) {
      setError('Please enter a valid amount');
      return;
    }
    if (Number(amount) > fromBalance) {
      setError('Insufficient balance');
      return;
    }
    if (!fundsPassword) {
      setError('Please enter your funds password');
      return;
    }

    setSubmitting(true);

    try {
      const res = await fetch('/api/user/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromAccountType: fromAccount,
          toAccountType: toAccount,
          amount: Number(amount),
          fundPassword: fundsPassword,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Transfer failed. Please try again.');
        return;
      }

      const txId = `TXF-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

      setTransferDetails({
        from: fromAccount,
        to: toAccount,
        amount,
        txId,
        newFromBalance: data.fromBalance,
        newToBalance: data.toBalance,
      });

      // Update local balance states
      if (fromAccount === 'live') {
        setLiveBalance(data.fromBalance);
        setDemoBalance(data.toBalance);
      } else {
        setDemoBalance(data.fromBalance);
        setLiveBalance(data.toBalance);
      }

      setSubmitted(true);
    } catch {
      setError('Transfer failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted && transferDetails) {
    return (
      <div className="space-y-6">
        <div className="space-y-2 mb-8">
          <h1 className="text-4xl font-bold text-foreground">Transfer</h1>
        </div>
        <div className="max-w-lg mx-auto text-center space-y-6">
          <div className="w-20 h-20 bg-green-500/20 rounded-full flex items-center justify-center mx-auto">
            <Check size={40} className="text-green-400" />
          </div>
          <h2 className="text-2xl font-bold text-foreground">Transfer Successful</h2>
          <p className="text-muted-foreground">
            <span className="text-primary font-semibold">${Number(transferDetails.amount).toFixed(2)} USD</span> moved from{' '}
            <span className="capitalize font-semibold text-foreground">{transferDetails.from}</span> to{' '}
            <span className="capitalize font-semibold text-foreground">{transferDetails.to}</span> account.
          </p>
          <div className="bg-card border border-border rounded-xl p-4 text-sm space-y-2">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Transaction ID</span>
              <span className="font-semibold text-foreground font-mono text-xs">{transferDetails.txId}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">From Account</span>
              <span className="font-semibold text-foreground capitalize">{transferDetails.from}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">To Account</span>
              <span className="font-semibold text-foreground capitalize">{transferDetails.to}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Amount</span>
              <span className="font-semibold text-primary">${Number(transferDetails.amount).toFixed(2)} USD</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Status</span>
              <span className="font-semibold text-green-400">Completed</span>
            </div>
            <div className="flex justify-between border-t border-border pt-2">
              <span className="text-muted-foreground capitalize">{transferDetails.from} balance remaining</span>
              <span className="font-semibold text-foreground">${Number(transferDetails.newFromBalance).toFixed(2)} USD</span>
            </div>
          </div>
          <button
            onClick={() => {
              setSubmitted(false);
              setTransferDetails(null);
              setAmount('');
              setFundsPassword('');
              setError('');
            }}
            className="px-6 py-3 bg-primary text-primary-foreground rounded-lg font-semibold hover:bg-primary/80 transition-all"
          >
            New Transfer
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2 mb-8">
        <h1 className="text-4xl font-bold text-foreground">Transfer</h1>
        <p className="text-muted-foreground">Move funds between your Live and Demo accounts instantly</p>
      </div>

      {/* Balance Cards */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-primary/10 border border-primary/30 rounded-xl p-5">
          <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wide mb-1">Live Account</p>
          {loadingBalances ? (
            <div className="h-8 w-24 bg-muted animate-pulse rounded" />
          ) : (
            <p className="text-2xl font-bold text-foreground">${liveBalance.toFixed(2)}</p>
          )}
        </div>
        <div className="bg-card border border-border rounded-xl p-5">
          <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wide mb-1">Demo Account</p>
          {loadingBalances ? (
            <div className="h-8 w-24 bg-muted animate-pulse rounded" />
          ) : (
            <p className="text-2xl font-bold text-foreground">${demoBalance.toFixed(2)}</p>
          )}
        </div>
      </div>

      <div className="max-w-2xl mx-auto">
        <div className="bg-card border border-border rounded-xl p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center">
              <ArrowRightLeft size={24} className="text-primary" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-foreground">Account Transfer</h2>
              <p className="text-sm text-muted-foreground">Move funds between your Live and Demo accounts</p>
            </div>
          </div>

          {error && (
            <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3 mb-6 text-destructive text-sm font-semibold">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* From / To selector */}
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">From</label>
                <div className="px-4 py-3 bg-background border border-primary/50 rounded-lg text-foreground font-semibold capitalize">
                  {fromAccount} account
                  <span className="ml-2 text-sm text-muted-foreground font-normal">
                    (${fromBalance.toFixed(2)})
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={swapAccounts}
                className="mt-5 p-2 rounded-full border border-border bg-background hover:bg-muted transition-all"
                title="Swap accounts"
              >
                <RefreshCw size={16} className="text-muted-foreground" />
              </button>

              <div className="flex-1">
                <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">To</label>
                <div className="px-4 py-3 bg-background border border-border rounded-lg text-foreground font-semibold capitalize">
                  {toAccount} account
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-foreground mb-2">Amount (USD)</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground font-semibold">$</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full pl-8 pr-16 py-3 bg-background border border-border rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
                />
                <button
                  type="button"
                  onClick={() => setAmount(fromBalance.toFixed(2))}
                  className="absolute right-3 top-1/2 -translate-y-1/2 px-2 py-1 text-xs font-semibold text-primary bg-primary/10 rounded hover:bg-primary/20 transition-all"
                >
                  MAX
                </button>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Available: <span className="text-primary font-semibold">${fromBalance.toFixed(2)}</span>
              </p>
            </div>

            <div>
              <label className="block text-sm font-semibold text-foreground mb-2">Funds Password</label>
              <input
                type="password"
                value={fundsPassword}
                onChange={(e) => setFundsPassword(e.target.value)}
                placeholder="Enter your funds password"
                className="w-full px-4 py-3 bg-background border border-border rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
              />
            </div>

            {/* Summary */}
            <div className="bg-background border border-border rounded-lg p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Transfer Amount</span>
                <span className="font-semibold text-foreground">${amount ? Number(amount).toFixed(2) : '0.00'} USD</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Transfer Fee</span>
                <span className="font-semibold text-green-400">Free</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2">
                <span className="text-muted-foreground capitalize">{toAccount} account receives</span>
                <span className="font-bold text-primary">${amount ? Number(amount).toFixed(2) : '0.00'} USD</span>
              </div>
            </div>

            <div className="bg-blue-500/5 border border-blue-500/20 rounded-lg p-4 flex items-start gap-3">
              <AlertTriangle size={18} className="text-blue-400 flex-shrink-0 mt-0.5" />
              <p className="text-xs text-muted-foreground">
                Transfers between your Live and Demo accounts are instant and free. Your funds password is required to authorize the transfer.
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting || !amount || !fundsPassword}
              className="w-full py-3 bg-primary text-primary-foreground font-semibold rounded-lg hover:bg-primary/80 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? 'Processing...' : 'Confirm Transfer'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
