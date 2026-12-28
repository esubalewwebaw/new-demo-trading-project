'use client';

import { useState, useEffect, useCallback } from 'react';
import { Copy, Check, ChevronDown, Loader } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import DepositProofSection from '@/components/DepositProofSection';

interface DepositMethod {
  id: string;
  coin: string;
  network: string;
  address: string;
}

// Fallback addresses in case API fails
const fallbackMethods: DepositMethod[] = [
  { id: 'btc', coin: 'BTC', network: 'Bitcoin', address: 'bc1q8puzedx6xfgjufmkhkktxw3vupjdm969v7etkt' },
  { id: 'eth', coin: 'ETH', network: 'Ethereum (ERC20)', address: '0x3350480dc37edf4e9D303683EaBe14E0076804FE' },
  { id: 'sol', coin: 'SOL', network: 'Solana', address: '2aJEE3aswRL9XjfZBfMAAVC6aYzUmouMF1EpQSwRUebY' },
  { id: 'bnb', coin: 'BNB', network: 'BEP20 (BSC)', address: '0x3350480dc37edf4e9D303683EaBe14E0076804FE' },
  { id: 'usdt-tron', coin: 'USDT', network: 'TRC20 (Tron)', address: 'TCoHt2MZUyGfFqmDgmj3v2miW9wY8EWDaK' },
];

const coins = [
  { name: 'BTC',  label: 'Bitcoin (BTC)',     color: 'from-orange-400 to-orange-600' },
  { name: 'ETH',  label: 'Ethereum (ETH)',    color: 'from-blue-400 to-blue-600' },
  { name: 'SOL',  label: 'Solana (SOL)',      color: 'from-purple-400 to-purple-600' },
  { name: 'BNB',  label: 'BNB',               color: 'from-yellow-400 to-yellow-600' },
  { name: 'USDT', label: 'Tether (USDT)',     color: 'from-green-400 to-green-600' },
  { name: 'USDC', label: 'USD Coin (USDC)',   color: 'from-sky-400 to-sky-600' },
  { name: 'XRP',  label: 'Ripple (XRP)',      color: 'from-gray-400 to-gray-600' },
  { name: 'DOGE', label: 'Dogecoin (DOGE)',   color: 'from-amber-400 to-amber-600' },
  { name: 'ADA',  label: 'Cardano (ADA)',     color: 'from-blue-500 to-blue-700' },
  { name: 'MATIC', label: 'Polygon (MATIC)', color: 'from-violet-400 to-violet-600' },
  { name: 'LTC',  label: 'Litecoin (LTC)',    color: 'from-gray-300 to-gray-500' },
];

const arrivalTime: Record<string, string> = {
  BTC: '~30 min', ETH: '~5 min', SOL: '~1 min',
  BNB: '~3 min',  USDT: '~5 min', USDC: '~5 min',
  XRP: '~1 min', DOGE: '~10 min', ADA: '~5 min',
  MATIC: '~5 min', LTC: '~10 min',
};
const confirmations: Record<string, string> = {
  BTC: '3', ETH: '12', SOL: '1', BNB: '15', USDT: '12', USDC: '12',
  XRP: '1', DOGE: '6', ADA: '15', MATIC: '128', LTC: '6',
};

