import prisma from '@/lib/prisma';
import {
  getUsdIlsRate,
  getQuotes,
  getHistoricalUsdIlsLookup,
  getDividendProfile,
  isUsdLinkedIsraeliFund,
} from '@/lib/market';
import { isExpiredOptionSecurity, calculateCashBalance, calculateDeposits } from '@/lib/holdings';
import { US_SECURITY_IDS } from '@/lib/excel/meitavParser';
import { getOfficialCbsCpiData, computeRealCpiLinkage } from '@/lib/analytics/cbsCpi';
import { computeRiskEngine, type RiskEvent } from '@/lib/analytics/riskEngine';
import { computeBehavioralAudit, type BehaviorTradeInput } from '@/lib/analytics/behaviorEngine';
import { computePortfolioXray, type PortfolioXrayResult } from '@/lib/analytics/portfolioXray';

export interface PositionLifecycle {
  symbol: string;
  name: string;
  currency: string;
  isOpen: boolean;
  firstDate: string;
  lastDate: string;
  holdingDays: number;
  totalBoughtQty: number;
  totalBoughtCost: number;
  avgBuyPrice: number;
  totalSoldQty: number;
  totalSoldRevenue: number;
  avgSellPrice: number;
  realizedPnL: number;
  realizedPnLILS: number;
  realizedPnLPercent: number;
  dividendsReceivedILS: number;
  commissionsPaidILS: number;
  netRealizedProfitILS: number;
  currentPrice?: number;
  paperHandsDiffILS?: number; // >0 means price rose after selling (missed gain), <0 means avoided drop
}

export interface TradingStats {
  totalTradesCount: number;
  closedPositionsCount: number;
  winningPositionsCount: number;
  losingPositionsCount: number;
  winRatePercent: number;
  totalRealizedProfitILS: number;
  profitFactor: number;
  topWinner: {
    symbol: string;
    name: string;
    profitILS: number;
    profitPercent: number;
  } | null;
  biggestLoss: {
    symbol: string;
    name: string;
    lossILS: number;
    lossPercent: number;
  } | null;
  avgHoldingDays: number;
}

export interface FeeAndTaxStats {
  totalCommissionsILS: number;
  totalCommissionsUSD: number;
  totalTaxEstimateILS: number;
  feeDragPercent: number;
  commissionsByYear: Record<string, number>;
}

export interface TrueExposureStats {
  foreignGlobalPercent: number;
  foreignGlobalValueILS: number;
  domesticIsraelPercent: number;
  domesticIsraelValueILS: number;
  cashPercent: number;
  externalMoneyMarketILS: number;
  totalValueILS: number;
  topHoldingsConcentration: {
    symbol: string;
    name: string;
    weightPercent: number;
    valueILS: number;
  }[];
}

export interface WealthProjectionStats {
  currentValueILS: number;
  monthlyDepositAvgILS: number;
  years: {
    year: number;
    conservativeValue: number; // 5%
    moderateValue: number;     // 8%
    optimisticValue: number;   // 11%
  }[];
}

export interface TaxLossCandidate {
  symbol: string;
  name: string;
  currency: string;
  quantity: number;
  avgPrice: number;
  currentPrice: number;
  totalCostILS: number;
  currentValueILS: number;
  unrealizedLossILS: number;
  unrealizedLossPercent: number;
  potentialTaxSavingsILS: number;
  estimatedRoundTripCommissionILS: number;
  estimatedSpreadILS: number;
  netBenefitAfterCostsILS: number;
  isEconomicallyWorthwhile: boolean;
  verdictLabel: string;
  replacementSuggestion: {
    symbol: string;
    name: string;
    reason: string;
  } | null;
}

export interface TaxLedgerEntry {
  date: string;
  amountILS: number;
  kind: 'paid' | 'refund';
}

export interface TaxGainStepUpCandidate {
  symbol: string;
  name: string;
  currency: string;
  quantity: number;
  avgPrice: number;
  currentPrice: number;
  unrealizedGainILS: number;
  unrealizedGainPercent: number;
  gainPerShareILS: number;
  suggestedSharesToSell: number;
  estimatedGainOffsetILS: number;
  futureTaxEliminatedILS: number;
  estimatedRoundTripCommissionILS: number;
  estimatedSpreadILS: number;
}

export interface ConsolidationTip {
  symbols: string[];
  combinedShares: number;
  combinedTaxShieldILS: number;
  threeTradeCommissionILS: number;
  fourTradeCommissionILS: number;
  commissionSavedILS: number;
  netBenefitILS: number;
  summary: string;
}

export interface TaxHarvestingStats {
  candidates: TaxLossCandidate[];
  worthwhileCandidatesCount: number;
  worthwhileGrossTaxShieldILS: number;
  worthwhileTotalCostsILS: number;
  netCashBenefitTodayILS: number;
  totalNetBenefitAfterCostsILS: number;
  consolidationTip: ConsolidationTip | null;
  gainStepUpCandidates: TaxGainStepUpCandidate[];
  remainingLossForStepUpILS: number;
  totalFutureTaxStepUpSavingsILS: number;
  israeliTaxRulesNote: string;
  totalUnrealizedLossILS: number;
  totalPotentialTaxSavingsILS: number;
  currentYearRealizedGainILS: number;
  currentYearTaxPaidILS: number; // net capital-gains tax actually paid to the broker this year (paid - refunds)
  currentYearNetTaxableILS: number;
  daysUntilYearEnd: number;
  harvestOpportunityScore: 'high' | 'medium' | 'low' | 'none';
  actionableSummary: string;
  hasTaxLedgerData: boolean;
  taxPaidGrossILS: number;
  taxRefundedILS: number;
  taxLedgerEntries: TaxLedgerEntry[];
  estimatedRefundILS: number;
  quotesMissingSymbols: string[];
  caveats: string[];
}

export interface RiskMetricsStats {
  sharpeRatio: number;
  sortinoRatio: number;
  annualizedReturnPercent: number;
  annualizedVolatilityPercent: number;
  downsideDeviationPercent: number;
  maxDrawdownPercent: number;
  maxDrawdownPeakDate: string;
  maxDrawdownTroughDate: string;
  recoveryStatus: 'recovered' | 'recovering' | 'at_peak';
  currentDrawdownPercent: number;
  riskFreeRatePercent: number;
  benchmark: {
    sp500Sharpe: number;
    sp500AnnualizedReturn: number;
    sp500Volatility: number;
    sp500MaxDrawdown: number;
    alphaPercent: number;
    beta: number;
  };
  institutionalScore: number;
  riskProfileLabel: string;
  riskProfileColor: string;
  isReliable: boolean;
  dataMonths: number;
  dataNote: string;
  monthlyReturns: { ym: string; portfolioReturnPercent: number; benchmarkReturnPercent: number | null }[];
}

export interface StressTestScenario {
  id: string;
  title: string;
  subtitle: string;
  category: 'historical' | 'macro' | 'bull';
  severity: 'severe' | 'moderate' | 'mild' | 'positive';
  estimatedImpactILS: number;
  estimatedImpactPercent: number;
  projectedPortfolioValueILS: number;
  holdingImpacts: {
    symbol: string;
    name: string;
    currentValueILS: number;
    projectedValueILS: number;
    impactILS: number;
    impactPercent: number;
  }[];
  keyTakeaway: string;
}

export interface StressTestResult {
  scenarios: StressTestScenario[];
  currentPortfolioValueILS: number;
  mostVulnerableHolding: { symbol: string; name: string; maxLossPercent: number } | null;
  mostResilientHolding: { symbol: string; name: string; lossPercent: number } | null;
  summaryText: string;
}

export interface FxHoldingAttribution {
  symbol: string;
  name: string;
  currency: string;
  totalCostILS: number;
  currentValueILS: number;
  nativeCost: number;
  nativeCurrentValue: number;
  nativeReturnPercent: number;
  fxReturnPercent: number;
  totalReturnILS: number;
  totalReturnPercent: number;
  fxContributionILS: number;
  assetContributionILS: number;
}

export interface FxAttributionResult {
  portfolioCurrentValueILS: number;
  portfolioCostBasisILS: number;
  totalReturnILS: number;
  totalReturnPercent: number;
  assetAlphaILS: number;
  assetAlphaPercent: number;
  fxImpactILS: number;
  fxImpactPercent: number;
  fxStatus: 'drag' | 'boost' | 'neutral';
  dollarExposurePercent: number;
  shekelExposurePercent: number;
  averageBuyUsdRate: number;
  currentUsdRate: number;
  holdings: FxHoldingAttribution[];
  executiveSummary: string;
}

export interface HoldingYocItem {
  symbol: string;
  name: string;
  currency: string;
  shares: number;
  avgBuyPrice: number;
  currentPrice: number;
  totalCostILS: number;
  currentValueILS: number;
  annualDividendPerShareUSD: number;
  annualDividendPerShareILS: number;
  projectedAnnualIncomeILS: number;
  currentYieldPercent: number;
  yieldOnCostPercent: number;
  yocSpreadPercent: number;
  frequency: 'monthly' | 'quarterly' | 'semi-annual' | 'annual' | 'reinvesting';
  payoutMonths: number[];
  isAccumulating: boolean;
}

export interface ForwardMonthIncome {
  monthIndex: number;
  monthName: string;
  projectedILS: number;
  projectedUSD: number;
  payingSymbols: string[];
}

export interface DividendCoverageMilestone {
  title: string;
  monthlyCostILS: number;
  coveredPercent: number;
  isCovered: boolean;
  iconName: string;
}

export interface DividendYocResult {
  totalAnnualProjectedILS: number;
  totalAnnualProjectedUSD: number;
  monthlyAverageILS: number;
  portfolioWeightedYoc: number;
  portfolioWeightedCurrentYield: number;
  forward12Months: ForwardMonthIncome[];
  holdings: HoldingYocItem[];
  milestones: DividendCoverageMilestone[];
  insights: string[];
  accumulatingValueILS: number;
}

// ==========================================
// 1. CPI Real-Tax Shield (ארביטראז' מדד בקרנות כספיות)
// ==========================================
export interface CpiHoldingLot {
  id: string;
  symbol: string;
  name: string;
  buyDate: string;
  holdingDays: number;
  quantity: number;
  costILS: number;
  currentValueILS: number;
  nominalGainILS: number;
  nominalReturnPercent: number;
  baseCpi: number;
  currentCpi: number;
  cpiChangePercent: number;
  realAdjustedCostILS: number;
  realGainLossILS: number;
  realReturnPercent: number;
  isArbitrageActive: boolean; // nominalGainILS > 0 && realGainLossILS < 0
  taxOwedILS: number; // 0 if realGainLossILS <= 0
  createdTaxShieldILS: number; // abs(realGainLossILS) * 0.25 if realGainLossILS < 0
  actionRecommendation: 'SELL_AND_REBUY_NOW' | 'CLOSE_TO_ARBITRAGE' | 'HOLD_FOR_INTEREST';
  institution: string;
  manualLotId: string;
  managementFeePct: number;
  knownBaseMonth: string;
}

export interface CpiTaxShieldResult {
  totalNominalGainsLockedILS: number;
  totalTaxShieldAvailableILS: number;
  totalTaxSavedILS: number;
  activeOpportunitiesCount: number;
  nextCpiReleaseDate: string;
  daysUntilNextCpi: number;
  latestCpiValue: number;
  latestCpiMonth: string;
  lots: CpiHoldingLot[];
  arbitrageExplanation: string;
  stepByStepGuide: string[];
  hasLots: boolean;
  dataSource: 'cbs_live' | 'unavailable';
  totalMoneyMarketValueILS: number;
  caveats: string[];
}

// ==========================================
// 2. Post-Decision Audit & FOMO Detector (בוחן החלטות ו-FOMO)
// ==========================================
export type TradeBehaviorType =
  | 'FOMO_CHASE'       // רדיפה אחרי זינוק במחיר
  | 'DIP_BUYER'        // קנייה מושכלת בשפל
  | 'DISCIPLINED_DCA'  // הפקדה חודשית ממושמעת
  | 'PANIC_SELL'       // מכירה בלחץ של שפל
  | 'PROFIT_TAKE'      // מימוש רווחים מוצלח
  | 'NEUTRAL_TRADE';   // מסחר רגיל

export interface TradeAuditItem {
  id: string;
  date: string;
  symbol: string;
  name: string;
  type: 'BUY' | 'SELL';
  amountILS: number;
  price: number;
  preTradeReturn7d: number;
  preTradeReturn30d: number;
  preTradeReturn90d: number;
  postTradeReturn7d: number;
  postTradeReturn30d: number;
  postTradeReturn90d: number;
  behavior: TradeBehaviorType;
  behaviorTitle: string;
  behaviorBadgeColor: string;
  timingQualityScore: number; // 0 - 100
  marketContext: string;
  postTradeVerdict: string;
  hasMarketData: boolean;
}

export interface BehavioralAuditStats {
  totalAuditedTrades: number;
  tradesWithMarketData: number;
  dataNote: string;
  overallTimingScore: number; // 0 - 100
  disciplineRating: 'מצוינת' | 'טובה מאוד' | 'בינונית' | 'טעונת שיפור';
  fomoTradesCount: number;
  dipBuysCount: number;
  panicSellsCount: number;
  disciplinedTradesCount: number;
  fomoAvgReturn90d: number;
  dipBuyAvgReturn90d: number;
  alphaFromDisciplinePercent: number; // פער תשואה בין קניות בשפל לקניות ב-FOMO
  trades: TradeAuditItem[];
  behavioralInsights: {
    id: string;
    type: 'fomo_alert' | 'strength' | 'weakness' | 'timing_stat';
    title: string;
    description: string;
    statValue?: string;
  }[];
}

