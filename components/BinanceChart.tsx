'use client';

import { useEffect, useRef } from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';

interface BinanceChartProps {
  symbol: string;
  interval?: string;
  entryPrice?: number;
  isTrading?: boolean;
  direction?: 'up' | 'down' | null;
  countdown?: number;
}

// Maps our internal symbol names to TradingView symbol strings.
// TradingView supports crypto, forex, gold, silver, commodities natively.
const TV_SYMBOL_MAP: Record<string, string> = {
  // Crypto (Binance feed on TradingView)
  BTC:        'BINANCE:BTCUSDT',
  ETH:        'BINANCE:ETHUSDT',
  XRP:        'BINANCE:XRPUSDT',
  SOL:        'BINANCE:SOLUSDT',
  BNB:        'BINANCE:BNBUSDT',
  USDC:       'BINANCE:USDCUSDT',
  DOGE:       'BINANCE:DOGEUSDT',
  ADA:        'BINANCE:ADAUSDT',
  AVAX:       'BINANCE:AVAXUSDT',
  NEAR:       'BINANCE:NEARUSDT',
  DOT:        'BINANCE:DOTUSDT',
  LINK:       'BINANCE:LINKUSDT',
  MATIC:      'BINANCE:MATICUSDT',
  // Gold & precious metals (real spot price via TVC feed)
  GOLD:       'TVC:GOLD',
  SILVER:     'TVC:SILVER',
  PLATINUM:   'TVC:PLATINUM',
  PALLADIUM:  'TVC:PALLADIUM',
  COPPER:     'TVC:COPPER',
  CRUDE:      'TVC:USOIL',
  // Forex (real FX rates via FX_IDC or OANDA)
  'EUR/USD':  'FX:EURUSD',
  'GBP/USD':  'FX:GBPUSD',
  'USD/JPY':  'FX:USDJPY',
  'AUD/USD':  'FX:AUDUSD',
  'USD/CAD':  'FX:USDCAD',
  'CHF/USD':  'FX:CHFUSD',
};

// Map our internal interval labels to TradingView interval strings
const TV_INTERVAL_MAP: Record<string, string> = {
  '1m': '1',
  '5m': '5',
  '15m': '15',
  '30m': '30',
  '1h': '60',
  '4h': '240',
  '1d': 'D',
};

export default function BinanceChart({
  symbol,
  interval = '1m',
  entryPrice,
  isTrading,
  direction,
  countdown = 0,
}: BinanceChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetRef = useRef<any>(null);

  const tvSymbol = TV_SYMBOL_MAP[symbol] || `BINANCE:${symbol}USDT`;
  const tvInterval = TV_INTERVAL_MAP[interval] || '1';

  useEffect(() => {
    if (!containerRef.current) return;

    // Clear previous widget
    containerRef.current.innerHTML = '';
    widgetRef.current = null;

    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/tv.js';
    script.async = true;
    script.onload = () => {
      if (!containerRef.current || !(window as any).TradingView) return;
      widgetRef.current = new (window as any).TradingView.widget({
        autosize: true,
        symbol: tvSymbol,
        interval: tvInterval,
        container_id: containerRef.current.id,
        theme: 'dark',
        style: '1',           // Candlestick
        locale: 'en',
        toolbar_bg: '#0f172a',
        enable_publishing: false,
        hide_side_toolbar: false,
        allow_symbol_change: false,
        save_image: false,
        hide_top_toolbar: false,
        withdateranges: false,
        details: false,
        hotlist: false,
        calendar: false,
        show_popup_button: false,
        backgroundColor: 'rgba(15, 23, 42, 1)',
        gridColor: 'rgba(148, 163, 184, 0.06)',
        studies: [],
      });
    };

    // If TradingView script is already loaded (from a previous render), skip reload
    const existingScript = document.querySelector('script[src="https://s3.tradingview.com/tv.js"]');
    if (existingScript && (window as any).TradingView) {
      script.onload!(null as any);
    } else if (!existingScript) {
      document.head.appendChild(script);
    } else {
      // Script tag present but not yet loaded — wait for it
      existingScript.addEventListener('load', () => script.onload!(null as any));
    }

    return () => {
      // TradingView widget cleanup — clear the container
      if (containerRef.current) containerRef.current.innerHTML = '';
      widgetRef.current = null;
    };
  // Re-init only when symbol or interval changes
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tvSymbol, tvInterval]);

  // Percentage through countdown for the animated ring
  const totalDuration = isTrading && countdown > 0 ? countdown : 1;
  const ringPct = countdown > 0 ? (countdown / totalDuration) : 1;
  const radius = 28;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ringPct);

  return (
    <div className="relative w-full rounded-xl overflow-hidden border border-border" style={{ height: 360 }}>
      {/* TradingView widget container — needs a stable id */}
      <div
        ref={containerRef}
        id="tv-chart-container"
        className="w-full h-full"
      />

      {/* Countdown overlay — shown on top of chart while trading */}
      {isTrading && countdown > 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div
            className={`flex flex-col items-center justify-center gap-1 rounded-2xl px-8 py-5 border-2 shadow-2xl backdrop-blur-sm
              ${direction === 'up'
                ? 'bg-green-500/20 border-green-400/60'
                : 'bg-red-500/20 border-red-400/60'
              }`}
          >
            {/* Direction arrow */}
            <div className={`${direction === 'up' ? 'text-green-400' : 'text-red-400'}`}>
              {direction === 'up'
                ? <TrendingUp size={36} strokeWidth={2.5} />
                : <TrendingDown size={36} strokeWidth={2.5} />
              }
            </div>

            {/* Countdown number with animated SVG ring */}
            <div className="relative flex items-center justify-center w-20 h-20">
              <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 64 64">
                {/* Background ring */}
                <circle
                  cx="32" cy="32" r={radius}
                  fill="none"
                  stroke="rgba(255,255,255,0.1)"
                  strokeWidth="4"
                />
                {/* Progress ring */}
                <circle
                  cx="32" cy="32" r={radius}
                  fill="none"
                  stroke={direction === 'up' ? '#22c55e' : '#ef4444'}
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  style={{ transition: 'stroke-dashoffset 0.9s linear' }}
                />
              </svg>
              <span className={`text-4xl font-black font-mono z-10 ${countdown <= 10 ? 'animate-pulse' : ''} text-white`}>
                {countdown}
              </span>
            </div>

            <span className="text-xs font-semibold text-white/70 -mt-1 tracking-widest uppercase">seconds</span>

            {entryPrice && entryPrice > 0 && (
              <span className="text-xs font-mono text-white/80 mt-1">
                Entry: ${entryPrice.toFixed(entryPrice > 100 ? 2 : 4)}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
