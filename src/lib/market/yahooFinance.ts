import YahooFinance from 'yahoo-finance2';

// Create a single instance (suppress survey notice)
const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey'] });

export interface QuoteData {
  symbol: string;
  name?: string;
  price: number;
  change: number;
  changePercent: number;
  previousClose: number;
  dayHigh?: number;
  dayLow?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  marketCap?: number;
  volume?: number;
  currency: string;
  marketState: string;
  lastUpdated: Date;
}

export interface HistoricalData {
  date: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  adjClose: number;
}

// Cache for historical USD/ILS daily series & dynamic ticker lookups
let usdIlsHistoryCache: { map: Map<string, number>; sortedDates: string[]; timestamp: number } | null = null;
const symbolSearchCache = new Map<string, string | null>();
let lastKnownUsdIlsRate = 3.26;

/**
 * Dynamically resolve a US/foreign ticker symbol from a company/ETF name via Yahoo Finance Search
 * Used when Meitav exports only a company name + domestic numeric security ID (without ticker in parentheses).
 */
export async function resolveForeignTickerByName(rawName: string): Promise<string | null> {
  const cleanName = rawName
    .replace(/,\s*\d+$/, '')
    .replace(/\b(inc\.?|ltd\.?|corp\.?|co\.?|plc|class\s+[abc])\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleanName || cleanName.length < 2) return null;

  const cacheKey = cleanName.toLowerCase();
  if (symbolSearchCache.has(cacheKey)) {
    return symbolSearchCache.get(cacheKey) || null;
  }

  try {
    const res = await yahooFinance.search(cleanName, { quotesCount: 8, newsCount: 0 });
    const quotes = (res?.quotes || []) as Array<{
      symbol?: string;
      quoteType?: string;
      exchange?: string;
    }>;

    // Prefer US exchanges (NASDAQ / NYSE / NYSE Arca / BATS / OTC) Equity or ETF
    const usExchanges = new Set(['NMS', 'NGM', 'NCM', 'NYQ', 'PCX', 'ASE', 'BTS', 'PNK']);
    const bestMatch =
      quotes.find(
        q =>
          q.symbol &&
          (q.quoteType === 'EQUITY' || q.quoteType === 'ETF') &&
          q.exchange &&
          usExchanges.has(q.exchange) &&
          /^[A-Z.-]{1,6}$/.test(q.symbol)
      ) ||
      quotes.find(
        q =>
          q.symbol &&
          (q.quoteType === 'EQUITY' || q.quoteType === 'ETF') &&
          /^[A-Z]{1,5}$/.test(q.symbol)
      );

    const resolved = bestMatch?.symbol ? bestMatch.symbol.toUpperCase() : null;
    symbolSearchCache.set(cacheKey, resolved);
    return resolved;
  } catch (err) {
    console.warn(`Dynamic symbol lookup failed for "${cleanName}":`, err);
    return null;
  }
}

/**
 * Get daily historical USD/ILS rate lookup function (with forward-fill across weekends/holidays)
 */