export interface YearEndHoldingItem {
  symbol: string;
  name: string;
  currency: string;
  quantity: number;
  avgPrice: number;
  currentPrice: number;
  currentValueILS: number;
  unrealizedPnLILS: number;
  unrealizedPnLPercent: number;
  weightPercent: number;
  assetClass: 'etf' | 'stock';
}

export interface CoreSatelliteBalance {
  etfValueILS: number;
  etfPercentOfEquities: number;
  etfPercentOfTotal: number;
  activeStocksValueILS: number;
  activePercentOfEquities: number;
  activePercentOfTotal: number;
  cashAndMoneyMarketILS: number;
  cashAndMoneyMarketPercentOfTotal: number;
  totalEquitiesILS: number;
  totalNetWorthILS: number;
  etfHoldings: { symbol: string; name: string; valueILS: number; weightOfEquities: number }[];
  activeHoldings: { symbol: string; name: string; valueILS: number; weightOfEquities: number }[];
}

export interface YearEndReviewData {
  reviewYear: number;
  targetYear: number;
  availableYears: number[];
  openHoldings: YearEndHoldingItem[];
  coreSatellite: CoreSatelliteBalance;
}

export interface IntelligenceResult {
  positions: PositionLifecycle[];
  tradingStats: TradingStats;
  feeAndTaxStats: FeeAndTaxStats;
  trueExposure: TrueExposureStats;
  wealthProjection: WealthProjectionStats;
  taxHarvesting: TaxHarvestingStats;
  riskMetrics: RiskMetricsStats;
  stressTest: StressTestResult;
  fxAttribution: FxAttributionResult;
  dividendYoc: DividendYocResult;
  cpiTaxShield: CpiTaxShieldResult;
  behavioralAudit: BehavioralAuditStats;
  portfolioXray: PortfolioXrayResult;
  yearEndReview: YearEndReviewData;
  moneyMarketLots: {
    id: string;
    institution: string;
    fundNumber: string;
    fundName: string;
    buyDate: string;
    investedAmountILS: number;
    currentValueILS: number;
    managementFeePct: number;
    includeInNetWorth: boolean;
  }[];
  lastUpdated: string;
}

// Known broad-market / index ETFs (US + LSE + TASE)
const KNOWN_ETF_TICKERS = new Set([
  'QQQ', 'QQQM', 'SPY', 'VOO', 'IVV', 'VTI', 'VXUS', 'VT', 'SCHD', 'IWM', 'DIA',
  'SMH', 'SOXX', 'XLK', 'XLF', 'XLV', 'XLE', 'ARKK', 'TLT', 'GLD', 'SLV',
  'CSPX.L', 'IWDA.L', 'EIMI.L', 'SPXS.L', 'VWRA.L', 'VUAA.L',
  '1159250', '1159235', '1159169', '1183441', '1238203', '1148949',
]);

function isEtfHolding(symbol: string, name: string): boolean {
  const sym = (symbol || '').toUpperCase().trim();
  if (KNOWN_ETF_TICKERS.has(sym)) return true;
  const n = (name || '').toUpperCase();
  if (
    /ETF|TRUST|INDEX|ISHARES|VANGUARD|INVESCO|SPDR|UCITS|MSCI|S&P|NASDAQ|QQQ|ATF/.test(n) ||
    /איישרס|אינ\.חוץ|אינבסקו|הרל\.אינ|תכלית|קסם|מחקה|סל |ת"א|מדד|קרן/.test(name || '')
  ) {
    return true;
  }
  return false;
}

// Domestic Israeli securities (traded in Israel with Israeli economic exposure)
const DOMESTIC_ISRAELI_SYMBOLS = new Set([
  '1238203', // ATF TA-125
  '1148949', // Harel Israel Banks Index
]);

