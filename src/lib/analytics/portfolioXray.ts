export interface UnderlyingCompanyExposure {
  companyKey: string;
  companyName: string;
  ticker: string;
  directValueILS: number;
  indirectEtfValueILS: number;
  totalEffectiveValueILS: number;
  effectivePortfolioPercent: number;
  sources: Array<{
    holdingSymbol: string;
    holdingName: string;
    weightInHoldingPercent: number;
    contributedValueILS: number;
    isDirect: boolean;
  }>;
}

export interface OverlapWarning {
  id: string;
  severity: 'high' | 'medium' | 'low';
  title: string;
  description: string;
  overlappingSymbols: string[];
  overlapAmountILS: number;
}

export interface FundFeeItem {
  symbol: string;
  name: string;
  institution: string;
  assetType: 'etf_foreign' | 'etf_israel' | 'money_market' | 'stock';
  valueILS: number;
  annualTerPercent: number;
  annualFeeILS: number;
  tenYearCompoundedDragILS: number;
  optimizationTip: string | null;
  cheaperAlternative: {
    symbol: string;
    name: string;
    terPercent: number;
    annualSavingsILS: number;
  } | null;
}

export interface PortfolioXrayResult {
  totalAnalyzedValueILS: number;
  topUnderlyingCompanies: UnderlyingCompanyExposure[];
  overlapWarnings: OverlapWarning[];
  duplicationScorePercent: number;
  feeXray: {
    weightedAverageTerPercent: number;
    totalAnnualInternalFeesILS: number;
    tenYearProjectedFeeDragILS: number;
    potentialAnnualSavingsILS: number;
    items: FundFeeItem[];
  };
}

interface ConstituentDef {
  key: string;
  name: string;
  ticker: string;
  weight: number; // 0..1
}