export async function getHistoricalUsdIlsLookup(): Promise<(date: Date | string) => number> {
  const now = Date.now();
  if (!usdIlsHistoryCache || now - usdIlsHistoryCache.timestamp > 6 * 60 * 60 * 1000) {
    try {
      const hist = await yahooFinance.historical('USDILS=X', {
        period1: new Date('2019-12-25'),
        period2: new Date(),
        interval: '1d',
      });
      const map = new Map<string, number>();
      for (const item of hist) {
        const rate = item.adjClose || item.close;
        if (rate && rate > 0) {
          const dStr = new Date(item.date).toISOString().slice(0, 10);
          map.set(dStr, rate);
          lastKnownUsdIlsRate = rate;
        }
      }
      const sortedDates = Array.from(map.keys()).sort();
      usdIlsHistoryCache = { map, sortedDates, timestamp: now };
    } catch (error) {
      console.error('Error fetching historical USD/ILS series:', error);
    }
  }

  const fallback = lastKnownUsdIlsRate;
  return (dateInput: Date | string): number => {
    if (!usdIlsHistoryCache || usdIlsHistoryCache.sortedDates.length === 0) {
      return fallback;
    }
    const dStr =
      typeof dateInput === 'string'
        ? dateInput.slice(0, 10)
        : new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Jerusalem',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(dateInput);

    const exact = usdIlsHistoryCache.map.get(dStr);
    if (exact) return exact;

    // Binary search for most recent trading day <= dStr (weekends/holidays)
    const dates = usdIlsHistoryCache.sortedDates;
    let lo = 0;
    let hi = dates.length - 1;
    let bestIdx = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (dates[mid] <= dStr) {
        bestIdx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return usdIlsHistoryCache.map.get(dates[bestIdx]) || fallback;
  };
}
// Simple in-memory cache
const cache = new Map<string, { data: QuoteData; timestamp: number }>();
const CACHE_TTL = 15 * 60 * 1000; // 15 minutes in milliseconds

// Israeli securities proxy mapping to Yahoo Finance symbols
// Note: Foreign-index TASE funds trade in London/Europe in USD and track via USD/ILS; domestic TASE ETFs track TASE indices/leaders in ILS.
const ISRAELI_PROXY_MAPPING: Record<string, { targetSymbol: string; inUSD: boolean; multiplier?: number }> = {
  // iShares Core S&P 500 UCITS ETF (TASE: 1159250 -> LSE: CSPX.L)
  '1159250': { targetSymbol: 'CSPX.L', inUSD: true },
  // iShares MSCI ACWI UCITS ETF (TASE: 1159235 -> LSE: ISAC.L)
  '1159235': { targetSymbol: 'ISAC.L', inUSD: true },
  // iShares Core MSCI EM IMI UCITS ETF (TASE: 1159169 -> LSE: EIMI.L)
  '1159169': { targetSymbol: 'EIMI.L', inUSD: true },
  // Invesco S&P 500 UCITS ETF (TASE: 1183441 -> LSE: SPXS.L; LSE also executed 100:1 split so 1:1 USD*ILS)
  '1183441': { targetSymbol: 'SPXS.L', inUSD: true },
  // ATF סל ת"א 125 (TASE: 1238203 -> tracks ^TA125.TA index in ILS)
  '1238203': { targetSymbol: '^TA125.TA', inUSD: false, multiplier: 0.0117293 },
  // הרל.אינ בנק ישר (TASE: 1148949 -> tracks Israeli banks via LUMI.TA in ILA->ILS)
  '1148949': { targetSymbol: 'LUMI.TA', inUSD: false, multiplier: 0.0099085 },
};

// Fallback market prices for Israeli securities if Yahoo Finance is unreachable
const ISRAELI_FALLBACK_PRICES: Record<string, { price: number; name?: string }> = {
  // ATF סל ת"א 125
  '1238203': { price: 46.79, name: 'ATF סל ת"א 125' },
  // הרל.אינ בנק ישר
  '1148949': { price: 71.44, name: 'הרל.אינ בנק ישר' },
};

/**
 * Get real-time quote for a single symbol
 */
export async function getQuote(symbol: string, knownRate?: number): Promise<QuoteData | null> {
  try {
    // Check cache first
    const cached = cache.get(symbol);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return cached.data;
    }

    const proxy = ISRAELI_PROXY_MAPPING[symbol];
    const fetchSymbol = proxy ? proxy.targetSymbol : symbol;

    let quote = null;
    try {
      quote = await yahooFinance.quote(fetchSymbol);
    } catch {
      // Fallback below
    }
    
    if (!quote || !quote.regularMarketPrice) {
      const fallback = ISRAELI_FALLBACK_PRICES[symbol];
      if (fallback) {
        const quoteData: QuoteData = {
          symbol,
          name: fallback.name,
          price: fallback.price,
          change: 0,
          changePercent: 0,
          previousClose: fallback.price,
          currency: 'ILS',
          marketState: 'CLOSED',
          lastUpdated: new Date(),
        };
        cache.set(symbol, { data: quoteData, timestamp: Date.now() });
        return quoteData;
      }
      return null;
    }

    let price = quote.regularMarketPrice;
    let change = quote.regularMarketChange || 0;
    let previousClose = quote.regularMarketPreviousClose || price;
    let currency = quote.currency || 'USD';

    const mult = proxy?.multiplier ?? 1;
    const rate = proxy?.inUSD ? (knownRate ?? (await getUsdIlsRate())) : 1;

    // If this is an Israeli fund mapped to an international USD UCITS ETF, convert to ILS
    if (proxy && proxy.inUSD) {
      price = Number((price * rate * mult).toFixed(2));
      change = Number((change * rate * mult).toFixed(2));
      previousClose = Number((previousClose * rate * mult).toFixed(2));
      currency = 'ILS';
    } else if (mult !== 1) {
      price = Number((price * mult).toFixed(2));
      change = Number((change * mult).toFixed(2));
      previousClose = Number((previousClose * mult).toFixed(2));
      if (proxy && !proxy.inUSD) {
        currency = 'ILS';
      }
    }

    const quoteData: QuoteData = {
      symbol: symbol, // Return the requested symbol
      name: quote.shortName || quote.longName,
      price,
      change,
      changePercent: quote.regularMarketChangePercent || 0,
      previousClose,
      dayHigh: quote.regularMarketDayHigh ? (proxy?.inUSD ? Number((quote.regularMarketDayHigh * rate * mult).toFixed(2)) : quote.regularMarketDayHigh * mult) : undefined,
      dayLow: quote.regularMarketDayLow ? (proxy?.inUSD ? Number((quote.regularMarketDayLow * rate * mult).toFixed(2)) : quote.regularMarketDayLow * mult) : undefined,
      fiftyTwoWeekHigh: quote.fiftyTwoWeekHigh ? quote.fiftyTwoWeekHigh * mult : undefined,
      fiftyTwoWeekLow: quote.fiftyTwoWeekLow ? quote.fiftyTwoWeekLow * mult : undefined,
      marketCap: quote.marketCap,
      volume: quote.regularMarketVolume,
      currency,
      marketState: quote.marketState || 'CLOSED',
      lastUpdated: new Date(),
    };

    // Update cache
    cache.set(symbol, { data: quoteData, timestamp: Date.now() });

    return quoteData;
  } catch (error) {
    console.error(`Error fetching quote for ${symbol}:`, error);
    return null;
  }
}

