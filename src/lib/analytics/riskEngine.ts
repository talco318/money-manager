import { formatIsraelDate } from '@/lib/excel/meitavParser';
import { getMonthlyCloseSeries } from '@/lib/market/yahooFinance';

export interface RiskEvent {
  date: Date;
  type: 'buy' | 'sell' | 'split' | 'stock_dividend' | 'capital_reduction';
  symbol: string;
  quantity: number;
  price: number;
  currency: string;
}

export interface MonthlyReturn {
  ym: string;
  portfolioReturn: number; // decimal, e.g. 0.021
  benchmarkReturn: number | null;
  endValueILS: number;
}

export interface RiskBlock {
  annualizedReturnPercent: number;
  annualizedVolatilityPercent: number;
  downsideDeviationPercent: number;
  sharpeRatio: number;
  sortinoRatio: number;
  maxDrawdownPercent: number;
  maxDrawdownPeakYm: string;
  maxDrawdownTroughYm: string;
  currentDrawdownPercent: number;
}

export interface RiskEngineOutput {
  ok: boolean;
  note: string;
  months: MonthlyReturn[];
  missingSymbols: string[];
  portfolio: RiskBlock | null;
  benchmark: (RiskBlock & { beta: number; alphaPercent: number; monthsCompared: number }) | null;
}

const MIN_MONTHS = 6;

function ymOf(d: Date): string {
  return formatIsraelDate(d).slice(0, 7);
}

function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthEndDate(ym: string): Date {
  const [y, m] = ym.split('-').map(Number);
  const end = new Date(Date.UTC(y, m, 0, 12, 0, 0));
  const now = new Date();
  return end > now ? now : end;
}

function buildRiskBlock(returns: number[], yms: string[], rfAnnual: number): RiskBlock {
  const n = returns.length;
  const rfMonthly = Math.pow(1 + rfAnnual, 1 / 12) - 1;
  const mean = returns.reduce((a, b) => a + b, 0) / n;
  const variance = n > 1 ? returns.reduce((s, r) => s + Math.pow(r - mean, 2), 0) / (n - 1) : 0;
  const sd = Math.sqrt(variance);
  const downside = Math.sqrt(returns.reduce((s, r) => s + Math.pow(Math.min(0, r - rfMonthly), 2), 0) / n);

  const growth = returns.reduce((acc, r) => acc * (1 + r), 1);
  const annualizedReturn = Math.pow(Math.max(growth, 1e-9), 12 / n) - 1;

  let wealth = 1;
  let peak = 1;
  let peakIdx = -1; // -1 = before first month
  let maxDd = 0;
  let ddPeakIdx = -1;
  let ddTroughIdx = 0;
  returns.forEach((r, i) => {
    wealth *= 1 + r;
    if (wealth > peak) {
      peak = wealth;
      peakIdx = i;
    }
    const dd = wealth / peak - 1;
    if (dd < maxDd) {
      maxDd = dd;
      ddPeakIdx = peakIdx;
      ddTroughIdx = i;
    }
  });
  const currentDd = wealth / peak - 1;

  const excessMean = mean - rfMonthly;
  const sharpe = sd > 0 ? (excessMean / sd) * Math.sqrt(12) : 0;
  const sortino = downside > 0 ? (excessMean / downside) * Math.sqrt(12) : 0;

  return {
    annualizedReturnPercent: Number((annualizedReturn * 100).toFixed(2)),
    annualizedVolatilityPercent: Number((sd * Math.sqrt(12) * 100).toFixed(2)),
    downsideDeviationPercent: Number((downside * Math.sqrt(12) * 100).toFixed(2)),
    sharpeRatio: Number(sharpe.toFixed(2)),
    sortinoRatio: Number(sortino.toFixed(2)),
    maxDrawdownPercent: Number((maxDd * 100).toFixed(2)),
    maxDrawdownPeakYm: ddPeakIdx >= 0 ? yms[ddPeakIdx] : yms[0] || '',
    maxDrawdownTroughYm: yms[ddTroughIdx] || '',
    currentDrawdownPercent: Number((currentDd * 100).toFixed(2)),
  };
}

