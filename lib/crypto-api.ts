// CoinGecko free API for crypto prices
export interface CryptoPrice {
  symbol: string;
  price: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
}

const COINGECKO_API = 'https://api.coingecko.com/api/v3';

const cryptoIds: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  USDC: 'usd-coin',
  XRP: 'ripple',
  SOL: 'solana',
  BNB: 'binancecoin',
  ZEC: 'zcash',
  NEAR: 'near',
  PAXG: 'paxg',
  YFI: 'yearn-finance',
  ADA: 'cardano',
  DOGE: 'dogecoin',
  LINK: 'chainlink',
  AVAX: 'avalanche-2',
};

export async function getCryptoPrices(symbols: string[]): Promise<CryptoPrice[]> {
  try {
    const ids = symbols
      .map((s) => cryptoIds[s])
      .filter(Boolean)
      .join(',');

    if (!ids) return [];

    const response = await fetch(
      `${COINGECKO_API}/simple/price?ids=${ids}&vs_currencies=usd&include_market_cap=true&include_24hr_vol=true&include_24hr_change=true&include_high_low_24h=true`
    );

    if (!response.ok) throw new Error('Failed to fetch prices');

    const data = await response.json();
    const result: CryptoPrice[] = [];

    Object.entries(data).forEach(([coinId, coinData]: [string, any]) => {
      const symbol = Object.entries(cryptoIds).find(
        ([_, id]) => id === coinId
      )?.[0];

      if (symbol) {
        result.push({
          symbol,
          price: coinData.usd || 0,
          change24h: coinData.usd_24h_change || 0,
          high24h: coinData.usd_24h_high || 0,
          low24h: coinData.usd_24h_low || 0,
          volume24h: coinData.usd_24h_vol || 0,
        });
      }
    });

    return result;
  } catch (error) {
    console.error('Error fetching crypto prices:', error);
    return [];
  }
}

export async function getSingleCryptoPrice(symbol: string): Promise<CryptoPrice | null> {
  const prices = await getCryptoPrices([symbol]);
  return prices[0] || null;
}

export async function getGoldPrice(): Promise<number> {
  try {
    // Fetch gold price from CoinGecko's commodities endpoint
    const response = await fetch(
      `${COINGECKO_API}/simple/price?ids=paxg&vs_currencies=usd&include_24hr_change=true`
    );

    if (!response.ok) throw new Error('Failed to fetch gold price');

    const data = await response.json();
    return data.paxg?.usd || 2124.50;
  } catch (error) {
    console.error('Error fetching gold price:', error);
    return 2124.50; // Fallback price
  }
}

export async function getGoldPriceData(): Promise<CryptoPrice> {
  try {
    const response = await fetch(
      `${COINGECKO_API}/simple/price?ids=paxg&vs_currencies=usd&include_24hr_change=true&include_high_low_24h=true&include_24hr_vol=true`
    );

    if (!response.ok) throw new Error('Failed to fetch gold price');

    const data = await response.json();
    const goldData = data.paxg || {};

    return {
      symbol: 'GOLD',
      price: goldData.usd || 2124.50,
      change24h: goldData.usd_24h_change || 0.75,
      high24h: goldData.usd_24h_high || 2150.00,
      low24h: goldData.usd_24h_low || 2100.00,
      volume24h: goldData.usd_24h_vol || 1000000,
    };
  } catch (error) {
    console.error('Error fetching gold price data:', error);
    return {
      symbol: 'GOLD',
      price: 2124.50,
      change24h: 0.75,
      high24h: 2150.00,
      low24h: 2100.00,
      volume24h: 1000000,
    };
  }
}