export default function DepositPage() {
  const [depositMethods, setDepositMethods] = useState<DepositMethod[]>(fallbackMethods);
  const [loading, setLoading] = useState(true);
  const [selectedCoin, setSelectedCoin] = useState('BTC');
  const [selectedMethod, setSelectedMethod] = useState<DepositMethod | null>(null);
  const [copied, setCopied] = useState(false);
  const [showCoinDropdown, setShowCoinDropdown] = useState(false);

  // Fetch deposit addresses from database
  const fetchAddresses = useCallback(async () => {
    try {
      const response = await fetch('/api/deposit-addresses');
      if (response.ok) {
        const data = await response.json();
        if (data && data.length > 0) {
          setDepositMethods(data);
          // Update selected method if current coin is available
          const methods = data.filter((m: DepositMethod) => m.coin === selectedCoin);
          if (methods.length > 0) {
            setSelectedMethod(methods[0]);
          } else {
            // Select first available coin
            const firstCoin = data[0]?.coin || 'BTC';
            setSelectedCoin(firstCoin);
            setSelectedMethod(data[0]);
          }
        }
      }
    } catch (error) {
      console.error('Error fetching deposit addresses:', error);
      // Keep using fallback methods
    } finally {
      setLoading(false);
    }
  }, [selectedCoin]);

  useEffect(() => {
    fetchAddresses();
    // Refresh addresses every 30 seconds to pick up admin changes
    const interval = setInterval(fetchAddresses, 30000);
    return () => clearInterval(interval);
  }, [fetchAddresses]);

  // Set initial selected method when methods load
  useEffect(() => {
    if (!selectedMethod && depositMethods.length > 0) {
      const btcMethod = depositMethods.find(m => m.coin === 'BTC');
      setSelectedMethod(btcMethod || depositMethods[0]);
    }
  }, [depositMethods, selectedMethod]);

  const availableMethods = depositMethods.filter(m => m.coin === selectedCoin);

  const handleCoinChange = (coin: string) => {
    setSelectedCoin(coin);
    const methods = depositMethods.filter(m => m.coin === coin);
    if (methods.length > 0) {
      setSelectedMethod(methods[0]);
    }
    setShowCoinDropdown(false);
    setCopied(false);
  };

  // Get unique coins from available methods
  const availableCoins = [...new Set(depositMethods.map(m => m.coin))];
  
  // Filter coins list to only show available ones
  const filteredCoins = coins.filter(c => availableCoins.includes(c.name));

  const handleCopy = () => {
    if (selectedMethod) {
      navigator.clipboard.writeText(selectedMethod.address);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const selectedCoinData = coins.find(c => c.name === selectedCoin);

  // Show loading state while fetching addresses
  if (loading || !selectedMethod) {
    return (
      <div className="space-y-6">
        <div className="space-y-1 mb-8">
          <h1 className="text-4xl font-bold text-foreground">Deposit</h1>
          <p className="text-muted-foreground">Send cryptocurrency to your Bit Trading account</p>
        </div>
        <div className="flex items-center justify-center py-20">
          <div className="flex flex-col items-center gap-3">
            <Loader size={32} className="text-primary animate-spin" />
            <p className="text-muted-foreground font-semibold">Loading deposit addresses...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-1 mb-8">
        <h1 className="text-4xl font-bold text-foreground">Deposit</h1>
        <p className="text-muted-foreground">Send cryptocurrency to your Bit Trading account</p>
      </div>

      {/* Warning banner */}
      <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-4">
        <p className="text-sm text-yellow-400 font-semibold">
          Important: Only send the selected cryptocurrency to the address shown below.
          Sending the wrong coin or using the wrong network will result in permanent loss of funds.
        </p>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* ── Left column ── */}
        <div className="lg:col-span-1 space-y-4">
          {/* Coin selector */}
          <div className="bg-card border border-border rounded-xl p-6">
            <label className="block text-sm font-semibold text-muted-foreground mb-3">Select Coin</label>
            <div className="relative">
              <button
                onClick={() => setShowCoinDropdown(!showCoinDropdown)}
                className="w-full flex items-center justify-between px-4 py-3 bg-background border border-border rounded-lg hover:border-primary/50 transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 bg-gradient-to-br ${selectedCoinData?.color} rounded-full flex items-center justify-center text-white text-xs font-bold`}>
                    {selectedCoin[0]}
                  </div>
                  <div className="text-left">
                    <p className="font-semibold text-foreground">{selectedCoin}</p>
                    <p className="text-xs text-muted-foreground">{selectedCoinData?.label}</p>
                  </div>
                </div>
                <ChevronDown size={18} className={`text-muted-foreground transition-transform ${showCoinDropdown ? 'rotate-180' : ''}`} />
              </button>

              {showCoinDropdown && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-card border border-border rounded-lg shadow-xl z-20 overflow-hidden max-h-80 overflow-y-auto">
                  {filteredCoins.map((coin) => (
                    <button
                      key={coin.name}
                      onClick={() => handleCoinChange(coin.name)}
                      className={`w-full flex items-center gap-3 px-4 py-3 hover:bg-primary/10 transition-all ${
                        selectedCoin === coin.name ? 'bg-primary/10 text-primary' : 'text-foreground'
                      }`}
                    >
                      <div className={`w-8 h-8 bg-gradient-to-br ${coin.color} rounded-full flex items-center justify-center text-white text-xs font-bold`}>
                        {coin.name[0]}
                      </div>
                      <div className="text-left">
                        <p className="font-semibold">{coin.name}</p>
                        <p className="text-xs text-muted-foreground">{coin.label}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Network selector — only shown when coin has multiple networks */}
          {availableMethods.length > 1 && (
            <div className="bg-card border border-border rounded-xl p-6">
              <label className="block text-sm font-semibold text-muted-foreground mb-3">Select Network</label>
              <div className="space-y-2">
                {availableMethods.map((method) => (
                  <button
                    key={method.id}
                    onClick={() => { setSelectedMethod(method); setCopied(false); }}
                    className={`w-full text-left px-4 py-3 rounded-lg border transition-all ${
                      selectedMethod?.id === method.id
                        ? 'border-primary bg-primary/10 text-primary font-bold'
                        : 'border-border hover:border-primary/50 text-foreground hover:bg-primary/5'
                    }`}
                  >
                    <p className="font-semibold text-sm">{method.network}</p>
                    <p className="text-xs text-muted-foreground mt-0.5 truncate">{method.address}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Deposit info */}
          <div className="bg-card border border-border rounded-xl p-6 space-y-3">
            <h3 className="font-semibold text-foreground text-sm">Deposit Info</h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Minimum Deposit</span>
                <span className="font-semibold text-foreground">$100 USD</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Network Confirmations</span>
                <span className="font-semibold text-foreground">{confirmations[selectedCoin] ?? '12'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Expected Arrival</span>
                <span className="font-semibold text-foreground">{arrivalTime[selectedCoin] ?? '~5 min'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* ── Right column ── */}
        <div className="lg:col-span-2">
          <div className="bg-card border border-border rounded-xl p-8">
            <div className="text-center mb-8">
              <h2 className="text-xl font-bold text-foreground mb-1">
                {selectedCoin} Deposit Address
              </h2>
              <p className="text-sm text-muted-foreground">
                Network: <span className="text-primary font-semibold">{selectedMethod.network}</span>
              </p>
            </div>

            {/* Real QR code rendered from the address string */}
            <div className="flex flex-col items-center gap-4 mb-8">
              <div className="bg-white rounded-2xl p-4 shadow-lg inline-block">
                <QRCodeSVG
                  key={selectedMethod.address}
                  value={selectedMethod.address}
                  size={220}
                  level="M"
                  includeMargin={false}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Scan with your wallet app to get the address
              </p>
            </div>

            {/* Address display + copy button */}
            <div className="space-y-2">
              <label className="block text-sm font-semibold text-muted-foreground">Deposit Address</label>
              <div className="flex items-center gap-2">
                <div className="flex-1 bg-background border border-border rounded-lg px-4 py-3 font-mono text-sm text-foreground break-all select-all">
                  {selectedMethod.address}
                </div>
                <button
                  onClick={handleCopy}
                  title="Copy address"
                  className={`shrink-0 p-3 rounded-lg border transition-all ${
                    copied
                      ? 'bg-green-500/20 border-green-500/50 text-green-400'
                      : 'bg-primary/10 border-primary/30 text-primary hover:bg-primary/20'
                  }`}
                >
                  {copied ? <Check size={20} /> : <Copy size={20} />}
                </button>
              </div>
              {copied && (
                <p className="text-sm text-green-400 font-semibold">Address copied to clipboard</p>
              )}
            </div>

            {/* Security notice */}
            <div className="mt-6 bg-red-500/5 border border-red-500/20 rounded-lg p-4">
              <p className="text-sm text-red-400 font-semibold mb-2">Security Reminder</p>
              <ul className="text-xs text-muted-foreground space-y-1">
                <li>- Only send <span className="font-semibold text-foreground">{selectedCoin}</span> to this address on the <span className="font-semibold text-foreground">{selectedMethod.network}</span> network</li>
                <li>- Sending the wrong coin or using the wrong network will result in permanent loss of funds</li>
                <li>- Always verify the full address before sending — do not rely on the first/last characters only</li>
                <li>- After sending, your balance will be credited after network confirmations</li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* Proof of payment submission + history */}
      <DepositProofSection coin={selectedCoin} network={selectedMethod.network} />
    </div>
  );
}