/**
 * Get real-time quotes for multiple symbols
 */
export async function getQuotes(symbols: string[]): Promise<Map<string, QuoteData>> {
  const results = new Map<string, QuoteData>();
  
  if (symbols.length === 0) {
    return results;
  }

  // Filter out symbols we have in cache
  const symbolsToFetch: string[] = [];
  for (const symbol of symbols) {
    const cached = cache.get(symbol);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      results.set(symbol, cached.data);
    } else {
      symbolsToFetch.push(symbol);
    }
  }

  if (symbolsToFetch.length === 0) {
    return results;
  }

  try {
    // Pre-fetch rate once for all proxy calculations
    const usdIlsRate = await getUsdIlsRate();

    // Fetch all uncached quotes in parallel
    const fetched = await Promise.all(
      symbolsToFetch.map(async (symbol) => {
        try {
          const q = await getQuote(symbol, usdIlsRate);
          return { symbol, quote: q };
        } catch {
          return { symbol, quote: null };
        }
      })
    );

    for (const { symbol, quote } of fetched) {
      if (quote) {
        results.set(symbol, quote);
      }
    }
  } catch (error) {
    console.error('Error fetching multiple quotes:', error);
  }

  return results;
}

let usdIlsPromise: Promise<number> | null = null;

/**
 * Get USD/ILS exchange rate
 */
