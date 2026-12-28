'use client';

import { useState, useEffect } from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';

interface PriceData {
  symbol: string;
  price: number;
  change24h: number;
  volume24h: number;
  marketCap: number;
}

export default function HeaderPriceTicker() {
  const [prices, setPrices] = useState<PriceData[]>([
    { symbol: 'BTC', price: 77710.67, change24h: 0.02, volume24h: 45.3, marketCap: 1536 },
    { symbol: 'ETH', price: 2326.62, change24h: -2.82, volume24h: 18.5, marketCap: 279 },
    { symbol: 'GOLD', price: 2090.01, change24h: 1.30, volume24h: 2.1, marketCap: 15 },
  ]);

  useEffect(() => {
    const interval = setInterval(() => {
      setPrices(prevPrices =>
        prevPrices.map(coin => ({
          ...coin,
          price: coin.price * (1 + (Math.random() - 0.5) * 0.001),
          change24h: coin.change24h + (Math.random() - 0.5) * 0.1,
        }))
      );
    }, 3000);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="bg-gradient-to-r from-background via-card to-background border-b border-border overflow-hidden">
      <div className="relative h-12 flex items-center">
        {/* Animated ticker wrapper */}
        <div className="flex animate-scroll whitespace-nowrap">
          {[...prices, ...prices].map((coin, idx) => (
            <div
              key={idx}
              className="flex items-center gap-6 px-8 min-w-fit hover:scale-105 transition-transform duration-300"
            >
              <div className="flex items-center gap-3">
                <span className="font-semibold text-foreground min-w-[50px]">{coin.symbol}</span>
                <span className="text-lg font-bold text-primary">
                  ${coin.price.toFixed(2)}
                </span>
                <div className="flex items-center gap-1">
                  {coin.change24h >= 0 ? (
                    <>
                      <TrendingUp size={16} className="text-green-400" />
                      <span className="text-green-400 text-sm font-semibold">{coin.change24h.toFixed(2)}%</span>
                    </>
                  ) : (
                    <>
                      <TrendingDown size={16} className="text-red-400" />
                      <span className="text-red-400 text-sm font-semibold">{coin.change24h.toFixed(2)}%</span>
                    </>
                  )}
                </div>
              </div>
              <div className="h-8 w-px bg-border" />
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>24h Vol: ${coin.volume24h.toFixed(1)}B</span>
                <span>•</span>
                <span>Market Cap: ${coin.marketCap.toFixed(0)}B</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <style jsx>{`
        @keyframes scroll {
          0% {
            transform: translateX(0);
          }
          100% {
            transform: translateX(-50%);
          }
        }

        :global(.animate-scroll) {
          animation: scroll 30s linear infinite;
        }

        :global(.animate-scroll:hover) {
          animation-play-state: paused;
        }
      `}</style>
    </div>
  );
}
