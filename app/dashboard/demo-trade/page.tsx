'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { Clock, TrendingUp, TrendingDown, Trophy, XCircle, Zap, AlertCircle, RotateCcw } from 'lucide-react';
import { useCryptoPrices } from '@/hooks/use-crypto-prices';

const BinanceChart = dynamic(() => import('@/components/BinanceChart'), { ssr: false });

interface MarketPair {
  symbol: string;
  price: number;
  change: string;
  volume: string;
}

interface TradeTier {
  duration: number;
  label: string;
  min: number;
  max: number | null;
  profit: number;
  description: string;
  quickAmounts: number[];
}

// Demo uses smaller tiers so it's approachable for practice
const DEMO_TRADE_TIERS: TradeTier[] = [
  { duration: 30, label: '30s', min: 10, max: 500, profit: 7.5, description: '$10 - $500', quickAmounts: [10, 50, 100, 500] },
  { duration: 60, label: '60s', min: 100, max: 2000, profit: 11.5, description: '$100 - $2K', quickAmounts: [100, 500, 1000, 2000] },
  { duration: 120, label: '120s', min: 500, max: 5000, profit: 15, description: '$500 - $5K', quickAmounts: [500, 1000, 2500, 5000] },
  { duration: 180, label: '180s', min: 1000, max: 10000, profit: 18, description: '$1K - $10K', quickAmounts: [1000, 2500, 5000, 10000] },
];

const FOREX_PAIRS: MarketPair[] = [
  { symbol: 'EUR/USD', price: 1.0850, change: '+0.15%', volume: '2.8B' },
  { symbol: 'GBP/USD', price: 1.2680, change: '+0.32%', volume: '1.9B' },
  { symbol: 'USD/JPY', price: 156.45, change: '-0.22%', volume: '2.2B' },
  { symbol: 'AUD/USD', price: 0.6420, change: '-0.18%', volume: '856M' },
  { symbol: 'USD/CAD', price: 1.4120, change: '+0.08%', volume: '1.3B' },
  { symbol: 'CHF/USD', price: 1.1250, change: '+0.12%', volume: '742M' },
];

const GOLD_PAIRS_BASE: MarketPair[] = [
  { symbol: 'GOLD', price: 3100.00, change: '+1.30%', volume: '1.2B' },
  { symbol: 'SILVER', price: 34.50, change: '+0.65%', volume: '456M' },
  { symbol: 'PLATINUM', price: 985.75, change: '-0.45%', volume: '178M' },
  { symbol: 'PALLADIUM', price: 960.40, change: '+2.12%', volume: '234M' },
  { symbol: 'COPPER', price: 5.45, change: '-0.32%', volume: '567M' },
  { symbol: 'CRUDE', price: 70.30, change: '+0.58%', volume: '3.1B' },
];

const MARKETS = [
  { name: 'Crypto' },
  { name: 'Forex' },
  { name: 'Gold' },
];

const DEMO_START_BALANCE = 10000;