export async function getUsdIlsRate(): Promise<number> {
  const cached = cache.get('USDILS=X');
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.data.price;
  }

  if (usdIlsPromise) {
    return usdIlsPromise;
  }

  usdIlsPromise = (async () => {
    try {
      const quote = await yahooFinance.quote('USDILS=X');
      
      if (quote && quote.regularMarketPrice) {
        const quoteData: QuoteData = {
          symbol: 'USDILS=X',
          price: quote.regularMarketPrice,
          change: quote.regularMarketChange || 0,
          changePercent: quote.regularMarketChangePercent || 0,
          previousClose: quote.regularMarketPreviousClose || quote.regularMarketPrice,
          currency: 'ILS',
          marketState: quote.marketState || 'CLOSED',
          lastUpdated: new Date(),
        };
        
        cache.set('USDILS=X', { data: quoteData, timestamp: Date.now() });
        lastKnownUsdIlsRate = quote.regularMarketPrice;
        return quote.regularMarketPrice;
      }
      
      return lastKnownUsdIlsRate;
    } catch (error) {
      console.error('Error fetching USD/ILS rate:', error);
      return lastKnownUsdIlsRate; // Use last known rate instead of arbitrary hardcoded constant
    } finally {
      usdIlsPromise = null;
    }
  })();

  return usdIlsPromise;
}

/**
 * Get historical data for a symbol
 */
export async function getHistoricalData(
  symbol: string,
  period: '1mo' | '3mo' | '6mo' | '1y' | '2y' | '5y' | 'max' = '1y'
): Promise<HistoricalData[]> {
  try {
    const endDate = new Date();
    const startDate = new Date();
    
    switch (period) {
      case '1mo':
        startDate.setMonth(startDate.getMonth() - 1);
        break;
      case '3mo':
        startDate.setMonth(startDate.getMonth() - 3);
        break;
      case '6mo':
        startDate.setMonth(startDate.getMonth() - 6);
        break;
      case '1y':
        startDate.setFullYear(startDate.getFullYear() - 1);
        break;
      case '2y':
        startDate.setFullYear(startDate.getFullYear() - 2);
        break;
      case '5y':
        startDate.setFullYear(startDate.getFullYear() - 5);
        break;
      case 'max':
        startDate.setTime(new Date('2000-01-01').getTime());
        break;
    }

    const proxy = ISRAELI_PROXY_MAPPING[symbol];
    const fetchSymbol = proxy ? proxy.targetSymbol : symbol;
    const mult = proxy?.multiplier ?? 1;
    const needsHistoricalFx = Boolean(proxy && proxy.inUSD);

    const [historical, fxLookup] = await Promise.all([
      yahooFinance.historical(fetchSymbol, {
        period1: startDate,
        period2: endDate,
        interval: '1d',
      }),
      needsHistoricalFx ? getHistoricalUsdIlsLookup() : Promise.resolve(null),
    ]);

    return historical.map((item) => {
      const dayFactor = (fxLookup ? fxLookup(item.date) : 1) * mult;
      return {
        date: item.date,
        open: (item.open || 0) * dayFactor,
        high: (item.high || 0) * dayFactor,
        low: (item.low || 0) * dayFactor,
        close: (item.close || 0) * dayFactor,
        volume: item.volume || 0,
        adjClose: (item.adjClose || item.close || 0) * dayFactor,
      };
    });
  } catch (error) {
    console.error(`Error fetching historical data for ${symbol}:`, error);
    return [];
  }
}

/**
 * Get S&P 500 historical data for comparison
 */
export async function getSP500Historical(
  period: '1mo' | '3mo' | '6mo' | '1y' | '2y' | '5y' | 'max' = '1y'
): Promise<HistoricalData[]> {
  return getHistoricalData('^GSPC', period);
}

/**
 * Clear the cache
 */
export function clearCache(): void {
  cache.clear();
}

/**
 * Get cache stats
 */
export function getCacheStats(): { size: number; symbols: string[] } {
  return {
    size: cache.size,
    symbols: Array.from(cache.keys()),
  };
}

// ============================================================================
// Extended market-data helpers (monthly series, dividend profile, USD-linked funds)
// ============================================================================

/** True for TASE funds whose underlying is a USD-denominated foreign index fund (price moves with USD/ILS) */
export function isUsdLinkedIsraeliFund(symbol: string): boolean {
  return Boolean(ISRAELI_PROXY_MAPPING[symbol]?.inUSD);
}

const monthlySeriesCache = new Map<string, { data: Map<string, number>; timestamp: number }>();

/**
 * Month-end close series keyed by 'YYYY-MM'.
 * - Israeli proxy funds are converted to ILS using the USD/ILS rate of each month-end (historical, not today's rate).
 * - Plain US tickers stay in USD unless opts.convertUsdToIls is true.
 */