const ETF_CONSTITUENTS: Record<string, ConstituentDef[]> = {
  // S&P 500 ETFs
  '1159250': [
    { key: 'AAPL', name: 'Apple Inc.', ticker: 'AAPL', weight: 0.071 },
    { key: 'NVDA', name: 'NVIDIA Corp.', ticker: 'NVDA', weight: 0.068 },
    { key: 'MSFT', name: 'Microsoft Corp.', ticker: 'MSFT', weight: 0.063 },
    { key: 'GOOGL', name: 'Alphabet (Google)', ticker: 'GOOGL/GOOG', weight: 0.041 },
    { key: 'AMZN', name: 'Amazon.com Inc.', ticker: 'AMZN', weight: 0.038 },
    { key: 'META', name: 'Meta Platforms', ticker: 'META', weight: 0.026 },
    { key: 'AVGO', name: 'Broadcom Inc.', ticker: 'AVGO', weight: 0.019 },
    { key: 'TSLA', name: 'Tesla Inc.', ticker: 'TSLA', weight: 0.018 },
    { key: 'BRK', name: 'Berkshire Hathaway', ticker: 'BRK.B', weight: 0.017 },
    { key: 'JPM', name: 'JPMorgan Chase', ticker: 'JPM', weight: 0.014 },
  ],
  // MSCI ACWI
  '1159235': [
    { key: 'AAPL', name: 'Apple Inc.', ticker: 'AAPL', weight: 0.046 },
    { key: 'NVDA', name: 'NVIDIA Corp.', ticker: 'NVDA', weight: 0.044 },
    { key: 'MSFT', name: 'Microsoft Corp.', ticker: 'MSFT', weight: 0.041 },
    { key: 'GOOGL', name: 'Alphabet (Google)', ticker: 'GOOGL/GOOG', weight: 0.027 },
    { key: 'AMZN', name: 'Amazon.com Inc.', ticker: 'AMZN', weight: 0.025 },
    { key: 'META', name: 'Meta Platforms', ticker: 'META', weight: 0.017 },
    { key: 'AVGO', name: 'Broadcom Inc.', ticker: 'AVGO', weight: 0.012 },
    { key: 'TSLA', name: 'Tesla Inc.', ticker: 'TSLA', weight: 0.011 },
    { key: 'TSM', name: 'TSMC (Taiwan Semi)', ticker: 'TSM', weight: 0.010 },
    { key: 'JPM', name: 'JPMorgan Chase', ticker: 'JPM', weight: 0.009 },
  ],
  // MSCI EM IMI
  '1159169': [
    { key: 'TSM', name: 'TSMC (Taiwan Semi)', ticker: 'TSM', weight: 0.092 },
    { key: 'TCEHY', name: 'Tencent Holdings', ticker: '0700.HK', weight: 0.041 },
    { key: 'SSNLF', name: 'Samsung Electronics', ticker: '005930.KS', weight: 0.032 },
    { key: 'BABA', name: 'Alibaba Group', ticker: 'BABA', weight: 0.023 },
  ],
  // Nasdaq 100
  'QQQ': [
    { key: 'AAPL', name: 'Apple Inc.', ticker: 'AAPL', weight: 0.088 },
    { key: 'NVDA', name: 'NVIDIA Corp.', ticker: 'NVDA', weight: 0.083 },
    { key: 'MSFT', name: 'Microsoft Corp.', ticker: 'MSFT', weight: 0.079 },
    { key: 'GOOGL', name: 'Alphabet (Google)', ticker: 'GOOGL/GOOG', weight: 0.053 },
    { key: 'AMZN', name: 'Amazon.com Inc.', ticker: 'AMZN', weight: 0.052 },
    { key: 'META', name: 'Meta Platforms', ticker: 'META', weight: 0.048 },
    { key: 'AVGO', name: 'Broadcom Inc.', ticker: 'AVGO', weight: 0.044 },
    { key: 'TSLA', name: 'Tesla Inc.', ticker: 'TSLA', weight: 0.034 },
    { key: 'COST', name: 'Costco Wholesale', ticker: 'COST', weight: 0.026 },
    { key: 'NFLX', name: 'Netflix Inc.', ticker: 'NFLX', weight: 0.020 },
  ],
  // TA-125
  '1238203': [
    { key: 'LUMI', name: 'בנק לאומי', ticker: 'LUMI.TA', weight: 0.068 },
    { key: 'TEVA', name: 'טבע תעשיות', ticker: 'TEVA.TA', weight: 0.065 },
    { key: 'POLI', name: 'בנק הפועלים', ticker: 'POLI.TA', weight: 0.062 },
    { key: 'ESLT', name: 'אלביט מערכות', ticker: 'ESLT.TA', weight: 0.045 },
    { key: 'NICE', name: 'נייס מערכות', ticker: 'NICE.TA', weight: 0.042 },
    { key: 'MZTF', name: 'מזרחי טפחות', ticker: 'MZTF.TA', weight: 0.034 },
    { key: 'DSCT', name: 'בנק דיסקונט', ticker: 'DSCT.TA', weight: 0.033 },
  ],
  // TA-Banks5
  '1148949': [
    { key: 'LUMI', name: 'בנק לאומי', ticker: 'LUMI.TA', weight: 0.305 },
    { key: 'POLI', name: 'בנק הפועלים', ticker: 'POLI.TA', weight: 0.275 },
    { key: 'DSCT', name: 'בנק דיסקונט', ticker: 'DSCT.TA', weight: 0.175 },
    { key: 'MZTF', name: 'מזרחי טפחות', ticker: 'MZTF.TA', weight: 0.155 },
    { key: 'FIBI', name: 'הבינלאומי הראשון', ticker: 'FIBI.TA', weight: 0.090 },
  ],
};
// Alias Invesco S&P 500 to same S&P 500 constituents
ETF_CONSTITUENTS['1183441'] = ETF_CONSTITUENTS['1159250'];
ETF_CONSTITUENTS['SPY'] = ETF_CONSTITUENTS['1159250'];
ETF_CONSTITUENTS['VOO'] = ETF_CONSTITUENTS['1159250'];