export default function DemoTradePage() {
  const [activeMarket, setActiveMarket] = useState('Crypto');
  const [selectedPair, setSelectedPair] = useState('BTC');
  const [balance, setBalance] = useState(DEMO_START_BALANCE);
  const [tradeAmount, setTradeAmount] = useState('');
  const [selectedTierIndex, setSelectedTierIndex] = useState(0);
  const [isTrading, setIsTrading] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [entryPrice, setEntryPrice] = useState(0);
  const [currentPrice, setCurrentPrice] = useState(0);
  const [tradeDirection, setTradeDirection] = useState<'up' | 'down' | null>(null);
  const [tradeResult, setTradeResult] = useState<{ result: 'win' | 'loss'; profit: number } | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [tradeError, setTradeError] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const [awaitingDecision, setAwaitingDecision] = useState(false);

  const [livePrices, setLivePrices] = useState<Record<string, number>>({});
  const priceIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const countdownRef = useRef<NodeJS.Timeout | null>(null);
  const manualPollRef = useRef<NodeJS.Timeout | null>(null);
  const tradeCompletedRef = useRef(false);
  const pendingTradeResultRef = useRef<{ result: 'win' | 'loss'; profit: number } | null>(null);

  const [recentTrades, setRecentTrades] = useState<any[]>([]);
  const [activeTrades, setActiveTrades] = useState<any[]>([]);

  const { prices: apiPrices = {} } = useCryptoPrices();
  const currentTier = DEMO_TRADE_TIERS[selectedTierIndex];

  const cryptoPairs = useMemo(() => [
    { symbol: 'BTC', price: apiPrices['BTC']?.price || 84000, change: apiPrices['BTC'] ? `${apiPrices['BTC'].change24h >= 0 ? '+' : ''}${apiPrices['BTC'].change24h.toFixed(2)}%` : '+0.00%', volume: '3.4B' },
    { symbol: 'ETH', price: apiPrices['ETH']?.price || 1978, change: apiPrices['ETH'] ? `${apiPrices['ETH'].change24h >= 0 ? '+' : ''}${apiPrices['ETH'].change24h.toFixed(2)}%` : '+0.00%', volume: '3.6B' },
    { symbol: 'USDC', price: apiPrices['USDC']?.price || 1.00, change: '+0.01%', volume: '1.9B' },
    { symbol: 'XRP', price: apiPrices['XRP']?.price || 2.20, change: apiPrices['XRP'] ? `${apiPrices['XRP'].change24h >= 0 ? '+' : ''}${apiPrices['XRP'].change24h.toFixed(2)}%` : '+0.00%', volume: '412M' },
    { symbol: 'SOL', price: apiPrices['SOL']?.price || 130, change: apiPrices['SOL'] ? `${apiPrices['SOL'].change24h >= 0 ? '+' : ''}${apiPrices['SOL'].change24h.toFixed(2)}%` : '+0.00%', volume: '673M' },
    { symbol: 'BNB', price: apiPrices['BNB']?.price || 580, change: apiPrices['BNB'] ? `${apiPrices['BNB'].change24h >= 0 ? '+' : ''}${apiPrices['BNB'].change24h.toFixed(2)}%` : '+0.00%', volume: '356M' },
  ] as MarketPair[], [apiPrices]);

  const goldPairs = useMemo(() => GOLD_PAIRS_BASE.map(p => {
    if (p.symbol === 'GOLD' && apiPrices['GOLD']?.price) {
      return {
        ...p,
        price: apiPrices['GOLD'].price,
        change: `${apiPrices['GOLD'].change24h >= 0 ? '+' : ''}${apiPrices['GOLD'].change24h.toFixed(2)}%`,
      };
    }
    return p;
  }), [apiPrices]);

  const getMarketPairs = useCallback(() => {
    switch (activeMarket) {
      case 'Forex': return FOREX_PAIRS;
      case 'Gold': return goldPairs;
      default: return cryptoPairs;
    }
  }, [activeMarket, cryptoPairs, goldPairs]);

  const marketPairs = useMemo(() => getMarketPairs(), [getMarketPairs]);

  // Initialize from Supabase demo account on mount
  useEffect(() => {
    const init = async () => {
      try {
        const res = await fetch('/api/user/trading-accounts?type=demo');
        if (res.ok) {
          const account = await res.json();
          const a = Array.isArray(account) ? account[0] : account;
          if (a?.balance !== undefined) setBalance(Number(a.balance));
        }

        const tradesRes = await fetch('/api/user/demo-trades');
        if (tradesRes.ok) {
          const trades = await tradesRes.json();
          const all = Array.isArray(trades) ? trades : [];
          // 'pending' (counting down) and 'awaiting' (manual, waiting on admin)
          // are both in-flight states that should restore the active trade UI.
          const pending = all.filter((t: any) => t.status === 'pending' || t.status === 'awaiting');
          const closed = all.filter((t: any) => t.status !== 'pending' && t.status !== 'awaiting');
          setRecentTrades(closed.slice(0, 10));

          if (pending.length > 0) {
            const activeTrade = pending[0];
            setActiveTrades([activeTrade]);
            const rawExitTime = activeTrade.exit_time
              ? new Date(activeTrade.exit_time).getTime()
              : new Date(activeTrade.created_at).getTime() + activeTrade.duration * 1000;
            const timeRemaining = Math.max(0, Math.floor((rawExitTime - Date.now()) / 1000));
            const isManual = activeTrade.control_mode === 'manual';

            if (activeTrade.status === 'awaiting' || (isManual && timeRemaining <= 0)) {
              setIsTrading(true);
              setAwaitingDecision(true);
              setCountdown(0);
              setSelectedPair(activeTrade.pair);
              setTradeAmount(String(activeTrade.amount));
              setTradeDirection(activeTrade.direction);
              setEntryPrice(activeTrade.entry_price);
            } else if (timeRemaining > 0) {
              setIsTrading(true);
              setCountdown(timeRemaining);
              setSelectedPair(activeTrade.pair);
              setTradeAmount(String(activeTrade.amount));
              setTradeDirection(activeTrade.direction);
              setEntryPrice(activeTrade.entry_price);
            }
          }
        }
      } catch { /* non-fatal */ }
    };
    init();
  }, []);

  // Sync live prices from API
  useEffect(() => {
    if (Object.keys(apiPrices).length === 0) return;
    setLivePrices(prev => {
      const updated = { ...prev };
      for (const [symbol, data] of Object.entries(apiPrices)) {
        if (data?.price > 0) updated[symbol] = data.price;
      }
      return updated;
    });
  }, [apiPrices]);

  // Seed static prices for Forex and Gold
  useEffect(() => {
    setLivePrices(prev => {
      const updated = { ...prev };
      FOREX_PAIRS.forEach(p => { if (!updated[p.symbol]) updated[p.symbol] = p.price; });
      GOLD_PAIRS_BASE.forEach(p => { if (!updated[p.symbol]) updated[p.symbol] = p.price; });
      return updated;
    });
  }, []);

  // Price micro-simulation
  useEffect(() => {
    if (priceIntervalRef.current) clearInterval(priceIntervalRef.current);
    priceIntervalRef.current = setInterval(() => {
      setLivePrices(prev => {
        const updated = { ...prev };
        Object.keys(updated).forEach(key => {
          const v = updated[key] > 1000 ? 0.0003 : updated[key] > 100 ? 0.0005 : 0.001;
          const delta = (Math.random() - 0.5) * 2 * v * updated[key];
          updated[key] = Number((updated[key] + delta).toFixed(updated[key] > 100 ? 2 : 4));
        });
        return updated;
      });
    }, 1000);
    return () => { if (priceIntervalRef.current) clearInterval(priceIntervalRef.current); };
  }, []);

  // Update current price when the selected pair's live price changes
  useEffect(() => {
    const price = livePrices[selectedPair];
    if (price) setCurrentPrice(price);
  }, [livePrices, selectedPair]);

  // Poll balance every 5s when not trading
  useEffect(() => {
    if (isTrading) return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch('/api/user/trading-accounts?type=demo');
        if (res.ok) {
          const account = await res.json();
          const a = Array.isArray(account) ? account[0] : account;
          if (a?.balance !== undefined) setBalance(Number(a.balance));
        }
      } catch { /* ignore */ }
    }, 5000);
    return () => clearInterval(interval);
  }, [isTrading]);

  // Countdown tick
  useEffect(() => {
    if (!isTrading || countdown <= 0) return;
    countdownRef.current = setTimeout(() => {
      setCountdown(prev => prev - 1);
    }, 1000);
    return () => { if (countdownRef.current) clearTimeout(countdownRef.current); };
  }, [isTrading, countdown]);

  const getAmountValidation = useCallback(() => {
    const amount = Number(tradeAmount);
    if (!amount || amount <= 0) return { valid: false, message: '' };
    if (amount < currentTier.min) return { valid: false, message: `Minimum for ${currentTier.label} is $${currentTier.min.toLocaleString()}` };
    if (currentTier.max && amount > currentTier.max) return { valid: false, message: `Maximum for ${currentTier.label} is $${currentTier.max.toLocaleString()}` };
    if (amount > balance) return { valid: false, message: `Insufficient demo balance. Your balance is $${balance.toFixed(2)}` };
    return { valid: true, message: '' };
  }, [tradeAmount, currentTier, balance]);

  const completeTrade = useCallback(async () => {
    if (activeTrades.length === 0) { setIsTrading(false); return; }

    const activeTradeRecord = activeTrades[0];
    const exitPrice = livePrices[selectedPair] || currentPrice;

    // Use ref-stored result from POST (avoids 'pending' value returned by GET on restore)
    const pending = pendingTradeResultRef.current;
    const tradeResultValue: 'win' | 'loss' = pending?.result
      ?? (Number(activeTradeRecord.profit) >= 0 ? 'win' : 'loss');
    const tradeProfitLoss = pending?.profit ?? Number(activeTradeRecord.profit);

    try {
      // Single bulk settlement call — finds all expired pending demo trades,
      // marks them closed and applies profit_loss to demo balance atomically.
      // Do NOT call [id] PUT first; that marks the trade 'closed' which causes
      // the bulk PUT to skip it entirely (it filters by status='pending').
      await fetch('/api/user/demo-trades', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tradeId: activeTradeRecord.id }),
      });

      // Brief wait for Supabase write to propagate before reading balance.
      await new Promise(r => setTimeout(r, 800));

      // Fetch updated balance (fallback to optimistic if fetch fails)
      let newBalance = balance + tradeProfitLoss;
      try {
        const accountRes = await fetch('/api/user/trading-accounts?type=demo');
        if (accountRes.ok) {
          const acctData = await accountRes.json();
          const a = Array.isArray(acctData) ? acctData[0] : acctData;
          if (a?.balance !== undefined) newBalance = Number(a.balance);
        }
      } catch { /* use optimistic */ }

      setBalance(newBalance);
      setTradeResult({ result: tradeResultValue, profit: tradeProfitLoss });
      setShowResult(true);

      // Refresh recent trades
      const tradesRes = await fetch('/api/user/demo-trades');
      if (tradesRes.ok) {
        const trades = await tradesRes.json();
        setRecentTrades((Array.isArray(trades) ? trades : []).filter((t: any) => t.status !== 'pending').slice(0, 10));
      }

      pendingTradeResultRef.current = null;

      setTimeout(() => {
        setShowResult(false);
        setIsTrading(false);
        setTradeDirection(null);
        setActiveTrades([]);
        setTradeAmount('');
      }, 3000);
    } catch {
      setTradeError('Failed to settle trade. Please refresh the page.');
      setIsTrading(false);
      setTradeDirection(null);
    }
  }, [selectedPair, livePrices, currentPrice, balance, activeTrades]);

  useEffect(() => {
    if (isTrading && countdown === 0 && tradeDirection && !tradeCompletedRef.current) {
      tradeCompletedRef.current = true;
      // MANUAL trades are not auto-settled: wait for the admin's decision.
      if (activeTrades[0]?.control_mode === 'manual') {
        setAwaitingDecision(true);
      } else {
        completeTrade();
      }
    }
  }, [countdown, isTrading, tradeDirection, completeTrade, activeTrades]);

  // While awaiting a manual decision, poll the demo trades API every 3s until
  // the matching trade is closed, then surface the win/loss result.
  useEffect(() => {
    if (!awaitingDecision) return;
    const activeId = activeTrades[0]?.id;
    if (!activeId) return;

    const poll = async () => {
      try {
        const res = await fetch('/api/user/demo-trades');
        if (!res.ok) return;
        const trades = await res.json();
        const match = (Array.isArray(trades) ? trades : []).find((t: any) => t.id === activeId);
        if (match && match.status === 'closed') {
          const resultValue: 'win' | 'loss' = Number(match.profit) >= 0 ? 'win' : 'loss';
          const profitValue = Number(match.profit) || 0;

          let newBalance = balance + profitValue;
          try {
            const acctRes = await fetch('/api/user/trading-accounts?type=demo');
            if (acctRes.ok) {
              const acctData = await acctRes.json();
              const a = Array.isArray(acctData) ? acctData[0] : acctData;
              if (a?.balance !== undefined) newBalance = Number(a.balance);
            }
          } catch { /* use optimistic fallback */ }

          setBalance(newBalance);
          setAwaitingDecision(false);
          setTradeResult({ result: resultValue, profit: profitValue });
          setShowResult(true);

          setRecentTrades(
            (Array.isArray(trades) ? trades : [])
              .filter((t: any) => t.status !== 'pending' && t.status !== 'awaiting')
              .slice(0, 10)
          );

          setTimeout(() => {
            setShowResult(false);
            setIsTrading(false);
            setTradeDirection(null);
            setActiveTrades([]);
            setTradeAmount('');
          }, 3000);
        }
      } catch {
        // non-fatal, will retry on next interval
      }
    };

    poll();
    manualPollRef.current = setInterval(poll, 3000);
    return () => { if (manualPollRef.current) clearInterval(manualPollRef.current); };
  }, [awaitingDecision, activeTrades, balance]);

  const validation = useMemo(() => getAmountValidation(), [getAmountValidation]);

  const placeTrade = async (direction: 'up' | 'down') => {
    if (!validation.valid || isTrading) return;
    setTradeError('');

    try {
      const amount = Number(tradeAmount);
      const entryPriceValue = livePrices[selectedPair] || currentPrice;

      const tradeRes = await fetch('/api/user/demo-trades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pair: selectedPair,
          market: activeMarket,
          direction,
          amount,
          duration: currentTier.duration,
          entryPrice: entryPriceValue,
          exitPrice: entryPriceValue,
        }),
      });

      if (!tradeRes.ok) {
        const err = await tradeRes.json();
        setTradeError(err.error || 'Failed to place trade. Please try again.');
        return;
      }

      const trade = await tradeRes.json();
      tradeCompletedRef.current = false;

      // Cache pre-determined outcome from POST so completeTrade can resolve
      // correctly even if the page was reloaded (GET returns result='pending').
      pendingTradeResultRef.current = {
        result: trade.result,
        profit: trade.profit,
      };

      setTradeDirection(direction);
      setEntryPrice(entryPriceValue);
      setCountdown(currentTier.duration);
      setIsTrading(true);
      setAwaitingDecision(false);
      setTradeResult(null);
      setShowResult(false);
      setActiveTrades([trade]);
    } catch {
      setTradeError('Network error placing trade. Please try again.');
    }
  };

  const handleResetConfirmed = async () => {
    setShowResetConfirm(false);
    setIsResetting(true);
    try {
      const res = await fetch('/api/user/trading-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ balance: DEMO_START_BALANCE, accountType: 'demo' }),
      });
      if (!res.ok) throw new Error('reset failed');
      setBalance(DEMO_START_BALANCE);
      setRecentTrades([]);
      setActiveTrades([]);
      setIsTrading(false);
      setAwaitingDecision(false);
      setTradeDirection(null);
      setTradeAmount('');
    } catch {
      setTradeError('Failed to reset demo account. Please try again.');
    } finally {
      setIsResetting(false);
    }
  };

  const selectedPairData = useMemo(() => marketPairs.find(p => p.symbol === selectedPair), [marketPairs, selectedPair]);
  const displayPrice = livePrices[selectedPair] || selectedPairData?.price || 0;
  const displayChange = useMemo(() => {
    const priceData = apiPrices[selectedPair];
    return priceData && 'change24h' in priceData
      ? `${priceData.change24h >= 0 ? '+' : ''}${priceData.change24h.toFixed(2)}%`
      : selectedPairData?.change || '+0.00%';
  }, [apiPrices, selectedPair, selectedPairData]);

  const winRate = useMemo(() => {
    const closed = recentTrades.filter(t => t.status !== 'pending');
    if (closed.length === 0) return '0.0';
    const wins = closed.filter(t => t.result === 'win').length;
    return ((wins / closed.length) * 100).toFixed(1);
  }, [recentTrades]);

  const totalPnL = useMemo(() =>
    recentTrades.reduce((sum, t) => sum + (Number(t.profit) || 0), 0),
    [recentTrades]
  );

  // Chart is rendered via BinanceChart component below

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-3xl sm:text-4xl font-bold text-foreground">Demo Trading</h1>
          <p className="text-xs sm:text-sm text-muted-foreground">Practice with virtual funds — no real money at risk</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="px-4 py-2 bg-green-500/20 text-green-400 border border-green-500/30 text-xs font-bold uppercase rounded-lg">DEMO</span>
          <button
            onClick={() => setShowResetConfirm(true)}
            disabled={isResetting || isTrading || showResetConfirm}
            className="flex items-center gap-2 px-4 py-2 bg-card border border-border rounded-lg text-sm font-semibold text-muted-foreground hover:text-foreground hover:border-primary transition-all disabled:opacity-50"
          >
            <RotateCcw size={14} />
            Reset
          </button>
        </div>
      </div>

      {/* Demo Balance Bar */}
      <div className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 border bg-green-500/10 border-green-500/30">
        <div>
          <p className="text-xs text-muted-foreground font-semibold uppercase">Demo Balance</p>
          <p className="text-2xl font-bold text-green-400">
            ${balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </div>
        <div className="flex gap-6 text-sm">
          <div>
            <p className="text-xs text-muted-foreground">Win Rate</p>
            <p className="font-bold text-foreground">{winRate}%</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Total P&L</p>
            <p className={`font-bold ${totalPnL >= 0 ? 'text-green-400' : 'text-red-400'}`}>
              {totalPnL >= 0 ? '+' : ''}${Math.abs(totalPnL).toFixed(2)}
            </p>
          </div>
        </div>
      </div>

      {/* Inline Reset Confirmation — replaces window.confirm() */}
      {showResetConfirm && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-4 text-sm">
          <AlertCircle size={18} className="shrink-0 text-yellow-400 mt-0.5 sm:mt-0" />
          <span className="text-foreground flex-1">
            Reset your demo account to <strong>$10,000</strong>? This will clear your demo trade history.
          </span>
          <div className="flex gap-2 shrink-0">
            <button
              onClick={() => setShowResetConfirm(false)}
              className="px-3 py-1.5 rounded-lg border border-border text-muted-foreground hover:text-foreground text-xs font-semibold transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleResetConfirmed}
              className="px-3 py-1.5 rounded-lg bg-yellow-500 hover:bg-yellow-400 text-black text-xs font-bold transition-colors"
            >
              Reset Account
            </button>
          </div>
        </div>
      )}

      {/* Error Banner */}
      {tradeError && (
        <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/30 rounded-xl p-4 text-red-400 text-sm">
          <AlertCircle size={18} className="shrink-0" />
          <span>{tradeError}</span>
          <button onClick={() => setTradeError('')} className="ml-auto"><XCircle size={16} /></button>
        </div>
      )}

      {/* Quick crypto showcase */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
        {cryptoPairs.slice(0, 6).map(pair => (
          <div
            key={pair.symbol}
            onClick={() => { setActiveMarket('Crypto'); setSelectedPair(pair.symbol); }}
            className="bg-card border border-border rounded-lg p-3 hover:border-primary/50 transition-colors cursor-pointer"
          >
            <p className="font-bold text-sm text-foreground">{pair.symbol}</p>
            <p className="text-xs text-muted-foreground">${(livePrices[pair.symbol] || pair.price).toFixed(2)}</p>
            <p className={`text-xs font-semibold ${pair.change.startsWith('+') ? 'text-green-400' : 'text-red-400'}`}>{pair.change}</p>
          </div>
        ))}
      </div>

      {/* Trade Result Overlay */}
      {showResult && tradeResult && (
        <div className={`rounded-xl p-6 border-2 flex items-center gap-4 ${
          tradeResult.result === 'win' ? 'bg-green-500/10 border-green-500/50' : 'bg-red-500/10 border-red-500/50'
        }`}>
          {tradeResult.result === 'win'
            ? <Trophy className="text-green-400 shrink-0" size={32} />
            : <XCircle className="text-red-400 shrink-0" size={32} />}
          <div>
            <p className={`text-lg font-bold ${tradeResult.result === 'win' ? 'text-green-400' : 'text-red-400'}`}>
              {tradeResult.result === 'win' ? 'You Won!' : 'You Lost'}
            </p>
            <p className="text-sm text-muted-foreground">
              {tradeResult.profit >= 0 ? '+' : ''}${Math.abs(tradeResult.profit).toFixed(2)}
            </p>
          </div>
          <button onClick={() => setShowResult(false)} className="ml-auto text-muted-foreground hover:text-foreground">
            <XCircle size={20} />
          </button>
        </div>
      )}

      {/* Main Trading Layout — identical grid to live trade page */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Left Sidebar — Markets */}
        <div className="bg-card border border-border rounded-xl p-4 h-fit lg:sticky lg:top-24 order-2 lg:order-1">
          <h3 className="font-bold text-sm mb-4 text-foreground">Markets</h3>
          <div className="space-y-2 mb-4">
            {MARKETS.map(market => (
              <button
                key={market.name}
                onClick={() => {
                  setActiveMarket(market.name);
                  const pairs = market.name === 'Forex' ? FOREX_PAIRS : market.name === 'Gold' ? goldPairs : cryptoPairs;
                  setSelectedPair(pairs[0].symbol);
                }}
                className={`w-full px-3 py-2 rounded-lg font-semibold text-sm transition-all ${
                  activeMarket === market.name ? 'bg-primary text-primary-foreground' : 'bg-background hover:bg-primary/10'
                }`}
              >
                {market.name}
              </button>
            ))}
          </div>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {marketPairs.map(pair => (
              <button
                key={pair.symbol}
                onClick={() => setSelectedPair(pair.symbol)}
                disabled={isTrading}
                className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-all ${
                  selectedPair === pair.symbol
                    ? 'bg-primary/20 border border-primary text-primary font-bold'
                    : 'border border-border/50 hover:bg-background'
                } ${isTrading ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                <div className="flex justify-between">
                  <span>{pair.symbol}</span>
                  <span className={pair.change.startsWith('+') ? 'text-green-400' : 'text-red-400'}>{pair.change}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Center — Chart + Active Trade */}
        <div className="lg:col-span-2 space-y-4 order-2">
          <div className="bg-card border border-border rounded-xl p-4">
            <div className="flex justify-between items-start mb-4">
              <div>
                <h2 className="text-2xl font-bold text-foreground">{selectedPair}/USDT</h2>
                <p className="text-sm text-muted-foreground">Demo market data</p>
              </div>
              <div className="text-right">
                <p className="text-3xl font-bold text-primary">
                  ${displayPrice.toFixed(displayPrice > 100 ? 2 : 4)}
                </p>
                <p className={`text-sm font-semibold ${displayChange.startsWith('+') ? 'text-green-400' : 'text-red-400'}`}>
                  {displayChange} 24h
                </p>
              </div>
            </div>
            <BinanceChart
              symbol={selectedPair}
              interval="1m"
              entryPrice={isTrading ? entryPrice : undefined}
              isTrading={isTrading}
              direction={tradeDirection}
              countdown={countdown}
            />
          </div>

          {/* Active Trade indicator */}
          <div className="bg-card border border-border rounded-xl p-4">
            <h3 className="font-bold text-sm mb-3 text-foreground flex items-center gap-2">
              <Zap size={16} className="text-yellow-400" />
              Active Trade
            </h3>
            {!isTrading ? (
              <div className="text-center py-4 text-muted-foreground text-xs">No active trade</div>
            ) : (
              <div className={`flex items-center justify-between p-3 rounded-lg border ${awaitingDecision ? 'border-orange-500/30 bg-orange-500/5' : 'border-yellow-500/30 bg-yellow-500/5'}`}>
                <div className="flex items-center gap-2">
                  {tradeDirection === 'up'
                    ? <TrendingUp size={14} className="text-green-400" />
                    : <TrendingDown size={14} className="text-red-400" />}
                  <span className="font-semibold text-sm">{selectedPair}</span>
                  <span className="text-xs text-muted-foreground">${Number(tradeAmount).toLocaleString()}</span>
                </div>
                {awaitingDecision ? (
                  <span className="text-xs font-bold text-orange-400 animate-pulse">Awaiting result...</span>
                ) : (
                  <span className={`text-lg font-bold font-mono ${countdown <= 10 ? 'text-red-400 animate-pulse' : 'text-yellow-400'}`}>
                    {countdown}s
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Recent Trades */}
          {recentTrades.length > 0 && (
            <div className="bg-card border border-border rounded-xl p-4">
              <h3 className="font-bold text-sm mb-3 text-foreground flex items-center gap-2">
                <Trophy size={16} className="text-yellow-400" />
                Recent Trades
              </h3>
              <div className="space-y-2">
                {recentTrades.slice(0, 5).map(trade => (
                  <div key={trade.id} className="flex items-center justify-between text-sm p-2 rounded-lg bg-background">
                    <div className="flex items-center gap-2">
                      {trade.direction === 'up'
                        ? <TrendingUp size={12} className="text-green-400" />
                        : <TrendingDown size={12} className="text-red-400" />}
                      <span className="font-semibold">{trade.pair}</span>
                      <span className="text-xs text-muted-foreground">${Number(trade.amount).toLocaleString()}</span>
                    </div>
                    <span className={`font-bold text-xs ${trade.result === 'win' ? 'text-green-400' : 'text-red-400'}`}>
                      {trade.result === 'win' ? '+' : '-'}${Math.abs(Number(trade.profit)).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right — Trade Panel */}
        <div className="bg-card border border-border rounded-xl p-6 h-fit lg:sticky lg:top-24 order-1 lg:order-3">
          <h3 className="font-bold text-sm mb-4 text-foreground">Place Trade</h3>

          {/* Tier Selection */}
          <div className="space-y-2 mb-4">
            <div className="flex gap-1 flex-wrap">
              {DEMO_TRADE_TIERS.map((tier, idx) => (
                <button
                  key={tier.label}
                  onClick={() => { setSelectedTierIndex(idx); setTradeAmount(''); }}
                  disabled={isTrading}
                  className={`px-2 py-1 rounded text-xs font-bold transition-all ${
                    selectedTierIndex === idx
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-background border border-border hover:border-primary'
                  }`}
                >
                  {tier.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{currentTier.description} &bull; {currentTier.profit}% profit</p>
          </div>

          {/* Amount Input */}
          <div className="space-y-2 mb-4">
            <input
              type="number"
              value={tradeAmount}
              onChange={e => setTradeAmount(e.target.value)}
              placeholder={`Min: $${currentTier.min.toLocaleString()}`}
              disabled={isTrading}
              className="w-full px-3 py-2 bg-background border border-border rounded-lg text-sm font-semibold focus:border-primary outline-none disabled:opacity-50"
            />
            {validation.message && <p className="text-xs text-red-400">{validation.message}</p>}
            <div className="grid grid-cols-4 gap-1">
              {currentTier.quickAmounts.slice(0, 4).map(amt => (
                <button
                  key={amt}
                  onClick={() => setTradeAmount(String(amt))}
                  disabled={isTrading}
                  className="px-1 py-1 bg-primary/10 text-primary text-xs font-bold rounded hover:bg-primary/20 disabled:opacity-50"
                >
                  ${amt.toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          {/* UP / DOWN buttons */}
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => placeTrade('up')}
              disabled={isTrading || !validation.valid}
              className="py-3 bg-green-500 text-white font-bold rounded-lg hover:bg-green-600 disabled:opacity-50 flex items-center justify-center gap-2 transition-colors"
            >
              <TrendingUp size={16} /> UP
            </button>
            <button
              onClick={() => placeTrade('down')}
              disabled={isTrading || !validation.valid}
              className="py-3 bg-red-500 text-white font-bold rounded-lg hover:bg-red-600 disabled:opacity-50 flex items-center justify-center gap-2 transition-colors"
            >
              <TrendingDown size={16} /> DOWN
            </button>
          </div>

          {/* Countdown / awaiting in panel */}
          {isTrading && (
            <div className={`mt-4 text-center py-3 bg-background rounded-lg border ${awaitingDecision ? 'border-orange-500/40' : 'border-border'}`}>
              {awaitingDecision ? (
                <>
                  <p className="text-xs text-muted-foreground mb-1">TRADE CLOSED</p>
                  <p className="text-2xl font-bold text-orange-400 animate-pulse">Awaiting result...</p>
                  <p className="text-xs text-muted-foreground mt-2">Your result is being finalized.</p>
                </>
              ) : (
                <>
                  <p className="text-xs text-muted-foreground mb-1">TIME REMAINING</p>
                  <p className={`text-4xl font-bold font-mono ${countdown <= 10 ? 'text-red-400 animate-pulse' : 'text-primary'}`}>
                    {countdown}s
                  </p>
                  <p className="text-xs text-muted-foreground mt-2">Entry: ${entryPrice.toFixed(entryPrice > 100 ? 2 : 4)}</p>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
