'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { Clock, TrendingUp, TrendingDown, Trophy, XCircle, Zap, AlertCircle } from 'lucide-react';
import { useCryptoPrices } from '@/hooks/use-crypto-prices';

// Load BinanceChart client-side only (uses WebSocket + lightweight-charts)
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

interface TradeRecord {
  id: string;
  pair: string;
  market: string;
  direction: 'up' | 'down';
  amount: number;
  duration: number;
  entry_price: number;
  exit_price: number;
  result: 'win' | 'loss';
  profit: number;
  account_type: 'demo' | 'live';
  created_at: string;
}

const TRADE_TIERS: TradeTier[] = [
  { duration: 30, label: '30s', min: 100, max: 500, profit: 7.5, description: '$100 - $500', quickAmounts: [100, 200, 300, 500] },
  { duration: 60, label: '60s', min: 500, max: 5000, profit: 11.5, description: '$500 - $5K', quickAmounts: [500, 1000, 3000, 5000] },
  { duration: 120, label: '120s', min: 5000, max: 20000, profit: 15, description: '$5K - $20K', quickAmounts: [5000, 10000, 15000, 20000] },
  { duration: 180, label: '180s', min: 20000, max: 50000, profit: 18, description: '$20K - $50K', quickAmounts: [20000, 30000, 40000, 50000] },
  { duration: 360, label: 'MEGA', min: 50000, max: null, profit: 24, description: '$50K+', quickAmounts: [50000, 100000, 250000, 500000] },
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
  { name: 'Crypto', icon: 'C' },
  { name: 'Forex', icon: 'F' },
  { name: 'Gold', icon: 'G' },
];