function notOk(note: string): RiskEngineOutput {
  return { ok: false, note, months: [], missingSymbols: [], portfolio: null, benchmark: null };
}

/**
 * Builds a real monthly time-weighted return series of the securities portfolio
 * (Modified Dietz per month, using actual month-end quantities x real month-end prices x real USD/ILS),
 * and compares it with the S&P 500 translated to ILS over the same months.
 */
export async function computeRiskEngine(args: {
  events: RiskEvent[];
  fxLookup: (d: Date | string) => number;
  rfAnnual: number;
  windowMonths?: number;
}): Promise<RiskEngineOutput> {
  const { fxLookup, rfAnnual } = args;
  const events = [...args.events].sort((a, b) => a.date.getTime() - b.date.getTime());
  if (events.length === 0) return notOk('אין עסקאות לחישוב');

  const nowYm = ymOf(new Date());
  const firstYm = ymOf(events[0].date);
  const windowStart = addMonths(nowYm, -(args.windowMonths ?? 36));
  const startYm = firstYm > windowStart ? firstYm : windowStart;
  const baseYm = addMonths(startYm, -1);

  const months: string[] = [];
  for (let ym = baseYm; ym <= nowYm; ym = addMonths(ym, 1)) months.push(ym);

  // Currency per symbol (USD vs ILS) from the most recent event
  const currencyBySymbol = new Map<string, string>();
  for (const e of events) currencyBySymbol.set(e.symbol, e.currency);

  // Quantity snapshots at the end of each month (split/bonus restated so old quantities match split-adjusted prices)
  const qtyNow = new Map<string, number>();
  const snapshots = new Map<string, Map<string, number>>(); // ym -> (symbol -> qty)
  const flowsByMonth = new Map<string, number>();
  let ei = 0;
  for (const ym of months) {
    while (ei < events.length && ymOf(events[ei].date) <= ym) {
      const e = events[ei];
      const q = qtyNow.get(e.symbol) || 0;
      const absQty = Math.abs(e.quantity);
      if (e.type === 'buy') {
        qtyNow.set(e.symbol, q + absQty);
        const fx = e.currency === 'USD' ? fxLookup(e.date) : 1;
        const m = ymOf(e.date);
        flowsByMonth.set(m, (flowsByMonth.get(m) || 0) + absQty * e.price * fx);
      } else if (e.type === 'sell') {
        qtyNow.set(e.symbol, Math.max(0, q - absQty));
        const fx = e.currency === 'USD' ? fxLookup(e.date) : 1;
        const m = ymOf(e.date);
        flowsByMonth.set(m, (flowsByMonth.get(m) || 0) - absQty * e.price * fx);
      } else if (e.type === 'capital_reduction') {
        qtyNow.set(e.symbol, Math.max(0, q - absQty));
      } else if (e.type === 'split' || e.type === 'stock_dividend') {
        if (q > 0) {
          const factor = (q + absQty) / q;
          // restate earlier snapshots for this symbol
          for (const snap of snapshots.values()) {
            const old = snap.get(e.symbol);
            if (old) snap.set(e.symbol, old * factor);
          }
        }
        qtyNow.set(e.symbol, q + absQty);
      }
      ei++;
    }
    snapshots.set(ym, new Map(qtyNow));
  }

  // Symbols that were ever held at a month end inside the window
  const heldSymbols = new Set<string>();
  for (const snap of snapshots.values()) {
    for (const [sym, q] of snap) if (q > 0.0001) heldSymbols.add(sym);
  }

  const seriesBySymbol = new Map<string, Map<string, number>>();
  const symbolList = Array.from(heldSymbols);
  const lookbackMonths = months.length + 3;
  for (let i = 0; i < symbolList.length; i += 6) {
    const chunk = symbolList.slice(i, i + 6);
    const results = await Promise.all(chunk.map((s) => getMonthlyCloseSeries(s, lookbackMonths)));
    chunk.forEach((s, idx) => seriesBySymbol.set(s, results[idx]));
  }

  const lastEventPrice = new Map<string, number>();
  for (const e of events) {
    if (e.price > 0) lastEventPrice.set(e.symbol, e.price * (e.currency === 'USD' ? fxLookup(e.date) : 1));
  }

  const missingSymbols = new Set<string>();
  const valueAtMonthEnd = (ym: string): number => {
    const snap = snapshots.get(ym);
    if (!snap) return 0;
    let total = 0;
    for (const [sym, q] of snap) {
      if (q <= 0.0001) continue;
      const series = seriesBySymbol.get(sym);
      let price: number | undefined;
      if (series && series.size > 0) {
        price = series.get(ym);
        if (price === undefined) {
          // forward-fill from the most recent earlier month
          for (let back = 1; back <= 6 && price === undefined; back++) {
            price = series.get(addMonths(ym, -back));
          }
        }
      }
      const isUsd = currencyBySymbol.get(sym) === 'USD';
      if (price === undefined) {
        missingSymbols.add(sym);
        total += q * (lastEventPrice.get(sym) || 0);
      } else {
        total += q * price * (isUsd ? fxLookup(monthEndDate(ym)) : 1);
      }
    }
    return total;
  };

  const values = new Map<string, number>();
  for (const ym of months) values.set(ym, valueAtMonthEnd(ym));

  // S&P 500 translated to ILS
  const spx = await getMonthlyCloseSeries('^GSPC', lookbackMonths, { convertUsdToIls: true });

  const result: MonthlyReturn[] = [];
  for (let i = 1; i < months.length; i++) {
    const ym = months[i];
    const vStart = values.get(months[i - 1]) || 0;
    const vEnd = values.get(ym) || 0;
    const flow = flowsByMonth.get(ym) || 0;
    const denom = vStart + flow * 0.5;
    if (vStart < 100 || denom <= 0) continue;
    const r = (vEnd - vStart - flow) / denom;
    const spPrev = spx.get(months[i - 1]);
    const spCur = spx.get(ym);
    result.push({
      ym,
      portfolioReturn: r,
      benchmarkReturn: spPrev && spCur ? spCur / spPrev - 1 : null,
      endValueILS: vEnd,
    });
  }

  if (result.length < MIN_MONTHS) {
    return {
      ...notOk(`נמצאו רק ${result.length} חודשי נתונים בני-חישוב (נדרשים לפחות ${MIN_MONTHS}) - המדדים אינם אמינים סטטיסטית`),
      months: result,
      missingSymbols: Array.from(missingSymbols),
    };
  }

  const portfolio = buildRiskBlock(
    result.map((r) => r.portfolioReturn),
    result.map((r) => r.ym),
    rfAnnual
  );

  const paired = result.filter((r) => r.benchmarkReturn !== null);
  let benchmark: RiskEngineOutput['benchmark'] = null;
  if (paired.length >= MIN_MONTHS) {
    const b = paired.map((r) => r.benchmarkReturn as number);
    const p = paired.map((r) => r.portfolioReturn);
    const block = buildRiskBlock(b, paired.map((r) => r.ym), rfAnnual);
    const meanB = b.reduce((a, c) => a + c, 0) / b.length;
    const meanP = p.reduce((a, c) => a + c, 0) / p.length;
    let cov = 0;
    let varB = 0;
    for (let i = 0; i < b.length; i++) {
      cov += (p[i] - meanP) * (b[i] - meanB);
      varB += Math.pow(b[i] - meanB, 2);
    }
    const beta = varB > 0 ? cov / varB : 0;
    const rfM = Math.pow(1 + rfAnnual, 1 / 12) - 1;
    const alphaMonthly = meanP - rfM - beta * (meanB - rfM);
    benchmark = {
      ...block,
      beta: Number(beta.toFixed(2)),
      alphaPercent: Number((alphaMonthly * 12 * 100).toFixed(2)),
      monthsCompared: paired.length,
    };
  }

  const outlier = result.find((r) => Math.abs(r.portfolioReturn) > 0.4);
  return {
    ok: true,
    note: outlier
      ? `זוהה חודש חריג (${outlier.ym}: ${(outlier.portfolioReturn * 100).toFixed(1)}%) - ייתכן שחסרים נתוני מחיר היסטוריים לנייר מסוים`
      : '',
    months: result,
    missingSymbols: Array.from(missingSymbols),
    portfolio,
    benchmark,
  };
}