const CANONICAL_COMPANY_KEY: Record<string, { key: string; name: string; ticker: string }> = {
  GOOG: { key: 'GOOGL', name: 'Alphabet (Google)', ticker: 'GOOGL/GOOG' },
  GOOGL: { key: 'GOOGL', name: 'Alphabet (Google)', ticker: 'GOOGL/GOOG' },
  BRKB: { key: 'BRK', name: 'Berkshire Hathaway', ticker: 'BRK.B' },
  'BRK.B': { key: 'BRK', name: 'Berkshire Hathaway', ticker: 'BRK.B' },
};

const KNOWN_FUND_FEES: Record<
  string,
  {
    terPercent: number;
    assetType: FundFeeItem['assetType'];
    tip: string | null;
    alt?: { symbol: string; name: string; terPercent: number };
  }
> = {
  '1159250': {
    terPercent: 0.07,
    assetType: 'etf_foreign',
    tip: 'קרן אירית פיזית מעולה של BlackRock (0.07%). לקנייה חדשה ניתן לשקול גם Invesco (1183441) ב-0.05% שמבוססת Swap וחוסכת מס דיבידנד פנימי בארה"ב.',
    alt: { symbol: '1183441', name: 'אינבסקו S&P 500 (Swap)', terPercent: 0.05 },
  },
  '1183441': {
    terPercent: 0.05,
    assetType: 'etf_foreign',
    tip: 'אחת הקרנות היעילות בישראל למדד S&P 500 (0.05% בלבד + מנגנון Swap שפוטור ממס ניכוי דיבידנד של 15% בארה"ב).',
  },
  '1159235': {
    terPercent: 0.20,
    assetType: 'etf_foreign',
    tip: 'דמי ניהול 0.20% על מדד עולמי (MSCI ACWI). שים לב שכ-65% מהקרן חופף למדד S&P 500 שכבר מוחזק אצלך ב-0.05%-0.07%.',
  },
  '1159169': {
    terPercent: 0.18,
    assetType: 'etf_foreign',
    tip: 'דמי ניהול תחרותיים מאוד (0.18%) לחשיפה לשווקים מתעוררים (כולל מניות קטנות IMI).',
  },
  '1238203': {
    terPercent: 0.10,
    assetType: 'etf_israel',
    tip: 'קרן סל ישראלית יעילה למעקב אחרי מדד ת"א 125.',
  },
  '1148949': {
    terPercent: 0.25,
    assetType: 'etf_israel',
    tip: 'דמי ניהול של 0.25% על 5 מניות בנקים בלבד. להחזקה גדולה לאורך שנים, החזקה ישירה של 2-3 בנקים מובילים חוסכת את דמי הניהול השנתיים.',
  },
  QQQ: {
    terPercent: 0.18,
    assetType: 'etf_foreign',
    tip: 'למשקיעי טווח ארוך שאינם סוחרי אופציות, הקרן התאומה QQQM של אותה חברה (Invesco) עוקבת אחרי אותו מדד בדיוק ב-0.15% במקום 0.18% (כדאי רק בקניות חדשות — לא להחליף פוזיציה קטנה בגלל עמלות מכירה/קנייה).',
    alt: { symbol: 'QQQM', name: 'Invesco NASDAQ 100 ETF', terPercent: 0.15 },
  },
};

