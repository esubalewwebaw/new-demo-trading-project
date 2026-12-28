'use client';

import { useState, useEffect } from 'react';
import { Send, History, ArrowRight, Plus, X, AlertCircle, CheckCircle, Loader } from 'lucide-react';

interface Transfer {
  id: string;
  from_account: 'demo' | 'live';
  to_account: 'demo' | 'live';
  amount: number;
  status: 'completed' | 'pending' | 'failed';
  created_at: string;
}

export default function TransfersPage() {
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [formData, setFormData] = useState({
    from_account: 'demo',
    to_account: 'live',
    amount: '',
  });
  const [message, setMessage] = useState('');

  // Fetch transfers from localStorage (simulating Supabase)
  useEffect(() => {
    const fetchTransfers = async () => {
      try {
        // Simulate API call
        const stored = localStorage.getItem('account_transfers');
        setTransfers(stored ? JSON.parse(stored) : []);
      } catch (error) {
        console.error('[v0] Error fetching transfers:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchTransfers();
  }, []);

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.amount || parseFloat(formData.amount) <= 0) {
      setMessage('Please enter a valid amount');
      setTimeout(() => setMessage(''), 3000);
      return;
    }

    if (formData.from_account === formData.to_account) {
      setMessage('From and To accounts must be different');
      setTimeout(() => setMessage(''), 3000);
      return;
    }

    try {
      const newTransfer: Transfer = {
        id: `TRF-${Date.now()}`,
        from_account: formData.from_account as 'demo' | 'live',
        to_account: formData.to_account as 'demo' | 'live',
        amount: parseFloat(formData.amount),
        status: 'completed',
        created_at: new Date().toISOString(),
      };

      const updatedTransfers = [newTransfer, ...transfers];
      setTransfers(updatedTransfers);
      localStorage.setItem('account_transfers', JSON.stringify(updatedTransfers));

      setMessage('Transfer completed successfully!');
      setFormData({ from_account: 'demo', to_account: 'live', amount: '' });
      setShowTransferModal(false);
      setTimeout(() => setMessage(''), 3000);
    } catch (error) {
      console.error('[v0] Transfer error:', error);
      setMessage('Failed to complete transfer');
      setTimeout(() => setMessage(''), 3000);
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircle className="text-green-400" size={16} />;
      case 'pending':
        return <AlertCircle className="text-yellow-400" size={16} />;
      case 'failed':
        return <X className="text-red-400" size={16} />;
      default:
        return null;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed':
        return 'bg-green-500/20 text-green-400 border-green-500/30';
      case 'pending':
        return 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30';
      case 'failed':
        return 'bg-red-500/20 text-red-400 border-red-500/30';
      default:
        return 'bg-muted text-muted-foreground';
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen gap-3">
        <Loader size={32} className="text-muted-foreground/30 animate-spin" />
        <p className="text-muted-foreground font-semibold">Loading transfers...</p>
      </div>
    );
  }

  const totalTransferred = transfers
    .filter(t => t.status === 'completed')
    .reduce((sum, t) => sum + t.amount, 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-2 mb-8">
        <h1 className="text-4xl font-bold text-foreground">Transfers</h1>
        <p className="text-muted-foreground">Transfer funds between your Demo and Live accounts</p>
      </div>

      {/* Action Buttons */}
      <div className="flex gap-4 flex-wrap">
        <button
          onClick={() => setShowTransferModal(true)}
          className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-primary to-secondary text-white rounded-lg font-bold hover:shadow-lg hover:shadow-primary/50 transition-all transform hover:scale-105"
        >
          <Plus size={18} /> New Transfer
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-card border border-border rounded-xl p-6 hover:shadow-lg hover:shadow-primary/10 transition-all duration-300">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground font-semibold mb-2">Total Transferred</p>
              <p className="text-3xl font-bold text-primary">${totalTransferred.toFixed(2)}</p>
            </div>
            <ArrowRight size={40} className="text-primary/20" />
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-6 hover:shadow-lg hover:shadow-primary/10 transition-all duration-300">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground font-semibold mb-2">Total Transfers</p>
              <p className="text-3xl font-bold text-secondary">{transfers.length}</p>
            </div>
            <History size={40} className="text-secondary/20" />
          </div>
        </div>
      </div>

      {/* Transfer History */}
      <div className="bg-card border border-border rounded-xl overflow-hidden hover:shadow-lg hover:shadow-primary/10 transition-all duration-300">
        <div className="p-6 border-b border-border/50">
          <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
            <History size={20} /> Transfer History
          </h3>
        </div>

        {transfers.length === 0 ? (
          <div className="p-16 text-center">
            <Send size={40} className="text-muted-foreground/30 mx-auto mb-4" />
            <p className="text-muted-foreground font-semibold">No transfers yet</p>
            <p className="text-sm text-muted-foreground">Start by creating a new transfer</p>
          </div>
        ) : (
          <div className="divide-y divide-border/30">
            {transfers.map((transfer) => (
              <div
                key={transfer.id}
                className="p-6 hover:bg-primary/5 transition-all duration-300 group"
              >
                <div className="flex items-center justify-between flex-wrap gap-4">
                  <div className="flex items-center gap-4 flex-1 min-w-max">
                    <div className="flex items-center gap-2">
                      {getStatusIcon(transfer.status)}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-semibold text-foreground">{transfer.from_account.toUpperCase()}</span>
                        <ArrowRight size={14} className="text-muted-foreground" />
                        <span className="font-semibold text-foreground">{transfer.to_account.toUpperCase()}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {new Date(transfer.created_at).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <p className="text-xl font-bold text-foreground">${transfer.amount.toFixed(2)}</p>
                      <span className={`inline-block px-3 py-1 rounded-lg border text-xs font-bold capitalize ${getStatusColor(transfer.status)}`}>
                        {transfer.status}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Transfer Modal */}
      {showTransferModal && (
        <>
          <div
            className="fixed inset-0 bg-black/50 z-40 backdrop-blur-sm"
            onClick={() => setShowTransferModal(false)}
          />

          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="bg-card border border-border rounded-2xl max-w-md w-full shadow-2xl animate-in fade-in scale-in">
              <div className="bg-gradient-to-r from-primary/10 to-secondary/10 border-b border-border p-6 flex items-center justify-between">
                <h2 className="text-2xl font-bold text-foreground">New Transfer</h2>
                <button
                  onClick={() => setShowTransferModal(false)}
                  className="p-2 text-muted-foreground hover:text-foreground hover:bg-background rounded-lg transition-all"
                >
                  <X size={24} />
                </button>
              </div>

              <form onSubmit={handleTransfer} className="p-6 space-y-4">
                {/* From Account */}
                <div>
                  <label className="text-sm font-semibold text-foreground mb-2 block">From Account</label>
                  <select
                    value={formData.from_account}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        from_account: e.target.value as 'demo' | 'live',
                      })
                    }
                    className="w-full px-4 py-2 bg-background border border-border rounded-lg hover:border-primary/50 focus:border-primary focus:outline-none transition-all text-foreground font-semibold"
                  >
                    <option value="demo">Demo Account</option>
                    <option value="live">Live Account</option>
                  </select>
                </div>

                {/* To Account */}
                <div>
                  <label className="text-sm font-semibold text-foreground mb-2 block">To Account</label>
                  <select
                    value={formData.to_account}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        to_account: e.target.value as 'demo' | 'live',
                      })
                    }
                    className="w-full px-4 py-2 bg-background border border-border rounded-lg hover:border-primary/50 focus:border-primary focus:outline-none transition-all text-foreground font-semibold"
                  >
                    <option value="demo">Demo Account</option>
                    <option value="live">Live Account</option>
                  </select>
                </div>

                {/* Amount */}
                <div>
                  <label className="text-sm font-semibold text-foreground mb-2 block">Amount</label>
                  <input
                    type="number"
                    value={formData.amount}
                    onChange={(e) =>
                      setFormData({ ...formData, amount: e.target.value })
                    }
                    placeholder="Enter amount"
                    step="0.01"
                    min="0"
                    className="w-full px-4 py-2 bg-background border border-border rounded-lg hover:border-primary/50 focus:border-primary focus:outline-none transition-all text-foreground placeholder-muted-foreground font-semibold"
                  />
                </div>

                {message && (
                  <div className={`px-4 py-3 rounded-lg text-sm font-semibold ${
                    message.includes('successfully')
                      ? 'bg-green-500/20 border border-green-500/50 text-green-400'
                      : 'bg-red-500/20 border border-red-500/50 text-red-400'
                  }`}>
                    {message}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full px-6 py-3 bg-primary text-white rounded-lg font-bold hover:bg-primary/80 hover:shadow-lg hover:shadow-primary/50 transition-all transform hover:scale-105"
                >
                  Transfer Now
                </button>
              </form>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
