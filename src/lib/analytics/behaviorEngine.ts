import { getHistoricalData } from '@/lib/market/yahooFinance';
import type {
  BehavioralAuditStats,
  TradeAuditItem,
  TradeBehaviorType,
} from '@/lib/analytics/intelligence';

export interface BehaviorTradeInput {
  id: string;
  date: Date;
  type: 'buy' | 'sell';
  symbol: string;
  name: string;
  price: number;
  amountILS: number;
}

interface PricePoint {
  t: number;
  c: number;
}

const DAY = 24 * 60 * 60 * 1000;

function closeOnOrBefore(series: PricePoint[], t: number): number | null {
  if (series.length === 0 || t < series[0].t) return null;
  let lo = 0;
  let hi = series.length - 1;
  let best = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid].t <= t) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return series[best].c;
}

const pct = (from: number | null, to: number | null): number | null =>
  from && to && from > 0 ? ((to - from) / from) * 100 : null;

const avg = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const round1 = (n: number): number => Number(n.toFixed(1));
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

function emptyStats(note: string): BehavioralAuditStats {
  return {
    totalAuditedTrades: 0,
    tradesWithMarketData: 0,
    dataNote: note,
    overallTimingScore: 0,
    disciplineRating: 'טעונת שיפור',
    fomoTradesCount: 0,
    dipBuysCount: 0,
    panicSellsCount: 0,
    disciplinedTradesCount: 0,
    fomoAvgReturn90d: 0,
    dipBuyAvgReturn90d: 0,
    alphaFromDisciplinePercent: 0,
    trades: [],
    behavioralInsights: [],
  };
}

/**
 * Post-decision audit based on REAL daily market prices (Yahoo Finance) around each trade:
 * 7/30/90 days before and after the trade date. Trades with no available price history are
 * listed but excluded from every statistic - nothing is estimated or invented.
 */
