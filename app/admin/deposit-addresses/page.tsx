'use client';

import { useState, useEffect, useCallback } from 'react';
import { 
  Wallet, 
  Plus, 
  RefreshCw, 
  Copy, 
  Check, 
  Pencil, 
  Trash2, 
  X,
  AlertTriangle,
  Loader
} from 'lucide-react';

interface DepositAddress {
  id: string;
  coin: string;
  network: string;
  address: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

const COINS = [
  'BTC', 'ETH', 'USDT', 'USDC', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'MATIC', 'LTC'
];

const NETWORKS: Record<string, string[]> = {
  BTC: ['Bitcoin'],
  ETH: ['Ethereum (ERC20)'],
  USDT: ['TRC20 (Tron)', 'ERC20 (Ethereum)', 'BEP20 (BSC)', 'Solana (SPL)'],
  USDC: ['Base', 'ERC20 (Ethereum)', 'BEP20 (BSC)', 'Solana (SPL)', 'TRC20 (Tron)'],
  SOL: ['Solana'],
  BNB: ['BNB Smart Chain (BEP20)'],
  XRP: ['Ripple'],
  DOGE: ['Dogecoin'],
  ADA: ['Cardano'],
  MATIC: ['Polygon'],
  LTC: ['Litecoin'],
};

const COIN_COLORS: Record<string, string> = {
  BTC: 'from-orange-400 to-orange-600',
  ETH: 'from-blue-400 to-blue-600',
  USDT: 'from-green-400 to-green-600',
  USDC: 'from-sky-400 to-sky-600',
  SOL: 'from-purple-400 to-purple-600',
  BNB: 'from-yellow-400 to-yellow-600',
  XRP: 'from-gray-400 to-gray-600',
  DOGE: 'from-amber-400 to-amber-600',
  ADA: 'from-blue-500 to-blue-700',
  MATIC: 'from-violet-400 to-violet-600',
  LTC: 'from-gray-300 to-gray-500',
};

export default function AdminDepositAddressesPage() {
  const [addresses, setAddresses] = useState<DepositAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingAddress, setEditingAddress] = useState<DepositAddress | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Form state
  const [formCoin, setFormCoin] = useState('BTC');
  const [formNetwork, setFormNetwork] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchAddresses = useCallback(async () => {
    try {
      setLoading(true);
      const response = await fetch('/api/admin/deposit-addresses', {
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Failed to fetch addresses');
      }

      const data = await response.json();
      setAddresses(data);
    } catch (error) {
      console.error('Error fetching addresses:', error);
      setErrorMsg('Failed to load deposit addresses');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAddresses();
  }, [fetchAddresses]);

  useEffect(() => {
    // Set default network when coin changes
    const networks = NETWORKS[formCoin];
    if (networks && networks.length > 0 && !networks.includes(formNetwork)) {
      setFormNetwork(networks[0]);
    }
  }, [formCoin, formNetwork]);

  const handleCopy = (address: string, id: string) => {
    navigator.clipboard.writeText(address);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const resetForm = () => {
    setFormCoin('BTC');
    setFormNetwork(NETWORKS['BTC'][0]);
    setFormAddress('');
    setEditingAddress(null);
    setShowAddModal(false);
  };

  const openEditModal = (address: DepositAddress) => {
    setEditingAddress(address);
    setFormCoin(address.coin);
    setFormNetwork(address.network);
    setFormAddress(address.address);
    setShowAddModal(true);
  };

  const handleSave = async () => {
    if (!formCoin || !formNetwork || !formAddress.trim()) {
      setErrorMsg('Please fill in all fields');
      return;
    }

    setSaving(true);
    setErrorMsg('');

    try {
      if (editingAddress) {
        // Update existing
        const response = await fetch('/api/admin/deposit-addresses', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            id: editingAddress.id,
            coin: formCoin,
            network: formNetwork,
            address: formAddress.trim(),
          }),
        });

        if (!response.ok) {
          throw new Error('Failed to update address');
        }

        setSuccessMsg('Address updated successfully');
      } else {
        // Create new
        const response = await fetch('/api/admin/deposit-addresses', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            coin: formCoin,
            network: formNetwork,
            address: formAddress.trim(),
          }),
        });