export async function getMonthlyCloseSeries(
  symbol: string,
  months = 40,
  opts?: { convertUsdToIls?: boolean }
): Promise<Map<string, number>> {
  const key = `${symbol}|${months}|${opts?.convertUsdToIls ? 'ils' : 'native'}`;
  const cached = monthlySeriesCache.get(key);
  if (cached && Date.now() - cached.timestamp < 6 * 60 * 60 * 1000) {
    return cached.data;
  }

  const out = new Map<string, number>();
  try {
    const proxy = ISRAELI_PROXY_MAPPING[symbol];
    const fetchSymbol = proxy ? proxy.targetSymbol : symbol;
    const mult = proxy?.multiplier ?? 1;
    const needFx = Boolean(proxy?.inUSD) || Boolean(opts?.convertUsdToIls);

    const start = new Date();
    start.setMonth(start.getMonth() - months);

    const [chart, fx] = await Promise.all([
      yahooFinance.chart(fetchSymbol, { period1: start, period2: new Date(), interval: '1mo' }),
      needFx ? getHistoricalUsdIlsLookup() : Promise.resolve(null),
    ]);

    const today = new Date();
    for (const q of chart.quotes) {
      const close = q.close ?? q.adjclose;
      if (!close || close <= 0) continue;
      const d = new Date(q.date);
      const ym = d.toISOString().slice(0, 7);
      const monthEnd = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
      const cap = monthEnd > today ? today : monthEnd;
      const fxRate = fx ? fx(cap) : 1;
      out.set(ym, close * mult * fxRate);
    }
  } catch (error) {
    console.warn(`Monthly series unavailable for ${symbol}:`, error);
  }

  monthlySeriesCache.set(key, { data: out, timestamp: Date.now() });
  return out;
}

export interface DividendProfile {
  annualPerShare: number;       // sum of cash dividends per share over the last 12 months (native currency)
  paymentsLast12m: number;
  eventMonths: number[];        // calendar month (1-12) of each ex-dividend event in the last 12 months
  frequency: 'monthly' | 'quarterly' | 'semi-annual' | 'annual';
  lastExDate: string | null;
}

const dividendProfileCache = new Map<string, { data: DividendProfile | null; timestamp: number }>();

/**
 * Real trailing-12-month cash-dividend profile from Yahoo Finance dividend events.
 * Returns null for accumulating funds (no cash distributions) and Israeli proxy funds.
 */
export async function getDividendProfile(symbol: string): Promise<DividendProfile | null> {
  if (ISRAELI_PROXY_MAPPING[symbol] || /^\d{6,8}$/.test(symbol)) return null;

  const cached = dividendProfileCache.get(symbol);
  if (cached && Date.now() - cached.timestamp < 12 * 60 * 60 * 1000) {
    return cached.data;
  }

  let profile: DividendProfile | null = null;
  try {
    const end = new Date();
    const start = new Date(end.getTime() - 366 * 24 * 60 * 60 * 1000);
    const chart = await yahooFinance.chart(symbol, {
      period1: start,
      period2: end,
      interval: '1d',
      events: 'div',
    });
    const events = ((chart.events as unknown as { dividends?: Array<{ amount: number; date: Date }> } | undefined)
      ?.dividends ?? []) as Array<{ amount: number; date: Date }>;

    if (events.length > 0) {
      const sorted = [...events].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      const annualPerShare = sorted.reduce((s, e) => s + (e.amount || 0), 0);
      const count = sorted.length;
      profile = {
        annualPerShare,
        paymentsLast12m: count,
        eventMonths: sorted.map((e) => new Date(e.date).getUTCMonth() + 1),
        frequency: count >= 10 ? 'monthly' : count >= 3 ? 'quarterly' : count === 2 ? 'semi-annual' : 'annual',
        lastExDate: new Date(sorted[count - 1].date).toISOString().slice(0, 10),
      };
    }
  } catch (error) {
    console.warn(`Dividend profile unavailable for ${symbol}:`, error);
  }

  dividendProfileCache.set(symbol, { data: profile, timestamp: Date.now() });
  return profile;
}