export async function computeBehavioralAudit(
  allTrades: BehaviorTradeInput[],
  windowYears = 3
): Promise<BehavioralAuditStats> {
  const cutoff = Date.now() - windowYears * 365 * DAY;
  const trades = allTrades.filter((t) => t.date.getTime() >= cutoff);
  if (trades.length === 0) return emptyStats('אין עסקאות בשלוש השנים האחרונות');

  // Latest-traded symbols first, capped to keep the request light
  const symbolOrder: string[] = [];
  for (const t of [...trades].sort((a, b) => b.date.getTime() - a.date.getTime())) {
    if (!symbolOrder.includes(t.symbol)) symbolOrder.push(t.symbol);
  }
  const symbols = symbolOrder.slice(0, 24);

  const history = new Map<string, PricePoint[]>();
  const fetchSeries = async (sym: string): Promise<PricePoint[]> => {
    const rows = await getHistoricalData(sym, '5y');
    return rows
      .filter((r) => r.close > 0)
      .map((r) => ({ t: new Date(r.date).getTime(), c: r.close }))
      .sort((a, b) => a.t - b.t);
  };
  const all = [...symbols, '^GSPC'];
  for (let i = 0; i < all.length; i += 6) {
    const chunk = all.slice(i, i + 6);
    const res = await Promise.all(chunk.map((s) => fetchSeries(s).catch(() => [] as PricePoint[])));
    chunk.forEach((s, idx) => history.set(s, res[idx]));
  }
  const spx = history.get('^GSPC') || [];

  // Regular accumulation per symbol = buys spread over >= 3 distinct months
  const buyMonthsBySymbol = new Map<string, Set<string>>();
  for (const t of trades) {
    if (t.type !== 'buy') continue;
    const set = buyMonthsBySymbol.get(t.symbol) || new Set<string>();
    set.add(t.date.toISOString().slice(0, 7));
    buyMonthsBySymbol.set(t.symbol, set);
  }

  interface Enriched {
    item: TradeAuditItem;
    ts: number;
    hasData: boolean;
    post90: number | null;
    spxDayMove: number | null;
  }
  const enriched: Enriched[] = [];

  for (const t of trades) {
    const series = history.get(t.symbol) || [];
    const d0 = t.date.getTime();
    const lastT = series.length ? series[series.length - 1].t : 0;
    const p0 = closeOnOrBefore(series, d0);

    const pre = (n: number) => (p0 ? pct(closeOnOrBefore(series, d0 - n * DAY), p0) : null);
    const post = (n: number) => (p0 && d0 + n * DAY <= lastT ? pct(p0, closeOnOrBefore(series, d0 + n * DAY)) : null);

    const pre7 = pre(7);
    const pre30 = pre(30);
    const pre90 = pre(90);
    const post7 = post(7);
    const post30 = post(30);
    const post90 = post(90);
    const hasData = p0 !== null && pre30 !== null;

    const spxPrev = closeOnOrBefore(spx, d0 - DAY);
    const spxCur = closeOnOrBefore(spx, d0);
    const spxDayMove = pct(spxPrev, spxCur);

    let behavior: TradeBehaviorType = 'NEUTRAL_TRADE';
    let marketContext = 'אין נתוני מחיר היסטוריים זמינים לנייר זה';
    let verdict = 'לא ניתן לנתח - חסר מידע שוק';
    let score = -1; // -1 = not scored

    if (hasData) {
      marketContext = `שינוי ב-30 הימים שלפני העסקה: ${(pre30 as number).toFixed(1)}%`;
      if (t.type === 'buy') {
        if ((pre30 as number) >= 12) {
          behavior = 'FOMO_CHASE';
          marketContext = `הנייר עלה ${(pre30 as number).toFixed(1)}% בחודש שלפני הקנייה`;
        } else if ((pre30 as number) <= -7) {
          behavior = 'DIP_BUYER';
          marketContext = `הנייר ירד ${Math.abs(pre30 as number).toFixed(1)}% בחודש שלפני הקנייה`;
        } else if ((buyMonthsBySymbol.get(t.symbol)?.size || 0) >= 3) {
          behavior = 'DISCIPLINED_DCA';
          marketContext = 'רכישה חוזרת של אותו נייר במספר חודשים (צבירה הדרגתית)';
        }
        if (post90 !== null) {
          score = clamp(50 + post90 * 2, 0, 100);
          verdict =
            post90 >= 0
              ? `90 יום אחרי הקנייה הנייר עלה ${post90.toFixed(1)}%`
              : `90 יום אחרי הקנייה הנייר ירד ${Math.abs(post90).toFixed(1)}%`;
        } else {
          verdict = 'טרם חלפו 90 יום - אין עדיין תוצאה';
        }
      } else {
        if (post90 !== null) {
          score = clamp(50 - post90 * 2, 0, 100);
          if (post90 > 10) {
            behavior = 'PANIC_SELL';
            verdict = `הנייר המשיך לעלות ${post90.toFixed(1)}% ב-90 הימים שאחרי המכירה`;
          } else if (post90 <= 0) {
            behavior = 'PROFIT_TAKE';
            verdict = `הנייר ירד ${Math.abs(post90).toFixed(1)}% אחרי המכירה - מכירה מוצלחת`;
          } else {
            verdict = `הנייר עלה ${post90.toFixed(1)}% אחרי המכירה`;
          }
        } else {
          verdict = 'טרם חלפו 90 יום - אין עדיין תוצאה';
        }
      }
    }

    const badge: Record<TradeBehaviorType, string> = {
      FOMO_CHASE: 'text-rose-700 bg-rose-50',
      DIP_BUYER: 'text-emerald-700 bg-emerald-50',
      DISCIPLINED_DCA: 'text-blue-700 bg-blue-50',
      PANIC_SELL: 'text-amber-700 bg-amber-50',
      PROFIT_TAKE: 'text-emerald-700 bg-emerald-50',
      NEUTRAL_TRADE: 'text-gray-600 bg-gray-100',
    };
    const title: Record<TradeBehaviorType, string> = {
      FOMO_CHASE: 'רדיפה אחרי עליות (FOMO)',
      DIP_BUYER: 'קנייה בשפל (Buy The Dip)',
      DISCIPLINED_DCA: 'צבירה הדרגתית (DCA)',
      PANIC_SELL: 'מכירה מוקדמת (Paper Hands)',
      PROFIT_TAKE: 'מכירה מוצלחת',
      NEUTRAL_TRADE: 'מסחר רגיל',
    };

    enriched.push({
      hasData,
      ts: d0,
      post90,
      spxDayMove,
      item: {
        id: `audit-${t.id}`,
        date: t.date.toLocaleDateString('he-IL'),
        symbol: t.symbol,
        name: t.name || t.symbol,
        type: t.type === 'buy' ? 'BUY' : 'SELL',
        amountILS: Math.round(t.amountILS),
        price: t.price,
        hasMarketData: hasData,
        preTradeReturn7d: round1(pre7 ?? 0),
        preTradeReturn30d: round1(pre30 ?? 0),
        preTradeReturn90d: round1(pre90 ?? 0),
        postTradeReturn7d: round1(post7 ?? 0),
        postTradeReturn30d: round1(post30 ?? 0),
        postTradeReturn90d: round1(post90 ?? 0),
        behavior,
        behaviorTitle: title[behavior],
        behaviorBadgeColor: badge[behavior],
        timingQualityScore: score < 0 ? 0 : Math.round(score),
        marketContext,
        postTradeVerdict: verdict,
      },
    });
  }

  const withData = enriched.filter((e) => e.hasData);
  const scored = enriched.filter((e) => e.hasData && e.item.timingQualityScore > 0 && e.post90 !== null);
  const fomo = enriched.filter((e) => e.item.behavior === 'FOMO_CHASE');
  const dips = enriched.filter((e) => e.item.behavior === 'DIP_BUYER');
  const dca = enriched.filter((e) => e.item.behavior === 'DISCIPLINED_DCA');
  const paper = enriched.filter((e) => e.item.behavior === 'PANIC_SELL');

  const fomoAvg = avg(fomo.filter((e) => e.post90 !== null).map((e) => e.post90 as number));
  const dipAvg = avg(dips.filter((e) => e.post90 !== null).map((e) => e.post90 as number));
  const haveBoth =
    fomo.some((e) => e.post90 !== null) && dips.some((e) => e.post90 !== null);

  const overall = scored.length ? Math.round(avg(scored.map((e) => e.item.timingQualityScore))) : 0;
  const rating: BehavioralAuditStats['disciplineRating'] =
    scored.length === 0 ? 'טעונת שיפור' : overall >= 65 ? 'מצוינת' : overall >= 55 ? 'טובה מאוד' : overall >= 45 ? 'בינונית' : 'טעונת שיפור';

  const insights: BehavioralAuditStats['behavioralInsights'] = [];

  if (haveBoth) {
    insights.push({
      id: 'insight-dip-vs-fomo',
      type: 'timing_stat',
      title: 'קנייה אחרי ירידה מול קנייה אחרי זינוק',
      description: `קניות שביצעת אחרי ירידה של 7%+ הניבו בממוצע ${round1(dipAvg)}% ב-90 הימים שאחריהן, מול ${round1(fomoAvg)}% בקניות אחרי זינוק של 12%+ (${dips.length} מול ${fomo.length} עסקאות - מדגם קטן, לא מסקנה סטטיסטית).`,
      statValue: `${round1(dipAvg - fomoAvg)}% פער`,
    });
  } else {
    insights.push({
      id: 'insight-dip-vs-fomo',
      type: 'timing_stat',
      title: 'קנייה אחרי ירידה מול קנייה אחרי זינוק',
      description: `אין מספיק עסקאות מכל סוג עם תוצאת 90 יום (שפל: ${dips.length}, FOMO: ${fomo.length}) כדי להשוות.`,
      statValue: 'אין מספיק נתונים',
    });
  }

  const buysDown = enriched.filter((e) => e.item.type === 'BUY' && e.post90 !== null && e.spxDayMove !== null && e.spxDayMove <= -1.5);
  const buysOther = enriched.filter((e) => e.item.type === 'BUY' && e.post90 !== null && e.spxDayMove !== null && e.spxDayMove > -1.5);
  if (buysDown.length >= 3 && buysOther.length >= 3) {
    const a = avg(buysDown.map((e) => e.post90 as number));
    const b = avg(buysOther.map((e) => e.post90 as number));
    insights.push({
      id: 'insight-down-days',
      type: 'timing_stat',
      title: 'קניות בימים שה-S&P 500 ירד 1.5%+',
      description: `קניות בימי ירידה חדה בשוק הניבו בממוצע ${round1(a)}% ב-90 יום, מול ${round1(b)}% בשאר הקניות (${buysDown.length} מול ${buysOther.length} עסקאות).`,
      statValue: `${round1(a - b)}% פער`,
    });
  }

  const sellsWithResult = enriched.filter((e) => e.item.type === 'SELL' && e.post90 !== null);
  if (sellsWithResult.length >= 3) {
    const avgAfterSell = avg(sellsWithResult.map((e) => e.post90 as number));
    insights.push({
      id: 'insight-sells',
      type: avgAfterSell > 3 ? 'weakness' : 'strength',
      title: 'מה קרה לניירות אחרי שמכרת אותם',
      description: `ב-${sellsWithResult.length} מכירות עם תוצאת 90 יום, הנייר השתנה בממוצע ${round1(avgAfterSell)}% אחרי המכירה; ב-${paper.length} מהן הוא עלה מעל 10% (מכירה מוקדמת).`,
      statValue: `${paper.length} מכירות מוקדמות`,
    });
  }

  insights.push({
    id: 'insight-coverage',
    type: 'strength',
    title: 'כיסוי נתוני שוק',
    description: `נותחו ${withData.length} מתוך ${enriched.length} עסקאות מ-${windowYears} השנים האחרונות. עסקאות בניירות ללא היסטוריית מחירים ב-Yahoo (למשל ניירות שנמחקו מהמסחר) מוצגות אך אינן נכללות בסטטיסטיקה.`,
    statValue: `${withData.length}/${enriched.length}`,
  });

  const tradesSorted = [...enriched].sort((a, b) => b.ts - a.ts).map((e) => e.item);

  return {
    totalAuditedTrades: enriched.length,
    tradesWithMarketData: withData.length,
    dataNote: `מבוסס על מחירי שוק יומיים אמיתיים; ${enriched.length - withData.length} עסקאות ללא נתוני מחיר הוחרגו מהסטטיסטיקה`,
    overallTimingScore: overall,
    disciplineRating: rating,
    fomoTradesCount: fomo.length,
    dipBuysCount: dips.length,
    panicSellsCount: paper.length,
    disciplinedTradesCount: dca.length,
    fomoAvgReturn90d: round1(fomoAvg),
    dipBuyAvgReturn90d: round1(dipAvg),
    alphaFromDisciplinePercent: haveBoth ? round1(dipAvg - fomoAvg) : 0,
    trades: tradesSorted.slice(0, 40),
    behavioralInsights: insights,
  };
}