export function computePortfolioXray(
  holdingsWithVal: Array<{
    symbol: string;
    name: string;
    valueILS: number;
    currency: string;
  }>,
  cashTotalILS: number,
  externalMoneyMarketLots: Array<{
    fundNumber: string;
    fundName: string;
    institution: string;
    currentValueILS: number;
    managementFeePct: number;
    includeInNetWorth: boolean;
  }>
): PortfolioXrayResult {
  const includedExternalILS = externalMoneyMarketLots
    .filter((l) => l.includeInNetWorth)
    .reduce((s, l) => s + l.currentValueILS, 0);

  const totalAnalyzedValueILS = Math.max(
    1,
    holdingsWithVal.reduce((s, h) => s + h.valueILS, 0) + cashTotalILS + includedExternalILS
  );

  // 1. Underlying Company Look-Through Aggregation
  const companyMap = new Map<string, UnderlyingCompanyExposure>();

  const addCompanyContribution = (
    companyKey: string,
    companyName: string,
    ticker: string,
    holdingSymbol: string,
    holdingName: string,
    weightInHolding: number,
    contributedValueILS: number,
    isDirect: boolean
  ) => {
    if (contributedValueILS <= 1) return;
    let entry = companyMap.get(companyKey);
    if (!entry) {
      entry = {
        companyKey,
        companyName,
        ticker,
        directValueILS: 0,
        indirectEtfValueILS: 0,
        totalEffectiveValueILS: 0,
        effectivePortfolioPercent: 0,
        sources: [],
      };
      companyMap.set(companyKey, entry);
    }
    if (isDirect) {
      entry.directValueILS += contributedValueILS;
    } else {
      entry.indirectEtfValueILS += contributedValueILS;
    }
    entry.totalEffectiveValueILS += contributedValueILS;
    entry.sources.push({
      holdingSymbol,
      holdingName,
      weightInHoldingPercent: Number((weightInHolding * 100).toFixed(2)),
      contributedValueILS: Number(contributedValueILS.toFixed(2)),
      isDirect,
    });
  };

  for (const h of holdingsWithVal) {
    const constituents = ETF_CONSTITUENTS[h.symbol];
    if (constituents) {
      for (const c of constituents) {
        addCompanyContribution(
          c.key,
          c.name,
          c.ticker,
          h.symbol,
          h.name,
          c.weight,
          h.valueILS * c.weight,
          false
        );
      }
    } else if (!/^\d{6,8}$/.test(h.symbol)) {
      // Direct single stock
      const mapped = CANONICAL_COMPANY_KEY[h.symbol] || {
        key: h.symbol,
        name: h.name,
        ticker: h.symbol,
      };
      addCompanyContribution(
        mapped.key,
        mapped.name,
        mapped.ticker,
        h.symbol,
        h.name,
        1.0,
        h.valueILS,
        true
      );
    }
  }

  const topUnderlyingCompanies = Array.from(companyMap.values())
    .map((c) => ({
      ...c,
      directValueILS: Number(c.directValueILS.toFixed(2)),
      indirectEtfValueILS: Number(c.indirectEtfValueILS.toFixed(2)),
      totalEffectiveValueILS: Number(c.totalEffectiveValueILS.toFixed(2)),
      effectivePortfolioPercent: Number(
        ((c.totalEffectiveValueILS / totalAnalyzedValueILS) * 100).toFixed(2)
      ),
      sources: c.sources.sort((a, b) => b.contributedValueILS - a.contributedValueILS),
    }))
    .sort((a, b) => b.totalEffectiveValueILS - a.totalEffectiveValueILS)
    .slice(0, 10);

  // 2. Overlap Warnings Detection
  const overlapWarnings: OverlapWarning[] = [];
  const valBySym = new Map(holdingsWithVal.map((h) => [h.symbol, h.valueILS]));

  // Warning A: Dual S&P 500 funds
  const spx1 = valBySym.get('1159250') || 0;
  const spx2 = valBySym.get('1183441') || 0;
  if (spx1 > 0 && spx2 > 0) {
    overlapWarnings.push({
      id: 'dual-sp500',
      severity: 'medium',
      title: 'כפילות מלאה (100%) על מדד S&P 500',
      description:
        'אתה מחזיק במקביל שתי קרנות שונות שעוקבות ב-100% אחר אותו מדד (iShares 1159250 + Invesco 1183441). זה תקין לחלוטין לצורכי הפרדת שכבות מס (FIFO), אך אין כאן פיזור סיכונים נוסף.',
      overlappingSymbols: ['1159250', '1183441'],
      overlapAmountILS: Number(Math.min(spx1, spx2).toFixed(0)),
    });
  }

  // Warning B: S&P 500 + MSCI ACWI (~65% US overlap)
  const acwiVal = valBySym.get('1159235') || 0;
  if ((spx1 + spx2 > 0) && acwiVal > 0) {
    const usInAcwi = acwiVal * 0.65;
    overlapWarnings.push({
      id: 'sp500-acwi-overlap',
      severity: 'high',
      title: 'חפיפה של 65% בין MSCI ACWI לבין קרנות ה-S&P 500',
      description: `כ-65% מקרן MSCI ACWI (כ-₪${Math.round(usInAcwi).toLocaleString()}) מושקע במניות ארה"ב שכבר מוחזקות אצלך בקרנות ה-S&P 500 בדמי ניהול זולים פי 3 (0.05%-0.07% לעומת 0.20%).`,
      overlappingSymbols: ['1159235', ...(spx1 > 0 ? ['1159250'] : []), ...(spx2 > 0 ? ['1183441'] : [])],
      overlapAmountILS: Number(usInAcwi.toFixed(0)),
    });
  }

  // Warning C: Direct Alphabet (GOOG + GOOGL) + ETF Alphabet
  const googEntry = topUnderlyingCompanies.find((c) => c.companyKey === 'GOOGL');
  if (googEntry && googEntry.directValueILS > 0 && googEntry.indirectEtfValueILS > 0) {
    overlapWarnings.push({
      id: 'alphabet-concentration',
      severity: googEntry.effectivePortfolioPercent >= 8 ? 'high' : 'medium',
      title: `ריכוזיות נסתרת ב-Alphabet (Google): ${googEntry.effectivePortfolioPercent}% מסך ההון`,
      description: `מעבר להחזקה הישירה ב-GOOG ו-GOOGL (₪${Math.round(googEntry.directValueILS).toLocaleString()}), קרנות הסל שלך מחזיקות עבורך עוד ₪${Math.round(googEntry.indirectEtfValueILS).toLocaleString()} במניית גוגל — סה"כ ₪${Math.round(googEntry.totalEffectiveValueILS).toLocaleString()}.`,
      overlappingSymbols: googEntry.sources.map((s) => s.holdingSymbol),
      overlapAmountILS: Number(googEntry.totalEffectiveValueILS.toFixed(0)),
    });
  }

  // Warning D: TA-125 + TA-Banks5 overlap (~19.7% of TA-125 is the big 5 banks)
  const ta125Val = valBySym.get('1238203') || 0;
  const banksVal = valBySym.get('1148949') || 0;
  if (ta125Val > 0 && banksVal > 0) {
    const banksInsideTa125 = ta125Val * 0.197;
    overlapWarnings.push({
      id: 'israel-banks-overlap',
      severity: 'low',
      title: 'חפיפה בסקטור הבנקים בישראל (ת"א 125 + אינדקס בנקים)',
      description: `כ-20% ממדד ת"א 125 מורכב מ-5 הבנקים הגדולים, ולכן הבנקים מהווים בפועל ₪${Math.round(banksVal + banksInsideTa125).toLocaleString()} מתוך החשיפה הישראלית שלך.`,
      overlappingSymbols: ['1148949', '1238203'],
      overlapAmountILS: Number(banksInsideTa125.toFixed(0)),
    });
  }

  const totalOverlapILS = overlapWarnings.reduce((s, w) => s + w.overlapAmountILS, 0);
  const duplicationScorePercent = Number(
    Math.min(100, (totalOverlapILS / totalAnalyzedValueILS) * 100).toFixed(1)
  );

  // 3. Internal Fund Fees (TER) X-Ray
  const feeItems: FundFeeItem[] = [];
  const assumedGrowth = 0.075; // 7.5% annual compounding for 10Y fee drag calculation

  const calcTenYearDrag = (val: number, terPct: number) => {
    const rGross = assumedGrowth;
    const rNet = assumedGrowth - terPct / 100;
    const futureGross = val * Math.pow(1 + rGross, 10);
    const futureNet = val * Math.pow(1 + rNet, 10);
    return Math.max(0, futureGross - futureNet);
  };

  for (const h of holdingsWithVal) {
    const known = KNOWN_FUND_FEES[h.symbol];
    const isIsraeliFund = /^\d{6,8}$/.test(h.symbol);
    const terPercent = known ? known.terPercent : isIsraeliFund ? 0.18 : 0.0;
    const assetType: FundFeeItem['assetType'] = known
      ? known.assetType
      : isIsraeliFund
      ? 'etf_israel'
      : 'stock';
    const annualFeeILS = h.valueILS * (terPercent / 100);
    const tenYearDrag = calcTenYearDrag(h.valueILS, terPercent);

    let cheaperAlternative: FundFeeItem['cheaperAlternative'] = null;
    if (known?.alt && known.alt.terPercent < terPercent) {
      const annualSavingsILS = h.valueILS * ((terPercent - known.alt.terPercent) / 100);
      cheaperAlternative = {
        symbol: known.alt.symbol,
        name: known.alt.name,
        terPercent: known.alt.terPercent,
        annualSavingsILS: Number(annualSavingsILS.toFixed(2)),
      };
    }

    feeItems.push({
      symbol: h.symbol,
      name: h.name,
      institution: 'מיטב טרייד',
      assetType,
      valueILS: Number(h.valueILS.toFixed(2)),
      annualTerPercent: terPercent,
      annualFeeILS: Number(annualFeeILS.toFixed(2)),
      tenYearCompoundedDragILS: Number(tenYearDrag.toFixed(0)),
      optimizationTip:
        known?.tip ||
        (terPercent === 0 ? 'מניה ישירה — 0% דמי ניהול קרן שנתיים!' : null),
      cheaperAlternative,
    });
  }

  // Include external Money Market Funds in TER X-Ray as well!
  for (const mm of externalMoneyMarketLots) {
    const annualFeeILS = mm.currentValueILS * (mm.managementFeePct / 100);
    const tenYearDrag = calcTenYearDrag(mm.currentValueILS, mm.managementFeePct);
    const hasCheaperMm = mm.managementFeePct > 0.12;
    feeItems.push({
      symbol: mm.fundNumber,
      name: mm.fundName,
      institution: mm.institution,
      assetType: 'money_market',
      valueILS: Number(mm.currentValueILS.toFixed(2)),
      annualTerPercent: mm.managementFeePct,
      annualFeeILS: Number(annualFeeILS.toFixed(2)),
      tenYearCompoundedDragILS: Number(tenYearDrag.toFixed(0)),
      optimizationTip: hasCheaperMm
        ? `דמי הניהול בקרן כספית זו (${mm.managementFeePct}%) גבוהים מהקרנות הכספיות המוזלות בשוק (~0.09%-0.12%).`
        : 'דמי ניהול תחרותיים מאוד לקרן כספית שקלית.',
      cheaperAlternative: hasCheaperMm
        ? {
            symbol: 'כספית מוזלת',
            name: 'קרן כספית שקלית בדמי ניהול ~0.10%',
            terPercent: 0.10,
            annualSavingsILS: Number(
              (mm.currentValueILS * ((mm.managementFeePct - 0.10) / 100)).toFixed(2)
            ),
          }
        : null,
    });
  }

  feeItems.sort((a, b) => b.annualFeeILS - a.annualFeeILS);

  const totalAnnualInternalFeesILS = feeItems.reduce((s, f) => s + f.annualFeeILS, 0);
  const tenYearProjectedFeeDragILS = feeItems.reduce((s, f) => s + f.tenYearCompoundedDragILS, 0);
  const potentialAnnualSavingsILS = feeItems.reduce(
    (s, f) => s + (f.cheaperAlternative?.annualSavingsILS || 0),
    0
  );
  const totalFeeAssetsVal = Math.max(
    1,
    feeItems.reduce((s, f) => s + f.valueILS, 0)
  );
  const weightedAverageTerPercent = Number(
    ((totalAnnualInternalFeesILS / totalFeeAssetsVal) * 100).toFixed(3)
  );

  return {
    totalAnalyzedValueILS: Number(totalAnalyzedValueILS.toFixed(2)),
    topUnderlyingCompanies,
    overlapWarnings,
    duplicationScorePercent,
    feeXray: {
      weightedAverageTerPercent,
      totalAnnualInternalFeesILS: Number(totalAnnualInternalFeesILS.toFixed(2)),
      tenYearProjectedFeeDragILS: Number(tenYearProjectedFeeDragILS.toFixed(0)),
      potentialAnnualSavingsILS: Number(potentialAnnualSavingsILS.toFixed(2)),
      items: feeItems,
    },
  };
}