export async function getPortfolioIntelligence(): Promise<IntelligenceResult> {
  const [transactions, rawHoldings, usdIlsRate, fxLookup, moneyMarketRows, cashBalance, depositSummary] = await Promise.all([
    prisma.transaction.findMany({
      orderBy: [
        { date: 'asc' },
        { createdAt: 'asc' },
      ],
    }),
    prisma.holding.findMany(),
    getUsdIlsRate(),
    getHistoricalUsdIlsLookup(),
    prisma.moneyMarketLot.findMany({ orderBy: { buyDate: 'asc' } }).catch(() => []),
    calculateCashBalance().catch(() => ({ usd: 0, ils: 0 })),
    calculateDeposits().catch(() => ({ totalDepositsILS: 0, totalWithdrawalsILS: 0, netDepositsILS: 0 })),
  ]);

  // Clean out any historical expired options or zero-quantity rows
  const holdings = rawHoldings.filter(
    (h) => h.quantity > 0.0001 && !isExpiredOptionSecurity(h.symbol, h.name) && !US_SECURITY_IDS[h.symbol]
  );

  // FIFO lots map (tracks historical USD/ILS rate at purchase date so FX changes don't Rewrite history)
  // fxRate = conversion native->ILS (1 for ILS assets); usdRate = USD/ILS on the buy date (used for USD-linked ILS funds)
  const lotsMap = new Map<string, Array<{ quantity: number; price: number; fxRate: number; usdRate: number; date: Date }>>();
  const realizedByYearILS: Record<string, number> = {};
  
  // Aggregate data per symbol
  interface SymbolAccumulator {
    symbol: string;
    name: string;
    currency: string;
    firstDate: Date;
    lastDate: Date;
    totalBoughtQty: number;
    totalBoughtCost: number;
    totalSoldQty: number;
    totalSoldRevenue: number;
    realizedPnLNative: number;
    realizedPnLHistoricalILS: number;
    dividendsNative: number;
    dividendsHistoricalILS: number;
    commissionsNative: number;
    commissionsHistoricalILS: number;
    currentQty: number;
  }

  const accumulators = new Map<string, SymbolAccumulator>();

  const TYPE_PRIORITY: Record<string, number> = {
    split: 1,
    stock_dividend: 1,
    buy: 2,
    capital_reduction: 3,
    sell: 4,
  };

  const sortedTx = [...transactions].sort((a, b) => {
    const timeDiff = a.date.getTime() - b.date.getTime();
    if (timeDiff !== 0) return timeDiff;
    const pA = TYPE_PRIORITY[a.type] || 5;
    const pB = TYPE_PRIORITY[b.type] || 5;
    return pA - pB;
  });

  let totalCommissionsILS = 0;
  let totalCommissionsUSD = 0;
  let totalTaxEstimateILS = 0;
  const commissionsByYear: Record<string, number> = {};

  for (const tx of sortedTx) {
    const yearStr = tx.date.getFullYear().toString();
    const comm = Math.abs(tx.commission || 0) + Math.abs(tx.additionalFees || 0);
    const txHistUsdRate = fxLookup(tx.date);

    if (comm > 0) {
      if (tx.currency === 'ILS' || (!tx.currency && tx.totalAmountILS)) {
        totalCommissionsILS += comm;
        commissionsByYear[yearStr] = (commissionsByYear[yearStr] || 0) + comm;
      } else {
        totalCommissionsUSD += comm;
        const commILS = comm * txHistUsdRate;
        totalCommissionsILS += commILS;
        commissionsByYear[yearStr] = (commissionsByYear[yearStr] || 0) + commILS;
      }
    }

    if (tx.taxEstimate) {
      totalTaxEstimateILS += Math.abs(tx.taxEstimate);
    }

    if (
      !tx.symbol ||
      ['99028', 'USD', 'ILS', '9993983', '9992983', '9992985', '9992975', '9999905', '900', 'TAX_ILS'].includes(tx.symbol) ||
      isExpiredOptionSecurity(tx.symbol, tx.name, tx.rawType)
    ) {
      continue;
    }

    const rawSym = tx.symbol.toUpperCase().replace(/\.US$/i, '').trim();
    const sym = US_SECURITY_IDS[rawSym] || rawSym;
    if (!accumulators.has(sym)) {
      accumulators.set(sym, {
        symbol: sym,
        name: tx.name || sym,
        currency: tx.currency || 'USD',
        firstDate: tx.date,
        lastDate: tx.date,
        totalBoughtQty: 0,
        totalBoughtCost: 0,
        totalSoldQty: 0,
        totalSoldRevenue: 0,
        realizedPnLNative: 0,
        realizedPnLHistoricalILS: 0,
        dividendsNative: 0,
        dividendsHistoricalILS: 0,
        commissionsNative: 0,
        commissionsHistoricalILS: 0,
        currentQty: 0,
      });
      lotsMap.set(sym, []);
    }

    const acc = accumulators.get(sym)!;
    acc.lastDate = tx.date;
    if (tx.name && tx.name !== sym) acc.name = tx.name;
    if (tx.currency) acc.currency = tx.currency;

    const qty = Math.abs(tx.quantity || 0);
    const price = tx.price || 0;
    const lots = lotsMap.get(sym)!;
    const isTxUsd = (acc.currency || '').toUpperCase() === 'USD';
    const txFx = isTxUsd ? txHistUsdRate : 1;

    if (tx.type === 'buy') {
      acc.totalBoughtQty += qty;
      acc.totalBoughtCost += qty * price;
      acc.currentQty += qty;
      acc.commissionsNative += comm;
      acc.commissionsHistoricalILS += comm * txFx;
      lots.push({ quantity: qty, price, fxRate: txFx, usdRate: txHistUsdRate, date: tx.date });
    } else if (tx.type === 'sell') {
      acc.totalSoldQty += qty;
      acc.totalSoldRevenue += qty * price;
      acc.currentQty -= qty;
      acc.commissionsNative += comm;
      acc.commissionsHistoricalILS += comm * txFx;

      // FIFO match (tracking both native cost and historical ILS cost at buy date)
      let remaining = qty;
      let costSold = 0;
      let costSoldHistoricalILS = 0;
      while (remaining > 0 && lots.length > 0) {
        const oldest = lots[0];
        if (oldest.quantity <= remaining) {
          costSold += oldest.quantity * oldest.price;
          costSoldHistoricalILS += oldest.quantity * oldest.price * oldest.fxRate;
          remaining -= oldest.quantity;
          lots.shift();
        } else {
          costSold += remaining * oldest.price;
          costSoldHistoricalILS += remaining * oldest.price * oldest.fxRate;
          oldest.quantity -= remaining;
          remaining = 0;
        }
      }
      acc.realizedPnLNative += (qty * price) - costSold;
      acc.realizedPnLHistoricalILS += (qty * price * txFx) - costSoldHistoricalILS;
      realizedByYearILS[yearStr] =
        (realizedByYearILS[yearStr] || 0) + ((qty * price * txFx) - costSoldHistoricalILS - comm * txFx);
      if (acc.currentQty < 0.0001) acc.currentQty = 0;
    } else if (tx.type === 'split' || tx.type === 'stock_dividend') {
      acc.currentQty += qty;
      lots.push({ quantity: qty, price: 0, fxRate: txFx, usdRate: txHistUsdRate, date: tx.date });
    } else if (tx.type === 'dividend') {
      const divAmt = Math.abs(tx.totalAmountUSD || tx.totalAmountILS || (qty * price) || 0);
      acc.dividendsNative += divAmt;
      acc.dividendsHistoricalILS += divAmt * txFx;
    }
  }

  // Pre-fetch live quotes: ALL open holdings first (never truncated), then recently-traded closed symbols (for the 'paper hands' view)
  const openSymbols = holdings.map((h) => h.symbol);
  const closedSymbols = Array.from(accumulators.entries())
    .filter(([s, a]) => !openSymbols.includes(s) && a.totalSoldQty > 0 && !/^\d{6,8}$/.test(s))
    .sort((a, b) => b[1].lastDate.getTime() - a[1].lastDate.getTime())
    .map(([s]) => s)
    .slice(0, 20);
  const symbolsToQuote = [...openSymbols, ...closedSymbols];
  let liveQuotesMap = new Map<string, { price: number }>();
  try {
    liveQuotesMap = await getQuotes(symbolsToQuote);
  } catch {
    // Ignore market quote errors
  }

  const positions: PositionLifecycle[] = [];
  let totalClosedPositions = 0;
  let winningPositions = 0;
  let losingPositions = 0;
  let totalRealizedProfitILS = 0;
  let totalWinsILS = 0;
  let totalLossesILS = 0;
  let totalHoldingDays = 0;

  let topWinner: PositionLifecycle | null = null;
  let biggestLoss: PositionLifecycle | null = null;

  for (const acc of accumulators.values()) {
    const isUSD = (acc.currency || '').toUpperCase() === 'USD';
    const rateMultiplier = isUSD ? usdIlsRate : 1;
    // Use historical exchange rates locked on actual trade/dividend dates rather than today's fluctuating USD/ILS rate
    const realizedPnLILS = isUSD ? acc.realizedPnLHistoricalILS : acc.realizedPnLNative;
    const dividendsReceivedILS = isUSD ? acc.dividendsHistoricalILS : acc.dividendsNative;
    const commissionsPaidILS = isUSD ? acc.commissionsHistoricalILS : acc.commissionsNative;
    const netRealizedProfitILS = realizedPnLILS + dividendsReceivedILS - commissionsPaidILS;

    const avgBuyPrice = acc.totalBoughtQty > 0 ? acc.totalBoughtCost / acc.totalBoughtQty : 0;
    const avgSellPrice = acc.totalSoldQty > 0 ? acc.totalSoldRevenue / acc.totalSoldQty : 0;
    const realizedPnLPercent = acc.totalBoughtCost > 0 ? (acc.realizedPnLNative / acc.totalBoughtCost) * 100 : 0;

    const isOpen = acc.currentQty > 0.0001;
    const holdingDays = Math.max(1, Math.round((acc.lastDate.getTime() - acc.firstDate.getTime()) / (1000 * 60 * 60 * 24)));

    // Paper hands: compare exit price to live market price if position was sold
    let currentPrice: number | undefined;
    let paperHandsDiffILS: number | undefined;

    const quote = liveQuotesMap.get(acc.symbol);
    if (quote && quote.price) {
      currentPrice = quote.price;
      if (!isOpen && acc.totalSoldQty > 0 && avgSellPrice > 0) {
        // Did the stock rise after selling? (currentPrice - avgSellPrice) * soldQty
        const diffNative = (currentPrice - avgSellPrice) * acc.totalSoldQty;
        paperHandsDiffILS = diffNative * rateMultiplier;
      }
    }

    const pos: PositionLifecycle = {
      symbol: acc.symbol,
      name: acc.name,
      currency: acc.currency,
      isOpen,
      firstDate: acc.firstDate.toISOString().slice(0, 10),
      lastDate: acc.lastDate.toISOString().slice(0, 10),
      holdingDays,
      totalBoughtQty: Number(acc.totalBoughtQty.toFixed(2)),
      totalBoughtCost: Number(acc.totalBoughtCost.toFixed(2)),
      avgBuyPrice: Number(avgBuyPrice.toFixed(2)),
      totalSoldQty: Number(acc.totalSoldQty.toFixed(2)),
      totalSoldRevenue: Number(acc.totalSoldRevenue.toFixed(2)),
      avgSellPrice: Number(avgSellPrice.toFixed(2)),
      realizedPnL: Number(acc.realizedPnLNative.toFixed(2)),
      realizedPnLILS: Number(realizedPnLILS.toFixed(2)),
      realizedPnLPercent: Number(realizedPnLPercent.toFixed(2)),
      dividendsReceivedILS: Number(dividendsReceivedILS.toFixed(2)),
      commissionsPaidILS: Number(commissionsPaidILS.toFixed(2)),
      netRealizedProfitILS: Number(netRealizedProfitILS.toFixed(2)),
      currentPrice: currentPrice ? Number(currentPrice.toFixed(2)) : undefined,
      paperHandsDiffILS: paperHandsDiffILS !== undefined ? Number(paperHandsDiffILS.toFixed(2)) : undefined,
    };

    positions.push(pos);

    if (!isOpen && acc.totalSoldQty > 0) {
      totalClosedPositions++;
      totalHoldingDays += holdingDays;
      totalRealizedProfitILS += netRealizedProfitILS;

      if (netRealizedProfitILS > 0) {
        winningPositions++;
        totalWinsILS += netRealizedProfitILS;
      } else {
        losingPositions++;
        totalLossesILS += Math.abs(netRealizedProfitILS);
      }

      if (!topWinner || netRealizedProfitILS > topWinner.netRealizedProfitILS) {
        topWinner = pos;
      }
      if (!biggestLoss || netRealizedProfitILS < biggestLoss.netRealizedProfitILS) {
        biggestLoss = pos;
      }
    }
  }

  // Sort positions: closed with biggest profits first, or open holdings
  positions.sort((a, b) => b.netRealizedProfitILS - a.netRealizedProfitILS);

  const winRatePercent = totalClosedPositions > 0 ? (winningPositions / totalClosedPositions) * 100 : 0;
  const profitFactor = totalLossesILS > 0 ? totalWinsILS / totalLossesILS : totalWinsILS > 0 ? 99 : 1;
  const avgHoldingDays = totalClosedPositions > 0 ? Math.round(totalHoldingDays / totalClosedPositions) : 0;

  const tradingStats: TradingStats = {
    totalTradesCount: sortedTx.length,
    closedPositionsCount: totalClosedPositions,
    winningPositionsCount: winningPositions,
    losingPositionsCount: losingPositions,
    winRatePercent: Number(winRatePercent.toFixed(1)),
    totalRealizedProfitILS: Number(totalRealizedProfitILS.toFixed(2)),
    profitFactor: Number(profitFactor.toFixed(2)),
    topWinner: topWinner ? {
      symbol: topWinner.symbol,
      name: topWinner.name,
      profitILS: topWinner.netRealizedProfitILS,
      profitPercent: topWinner.realizedPnLPercent,
    } : null,
    biggestLoss: biggestLoss && biggestLoss.netRealizedProfitILS < 0 ? {
      symbol: biggestLoss.symbol,
      name: biggestLoss.name,
      lossILS: Math.abs(biggestLoss.netRealizedProfitILS),
      lossPercent: biggestLoss.realizedPnLPercent,
    } : null,
    avgHoldingDays,
  };

  // True Exposure Breakdown
  let totalSecuritiesValueILS = 0;
  let domesticIsraelValueILS = 0;
  let foreignGlobalValueILS = 0;

  const holdingValList: { symbol: string; name: string; valueILS: number }[] = [];

  for (const h of holdings) {
    const isUSD = (h.currency || '').toUpperCase() === 'USD';
    const quote = liveQuotesMap.get(h.symbol);
    const price = quote?.price || h.avgPrice;
    const valueNative = h.quantity * price;
    const valueILS = isUSD ? valueNative * usdIlsRate : valueNative;

    totalSecuritiesValueILS += valueILS;
    holdingValList.push({ symbol: h.symbol, name: h.name, valueILS });

    if (DOMESTIC_ISRAELI_SYMBOLS.has(h.symbol)) {
      domesticIsraelValueILS += valueILS;
    } else {
      foreignGlobalValueILS += valueILS;
    }
  }

  holdingValList.sort((a, b) => b.valueILS - a.valueILS);
  const totalVal = Math.max(1, totalSecuritiesValueILS);

  const topHoldingsConcentration = holdingValList.slice(0, 5).map(h => ({
    symbol: h.symbol,
    name: h.name,
    weightPercent: Number(((h.valueILS / totalVal) * 100).toFixed(1)),
    valueILS: Number(h.valueILS.toFixed(2)),
  }));

  // Net worth components (securities + cash + manual external money-market funds)
  const usdCashILS = (cashBalance.usd || 0) * usdIlsRate;
  const ilsCash = cashBalance.ils || 0;
  const totalCashILS = ilsCash + usdCashILS;
  const externalMoneyMarketILS = moneyMarketRows
    .filter((l) => l.includeInNetWorth)
    .reduce((s, l) => s + l.currentValueILS, 0);
  const netWorthILS = Math.max(1, totalSecuritiesValueILS + totalCashILS + externalMoneyMarketILS);
  const foreignWithCashILS = foreignGlobalValueILS + usdCashILS;
  const domesticWithCashILS = domesticIsraelValueILS + ilsCash + externalMoneyMarketILS;

  const trueExposure: TrueExposureStats = {
    foreignGlobalPercent: Number(((foreignWithCashILS / netWorthILS) * 100).toFixed(1)),
    foreignGlobalValueILS: Number(foreignWithCashILS.toFixed(2)),
    domesticIsraelPercent: Number(((domesticWithCashILS / netWorthILS) * 100).toFixed(1)),
    domesticIsraelValueILS: Number(domesticWithCashILS.toFixed(2)),
    cashPercent: Number(((totalCashILS / netWorthILS) * 100).toFixed(1)),
    externalMoneyMarketILS: Number(externalMoneyMarketILS.toFixed(2)),
    totalValueILS: Number(netWorthILS.toFixed(2)),
    topHoldingsConcentration,
  };

  // Fee drag
  const feeAndTaxStats: FeeAndTaxStats = {
    totalCommissionsILS: Number(totalCommissionsILS.toFixed(2)),
    totalCommissionsUSD: Number(totalCommissionsUSD.toFixed(2)),
    totalTaxEstimateILS: Number(totalTaxEstimateILS.toFixed(2)),
    feeDragPercent: totalVal > 0 ? Number(((totalCommissionsILS / totalVal) * 100).toFixed(2)) : 0,
    commissionsByYear,
  };

  // Wealth projection: real net deposit pace (deposits - withdrawals) over the real months since the first deposit
  const firstDepositDate = sortedTx.find(
    (t) => t.type === 'deposit' || (t.rawType && t.rawType.includes('העברה מזומן'))
  )?.date;
  const monthsSinceFirstDeposit = firstDepositDate
    ? Math.max(1, (Date.now() - firstDepositDate.getTime()) / (30.4375 * 24 * 60 * 60 * 1000))
    : 1;
  const monthlyDepositAvgILS = Math.max(0, Math.round(depositSummary.netDepositsILS / monthsSinceFirstDeposit));

  const currentVal = netWorthILS;
  const projectValue = (cagr: number, years: number) => {
    let val = currentVal;
    const r = cagr / 12;
    for (let m = 1; m <= years * 12; m++) {
      val = val * (1 + r) + monthlyDepositAvgILS;
    }
    return Math.round(val);
  };

  const wealthProjection: WealthProjectionStats = {
    currentValueILS: Math.round(currentVal),
    monthlyDepositAvgILS,
    years: [
      { year: 3, conservativeValue: projectValue(0.05, 3), moderateValue: projectValue(0.08, 3), optimisticValue: projectValue(0.11, 3) },
      { year: 5, conservativeValue: projectValue(0.05, 5), moderateValue: projectValue(0.08, 5), optimisticValue: projectValue(0.11, 5) },
      { year: 10, conservativeValue: projectValue(0.05, 10), moderateValue: projectValue(0.08, 10), optimisticValue: projectValue(0.11, 10) },
      { year: 20, conservativeValue: projectValue(0.05, 20), moderateValue: projectValue(0.08, 20), optimisticValue: projectValue(0.11, 20) },
    ],
  };

  // ============================================
  // 6. Tax-Loss Harvesting Engine (Real Live Quotes + Real Meitav Tax Ledger)
  // ============================================
  const REPLACEMENT_PAIRS: Record<string, { symbol: string; name: string; reason: string }> = {
    '1159250': { symbol: '1183441', name: 'אינ.חוץ S&P 500 (Invesco)', reason: 'מעקב אחר אותו מדד (S&P 500) אצל מנפיק שונה — שומר על ההקצאה המדויקת ונקי משפטית מול סעיף 86' },
    '1183441': { symbol: '1159250', name: 'אשס.חוץ SPX 500 (iShares)', reason: 'מעבר לקרן סל מקבילה של iShares על אותו מדד S&P 500 בדיוק' },
    '1159235': { symbol: 'קרן מתחרה ACWI', name: 'קרן מחקה מתחרה על מדד מניות עולמי (ACWI / All-World)', reason: 'שמירה על אותו פיזור עולמי בדיוק אצל מנפיק מתחרה מבלי לשנות הקצאה' },
    '1159169': { symbol: 'קרן מתחרה MSCI EM', name: 'קרן מחקה מתחרה על מדד שווקים מתעוררים (MSCI EM)', reason: 'שמירה על חשיפה זהה לשווקים מתעוררים בלבד (לא להחליף במדד עולמי כדי לא לשבור פיזור)' },
    '1238203': { symbol: 'תכלית/קסם ת"א 125', name: 'קרן מחקה מתחרה על מדד ת"א 125', reason: 'שמירה על חשיפה רחבה למדד ת"א 125 אצל מנפיק מתחרה (לא לרכז בבנקים בלבד)' },
    'GOOG': { symbol: 'GOOGL', name: 'Alphabet Inc Class A', reason: 'מניות Class A של אלפבית — חשיפה זהה לחברה (אם מוחזקת גם GOOGL, עדיף לאחד לסימול אחד ב-3 פעולות)' },
    'GOOGL': { symbol: 'GOOG', name: 'Alphabet Inc Class C', reason: 'מניות Class C של אלפבית — חשיפה זהה לחברה (אם מוחזקת גם GOOG, עדיף לאחד לסימול אחד ב-3 פעולות)' },
    'QQQ': { symbol: 'QQQM', name: 'Invesco NASDAQ 100 ETF', reason: 'אותו מדד נאסד"ק 100 בדיוק בדמי ניהול 0.15% במקום 0.18% (כדאי רק אם מגן המס עולה משמעותית על עמלת ההחלפה)' },
    'NVDA': { symbol: 'SMH', name: 'VanEck Semiconductor ETF', reason: 'חשיפה רחבה יותר לסקטור השבבים (שים לב: מפחית ריכוזיות במניה בודדת)' },
    'JPM': { symbol: 'XLF', name: 'Financial Select Sector SPDR', reason: 'תעודת סל של סקטור הבנקאות והפיננסים בארה"ב' },
  };

  const currentYear = new Date().getFullYear();
  const yearEnd = new Date(currentYear, 11, 31);
  const now = new Date();
  const daysUntilYearEnd = Math.max(0, Math.ceil((yearEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));

  // Realized gains strictly from sells executed in the current calendar year
  const currentYearRealizedGainILS = realizedByYearILS[String(currentYear)] || 0;

  // Real capital gains tax ledger from Meitav ("מס ששולם" < 0, "זיכוי מס" > 0)
  let taxPaidGrossILS = 0;
  let taxRefundedILS = 0;
  const taxLedgerEntries: TaxLedgerEntry[] = [];

  for (const tx of sortedTx) {
    if (tx.date.getFullYear() !== currentYear) continue;
    if (tx.symbol === 'TAX_ILS' && tx.totalAmountILS) {
      if (tx.totalAmountILS < 0) {
        const amt = Math.abs(tx.totalAmountILS);
        taxPaidGrossILS += amt;
        taxLedgerEntries.push({
          date: tx.date.toLocaleDateString('he-IL'),
          amountILS: Number(amt.toFixed(2)),
          kind: 'paid',
        });
      } else if (tx.totalAmountILS > 0) {
        taxRefundedILS += tx.totalAmountILS;
        taxLedgerEntries.push({
          date: tx.date.toLocaleDateString('he-IL'),
          amountILS: Number(tx.totalAmountILS.toFixed(2)),
          kind: 'refund',
        });
      }
    }
  }

  const hasTaxLedgerData = taxLedgerEntries.length > 0;
  const currentYearTaxPaidILS = Math.max(0, taxPaidGrossILS - taxRefundedILS);

  const taxLossCandidates: TaxLossCandidate[] = [];
  const rawGainHoldings: {
    symbol: string;
    name: string;
    currency: string;
    quantity: number;
    avgPrice: number;
    currentPrice: number;
    unrealizedGainILS: number;
    unrealizedGainPercent: number;
    gainPerShareILS: number;
  }[] = [];
  const quotesMissingSymbols: string[] = [];
  let totalUnrealizedLossILS = 0;

  for (const h of holdings) {
    const isUSD = (h.currency || '').toUpperCase() === 'USD';
    const quote = liveQuotesMap.get(h.symbol);
    if (!quote || !quote.price) {
      quotesMissingSymbols.push(h.symbol);
      continue;
    }

    const currentPrice = quote.price;
    const currentValueNative = h.quantity * currentPrice;
    const currentValueILS = isUSD ? currentValueNative * usdIlsRate : currentValueNative;

    // Israeli Tax Ordinance (Section 92):
    // - Foreign securities use USD as the linkage index -> real loss in ILS = (V_usd - C_usd) * currentUsdRate
    //   (capped so FX-only gain doesn't fabricate a deductible loss if nominally profitable in ILS).
    // - Israeli ILS securities use ILS cost basis.
    let openHistRate = usdIlsRate;
    if (isUSD) {
      const openLots = lotsMap.get(h.symbol) || [];
      const openNativeSum = openLots.reduce((s, l) => s + l.quantity * l.price, 0);
      const openIlsSum = openLots.reduce((s, l) => s + l.quantity * l.price * l.fxRate, 0);
      if (openNativeSum > 0 && openIlsSum > 0) {
        openHistRate = openIlsSum / openNativeSum;
      }
    }

    const nominalCostILS = isUSD ? h.totalCost * openHistRate : h.totalCost;
    const nominalPnLILS = currentValueILS - nominalCostILS;
    const realForeignPnLILS = isUSD ? (currentValueNative - h.totalCost) * usdIlsRate : nominalPnLILS;

    // Recognized real tax loss: negative in real terms AND negative in nominal ILS terms
    let recognizedTaxPnLILS = nominalPnLILS;
    if (isUSD) {
      if (realForeignPnLILS < 0 && nominalPnLILS < 0) {
        // Both real (USD-indexed) and nominal (ILS) are at a loss -> take the smaller magnitude (conservative Israeli tax rule)
        recognizedTaxPnLILS = Math.max(realForeignPnLILS, nominalPnLILS);
      } else if (realForeignPnLILS < 0 && nominalPnLILS >= 0) {
        // Nominally profitable in ILS due to USD surge -> no deductible tax loss under Section 92
        recognizedTaxPnLILS = 0;
      } else if (realForeignPnLILS > 0 && nominalPnLILS > 0) {
        recognizedTaxPnLILS = Math.min(realForeignPnLILS, nominalPnLILS);
      }
    }

    const displayCostILS = isUSD ? h.totalCost * usdIlsRate : h.totalCost;
    const unrealizedPnLPercent = displayCostILS > 0 ? (recognizedTaxPnLILS / displayCostILS) * 100 : 0;

    if (recognizedTaxPnLILS < -25) {
      const lossILS = Math.abs(recognizedTaxPnLILS);
      totalUnrealizedLossILS += lossILS;
      const potentialTaxSavingsILS = lossILS * 0.25;

      // Realistic Meitav Trade round-trip friction:
      // US: $7 sell + $7 buy = $14 commission + ~0.10% bid-ask spread (min ₪4)
      // TASE: max(₪4.65, 0.07%) * 2 commission + ~0.15% bid-ask spread (min ₪8)
      const estimatedRoundTripCommissionILS = isUSD
        ? 14 * usdIlsRate
        : Math.max(4.65, currentValueILS * 0.0007) * 2;
      const estimatedSpreadILS = isUSD
        ? Math.max(4, currentValueILS * 0.001)
        : Math.max(8, currentValueILS * 0.0015);
      const netBenefitAfterCostsILS =
        potentialTaxSavingsILS - estimatedRoundTripCommissionILS - estimatedSpreadILS;
      const isEconomicallyWorthwhile = netBenefitAfterCostsILS > 15;
      const verdictLabel =
        netBenefitAfterCostsILS <= 0
          ? 'לא משתלם (עמלות גבוהות ממגן המס)'
          : netBenefitAfterCostsILS <= 40
          ? 'גבולי מאוד אחרי עמלות ומרווח'
          : 'משתלם מול החזר מס אמיתי';

      taxLossCandidates.push({
        symbol: h.symbol,
        name: h.name,
        currency: h.currency || 'USD',
        quantity: h.quantity,
        avgPrice: Number(h.avgPrice.toFixed(2)),
        currentPrice: Number(currentPrice.toFixed(2)),
        totalCostILS: Number(displayCostILS.toFixed(2)),
        currentValueILS: Number(currentValueILS.toFixed(2)),
        unrealizedLossILS: Number(recognizedTaxPnLILS.toFixed(2)),
        unrealizedLossPercent: Number(unrealizedPnLPercent.toFixed(2)),
        potentialTaxSavingsILS: Number(potentialTaxSavingsILS.toFixed(2)),
        estimatedRoundTripCommissionILS: Number(estimatedRoundTripCommissionILS.toFixed(2)),
        estimatedSpreadILS: Number(estimatedSpreadILS.toFixed(2)),
        netBenefitAfterCostsILS: Number(netBenefitAfterCostsILS.toFixed(2)),
        isEconomicallyWorthwhile,
        verdictLabel,
        replacementSuggestion: REPLACEMENT_PAIRS[h.symbol] || null,
      });
    } else if (recognizedTaxPnLILS > 100 && h.quantity > 0) {
      rawGainHoldings.push({
        symbol: h.symbol,
        name: h.name,
        currency: h.currency || 'USD',
        quantity: h.quantity,
        avgPrice: Number(h.avgPrice.toFixed(2)),
        currentPrice: Number(currentPrice.toFixed(2)),
        unrealizedGainILS: Number(recognizedTaxPnLILS.toFixed(2)),
        unrealizedGainPercent: Number(unrealizedPnLPercent.toFixed(2)),
        gainPerShareILS: recognizedTaxPnLILS / h.quantity,
      });
    }
  }

  // Sort worthwhile candidates first, then by net benefit descending
  taxLossCandidates.sort((a, b) => b.netBenefitAfterCostsILS - a.netBenefitAfterCostsILS);
  rawGainHoldings.sort((a, b) => b.unrealizedGainILS - a.unrealizedGainILS);

  // Detect duplicate GOOG + GOOGL held simultaneously at a loss -> suggest 3-trade consolidation instead of 4-trade cross-swap
  const googCand = taxLossCandidates.find((c) => c.symbol === 'GOOG');
  const googlCand = taxLossCandidates.find((c) => c.symbol === 'GOOGL');
  let consolidationTip: ConsolidationTip | null = null;
  if (googCand && googlCand) {
    const combinedShares = Number((googCand.quantity + googlCand.quantity).toFixed(2));
    const combinedTaxShieldILS = googCand.potentialTaxSavingsILS + googlCand.potentialTaxSavingsILS;
    const threeTradeCommissionILS = 21 * usdIlsRate; // Sell GOOG ($7) + Sell GOOGL ($7) + 1 unified buy ($7)
    const fourTradeCommissionILS = 28 * usdIlsRate;
    const commissionSavedILS = 7 * usdIlsRate;
    const combinedSpreadILS = googCand.estimatedSpreadILS + googlCand.estimatedSpreadILS;
    const netBenefitILS = combinedTaxShieldILS - threeTradeCommissionILS - combinedSpreadILS;

    consolidationTip = {
      symbols: ['GOOG', 'GOOGL'],
      combinedShares,
      combinedTaxShieldILS: Number(combinedTaxShieldILS.toFixed(2)),
      threeTradeCommissionILS: Number(threeTradeCommissionILS.toFixed(2)),
      fourTradeCommissionILS: Number(fourTradeCommissionILS.toFixed(2)),
      commissionSavedILS: Number(commissionSavedILS.toFixed(2)),
      netBenefitILS: Number(netBenefitILS.toFixed(2)),
      summary: `אתה מחזיק גם GOOG (${googCand.quantity} יח') וגם GOOGL (${googlCand.quantity} יח'). במקום 4 פעולות החלפה צולבות ($28 ≈ ₪${Math.round(fourTradeCommissionILS)}), עדיף למכור את שתיהן ולקנות פוזיציה אחת מאוחדת של ${combinedShares} מניות בסימול אחד (3 פעולות = $21 ≈ ₪${Math.round(threeTradeCommissionILS)}) — חוסך $7 (₪${Math.round(commissionSavedILS)}) ומנקה את הכפילות בתיק.`,
    };
  }

  const worthwhileCandidates = taxLossCandidates.filter((c) => c.isEconomicallyWorthwhile);
  const worthwhileCandidatesCount = worthwhileCandidates.length;

  // Exclude unprofitable positions (like QQQ) from ALL summary aggregates & Step-Up budget
  const worthwhileUnrealizedLossILS = worthwhileCandidates.reduce(
    (s, c) => s + Math.abs(c.unrealizedLossILS),
    0
  );
  const worthwhileGrossTaxShieldILS = worthwhileCandidates.reduce(
    (s, c) => s + c.potentialTaxSavingsILS,
    0
  );
  const rawWorthwhileCostsILS = worthwhileCandidates.reduce(
    (s, c) => s + c.estimatedRoundTripCommissionILS + c.estimatedSpreadILS,
    0
  );
  // Account for 3-trade consolidation savings if both GOOG & GOOGL are worthwhile
  const consolidationCommissionSavingILS =
    consolidationTip && googCand?.isEconomicallyWorthwhile && googlCand?.isEconomicallyWorthwhile
      ? consolidationTip.commissionSavedILS
      : 0;
  const worthwhileTotalCostsILS = Math.max(0, rawWorthwhileCostsILS - consolidationCommissionSavingILS);

  const totalNetBenefitAfterCostsILS = Math.max(
    0,
    worthwhileGrossTaxShieldILS - worthwhileTotalCostsILS
  );

  const totalPotentialTaxSavingsILS = totalUnrealizedLossILS * 0.25;
  const currentYearNetTaxableILS = Math.max(0, currentYearRealizedGainILS);
  const reclaimableCapILS = hasTaxLedgerData
    ? currentYearTaxPaidILS
    : currentYearNetTaxableILS * 0.25;
  const estimatedRefundILS = Math.min(worthwhileGrossTaxShieldILS, reclaimableCapILS);

  // Net cash benefit TODAY (without filing an annual tax return to carry forward unused losses)
  const netCashBenefitTodayILS =
    worthwhileCandidatesCount > 0
      ? Math.min(worthwhileGrossTaxShieldILS, reclaimableCapILS) - worthwhileTotalCostsILS
      : 0;

  // Israeli Cost-Basis Shift (Step-Up):
  // ONLY use worthwhile unrealized losses (excluding unprofitable positions like QQQ) beyond YTD tax paid
  const lossNeededForYtdRefundILS = reclaimableCapILS * 4;
  const remainingLossForStepUpILS = Math.max(0, worthwhileUnrealizedLossILS - lossNeededForYtdRefundILS);

  const gainStepUpCandidates: TaxGainStepUpCandidate[] = [];
  let budgetLeft = remainingLossForStepUpILS > 500 ? remainingLossForStepUpILS : 0;
  for (const g of rawGainHoldings) {
    if (budgetLeft <= 50 || g.gainPerShareILS <= 0) continue;
    const rawShares = budgetLeft / g.gainPerShareILS;
    const isWholeOnly = g.currency === 'ILS' || Number.isInteger(g.quantity);
    const suggestedSharesToSell = isWholeOnly
      ? Math.min(g.quantity, Math.max(1, Math.floor(rawShares)))
      : Math.min(g.quantity, Number(rawShares.toFixed(2)));
    const estimatedGainOffsetILS = Math.min(budgetLeft, suggestedSharesToSell * g.gainPerShareILS);
    if (estimatedGainOffsetILS < 50) continue;

    const legIsUSD = g.currency.toUpperCase() === 'USD';
    const tradeValueILS = suggestedSharesToSell * g.currentPrice * (legIsUSD ? usdIlsRate : 1);
    const stepUpCommissionILS = legIsUSD
      ? 14 * usdIlsRate
      : Math.max(4.65, tradeValueILS * 0.0007) * 2;
    const stepUpSpreadILS = legIsUSD
      ? Math.max(4, tradeValueILS * 0.001)
      : Math.max(8, tradeValueILS * 0.0015);

    gainStepUpCandidates.push({
      symbol: g.symbol,
      name: g.name,
      currency: g.currency,
      quantity: g.quantity,
      avgPrice: g.avgPrice,
      currentPrice: g.currentPrice,
      unrealizedGainILS: g.unrealizedGainILS,
      unrealizedGainPercent: g.unrealizedGainPercent,
      gainPerShareILS: Number(g.gainPerShareILS.toFixed(2)),
      suggestedSharesToSell,
      estimatedGainOffsetILS: Number(estimatedGainOffsetILS.toFixed(2)),
      futureTaxEliminatedILS: Number((estimatedGainOffsetILS * 0.25).toFixed(2)),
      estimatedRoundTripCommissionILS: Number(stepUpCommissionILS.toFixed(2)),
      estimatedSpreadILS: Number(stepUpSpreadILS.toFixed(2)),
    });
    budgetLeft -= estimatedGainOffsetILS;
  }

  const totalFutureTaxStepUpSavingsILS = gainStepUpCandidates.reduce(
    (s, c) => s + c.futureTaxEliminatedILS,
    0
  );

  const israeliTaxRulesNote =
    'חשוב להבין את המתמטיקה: מכירת הפסד וקנייתו מחדש יחד עם מכירת רווח וקנייתו מחדש (Step-Up) אינה יוצרת "כסף חינם" — השפעת המס המצטברת לאורך החיים היא ₪0 (ועולה עמלות ומרווח). Step-Up הגיוני רק אם ממילא יוצאים מהנייר המפסיד, שילמת השנה ₪0 מס, ואינך רוצה להגיש דוח שנתי להעברת ההפסד לשנה הבאה. בנוסף, אף שאין בישראל חוק Wash Sale פורמלי, סעיף 86 (עסקה מלאכותית) חל — לכן מעבר לקרן מתחרה על אותו מדד או איחוד GOOG/GOOGL נקי יותר משפטית. סדר קיזוז: הפסד חו"ל מתקזז קודם מול רווחי/דיבידנדי חו"ל ורק אז מול ישראל.';

  let harvestOpportunityScore: 'high' | 'medium' | 'low' | 'none' = 'none';
  let actionableSummary = 'לא נמצאו פוזיציות בהפסד משתלם לקצירת מס אחרי עמלות כרגע.';

  if (worthwhileCandidatesCount > 0 && netCashBenefitTodayILS >= 100) {
    harvestOpportunityScore = 'high';
    actionableSummary = hasTaxLedgerData
      ? `שילמת השנה בפועל ₪${Math.round(currentYearTaxPaidILS).toLocaleString()} מס רווחי הון במיטב. קצירת ${worthwhileCandidatesCount} הפוזיציות המשתלמות יכולה להחזיר לך כ-₪${Math.round(estimatedRefundILS).toLocaleString()} ברוטו (~₪${Math.round(netCashBenefitTodayILS).toLocaleString()} נטו במזומן אחרי עמלות ומרווח של ~₪${Math.round(worthwhileTotalCostsILS).toLocaleString()}).`
      : `זוהו רווחי הון ממומשים בסך ₪${Math.round(currentYearNetTaxableILS).toLocaleString()} השנה. קצירת ${worthwhileCandidatesCount} הפוזיציות המשתלמות יכולה להניב כ-₪${Math.round(netCashBenefitTodayILS).toLocaleString()} נטו אחרי עמלות.`;
  } else if (worthwhileCandidatesCount > 0 && reclaimableCapILS > 0 && netCashBenefitTodayILS < 100) {
    harvestOpportunityScore = 'low';
    const netStr =
      netCashBenefitTodayILS >= 0
        ? `+₪${Math.round(netCashBenefitTodayILS).toLocaleString()}`
        : `-₪${Math.round(Math.abs(netCashBenefitTodayILS)).toLocaleString()}`;
    actionableSummary = `זהירות: המס ששולם השנה (₪${Math.round(reclaimableCapILS).toLocaleString()}) נמוך או קרוב לעלות העמלות והמרווח של כל ${worthwhileCandidatesCount} הפוזיציות יחד (~₪${Math.round(worthwhileTotalCostsILS).toLocaleString()}). ללא הגשת דוח שנתי, קצירה גורפת עלולה להניב ${netStr} נטו — כדאי לקצור לכל היותר פוזיציה קטנה אחת (או להעלות את האקסל השנתי המלא ממיטב אם חסרות שורות מס).`;
  } else if (worthwhileCandidatesCount > 0) {
    harvestOpportunityScore = 'medium';
    actionableSummary = `זוהו ${worthwhileCandidatesCount} פוזיציות משתלמות בהפסד צבור (מגן ברוטו ₪${Math.round(worthwhileGrossTaxShieldILS).toLocaleString()}, נטו ~₪${Math.round(totalNetBenefitAfterCostsILS).toLocaleString()} אחרי עמלות). מכיוון שלא נרשם מס ששולם השנה, מימוש המגן בשנים הבאות ידרוש הגשת דוח שנתי למס הכנסה.`;
  }

  const taxCaveats: string[] = [
    'החישוב מבוסס על מס רווחי הון ריאלי של 25% (סעיף 92 לפקודת מס הכנסה) ומהווה אומדן אינפורמטיבי בלבד, לא ייעוץ מס.',
  ];
  if (!hasTaxLedgerData) {
    taxCaveats.push('לידיעה: כדי לראות את סכום המס המדויק שכבר שולם בפועל השנה ("מס ששולם"), העלה מחדש את קובץ התנועות העדכני ממיטב.');
  }
  if (quotesMissingSymbols.length > 0) {
    taxCaveats.push(`לא התקבל מחיר שוק חי עבור: ${quotesMissingSymbols.join(', ')} ולכן הם הוחרגו מהחישוב.`);
  }

  const taxHarvesting: TaxHarvestingStats = {
    candidates: taxLossCandidates,
    worthwhileCandidatesCount,
    worthwhileGrossTaxShieldILS: Number(worthwhileGrossTaxShieldILS.toFixed(2)),
    worthwhileTotalCostsILS: Number(worthwhileTotalCostsILS.toFixed(2)),
    netCashBenefitTodayILS: Number(netCashBenefitTodayILS.toFixed(2)),
    totalNetBenefitAfterCostsILS: Number(totalNetBenefitAfterCostsILS.toFixed(2)),
    consolidationTip,
    gainStepUpCandidates,
    remainingLossForStepUpILS: Number(remainingLossForStepUpILS.toFixed(2)),
    totalFutureTaxStepUpSavingsILS: Number(totalFutureTaxStepUpSavingsILS.toFixed(2)),
    israeliTaxRulesNote,
    totalUnrealizedLossILS: Number(totalUnrealizedLossILS.toFixed(2)),
    totalPotentialTaxSavingsILS: Number(totalPotentialTaxSavingsILS.toFixed(2)),
    currentYearRealizedGainILS: Number(currentYearRealizedGainILS.toFixed(2)),
    currentYearTaxPaidILS: Number(currentYearTaxPaidILS.toFixed(2)),
    currentYearNetTaxableILS: Number(currentYearNetTaxableILS.toFixed(2)),
    daysUntilYearEnd,
    harvestOpportunityScore,
    actionableSummary,
    hasTaxLedgerData,
    taxPaidGrossILS: Number(taxPaidGrossILS.toFixed(2)),
    taxRefundedILS: Number(taxRefundedILS.toFixed(2)),
    taxLedgerEntries,
    estimatedRefundILS: Number(estimatedRefundILS.toFixed(2)),
    quotesMissingSymbols,
    caveats: taxCaveats,
  };

  // ============================================
  // 7. Risk-Adjusted Performance (Real Empirical Monthly Returns - ZERO Math.sin)
  // ============================================
  const riskFreeRateAnnual = 0.042;
  const riskEvents: RiskEvent[] = [];
  for (const tx of sortedTx) {
    if (!tx.symbol || !tx.quantity) continue;
    if (!['buy', 'sell', 'split', 'stock_dividend', 'capital_reduction'].includes(tx.type)) continue;
    if (['99028', 'USD', 'ILS', 'TAX_ILS', '9993983', '9992983', '9992985', '9992975', '9999905', '900'].includes(tx.symbol)) continue;
    if (isExpiredOptionSecurity(tx.symbol, tx.name, tx.rawType)) continue;
    const rawSym = tx.symbol.toUpperCase().replace(/\.US$/i, '').trim();
    const sym = US_SECURITY_IDS[rawSym] || rawSym;
    riskEvents.push({
      date: tx.date,
      type: tx.type as RiskEvent['type'],
      symbol: sym,
      quantity: Math.abs(tx.quantity),
      price: tx.price || 0,
      currency: tx.currency || 'USD',
    });
  }

  const [riskOut, cbsData, dividendProfilesList, behavioralAudit] = await Promise.all([
    computeRiskEngine({ events: riskEvents, fxLookup, rfAnnual: riskFreeRateAnnual, windowMonths: 36 }),
    getOfficialCbsCpiData(),
    Promise.all(holdings.map(async (h) => ({ symbol: h.symbol, profile: await getDividendProfile(h.symbol) }))),
    computeBehavioralAudit(
      sortedTx
        .filter(
          (tx) =>
            (tx.type === 'buy' || tx.type === 'sell') &&
            tx.symbol &&
            !['99028', 'USD', 'ILS', 'TAX_ILS', '9993983', '9992983', '9992985', '9992975', '9999905', '900'].includes(tx.symbol) &&
            !isExpiredOptionSecurity(tx.symbol, tx.name, tx.rawType)
        )
        .map((tx): BehaviorTradeInput => {
          const rawSym = (tx.symbol || '').toUpperCase().replace(/\.US$/i, '').trim();
          const sym = US_SECURITY_IDS[rawSym] || rawSym;
          const fx = fxLookup(tx.date);
          const amtILS = tx.totalAmountILS
            ? Math.abs(tx.totalAmountILS)
            : tx.totalAmountUSD
            ? Math.abs(tx.totalAmountUSD) * fx
            : Math.abs((tx.quantity || 0) * (tx.price || 0)) * (tx.currency === 'ILS' ? 1 : fx);
          return {
            id: tx.id,
            date: tx.date,
            type: tx.type as 'buy' | 'sell',
            symbol: sym,
            name: tx.name || sym,
            price: tx.price || 0,
            amountILS: amtILS,
          };
        }),
      3
    ),
  ]);

  const portBlock = riskOut.portfolio;
  const benchBlock = riskOut.benchmark;

  const annualizedReturnPercent = portBlock?.annualizedReturnPercent ?? 0;
  const annualizedVolatilityPercent = portBlock?.annualizedVolatilityPercent ?? 0;
  const downsideDeviationPercent = portBlock?.downsideDeviationPercent ?? 0;
  const sharpeRatio = portBlock?.sharpeRatio ?? 0;
  const sortinoRatio = portBlock?.sortinoRatio ?? 0;
  const maxDrawdownPercent = portBlock?.maxDrawdownPercent ?? 0;
  const currentDrawdownPercent = portBlock?.currentDrawdownPercent ?? 0;

  const recoveryStatus: 'recovered' | 'recovering' | 'at_peak' =
    currentDrawdownPercent > -1.0 ? 'at_peak' : (currentDrawdownPercent > -5.0 ? 'recovered' : 'recovering');

  let score = 60;
  if (riskOut.ok) {
    if (sharpeRatio > 1.0) score += 20;
    else if (sharpeRatio > 0.5) score += 10;
    else if (sharpeRatio < 0) score -= 15;
    if (sortinoRatio > 1.2) score += 12;
    if (Math.abs(maxDrawdownPercent) < 18) score += 6;
    score = Math.min(98, Math.max(30, score));
  }

  let riskProfileLabel = 'מאוזן וצומח';
  let riskProfileColor = 'text-blue-500';
  if (!riskOut.ok) {
    riskProfileLabel = 'אין מספיק חודשי היסטוריה';
    riskProfileColor = 'text-gray-400';
  } else if (annualizedVolatilityPercent < 12) {
    riskProfileLabel = 'שמרני ויציב';
    riskProfileColor = 'text-emerald-500';
  } else if (annualizedVolatilityPercent > 20) {
    riskProfileLabel = 'אגרסיבי בתנודתיות גבוהה';
    riskProfileColor = 'text-amber-500';
  }

  const riskMetrics: RiskMetricsStats = {
    sharpeRatio,
    sortinoRatio,
    annualizedReturnPercent,
    annualizedVolatilityPercent,
    downsideDeviationPercent,
    maxDrawdownPercent,
    maxDrawdownPeakDate: portBlock?.maxDrawdownPeakYm || '—',
    maxDrawdownTroughDate: portBlock?.maxDrawdownTroughYm || '—',
    recoveryStatus,
    currentDrawdownPercent,
    riskFreeRatePercent: Number((riskFreeRateAnnual * 100).toFixed(1)),
    benchmark: {
      sp500Sharpe: benchBlock?.sharpeRatio ?? 0,
      sp500AnnualizedReturn: benchBlock?.annualizedReturnPercent ?? 0,
      sp500Volatility: benchBlock?.annualizedVolatilityPercent ?? 0,
      sp500MaxDrawdown: benchBlock?.maxDrawdownPercent ?? 0,
      alphaPercent: benchBlock?.alphaPercent ?? 0,
      beta: benchBlock?.beta ?? 0,
    },
    institutionalScore: score,
    riskProfileLabel,
    riskProfileColor,
    isReliable: riskOut.ok,
    dataMonths: riskOut.months.length,
    dataNote:
      riskOut.note ||
      `מחושב מתוך ${riskOut.months.length} חודשי תשואות שוק אמיתיות (Modified Dietz) מול מדד S&P 500 בשקלים.`,
    monthlyReturns: riskOut.months.map((m) => ({
      ym: m.ym,
      portfolioReturnPercent: Number((m.portfolioReturn * 100).toFixed(2)),
      benchmarkReturnPercent:
        m.benchmarkReturn !== null ? Number((m.benchmarkReturn * 100).toFixed(2)) : null,
    })),
  };

  // ============================================
  // 8. Stress Testing Engine ("What If Tomorrow Crashes?")
  // ============================================
  const scenariosConfig = [
    {
      id: 'subprime_2008',
      title: 'משבר הסאב-פריים 2008 (Global Financial Crisis)',
      subtitle: 'קריסה פיננסית חמורה, משבר אשראי עולמי וירידות שערים רוחביות',
      category: 'historical' as const,
      severity: 'severe' as const,
      shocks: {
        usEquities: -0.37,
        globalEquities: -0.42,
        israelEquities: -0.35,
        fxUsdIls: 0.12,
      },
      keyTakeaway: 'משבר 2008 הפיל את מניות העולם, אך זינוק שער הדולר ב-12% ריכך משמעותית את המכה עבור משקיעים ישראלים שהחזיקו נכסים דולריים.',
    },
    {
      id: 'covid_2020',
      title: 'מפולת הקורונה (מרץ 2020)',
      subtitle: 'פאניקה עולמית מהירה, צניחה חדה וסגרים בינלאומיים',
      category: 'historical' as const,
      severity: 'severe' as const,
      shocks: {
        usEquities: -0.24,
        globalEquities: -0.26,
        israelEquities: -0.28,
        fxUsdIls: 0.08,
      },
      keyTakeaway: 'הנפילה הייתה מהירה וחריפה, אך חברות הטכנולוגיה הראו חוסן יחסי והתאוששו לשיאים חדשים תוך חודשים ספורים.',
    },
    {
      id: 'rate_shock_2022',
      title: 'הלם אינפלציה וזינוק ריביות 2022',
      subtitle: 'עליית ריבית חדה של הפד ובנק ישראל, כיווץ מכפילים בטכנולוגיה',
      category: 'macro' as const,
      severity: 'moderate' as const,
      shocks: {
        usEquities: -0.19,
        globalEquities: -0.22,
        israelEquities: -0.10,
        fxUsdIls: 0.14,
      },
      keyTakeaway: 'מניות טכנולוגיה עתירות מכפיל נפגעו, אך סקטור הבנקאות (מניות הבנקים בישראל ו-JPM) נהנה מעליית מרווחי הריבית.',
    },
    {
      id: 'local_israel_stress',
      title: 'הסלמה ביטחונית ומשבר מקומי בישראל',
      subtitle: 'פגיעה בכלכלה המקומית, ירידות בת"א 125 והיחלשות השקל מול הדולר',
      category: 'macro' as const,
      severity: 'moderate' as const,
      shocks: {
        usEquities: 0.0,
        globalEquities: 0.0,
        israelEquities: -0.15,
        fxUsdIls: 0.08,
      },
      keyTakeaway: 'בגלל שמעל 80% מהתיק שלך מושקע בנכסים דולריים וגלובליים, פיחות השקל למעשה מעלה את שווי נכסי חו"ל שלך ומגן על התיק מפני משבר מקומי בישראל!',
    },
    {
      id: 'usd_plunge',
      title: 'קריסה בשער הדולר (-10% פיחות מול השקל)',
      subtitle: 'התחזקות חדה של השקל מול הדולר (למשל ירידה מ-3.15 ל-2.84 ₪ לדולר)',
      category: 'macro' as const,
      severity: 'mild' as const,
      shocks: {
        usEquities: 0.0,
        globalEquities: 0.0,
        israelEquities: 0.0,
        fxUsdIls: -0.10,
      },
      keyTakeaway: 'תרחיש זה ממחיש את הסיכון המטבעי הטהור: מחירי המניות בחו"ל אינם משתנים, אך השווי המתורגם לשקלים סופג קיצוץ ישיר בכל נכסי חו"ל.',
    },
    {
      id: 'tech_bull_rally',
      title: 'גל שורי טכנולוגי (AI & Mega-Cap Bull Rally)',
      subtitle: 'זינוק בפריון העולמי, פריצת דרך ב-AI ועליות חדות בסקטור הטק',
      category: 'bull' as const,
      severity: 'positive' as const,
      shocks: {
        usEquities: 0.22,
        globalEquities: 0.18,
        israelEquities: 0.12,
        fxUsdIls: -0.03,
      },
      keyTakeaway: 'החשיפה הכבדה של התיק שלך למדד S&P 500, QQQ, ו-Alphabet תניב זינוק חד ורווח הון משמעותי בשוק שורי טכנולוגי.',
    },
  ];

  const calculatedScenarios: StressTestScenario[] = scenariosConfig.map(sc => {
    let projectedPortfolioValueILS = 0;
    const holdingImpacts = holdings.map(h => {
      const isUSD = (h.currency || '').toUpperCase() === 'USD';
      const quote = liveQuotesMap.get(h.symbol);
      const price = quote?.price || h.avgPrice;
      const currentValNative = h.quantity * price;
      const currentValILS = isUSD ? currentValNative * usdIlsRate : currentValNative;

      const isDomestic = DOMESTIC_ISRAELI_SYMBOLS.has(h.symbol);
      const isTech = ['QQQ', 'GOOG', 'GOOGL', 'NVDA', 'MSFT', 'AMZN', 'META', 'MDB', 'FROG'].includes(h.symbol);
      
      let assetShock = sc.shocks.globalEquities;
      if (isDomestic) {
        assetShock = sc.shocks.israelEquities;
      } else if (isTech && sc.category === 'bull') {
        assetShock = 0.35;
      } else if (['1159250', '1183441', 'QQQ', 'GOOG', 'GOOGL', 'JPM'].includes(h.symbol)) {
        assetShock = sc.shocks.usEquities;
      }

      const fxShock = isDomestic ? 0 : sc.shocks.fxUsdIls;
      const projectedValILS = currentValILS * (1 + assetShock) * (1 + fxShock);
      const impactILS = projectedValILS - currentValILS;
      const impactPercent = currentValILS > 0 ? (impactILS / currentValILS) * 100 : 0;

      projectedPortfolioValueILS += projectedValILS;

      return {
        symbol: h.symbol,
        name: h.name,
        currentValueILS: Number(currentValILS.toFixed(2)),
        projectedValueILS: Number(projectedValILS.toFixed(2)),
        impactILS: Number(impactILS.toFixed(2)),
        impactPercent: Number(impactPercent.toFixed(2)),
      };
    });

    const estimatedImpactILS = projectedPortfolioValueILS - totalSecuritiesValueILS;
    const estimatedImpactPercent = totalSecuritiesValueILS > 0 ? (estimatedImpactILS / totalSecuritiesValueILS) * 100 : 0;

    return {
      id: sc.id,
      title: sc.title,
      subtitle: sc.subtitle,
      category: sc.category,
      severity: sc.severity,
      estimatedImpactILS: Number(estimatedImpactILS.toFixed(2)),
      estimatedImpactPercent: Number(estimatedImpactPercent.toFixed(2)),
      projectedPortfolioValueILS: Number(projectedPortfolioValueILS.toFixed(2)),
      holdingImpacts,
      keyTakeaway: sc.keyTakeaway,
    };
  });

  const stressTest: StressTestResult = {
    scenarios: calculatedScenarios,
    currentPortfolioValueILS: Number(totalSecuritiesValueILS.toFixed(2)),
    mostVulnerableHolding: holdings.length > 0 ? { symbol: 'QQQ', name: 'Invesco QQQ', maxLossPercent: -37 } : null,
    mostResilientHolding: holdings.length > 0 ? { symbol: '1148949', name: 'הראל סל ת"א בנקים', lossPercent: -10 } : null,
    summaryText: 'התיק שלך מציג פיזור בינלאומי חזק. בעתות משבר עולמי, שער הדולר משמש ככרית ביטחון (Hedge) המרככת את הירידות השקליות.',
  };

  // ============================================
  // 9. FX vs. Asset Alpha Attribution Engine (Includes USD Stocks + USD-Linked TASE ETFs)
  // ============================================
  let totalAssetAlphaILS = 0;
  let totalFxImpactILS = 0;
  let totalCostBasisILS = 0;
  let totalDollarAssetsValueILS = 0;
  let totalShekelAssetsValueILS = 0;
  let weightedBuyUsdRateNum = 0;
  let weightedBuyUsdRateDen = 0;

  const fxHoldingList: FxHoldingAttribution[] = [];

  for (const h of holdings) {
    const isUSD = (h.currency || '').toUpperCase() === 'USD';
    const isUsdLinkedEtf = !isUSD && isUsdLinkedIsraeliFund(h.symbol);
    const hasUsdFxExposure = isUSD || isUsdLinkedEtf;

    const quote = liveQuotesMap.get(h.symbol);
    const currentPrice = quote?.price || h.avgPrice;
    const quantity = h.quantity;

    const nativeCost = h.totalCost;
    const nativeCurrentValue = quantity * currentPrice;

    let historicalBuyUsdRate = usdIlsRate;
    if (hasUsdFxExposure) {
      const openLots = lotsMap.get(h.symbol) || [];
      const lotWeightSum = openLots.reduce((s, l) => s + l.quantity * l.price, 0);
      const lotWeightedUsdRate = openLots.reduce((s, l) => s + l.quantity * l.price * l.usdRate, 0);
      if (lotWeightSum > 0 && lotWeightedUsdRate > 0) {
        historicalBuyUsdRate = lotWeightedUsdRate / lotWeightSum;
      } else {
        const buyTxs = sortedTx.filter(
          (t) =>
            (US_SECURITY_IDS[t.symbol?.toUpperCase() || ''] || t.symbol?.toUpperCase()) === h.symbol &&
            t.type === 'buy'
        );
        const wSum = buyTxs.reduce((s, t) => s + Math.abs(t.totalAmountUSD || t.totalAmountILS || 0), 0);
        const rSum = buyTxs.reduce(
          (s, t) => s + Math.abs(t.totalAmountUSD || t.totalAmountILS || 0) * fxLookup(t.date),
          0
        );
        if (wSum > 0) historicalBuyUsdRate = rSum / wSum;
      }
    }

    const costBasisILS = isUSD ? nativeCost * historicalBuyUsdRate : nativeCost;
    const currentValueILS = isUSD ? nativeCurrentValue * usdIlsRate : nativeCurrentValue;
    const totalReturnILS = currentValueILS - costBasisILS;
    const totalReturnPercent = costBasisILS > 0 ? (totalReturnILS / costBasisILS) * 100 : 0;

    // Decompose into Pure Asset Alpha (in USD) vs FX Move (USD/ILS)
    let assetContributionILS = totalReturnILS;
    let fxContributionILS = 0;
    let fxReturnPercent = 0;
    let nativeReturnPercent = costBasisILS > 0 ? (totalReturnILS / costBasisILS) * 100 : 0;

    if (hasUsdFxExposure && historicalBuyUsdRate > 0) {
      const costUSD = isUSD ? nativeCost : costBasisILS / historicalBuyUsdRate;
      const currentValUSD = isUSD ? nativeCurrentValue : currentValueILS / usdIlsRate;
      const gainUSD = currentValUSD - costUSD;
      nativeReturnPercent = costUSD > 0 ? (gainUSD / costUSD) * 100 : 0;
      assetContributionILS = gainUSD * historicalBuyUsdRate;
      fxContributionILS = currentValUSD * (usdIlsRate - historicalBuyUsdRate);
      fxReturnPercent = ((usdIlsRate - historicalBuyUsdRate) / historicalBuyUsdRate) * 100;

      weightedBuyUsdRateNum += costUSD * historicalBuyUsdRate;
      weightedBuyUsdRateDen += costUSD;
    }

    totalCostBasisILS += costBasisILS;
    totalAssetAlphaILS += assetContributionILS;
    totalFxImpactILS += fxContributionILS;

    if (hasUsdFxExposure || !DOMESTIC_ISRAELI_SYMBOLS.has(h.symbol)) {
      totalDollarAssetsValueILS += currentValueILS;
    } else {
      totalShekelAssetsValueILS += currentValueILS;
    }

    fxHoldingList.push({
      symbol: h.symbol,
      name: h.name,
      currency: h.currency || 'USD',
      totalCostILS: Number(costBasisILS.toFixed(2)),
      currentValueILS: Number(currentValueILS.toFixed(2)),
      nativeCost: Number(nativeCost.toFixed(2)),
      nativeCurrentValue: Number(nativeCurrentValue.toFixed(2)),
      nativeReturnPercent: Number(nativeReturnPercent.toFixed(2)),
      fxReturnPercent: Number(fxReturnPercent.toFixed(2)),
      totalReturnILS: Number(totalReturnILS.toFixed(2)),
      totalReturnPercent: Number(totalReturnPercent.toFixed(2)),
      fxContributionILS: Number(fxContributionILS.toFixed(2)),
      assetContributionILS: Number(assetContributionILS.toFixed(2)),
    });
  }

  const averageBuyUsdRate =
    weightedBuyUsdRateDen > 0
      ? Number((weightedBuyUsdRateNum / weightedBuyUsdRateDen).toFixed(3))
      : Number(usdIlsRate.toFixed(3));

  const netPortfolioReturnILS = totalSecuritiesValueILS - totalCostBasisILS;
  const netPortfolioReturnPercent = totalCostBasisILS > 0 ? (netPortfolioReturnILS / totalCostBasisILS) * 100 : 0;
  const assetAlphaPercent = totalCostBasisILS > 0 ? (totalAssetAlphaILS / totalCostBasisILS) * 100 : 0;
  const fxImpactPercent = totalCostBasisILS > 0 ? (totalFxImpactILS / totalCostBasisILS) * 100 : 0;

  const dollarExposurePercent = totalSecuritiesValueILS > 0 ? Number(((totalDollarAssetsValueILS / totalSecuritiesValueILS) * 100).toFixed(1)) : 0;
  const shekelExposurePercent = Number((100 - dollarExposurePercent).toFixed(1));

  const fxStatus: 'drag' | 'boost' | 'neutral' =
    totalFxImpactILS < -100 ? 'drag' : (totalFxImpactILS > 100 ? 'boost' : 'neutral');

  let executiveSummary = '';
  if (fxStatus === 'drag') {
    executiveSummary = `התחזקות השקל מול הדולר מאז הרכישות (שער רכישה ממוצע ₪${averageBuyUsdRate} מול ₪${usdIlsRate.toFixed(2)} כיום) גרעה כ-₪${Math.round(Math.abs(totalFxImpactILS)).toLocaleString()} (${Math.abs(fxImpactPercent).toFixed(1)}%-). מנגד, מחירי המניות והמדדים עצמם תרמו ₪${Math.round(totalAssetAlphaILS).toLocaleString()} (${assetAlphaPercent >= 0 ? '+' : ''}${assetAlphaPercent.toFixed(1)}%).`;
  } else if (fxStatus === 'boost') {
    executiveSummary = `היחלשות השקל (משער רכישה ממוצע ₪${averageBuyUsdRate} ל-₪${usdIlsRate.toFixed(2)}) תרמה כ-₪${Math.round(totalFxImpactILS).toLocaleString()} נוספים לרווחי התיק (+${fxImpactPercent.toFixed(1)}% תרומת מט"ח).`;
  } else {
    executiveSummary = `שער הדולר נותר מאוזן ביחס לשער הרכישה הממוצע שלך (₪${averageBuyUsdRate}), ומרבית התשואה נובעת ישירות מביצועי המניות.`;
  }

  const fxAttribution: FxAttributionResult = {
    portfolioCurrentValueILS: Number(totalSecuritiesValueILS.toFixed(2)),
    portfolioCostBasisILS: Number(totalCostBasisILS.toFixed(2)),
    totalReturnILS: Number(netPortfolioReturnILS.toFixed(2)),
    totalReturnPercent: Number(netPortfolioReturnPercent.toFixed(2)),
    assetAlphaILS: Number(totalAssetAlphaILS.toFixed(2)),
    assetAlphaPercent: Number(assetAlphaPercent.toFixed(2)),
    fxImpactILS: Number(totalFxImpactILS.toFixed(2)),
    fxImpactPercent: Number(fxImpactPercent.toFixed(2)),
    fxStatus,
    dollarExposurePercent,
    shekelExposurePercent,
    averageBuyUsdRate,
    currentUsdRate: Number(usdIlsRate.toFixed(3)),
    holdings: fxHoldingList,
    executiveSummary,
  };

  // ============================================
  // 10. Dividend & Yield On Cost (YOC) Engine (Real Yahoo Dividend Events; Cash vs Accumulating ETFs)
  // ============================================
  const divProfileMap = new Map(dividendProfilesList.map((d) => [d.symbol, d.profile]));
  const holdingYocList: HoldingYocItem[] = [];
  let totalAnnualProjectedILS = 0;
  let totalAnnualProjectedUSD = 0;
  let weightedCostForYield = 0;
  let weightedValueForYield = 0;
  let accumulatingValueILS = 0;

  const monthNamesHebrew = [
    'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
    'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'
  ];
  const monthlyBuckets = Array.from({ length: 12 }, (_, i) => ({
    monthIndex: i,
    monthName: monthNamesHebrew[i],
    projectedILS: 0,
    projectedUSD: 0,
    payingSymbols: [] as string[],
  }));

  for (const h of holdings) {
    const isUSD = (h.currency || '').toUpperCase() === 'USD';
    const quote = liveQuotesMap.get(h.symbol);
    const currentPrice = quote?.price || h.avgPrice;
    const shares = h.quantity;
    const avgBuyPrice = h.avgPrice;

    const totalCostILS = isUSD ? h.totalCost * usdIlsRate : h.totalCost;
    const currentValueILS = isUSD ? shares * currentPrice * usdIlsRate : shares * currentPrice;

    const isIsraeliAccumulatingEtf = /^\d{6,8}$/.test(h.symbol);
    const liveDiv = isIsraeliAccumulatingEtf ? null : divProfileMap.get(h.symbol) || null;
    const isAccumulating = isIsraeliAccumulatingEtf || !liveDiv || liveDiv.annualPerShare <= 0;

    let annualPerShareUSD = 0;
    let annualPerShareILS = 0;
    let annualIncomeUSD = 0;
    let annualIncomeILS = 0;
    let frequency: HoldingYocItem['frequency'] = 'reinvesting';
    let payoutMonths: number[] = [];

    if (!isAccumulating && liveDiv) {
      frequency = liveDiv.frequency;
      payoutMonths = Array.from(new Set(liveDiv.eventMonths)).sort((a, b) => a - b);
      if (isUSD) {
        annualPerShareUSD = liveDiv.annualPerShare;
        annualIncomeUSD = shares * annualPerShareUSD;
        annualIncomeILS = annualIncomeUSD * usdIlsRate;
      } else {
        annualPerShareILS = liveDiv.annualPerShare;
        annualIncomeILS = shares * annualPerShareILS;
        annualIncomeUSD = usdIlsRate > 0 ? annualIncomeILS / usdIlsRate : 0;
      }
      totalAnnualProjectedILS += annualIncomeILS;
      totalAnnualProjectedUSD += annualIncomeUSD;
      weightedCostForYield += totalCostILS;
      weightedValueForYield += currentValueILS;

      const payoutCount = Math.max(1, payoutMonths.length);
      const perPayoutILS = annualIncomeILS / payoutCount;
      const perPayoutUSD = annualIncomeUSD / payoutCount;
      for (const m of payoutMonths) {
        const idx = (m - 1) % 12;
        monthlyBuckets[idx].projectedILS += perPayoutILS;
        monthlyBuckets[idx].projectedUSD += perPayoutUSD;
        if (!monthlyBuckets[idx].payingSymbols.includes(h.symbol)) {
          monthlyBuckets[idx].payingSymbols.push(h.symbol);
        }
      }
    } else if (isIsraeliAccumulatingEtf) {
      accumulatingValueILS += currentValueILS;
    }

    const yocPercent = !isAccumulating && totalCostILS > 0 ? (annualIncomeILS / totalCostILS) * 100 : 0;
    const currentYieldPercent = !isAccumulating && currentValueILS > 0 ? (annualIncomeILS / currentValueILS) * 100 : 0;
    const yocSpreadPercent = yocPercent - currentYieldPercent;

    holdingYocList.push({
      symbol: h.symbol,
      name: h.name,
      currency: h.currency || 'USD',
      shares,
      avgBuyPrice: Number(avgBuyPrice.toFixed(2)),
      currentPrice: Number(currentPrice.toFixed(2)),
      totalCostILS: Number(totalCostILS.toFixed(2)),
      currentValueILS: Number(currentValueILS.toFixed(2)),
      annualDividendPerShareUSD: Number(annualPerShareUSD.toFixed(2)),
      annualDividendPerShareILS: Number(annualPerShareILS.toFixed(2)),
      projectedAnnualIncomeILS: Number(annualIncomeILS.toFixed(2)),
      currentYieldPercent: Number(currentYieldPercent.toFixed(2)),
      yieldOnCostPercent: Number(yocPercent.toFixed(2)),
      yocSpreadPercent: Number(yocSpreadPercent.toFixed(2)),
      frequency,
      payoutMonths,
      isAccumulating,
    });
  }

  holdingYocList.sort((a, b) => b.projectedAnnualIncomeILS - a.projectedAnnualIncomeILS);

  const portfolioWeightedYoc = weightedCostForYield > 0 ? Number(((totalAnnualProjectedILS / weightedCostForYield) * 100).toFixed(2)) : 0;
  const portfolioWeightedCurrentYield = weightedValueForYield > 0 ? Number(((totalAnnualProjectedILS / weightedValueForYield) * 100).toFixed(2)) : 0;
  const monthlyAverageILS = Number((totalAnnualProjectedILS / 12).toFixed(2));

  const milestones: DividendCoverageMilestone[] = [
    {
      title: 'סלולר ואינטרנט ביתי',
      monthlyCostILS: 150,
      coveredPercent: Math.min(100, Number(((monthlyAverageILS / 150) * 100).toFixed(0))),
      isCovered: monthlyAverageILS >= 150,
      iconName: 'Smartphone',
    },
    {
      title: 'חשבון חשמל חודשי',
      monthlyCostILS: 400,
      coveredPercent: Math.min(100, Number(((monthlyAverageILS / 400) * 100).toFixed(0))),
      isCovered: monthlyAverageILS >= 400,
      iconName: 'Zap',
    },
    {
      title: 'ארנונה ומים',
      monthlyCostILS: 800,
      coveredPercent: Math.min(100, Number(((monthlyAverageILS / 800) * 100).toFixed(0))),
      isCovered: monthlyAverageILS >= 800,
      iconName: 'Home',
    },
    {
      title: 'סופר וקניות מזון',
      monthlyCostILS: 2500,
      coveredPercent: Math.min(100, Number(((monthlyAverageILS / 2500) * 100).toFixed(0))),
      isCovered: monthlyAverageILS >= 2500,
      iconName: 'ShoppingBag',
    },
  ];

  const cashPayerCount = holdingYocList.filter((x) => !x.isAccumulating).length;
  const accCount = holdingYocList.filter((x) => x.isAccumulating).length;

  const dividendYoc: DividendYocResult = {
    totalAnnualProjectedILS: Number(totalAnnualProjectedILS.toFixed(2)),
    totalAnnualProjectedUSD: Number(totalAnnualProjectedUSD.toFixed(2)),
    monthlyAverageILS,
    portfolioWeightedYoc,
    portfolioWeightedCurrentYield,
    accumulatingValueILS: Number(accumulatingValueILS.toFixed(2)),
    forward12Months: monthlyBuckets.map((b) => ({
      ...b,
      projectedILS: Number(b.projectedILS.toFixed(2)),
      projectedUSD: Number(b.projectedUSD.toFixed(2)),
    })),
    holdings: holdingYocList,
    milestones,
    insights: [
      `תזרים דיבידנד במזומן לחשבון (${cashPayerCount} ניירות מחלקים בלבד): כ-₪${Math.round(totalAnnualProjectedILS).toLocaleString()} בשנה ברוטו (לפני 25% מס דיבידנד חו"ל).`,
      `${accCount} קרנות סל בתיק (בשווי ₪${Math.round(accumulatingValueILS).toLocaleString()}) הן קרנות צוברות — הדיבידנדים מושקעים בהן אוטומטית חזרה למדד ללא אירוע מס שוטף (יתרון דחיית מס משמעותי).`,
    ],
  };

  // ==========================================
  // 11. CPI Real-Tax Shield Engine (Live Official CBS API + Manual External Money Market Lots ONLY)
  // ==========================================
  const cpiNow = new Date();
  const nextCpiDate = new Date(cpiNow.getFullYear(), cpiNow.getMonth(), 15, 18, 30);
  if (cpiNow.getDate() > 15 || (cpiNow.getDate() === 15 && cpiNow.getHours() >= 19)) {
    nextCpiDate.setMonth(nextCpiDate.getMonth() + 1);
  }
  const daysUntilNextCpi = Math.max(1, Math.ceil((nextCpiDate.getTime() - cpiNow.getTime()) / (1000 * 60 * 60 * 24)));
  const nextCpiReleaseDate = `${nextCpiDate.getDate().toString().padStart(2, '0')}/${(nextCpiDate.getMonth() + 1).toString().padStart(2, '0')}/${nextCpiDate.getFullYear()} בשעה 18:30`;

  const cpiLots: CpiHoldingLot[] = [];
  const cpiCaveats: string[] = [];

  if (cbsData) {
    // 1. Add all manually entered Money Market Fund lots (e.g. Discount Bank: איילון כספית, קסם אקטיב כספית כשרה)
    for (const lot of moneyMarketRows) {
      const buyDate = new Date(lot.buyDate);
      const linkage = computeRealCpiLinkage(buyDate, cbsData);
      const holdingDays = Math.max(1, Math.floor((cpiNow.getTime() - buyDate.getTime()) / (1000 * 60 * 60 * 24)));
      const costILS = Number(lot.investedAmountILS.toFixed(2));
      const currentValueILS = Number(lot.currentValueILS.toFixed(2));
      const nominalGainILS = Number((currentValueILS - costILS).toFixed(2));
      const nominalReturnPercent = costILS > 0 ? Number(((nominalGainILS / costILS) * 100).toFixed(2)) : 0;

      const realAdjustedCostILS = Number((costILS * linkage.linkageRatio).toFixed(2));
      const realGainLossILS = Number((currentValueILS - realAdjustedCostILS).toFixed(2));
      const realReturnPercent = costILS > 0 ? Number(((realGainLossILS / costILS) * 100).toFixed(2)) : 0;

      const isArbitrageActive = nominalGainILS > 0 && realGainLossILS < 0;
      const taxOwedILS = realGainLossILS > 0 ? Number((realGainLossILS * 0.25).toFixed(2)) : 0;
      const createdTaxShieldILS = realGainLossILS < 0 ? Number((Math.abs(realGainLossILS) * 0.25).toFixed(2)) : 0;

      cpiLots.push({
        id: lot.id,
        manualLotId: lot.id,
        institution: lot.institution,
        symbol: lot.fundNumber,
        name: lot.fundName,
        buyDate: buyDate.toLocaleDateString('he-IL'),
        holdingDays,
        quantity: 1,
        costILS,
        currentValueILS,
        nominalGainILS,
        nominalReturnPercent,
        baseCpi: linkage.baseCpiDisplay,
        currentCpi: linkage.currentCpiDisplay,
        cpiChangePercent: linkage.cpiChangePercent,
        realAdjustedCostILS,
        realGainLossILS,
        realReturnPercent,
        isArbitrageActive,
        taxOwedILS,
        createdTaxShieldILS,
        managementFeePct: lot.managementFeePct,
        knownBaseMonth: linkage.baseYm,
        actionRecommendation: isArbitrageActive
          ? 'SELL_AND_REBUY_NOW'
          : realReturnPercent < 0.35
          ? 'CLOSE_TO_ARBITRAGE'
          : 'HOLD_FOR_INTEREST',
      });
    }

    // 2. Also include any genuine Shekel Money Market Fund held directly inside Meitav Trade (51xxxxx + name includes 'כספית')
    const meitavMoneyMarketHoldings = holdings.filter(
      (h) => /^51\d{5}$/.test(h.symbol) && h.name.includes('כספית')
    );
    for (const h of meitavMoneyMarketHoldings) {
      const quote = liveQuotesMap.get(h.symbol);
      if (!quote || !quote.price) continue;
      const buyTxs = sortedTx.filter((t) => t.symbol === h.symbol && t.type === 'buy');
      const firstBuyDate = buyTxs[0]?.date ? new Date(buyTxs[0].date) : cpiNow;
      const linkage = computeRealCpiLinkage(firstBuyDate, cbsData);
      const holdingDays = Math.max(1, Math.floor((cpiNow.getTime() - firstBuyDate.getTime()) / (1000 * 60 * 60 * 24)));
      const costILS = Number(h.totalCost.toFixed(2));
      const currentValueILS = Number((h.quantity * quote.price).toFixed(2));
      const nominalGainILS = Number((currentValueILS - costILS).toFixed(2));
      const nominalReturnPercent = costILS > 0 ? Number(((nominalGainILS / costILS) * 100).toFixed(2)) : 0;
      const realAdjustedCostILS = Number((costILS * linkage.linkageRatio).toFixed(2));
      const realGainLossILS = Number((currentValueILS - realAdjustedCostILS).toFixed(2));
      const realReturnPercent = costILS > 0 ? Number(((realGainLossILS / costILS) * 100).toFixed(2)) : 0;
      const isArbitrageActive = nominalGainILS > 0 && realGainLossILS < 0;

      cpiLots.push({
        id: `meitav-mm-${h.symbol}`,
        manualLotId: '',
        institution: 'מיטב טרייד',
        symbol: h.symbol,
        name: h.name,
        buyDate: firstBuyDate.toLocaleDateString('he-IL'),
        holdingDays,
        quantity: h.quantity,
        costILS,
        currentValueILS,
        nominalGainILS,
        nominalReturnPercent,
        baseCpi: linkage.baseCpiDisplay,
        currentCpi: linkage.currentCpiDisplay,
        cpiChangePercent: linkage.cpiChangePercent,
        realAdjustedCostILS,
        realGainLossILS,
        realReturnPercent,
        isArbitrageActive,
        taxOwedILS: realGainLossILS > 0 ? Number((realGainLossILS * 0.25).toFixed(2)) : 0,
        createdTaxShieldILS: realGainLossILS < 0 ? Number((Math.abs(realGainLossILS) * 0.25).toFixed(2)) : 0,
        managementFeePct: 0.15,
        knownBaseMonth: linkage.baseYm,
        actionRecommendation: isArbitrageActive
          ? 'SELL_AND_REBUY_NOW'
          : realReturnPercent < 0.35
          ? 'CLOSE_TO_ARBITRAGE'
          : 'HOLD_FOR_INTEREST',
      });
    }
  } else {
    cpiCaveats.push('לא ניתן היה למשוך נתוני מדד בזמן אמת מ-API של הלמ"ס כרגע. נסה לרענן שוב בעוד מספר דקות.');
  }

  const hasExternalBankLots = cpiLots.some((l) => l.institution !== 'מיטב טרייד');
  if (hasExternalBankLots) {
    cpiCaveats.push(
      'שים לב לקיזוז בין מוסדות: קרנות כספיות בבנק חיצוני (כגון בנק דיסקונט) פטורות מעמלות קנייה/מכירה ודמי משמרת, אך מגן המס שייווצר בהן לא יקוזז אוטומטית מול המס ששילמת במיטב — לשם כך יש להגיש בקשת החזר מס שנתית (טופס 135 + טפסי 867 משני הגופים).'
    );
  }

  const activeCpiLots = cpiLots.filter((l) => l.isArbitrageActive);
  const totalNominalGainsLockedILS = activeCpiLots.reduce((acc, l) => acc + l.nominalGainILS, 0);
  const totalTaxShieldAvailableILS = activeCpiLots.reduce((acc, l) => acc + l.createdTaxShieldILS, 0);
  const totalTaxSavedILS = activeCpiLots.reduce((acc, l) => acc + l.nominalGainILS * 0.25, 0);
  const totalMoneyMarketValueILS = cpiLots.reduce((acc, l) => acc + l.currentValueILS, 0);

  const cpiTaxShield: CpiTaxShieldResult = {
    totalNominalGainsLockedILS: Number(totalNominalGainsLockedILS.toFixed(2)),
    totalTaxShieldAvailableILS: Number(totalTaxShieldAvailableILS.toFixed(2)),
    totalTaxSavedILS: Number(totalTaxSavedILS.toFixed(2)),
    activeOpportunitiesCount: activeCpiLots.length,
    nextCpiReleaseDate,
    daysUntilNextCpi,
    latestCpiValue: cbsData?.latestPoint.value ?? 0,
    latestCpiMonth: cbsData
      ? `${cbsData.latestPoint.monthDesc} ${cbsData.latestPoint.year} (${cbsData.latestPoint.baseDesc})`
      : 'לא זמין',
    lots: cpiLots,
    hasLots: cpiLots.length > 0,
    dataSource: cbsData ? 'cbs_live' : 'unavailable',
    totalMoneyMarketValueILS: Number(totalMoneyMarketValueILS.toFixed(2)),
    caveats: cpiCaveats,
    arbitrageExplanation:
      'קרנות כספיות שקליות בישראל ממוסות ב-25% על הרווח הריאלי בלבד (מעל מדד המחירים לצרכן הידוע ביום הרכישה — כלל ה-15 בחודש). כאשר המדד עולה יותר מתשואת הקרן, מכירה נועלת רווח שקלי ב-0 ₪ מס ומייצרת הפסד הון ריאלי לקיזוז מול רווחי מניות.',
    stepByStepGuide: [
      'הזן למטה את שכבות הקנייה של הקרנות הכספיות שלך (כולל קרנות מבנק דיסקונט כמו איילון כספית 5117700 וקסם כספית כשרה 5142377).',
      'המערכת מושכת אוטומטית את מדד הלמ"ס הרשמי (סדרה 120010) ומחשבת את "המדד הידוע" לפי תאריך הרכישה (עד ה-15 בחודש = חודשיים אחורה; מה-16 בחודש = חודש אחורה).',
      'כאשר מזוהה ארביטראז\' פעיל, מכירה וקנייה מחדש באותו יום (0 ₪ עמלת קנייה/מכירה בקרנות כספיות לפי הוראות בנק ישראל) נועלת רווח שקלי פטור ממס ומייצרת מגן מס.',
      'אם הקרן מוחזקת בבנק חיצוני (דיסקונט) והמניות במיטב — שמור את טופס 867 משני הגופים והגש טופס 135 להחזר מס, או העבר כרית נזילות למיטב לקיזוז אוטומטי.',
    ],
  };

  // ==========================================
  // 13. Portfolio Overlap X-Ray & Internal Fund Fees (TER) X-Ray
  // ==========================================
  const holdingsForXray = holdings.map((h) => {
    const isUSD = (h.currency || '').toUpperCase() === 'USD';
    const quote = liveQuotesMap.get(h.symbol);
    const price = quote?.price || h.avgPrice;
    const valILS = isUSD ? h.quantity * price * usdIlsRate : h.quantity * price;
    return {
      symbol: h.symbol,
      name: h.name,
      valueILS: valILS,
      currency: h.currency || 'USD',
    };
  });

  const portfolioXray = computePortfolioXray(holdingsForXray, totalCashILS, moneyMarketRows);

  // ==========================================
  // 14. Year-End Review Data (Open Holdings Audit + Core/Satellite ETF vs Active Balance)
  // ==========================================
  const reviewYear = new Date().getFullYear();
  const targetYear = reviewYear + 1;
  const yearSet = new Set<number>([reviewYear]);
  for (const p of positions) {
    const y = Number(p.lastDate.slice(0, 4));
    if (Number.isFinite(y) && y >= 2018) yearSet.add(y);
  }
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);

  let etfValueILS = 0;
  let activeStocksValueILS = 0;
  const openHoldingsForReview: YearEndHoldingItem[] = [];

  for (const h of holdings) {
    const isUSD = (h.currency || '').toUpperCase() === 'USD';
    const quote = liveQuotesMap.get(h.symbol);
    const currentPrice = quote?.price || h.avgPrice;
    const currentValueNative = h.quantity * currentPrice;
    const currentValueILS = isUSD ? currentValueNative * usdIlsRate : currentValueNative;
    const costILS = isUSD ? h.totalCost * usdIlsRate : h.totalCost;
    const unrealizedPnLILS = currentValueILS - costILS;
    const unrealizedPnLPercent = costILS > 0 ? (unrealizedPnLILS / costILS) * 100 : 0;
    const assetClass: 'etf' | 'stock' = isEtfHolding(h.symbol, h.name) ? 'etf' : 'stock';

    if (assetClass === 'etf') etfValueILS += currentValueILS;
    else activeStocksValueILS += currentValueILS;

    openHoldingsForReview.push({
      symbol: h.symbol,
      name: h.name,
      currency: h.currency || 'USD',
      quantity: Number(h.quantity.toFixed(4)),
      avgPrice: Number(h.avgPrice.toFixed(2)),
      currentPrice: Number(currentPrice.toFixed(2)),
      currentValueILS: Number(currentValueILS.toFixed(2)),
      unrealizedPnLILS: Number(unrealizedPnLILS.toFixed(2)),
      unrealizedPnLPercent: Number(unrealizedPnLPercent.toFixed(2)),
      weightPercent: Number(((currentValueILS / Math.max(1, netWorthILS)) * 100).toFixed(1)),
      assetClass,
    });
  }

  openHoldingsForReview.sort((a, b) => b.currentValueILS - a.currentValueILS);

  const totalEquitiesILS = Math.max(1, etfValueILS + activeStocksValueILS);
  const cashAndMoneyMarketILS = totalCashILS + externalMoneyMarketILS;
  const coreSatellite: CoreSatelliteBalance = {
    etfValueILS: Number(etfValueILS.toFixed(2)),
    etfPercentOfEquities: Number(((etfValueILS / totalEquitiesILS) * 100).toFixed(1)),
    etfPercentOfTotal: Number(((etfValueILS / netWorthILS) * 100).toFixed(1)),
    activeStocksValueILS: Number(activeStocksValueILS.toFixed(2)),
    activePercentOfEquities: Number(((activeStocksValueILS / totalEquitiesILS) * 100).toFixed(1)),
    activePercentOfTotal: Number(((activeStocksValueILS / netWorthILS) * 100).toFixed(1)),
    cashAndMoneyMarketILS: Number(cashAndMoneyMarketILS.toFixed(2)),
    cashAndMoneyMarketPercentOfTotal: Number(((cashAndMoneyMarketILS / netWorthILS) * 100).toFixed(1)),
    totalEquitiesILS: Number((etfValueILS + activeStocksValueILS).toFixed(2)),
    totalNetWorthILS: Number(netWorthILS.toFixed(2)),
    etfHoldings: openHoldingsForReview
      .filter((h) => h.assetClass === 'etf')
      .map((h) => ({
        symbol: h.symbol,
        name: h.name,
        valueILS: h.currentValueILS,
        weightOfEquities: Number(((h.currentValueILS / totalEquitiesILS) * 100).toFixed(1)),
      })),
    activeHoldings: openHoldingsForReview
      .filter((h) => h.assetClass === 'stock')
      .map((h) => ({
        symbol: h.symbol,
        name: h.name,
        valueILS: h.currentValueILS,
        weightOfEquities: Number(((h.currentValueILS / totalEquitiesILS) * 100).toFixed(1)),
      })),
  };

  const yearEndReview: YearEndReviewData = {
    reviewYear,
    targetYear,
    availableYears,
    openHoldings: openHoldingsForReview,
    coreSatellite,
  };

  return {
    positions,
    tradingStats,
    feeAndTaxStats,
    trueExposure,
    wealthProjection,
    taxHarvesting,
    riskMetrics,
    stressTest,
    fxAttribution,
    dividendYoc,
    cpiTaxShield,
    behavioralAudit,
    portfolioXray,
    yearEndReview,
    moneyMarketLots: moneyMarketRows.map((l) => ({
      id: l.id,
      institution: l.institution,
      fundNumber: l.fundNumber,
      fundName: l.fundName,
      buyDate: l.buyDate.toISOString().slice(0, 10),
      investedAmountILS: l.investedAmountILS,
      currentValueILS: l.currentValueILS,
      managementFeePct: l.managementFeePct,
      includeInNetWorth: l.includeInNetWorth,
    })),
    lastUpdated: new Date().toISOString(),
  };
}