export default function TradePage() {
  const [activeMarket, setActiveMarket] = useState('Crypto');
  const [selectedPair, setSelectedPair] = useState('BTC');
  const accountType = 'live' as const;
  const [balance, setBalance] = useState(0);
  const [tradeAmount, setTradeAmount] = useState('');
  const [selectedTierIndex, setSelectedTierIndex] = useState(0);
  const [isTrading, setIsTrading] = useState(false);
  const [awaitingDecision, setAwaitingDecision] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [entryPrice, setEntryPrice] = useState(0);
  const [currentPrice, setCurrentPrice] = useState(0);
  const [tradeDirection, setTradeDirection] = useState<'up' | 'down' | null>(null);
  const [tradeResult, setTradeResult] = useState<{ result: 'win' | 'loss'; profit: number } | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [tradeError, setTradeError] = useState('');

  // Price simulation
  const [livePrices, setLivePrices] = useState<Record<string, number>>({});
  const priceIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const countdownRef = useRef<NodeJS.Timeout | null>(null);
  const manualPollRef = useRef<NodeJS.Timeout | null>(null);
  const tradeCompletedRef = useRef(false);
  // Stores the pre-determined result from the POST response so completeTrade
  // never reads an incorrect 'pending' value from activeTrades on page-refresh.
  const pendingTradeResultRef = useRef<{ result: 'win' | 'loss'; profit: number; profitPct: number } | null>(null);

  // Recent trades
  const [recentTrades, setRecentTrades] = useState<TradeRecord[]>([]);
  const [activeTrades, setActiveTrades] = useState<TradeRecord[]>([]);

  // Real-time crypto prices from CoinGecko API
  const { prices: apiPrices = {} } = useCryptoPrices();

  const currentTier = TRADE_TIERS[selectedTierIndex];

  const cryptoPairs = useMemo(() => [
    { symbol: 'BTC', price: apiPrices['BTC']?.price || 84000, change: apiPrices['BTC'] ? `${apiPrices['BTC'].change24h >= 0 ? '+' : ''}${apiPrices['BTC'].change24h.toFixed(2)}%` : '+0.00%', volume: '3.4B' },
    { symbol: 'ETH', price: apiPrices['ETH']?.price || 1978, change: apiPrices['ETH'] ? `${apiPrices['ETH'].change24h >= 0 ? '+' : ''}${apiPrices['ETH'].change24h.toFixed(2)}%` : '+0.00%', volume: '3.6B' },
    { symbol: 'USDC', price: apiPrices['USDC']?.price || 1.00, change: '+0.01%', volume: '1.9B' },
    { symbol: 'XRP', price: apiPrices['XRP']?.price || 2.20, change: apiPrices['XRP'] ? `${apiPrices['XRP'].change24h >= 0 ? '+' : ''}${apiPrices['XRP'].change24h.toFixed(2)}%` : '+0.00%', volume: '412M' },
    { symbol: 'SOL', price: apiPrices['SOL']?.price || 130, change: apiPrices['SOL'] ? `${apiPrices['SOL'].change24h >= 0 ? '+' : ''}${apiPrices['SOL'].change24h.toFixed(2)}%` : '+0.00%', volume: '673M' },
    { symbol: 'BNB', price: apiPrices['BNB']?.price || 580, change: apiPrices['BNB'] ? `${apiPrices['BNB'].change24h >= 0 ? '+' : ''}${apiPrices['BNB'].change24h.toFixed(2)}%` : '+0.00%', volume: '356M' },
  ] as MarketPair[], [apiPrices]);

  // Use real XAUUSDT price from Binance (fetched via /api/prices) for GOLD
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

  // Initialize balance and restore any active trade on mount
  useEffect(() => {
    const init = async () => {
      try {
        const res = await fetch('/api/user/trading-accounts?type=live');
        if (res.ok) {
          const account = await res.json();
          const accountData = Array.isArray(account) ? account[0] : account;
          if (accountData?.balance !== undefined) {
            setBalance(Number(accountData.balance));
          }
        }

        const tradesRes = await fetch('/api/user/trades?type=live');
        if (tradesRes.ok) {
          const trades = await tradesRes.json();
          const allTrades = Array.isArray(trades) ? trades : [];
          // 'pending' (counting down) and 'awaiting' (manual, waiting on admin)
          // are both in-flight states that should restore the active trade UI.
          const pending = allTrades.filter((t: any) => t.status === 'pending' || t.status === 'awaiting');
          const closed = allTrades.filter((t: any) => t.status !== 'pending' && t.status !== 'awaiting');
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
              // Manual trade whose countdown already elapsed — wait for the admin.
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
      } catch {
        // non-fatal
      }
    };

    init();
  }, []);

  // Sync live prices from API into livePrices map (includes GOLD from Binance)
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

  // Seed static prices for Forex and Gold once on mount
  useEffect(() => {
    setLivePrices(prev => {
      const updated = { ...prev };
      FOREX_PAIRS.forEach(p => { if (!updated[p.symbol]) updated[p.symbol] = p.price; });
      GOLD_PAIRS_BASE.forEach(p => { if (!updated[p.symbol]) updated[p.symbol] = p.price; });
      return updated;
    });
  }, []);

  // Live price micro-simulation (small random walk on top of real prices)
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

  // Poll balance every 5s but only when NOT actively trading
  useEffect(() => {
    if (isTrading) return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/user/trading-accounts?type=${accountType}`);
        if (res.ok) {
          const account = await res.json();
          const accountData = Array.isArray(account) ? account[0] : account;
          if (accountData?.balance !== undefined) {
            setBalance(Number(accountData.balance));
          }
        }
      } catch { /* ignore */ }
    }, 5000);
    return () => clearInterval(interval);
  }, [isTrading, accountType]);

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
    if (amount > balance) return { valid: false, message: `Insufficient balance. Your balance is $${balance.toFixed(2)}` };
    return { valid: true, message: '' };
  }, [tradeAmount, currentTier, balance]);

  const completeTrade = useCallback(async () => {
    if (activeTrades.length === 0) {
      setIsTrading(false);
      return;
    }

    const activeTradeRecord = activeTrades[0];
    const exitPrice = livePrices[selectedPair] || currentPrice;

    // Use the result stored in the ref (from POST response) — never rely on the
    // activeTrades record which may show 'pending' if the page was refreshed.
    const pending = pendingTradeResultRef.current;
    const tradeResultValue: 'win' | 'loss' = pending?.result
      ?? (Number(activeTradeRecord.profit) >= 0 ? 'win' : 'loss');
    const tradeProfitLoss = pending?.profit ?? Number(activeTradeRecord.profit);

    try {
      // Trigger server-side settlement in one step.
      // The bulk PUT finds all expired pending trades, marks them closed, and
      // applies profit_loss to the balance atomically. We do NOT call the [id]
      // route first — that would mark the trade 'closed' before the bulk PUT
      // runs, causing the bulk PUT to skip it (it filters by status='pending')
      // and the balance would never be updated.
      await fetch('/api/user/trades', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        // Pass the trade ID so the server can settle it even if exit_time is
        // a few ms in the future due to client timer drift.
        body: JSON.stringify({ tradeId: activeTradeRecord.id }),
      });

      // Wait briefly for the Supabase write to propagate before reading balance.
      await new Promise(r => setTimeout(r, 800));

      // Fetch the authoritative balance after settlement completes.
      // Use optimistic fallback (balance + profit_loss) in case the fetch fails.
      let newBalance = balance + tradeProfitLoss;
      try {
        const accountRes = await fetch(`/api/user/trading-accounts?type=${accountType}`);
        if (accountRes.ok) {
          const acctData = await accountRes.json();
          const a = Array.isArray(acctData) ? acctData[0] : acctData;
          if (a?.balance !== undefined) newBalance = Number(a.balance);
        }
      } catch { /* use optimistic fallback */ }

      setBalance(newBalance);
      setTradeResult({ result: tradeResultValue, profit: tradeProfitLoss });
      setShowResult(true);

      // Refresh recent trades list
      const tradesRes = await fetch('/api/user/trades?type=live');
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
  }, [selectedPair, livePrices, currentPrice, accountType, balance, activeTrades]);

  // Reveal a settled manual result (either queued by the admin during the
  // countdown, or decided while the user was already awaiting).
  const revealManualResult = useCallback(
    (profitValue: number, freshBalance?: number) => {
      const resultValue: 'win' | 'loss' = profitValue >= 0 ? 'win' : 'loss';
      if (freshBalance !== undefined) setBalance(freshBalance);
      else setBalance((b) => b + profitValue);
      setAwaitingDecision(false);
      setTradeResult({ result: resultValue, profit: profitValue });
      setShowResult(true);
      setTimeout(() => {
        setShowResult(false);
        setIsTrading(false);
        setTradeDirection(null);
        setActiveTrades([]);
        setTradeAmount('');
      }, 3000);
    },
    [],
  );

  // Trigger trade completion when countdown hits 0
  useEffect(() => {
    if (isTrading && countdown === 0 && tradeDirection && !tradeCompletedRef.current) {
      tradeCompletedRef.current = true;
      // MANUAL trades: ask the server to close. If the admin already queued a
      // decision during the countdown, the trade settles now and we reveal the
      // win/loss instantly. Otherwise the server returns { awaiting: true } and
      // we show "Awaiting result..." until the admin decides (polling handles it).
      if (activeTrades[0]?.control_mode === 'manual') {
        const activeId = activeTrades[0]?.id;
        (async () => {
          try {
            const res = await fetch('/api/user/trades/close', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ tradeId: activeId }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.success && typeof data.profit === 'number') {
              const fresh = typeof data.balance === 'number' ? data.balance : undefined;
              revealManualResult(Number(data.profit), fresh);
            } else {
              setAwaitingDecision(true);
            }
          } catch {
            setAwaitingDecision(true);
          }
        })();
      } else {
        completeTrade();
      }
    }
  }, [countdown, isTrading, tradeDirection, completeTrade, activeTrades, revealManualResult]);

  // While awaiting the admin's manual decision, poll the trades API every 3s
  // until the matching trade is closed, then surface the win/loss result.
  useEffect(() => {
    if (!awaitingDecision) return;
    const activeId = activeTrades[0]?.id;
    if (!activeId) return;

    const poll = async () => {
      try {
        // Ask the server to close the trade; once the admin has decided this
        // settles the balance and returns the profit. Falls back to a plain GET
        // check if the close call reports it is still awaiting.
        const res = await fetch('/api/user/trades/close', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tradeId: activeId }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && (data?.success) && typeof data.profit === 'number') {
          const fresh = typeof data.balance === 'number' ? data.balance : undefined;
          revealManualResult(Number(data.profit), fresh);
        }
      } catch {
        // non-fatal, will retry on next interval
      }
    };

    poll();
    manualPollRef.current = setInterval(poll, 3000);
    return () => { if (manualPollRef.current) clearInterval(manualPollRef.current); };
  }, [awaitingDecision, activeTrades, revealManualResult]);

  const validation = useMemo(() => getAmountValidation(), [getAmountValidation]);

  const placeTrade = async (direction: 'up' | 'down') => {
    if (!validation.valid || isTrading) return;
    setTradeError('');

    try {
      const amount = Number(tradeAmount);
      const entryPriceValue = livePrices[selectedPair] || currentPrice;

      const tradeRes = await fetch('/api/user/trades', {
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
          accountType,
        }),
      });

      if (!tradeRes.ok) {
        const err = await tradeRes.json();
        setTradeError(err.error || 'Failed to place trade. Please try again.');
        return;
      }

      const trade = await tradeRes.json();
      tradeCompletedRef.current = false;

      // Store the pre-determined result in a ref so completeTrade can always
      // access the correct win/loss value, even after a page refresh where the
      // GET route might return result='pending' for in-flight trades.
      pendingTradeResultRef.current = {
        result: trade.result,
        profit: trade.profit,
        profitPct: trade.profit_pct,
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

  const selectedPairData = useMemo(() => marketPairs.find(p => p.symbol === selectedPair), [marketPairs, selectedPair]);
  const displayPrice = livePrices[selectedPair] || selectedPairData?.price || 0;
  const displayChange = useMemo(() => {
    const priceData = apiPrices[selectedPair];
    return priceData && 'change24h' in priceData
      ? `${priceData.change24h >= 0 ? '+' : ''}${priceData.change24h.toFixed(2)}%`
      : selectedPairData?.change || '+0.00%';
  }, [apiPrices, selectedPair, selectedPairData]);



  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-3xl sm:text-4xl font-bold text-foreground">Trading</h1>
          <p className="text-xs sm:text-sm text-muted-foreground">Binary options trading with real-time charts</p>
        </div>
        <span className="px-4 py-2 bg-primary text-primary-foreground text-xs font-bold uppercase rounded-lg">LIVE</span>
      </div>

      {/* Balance Bar */}
      <div className="rounded-xl p-4 flex items-center justify-between border bg-primary/10 border-primary/30">
        <div>
          <p className="text-xs text-muted-foreground font-semibold uppercase">Live Balance</p>
          <p className="text-2xl font-bold text-foreground">
            ${balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </div>
      </div>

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

      {/* Main Trading Layout */}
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
                <p className="text-sm text-muted-foreground">Real-time market data</p>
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

          {/* Countdown panel */}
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
              {TRADE_TIERS.map((tier, idx) => (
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

          {/* Countdown / awaiting display in panel */}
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