        if (!response.ok) {
          throw new Error('Failed to create address');
        }

        setSuccessMsg('Address added successfully');
      }

      resetForm();
      fetchAddresses();
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (error) {
      console.error('Error saving address:', error);
      setErrorMsg('Failed to save address');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (address: DepositAddress) => {
    try {
      const response = await fetch('/api/admin/deposit-addresses', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          id: address.id,
          is_active: !address.is_active,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to update address');
      }

      setSuccessMsg(`Address ${!address.is_active ? 'activated' : 'deactivated'} successfully`);
      fetchAddresses();
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (error) {
      console.error('Error toggling address:', error);
      setErrorMsg('Failed to update address status');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this address?')) {
      return;
    }

    try {
      const response = await fetch(`/api/admin/deposit-addresses?id=${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Failed to delete address');
      }

      setSuccessMsg('Address deleted successfully');
      fetchAddresses();
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (error) {
      console.error('Error deleting address:', error);
      setErrorMsg('Failed to delete address');
    }
  };

  // Group addresses by coin
  const groupedAddresses = addresses.reduce<Record<string, DepositAddress[]>>((acc, addr) => {
    if (!acc[addr.coin]) {
      acc[addr.coin] = [];
    }
    acc[addr.coin].push(addr);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-amber-500 to-orange-600 rounded-lg flex items-center justify-center">
            <Wallet size={20} className="text-white" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-foreground">Deposit Addresses</h1>
            <p className="text-muted-foreground text-sm">Manage cryptocurrency deposit addresses for users</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchAddresses}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 border border-border rounded-lg hover:bg-primary/10 transition-all text-sm font-semibold text-muted-foreground hover:text-primary"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
          <button
            onClick={() => {
              resetForm();
              setShowAddModal(true);
            }}
            className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-all text-sm font-bold"
          >
            <Plus size={16} />
            Add Address
          </button>
        </div>
      </div>

      {/* Messages */}
      {errorMsg && (
        <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4 flex items-center gap-3">
          <AlertTriangle size={18} className="text-destructive shrink-0" />
          <p className="text-sm font-semibold text-destructive">{errorMsg}</p>
          <button onClick={() => setErrorMsg('')} className="ml-auto text-destructive hover:text-destructive/80">
            <X size={16} />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-4 flex items-center gap-3">
          <Check size={18} className="text-green-400 shrink-0" />
          <p className="text-sm font-semibold text-green-400">{successMsg}</p>
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader size={32} className="text-muted-foreground animate-spin" />
        </div>
      ) : addresses.length === 0 ? (
        <div className="bg-card border border-border rounded-xl p-12 text-center">
          <Wallet size={48} className="text-muted-foreground/30 mx-auto mb-4" />
          <h3 className="text-lg font-bold text-foreground mb-2">No deposit addresses</h3>
          <p className="text-muted-foreground text-sm mb-4">Add your first deposit address to get started</p>
          <button
            onClick={() => setShowAddModal(true)}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-all text-sm font-bold"
          >
            Add Address
          </button>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-6">
          {Object.entries(groupedAddresses).map(([coin, coinAddresses]) => (
            <div key={coin} className="bg-card border border-border rounded-xl overflow-hidden">
              {/* Coin Header */}
              <div className="p-4 border-b border-border flex items-center gap-3">
                <div className={`w-10 h-10 bg-gradient-to-br ${COIN_COLORS[coin] || 'from-gray-400 to-gray-600'} rounded-full flex items-center justify-center text-white font-bold text-sm`}>
                  {coin.slice(0, 2)}
                </div>
                <div>
                  <h3 className="font-bold text-foreground">{coin}</h3>
                  <p className="text-xs text-muted-foreground">{coinAddresses.length} network{coinAddresses.length !== 1 ? 's' : ''} configured</p>
                </div>
              </div>

              {/* Addresses */}
              <div className="p-4 space-y-3">
                {coinAddresses.map((addr) => (
                  <div
                    key={addr.id}
                    className={`p-4 rounded-lg border transition-all ${
                      addr.is_active 
                        ? 'border-border bg-background' 
                        : 'border-border/50 bg-background/50 opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-foreground">{addr.network}</span>
                        {addr.is_active ? (
                          <span className="px-2 py-0.5 bg-green-500/20 text-green-400 text-xs font-bold rounded-full">Active</span>
                        ) : (
                          <span className="px-2 py-0.5 bg-gray-500/20 text-gray-400 text-xs font-bold rounded-full">Inactive</span>
                        )}
                      </div>
                      <button
                        onClick={() => handleToggleActive(addr)}
                        className={`relative w-10 h-5 rounded-full transition-all ${
                          addr.is_active ? 'bg-primary' : 'bg-muted'
                        }`}
                      >
                        <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${
                          addr.is_active ? 'left-5' : 'left-0.5'
                        }`} />
                      </button>
                    </div>
                    
                    <div className="font-mono text-xs text-muted-foreground break-all mb-3">
                      {addr.address}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleCopy(addr.address, addr.id)}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 bg-primary/10 text-primary rounded-lg hover:bg-primary/20 transition-all text-xs font-semibold"
                      >
                        {copiedId === addr.id ? <Check size={12} /> : <Copy size={12} />}
                        {copiedId === addr.id ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        onClick={() => openEditModal(addr)}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 bg-muted text-muted-foreground rounded-lg hover:bg-primary/10 hover:text-primary transition-all text-xs font-semibold"
                      >
                        <Pencil size={12} />
                        Edit
                      </button>
                      <button
                        onClick={() => handleDelete(addr.id)}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 bg-destructive/10 text-destructive rounded-lg hover:bg-destructive/20 transition-all text-xs font-semibold"
                      >
                        <Trash2 size={12} />
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-card border border-border rounded-xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-border">
              <div>
                <h2 className="font-bold text-lg text-foreground">
                  {editingAddress ? 'Edit Deposit Address' : 'Add New Deposit Address'}
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {editingAddress ? 'Update the deposit address details' : 'Add a new cryptocurrency deposit address for users'}
                </p>
              </div>
              <button
                onClick={resetForm}
                className="p-2 hover:bg-muted rounded-lg transition-all text-muted-foreground"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Coin Select */}
              <div>
                <label className="block text-sm font-semibold text-muted-foreground mb-2">Coin</label>
                <select
                  value={formCoin}
                  onChange={(e) => setFormCoin(e.target.value)}
                  className="w-full px-4 py-3 bg-background border border-border rounded-lg text-foreground focus:border-primary focus:outline-none transition-all font-semibold"
                >
                  <option value="">Select coin</option>
                  {COINS.map((coin) => (
                    <option key={coin} value={coin}>{coin}</option>
                  ))}
                </select>
              </div>

              {/* Network Select */}
              <div>
                <label className="block text-sm font-semibold text-muted-foreground mb-2">Network</label>
                <select
                  value={formNetwork}
                  onChange={(e) => setFormNetwork(e.target.value)}
                  className="w-full px-4 py-3 bg-background border border-border rounded-lg text-foreground focus:border-primary focus:outline-none transition-all font-semibold"
                  disabled={!formCoin}
                >
                  <option value="">Select network</option>
                  {formCoin && NETWORKS[formCoin]?.map((network) => (
                    <option key={network} value={network}>{network}</option>
                  ))}
                </select>
              </div>

              {/* Address Input */}
              <div>
                <label className="block text-sm font-semibold text-muted-foreground mb-2">Wallet Address</label>
                <input
                  type="text"
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  placeholder="Enter wallet address"
                  className="w-full px-4 py-3 bg-background border border-border rounded-lg text-foreground placeholder-muted-foreground focus:border-primary focus:outline-none transition-all font-mono text-sm"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 p-5 border-t border-border">
              <button
                onClick={resetForm}
                className="flex-1 px-4 py-3 border border-border rounded-lg font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-all"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving || !formCoin || !formNetwork || !formAddress.trim()}
                className="flex-1 px-4 py-3 bg-primary text-primary-foreground rounded-lg font-bold hover:bg-primary/90 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {saving && <Loader size={16} className="animate-spin" />}
                {editingAddress ? 'Update Address' : 'Add Address'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
