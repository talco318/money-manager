export interface CbsMonthPoint {
  ym: string; // 'YYYY-MM'
  year: number;
  month: number;
  monthDesc: string;
  percent: number; // monthly % change as published
  value: number; // index level in the base that was current when published
  baseDesc: string; // e.g. "2024 ממוצע"
}

export interface CbsCpiData {
  pointsAsc: CbsMonthPoint[];
  pointByYm: Map<string, CbsMonthPoint>;
  latestPoint: CbsMonthPoint;
  timestamp: number;
}

let cbsCache: CbsCpiData | null = null;
const CBS_TTL = 12 * 60 * 60 * 1000; // 12 hours

/**
 * Official CPI (series 120010) from the Israeli Central Bureau of Statistics.
 * Returns null if the official API cannot be reached - callers must NOT invent index values.
 */
export async function getOfficialCbsCpiData(): Promise<CbsCpiData | null> {
  if (cbsCache && Date.now() - cbsCache.timestamp < CBS_TTL) {
    return cbsCache;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(
      'https://api.cbs.gov.il/index/data/price?id=120010&format=json&download=false&last=120',
      {
        headers: { 'User-Agent': 'Mozilla/5.0 MoneyManager/1.0', Accept: 'application/json' },
        signal: controller.signal,
        cache: 'no-store',
      }
    );
    clearTimeout(timeout);
    if (!res.ok) return cbsCache;

    const json = await res.json();
    const rawDates = json?.month?.[0]?.date as
      | Array<{
          year: number;
          month: number;
          monthDesc: string;
          percent: number;
          currBase?: { baseDesc?: string; value?: number };
        }>
      | undefined;

    if (!Array.isArray(rawDates) || rawDates.length < 2) return cbsCache;

    const pointsAsc: CbsMonthPoint[] = rawDates
      .map((d) => ({
        ym: `${d.year}-${String(d.month).padStart(2, '0')}`,
        year: d.year,
        month: d.month,
        monthDesc: d.monthDesc || '',
        percent: Number(d.percent ?? 0),
        value: Number(d.currBase?.value ?? 0),
        baseDesc: d.currBase?.baseDesc || '',
      }))
      .sort((a, b) => a.ym.localeCompare(b.ym));

    const pointByYm = new Map(pointsAsc.map((p) => [p.ym, p]));
    cbsCache = {
      pointsAsc,
      pointByYm,
      latestPoint: pointsAsc[pointsAsc.length - 1],
      timestamp: Date.now(),
    };
    return cbsCache;
  } catch (err) {
    console.warn('CBS CPI API unreachable:', err);
    return cbsCache;
  }
}

/**
 * "Known index" rule: the CPI of month M-1 is published on the 15th of month M.
 * - Purchase on day 1..15 of month M -> latest known index is month M-2
 * - Purchase on day 16..31 of month M -> latest known index is month M-1
 */
export function getKnownBaseCpiMonth(buyDate: Date): string {
  const monthsBack = buyDate.getDate() <= 15 ? 2 : 1;
  const target = new Date(Date.UTC(buyDate.getFullYear(), buyDate.getMonth() - monthsBack, 1));
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}`;
}

export interface CpiLinkage {
  baseYm: string;
  currentYm: string;
  linkageRatio: number; // cumulative CPI growth between base month and latest published month
  cpiChangePercent: number;
  baseCpiDisplay: number;
  currentCpiDisplay: number;
  baseMonthClamped: boolean; // true if purchase is older than the downloaded series
}

/**
 * Cumulative CPI growth from the purchase-date known index to the latest published index.
 * Index levels are only compared directly inside the same CBS base period; across a base
 * change the published monthly % change is chained, so re-basing never distorts the result.
 */
export function computeRealCpiLinkage(buyDate: Date, cbs: CbsCpiData): CpiLinkage {
  const pts = cbs.pointsAsc;
  let baseYm = getKnownBaseCpiMonth(buyDate);
  let clamped = false;
  if (baseYm < pts[0].ym) {
    baseYm = pts[0].ym;
    clamped = true;
  }
  if (baseYm > cbs.latestPoint.ym) {
    baseYm = cbs.latestPoint.ym;
  }

  const baseIdx = pts.findIndex((p) => p.ym === baseYm);
  let ratio = 1;
  for (let i = baseIdx + 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const cur = pts[i];
    if (prev.baseDesc === cur.baseDesc && prev.value > 0 && cur.value > 0) {
      ratio *= cur.value / prev.value;
    } else {
      ratio *= 1 + cur.percent / 100;
    }
  }

  const currentCpiDisplay = cbs.latestPoint.value;
  return {
    baseYm,
    currentYm: cbs.latestPoint.ym,
    linkageRatio: ratio,
    cpiChangePercent: Number(((ratio - 1) * 100).toFixed(2)),
    baseCpiDisplay: Number((currentCpiDisplay / ratio).toFixed(2)),
    currentCpiDisplay,
    baseMonthClamped: clamped,
  };
}
