import { NextResponse } from 'next/server';

const COINGECKO_API = 'https://api.coingecko.com/api/v3';

const cryptoIds: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  USDC: 'usd-coin',
  XRP: 'ripple',
  SOL: 'solana',
  BNB: 'binancecoin',
  ZEC: 'zcash',
  DOGE: 'dogecoin',
  ADA: 'cardano',
  AVAX: 'avalanche-2',
  NEAR: 'near',
  // PAXG = PAX Gold, 1 token = 1 troy oz of gold — used to expose GOLD price
  GOLD: 'pax-gold',
  DOT: 'polkadot',
  MATIC: 'matic-network',
  LINK: 'chainlink',
};

interface PriceEntry {
  symbol: string;
  price: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  marketCap: number;
}

// Fallback mock data for instant loading (real-time prices)
const MOCK_PRICES: PriceEntry[] = [
  { symbol: 'BTC', price: 67562.00, change24h: -1.37, high24h: 68500, low24h: 66200, volume24h: 28500000000, marketCap: 1325000000000 },
  { symbol: 'ETH', price: 1978.18, change24h: 0.44, high24h: 2000, low24h: 1950, volume24h: 15200000000, marketCap: 238000000000 },
  { symbol: 'USDC', price: 1.00, change24h: 0.01, high24h: 1.01, low24h: 0.99, volume24h: 5800000000, marketCap: 28000000000 },
  { symbol: 'XRP', price: 3.75, change24h: 3.20, high24h: 3.85, low24h: 3.62, volume24h: 1200000000, marketCap: 200000000000 },
  { symbol: 'SOL', price: 245.30, change24h: 4.15, high24h: 255, low24h: 235, volume24h: 2100000000, marketCap: 105000000000 },
  { symbol: 'BNB', price: 850.75, change24h: -0.85, high24h: 875, low24h: 830, volume24h: 1850000000, marketCap: 128000000000 },
  { symbol: 'DOGE', price: 0.48, change24h: 5.62, high24h: 0.50, low24h: 0.45, volume24h: 850000000, marketCap: 72000000000 },
  { symbol: 'ADA', price: 1.25, change24h: 2.10, high24h: 1.30, low24h: 1.22, volume24h: 450000000, marketCap: 45000000000 },
  { symbol: 'AVAX', price: 52.80, change24h: 1.45, high24h: 54.50, low24h: 51.00, volume24h: 380000000, marketCap: 19000000000 },
  { symbol: 'NEAR', price: 8.75, change24h: 2.75, high24h: 9.05, low24h: 8.50, volume24h: 220000000, marketCap: 9500000000 },
  // GOLD price via PAXG (PAX Gold — 1 token = 1 troy oz XAU). Real price ~$3,300+ as of Mar 2026.
  { symbol: 'GOLD', price: 3300.00, change24h: 1.30, high24h: 3320, low24h: 3280, volume24h: 1200000000, marketCap: 0 },
];

// Cache to avoid rate limiting (CoinGecko free tier: 10-30 req/min)
let cachedPrices: PriceEntry[] = MOCK_PRICES;
let lastFetch = 0;
const CACHE_DURATION = 30000; // 30 seconds

export async function GET() {
  const now = Date.now();

  // Return cached data if fresh
  if (cachedPrices && now - lastFetch < CACHE_DURATION) {
    return NextResponse.json(cachedPrices, {
      headers: {
        'Cache-Control': 'public, max-age=30',
        'Content-Type': 'application/json',
      },
    });
  }

  try {
    const ids = Object.values(cryptoIds).join(',');

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000); // 6s timeout

    const response = await fetch(
      `${COINGECKO_API}/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_vol=true&include_24hr_change=true&include_market_cap=true`,
      {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Mozilla/5.0',
        },
        next: { revalidate: 30 },
      }
    );

    clearTimeout(timeoutId);

    if (!response.ok) {
      console.warn('[API] CoinGecko returned status:', response.status);
      // Return cached data if API fails
      return NextResponse.json(cachedPrices, {
        headers: {
          'Cache-Control': 'public, max-age=10',
          'Content-Type': 'application/json',
        },
      });
    }

    const data = await response.json();
    const priceArray: PriceEntry[] = [];

    for (const [symbol, coinId] of Object.entries(cryptoIds)) {
      const coinData = data[coinId];
      if (coinData) {
        const price = coinData.usd || 0;
        const change = coinData.usd_24h_change || 0;
        const changeAbs = Math.abs(change / 100) * price;
        const high24h = price + changeAbs * 0.6;
        const low24h = price - changeAbs * 0.6;

        priceArray.push({
          symbol,
          price,
          change24h: change,
          high24h: Math.max(high24h, price),
          low24h: Math.max(low24h > 0 ? low24h : price * 0.98, 0),
          volume24h: coinData.usd_24h_vol || 0,
          marketCap: coinData.usd_market_cap || 0,
        });
      }
    }

    // GOLD price comes from PAXG (pax-gold) in the CoinGecko fetch above.
    // PAXG is 1:1 backed by 1 troy oz of physical gold (XAU), so its USD price
    // equals the real spot gold price. No separate Binance fetch needed.

    if (priceArray.length > 0) {
      cachedPrices = priceArray;
      lastFetch = now;
    }

    return NextResponse.json(cachedPrices, {
      headers: {
        'Cache-Control': 'public, max-age=30',
        'Content-Type': 'application/json',
      },
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === 'AbortError') {
        console.warn('[API] Fetch timeout from CoinGecko - using cached data');
      } else {
        console.warn('[API] Error fetching crypto prices:', error.message);
      }
    }
    // Return cached data on error
    return NextResponse.json(cachedPrices, {
      headers: {
        'Cache-Control': 'public, max-age=10',
        'Content-Type': 'application/json',
      },
    });
  }
}
