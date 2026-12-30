'use client';

import type { HoldingWithMarketData } from '@/types';
import { usePrivacy } from '@/contexts/PrivacyContext';

interface HoldingsTableProps {
  holdings: HoldingWithMarketData[];
  isLoading?: boolean;
  usdIlsRate?: number;
  cashBalances?: {
    ils: number;
    usd: number;
    totalILS: number;
  };
}

function formatCurrency(value: number, currency: string = 'USD'): string {
  const formatter = new Intl.NumberFormat(currency === 'ILS' ? 'he-IL' : 'en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return formatter.format(value);
}

function formatNumber(value: number, decimals: number = 2): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

function formatPercent(value: number): string {
  const sign = value >= 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

export function HoldingsTable({ holdings, isLoading, usdIlsRate = 3.7, cashBalances }: HoldingsTableProps) {
  const { maskAmount } = usePrivacy();

  const fmt = (val: number, cur: string = 'USD') => maskAmount(formatCurrency(val, cur));
  if (isLoading) {
    return (
      <div className="animate-pulse">
        <div className="h-10 bg-gray-200 dark:bg-gray-700 rounded mb-4" />
        {[1, 2, 3].map(i => (
          <div key={i} className="h-16 bg-gray-100 dark:bg-gray-800 rounded mb-2" />
        ))}
      </div>
    );
  }

  if (holdings.length === 0) {
    return (
      <div className="text-center py-12 text-gray-500 dark:text-gray-400">
        <p className="text-lg mb-2">אין אחזקות להצגה</p>
        <p className="text-sm">יש לייבא עסקאות כדי לראות את האחזקות שלך</p>
        <a 
          href="/import" 
          className="inline-block mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          ייבוא עסקאות
        </a>
      </div>
    );
  }

  const openValueILS = holdings.reduce((sum, h) => sum + (h.currentValueILS || 0), 0);
  const openCostILS = holdings.reduce((sum, h) => sum + (h.totalCostILS || 0), 0);
  const openPnLILS = openValueILS - openCostILS;
  const openPnLPct = openCostILS > 0 ? (openPnLILS / openCostILS) * 100 : 0;
  const isOpenPositive = openPnLILS >= 0;

  return (
    <>
      {/* Mobile Cards View */}
      <div className="md:hidden space-y-3">
        {holdings.map((holding, index) => {
          const isProfitable = (holding.pnl || 0) >= 0;
          const isDayPositive = (holding.dayChange || 0) >= 0;
          const currency = holding.currency || 'USD';

          return (
            <a
              key={holding.id || index}
              href={`/stock/${holding.symbol}`}
              className="block p-3.5 rounded-2xl bg-gray-50/80 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800 hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
            >
              {/* Top Row: Symbol + Status & Value + PnL */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-black bg-white dark:bg-gray-700 text-gray-900 dark:text-white border border-gray-200/70 dark:border-gray-600">
                      {holding.symbol}
                    </span>
                    {holding.hasLiveQuote ? (
                      <span className="text-[10px] text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/40 px-1.5 py-0.5 rounded-md border border-green-200/60 dark:border-green-800">
                        🟢 חי
                      </span>
                    ) : (
                      <span className="text-[10px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded-md border border-amber-200/60 dark:border-amber-800">
                        ⏱️ מעסקה
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 truncate mt-1">
                    {holding.name}
                  </p>
                </div>

                <div className="text-left shrink-0">
                  <p className="text-sm font-black text-gray-900 dark:text-white">
                    {maskAmount(`${formatNumber(holding.currentValueILS || 0, 0)} ₪`)}
                  </p>
                  <div
                    className={`inline-flex items-center gap-1 text-[11px] font-bold px-1.5 py-0.5 rounded-md mt-0.5 ${
                      isProfitable
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                        : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
                    }`}
                  >
                    <span dir="ltr">{formatPercent(holding.pnlPercent || 0)}</span>
                    <span dir="ltr">
                      ({isProfitable ? '+' : ''}
                      {fmt(holding.pnl || 0, currency)})
                    </span>
                  </div>
                </div>
              </div>

              {/* Bottom Compact Metrics */}
              <div className="grid grid-cols-3 gap-2 mt-3 pt-2.5 border-t border-gray-200/60 dark:border-gray-700/60 text-[11px]">
                <div>
                  <span className="text-gray-400 block">כמות</span>
                  <span className="font-bold text-gray-800 dark:text-gray-200">
                    {formatNumber(holding.quantity, holding.quantity % 1 === 0 ? 0 : 4)}
                  </span>
                </div>
                <div>
                  <span className="text-gray-400 block">מחיר נוכחי</span>
                  <span className="font-bold text-gray-800 dark:text-gray-200">
                    {fmt(holding.currentPrice || 0, currency)}
                  </span>
                  {holding.hasLiveQuote && (
                    <span
                      dir="ltr"
                      className={`block text-[10px] font-semibold ${
                        isDayPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatPercent(holding.dayChangePercent || 0)}
                    </span>
                  )}
                </div>
                <div className="text-left">
                  <span className="text-gray-400 block">עלות ממוצעת</span>
                  <span className="font-bold text-gray-800 dark:text-gray-200">
                    {fmt(holding.avgPrice, currency)}
                  </span>
                </div>
              </div>
            </a>
          );
        })}

        {/* Mobile USD Cash Card */}
        {cashBalances && cashBalances.usd > 0 && (
          <div className="p-3.5 rounded-2xl bg-blue-50/40 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/40 flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900 dark:text-white">
                <span>🇺🇸</span>
                <span>דולר ארה&quot;ב (מזומן)</span>
              </div>
              <span className="text-[11px] text-gray-500 dark:text-gray-400">
                {fmt(cashBalances.usd, 'USD')} • נייר 99028
              </span>
            </div>
            <span className="text-sm font-black text-blue-600 dark:text-blue-400 shrink-0">
              {maskAmount(`${formatNumber(cashBalances.usd * usdIlsRate, 0)} ₪`)}
            </span>
          </div>
        )}

        {/* Mobile ILS Cash Card */}
        {cashBalances && cashBalances.ils > 0 && (
          <div className="p-3.5 rounded-2xl bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/40 flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900 dark:text-white">
                <span>🇮🇱</span>
                <span>מזומן שקלי (עו&quot;ש)</span>
              </div>
              <span className="text-[11px] text-gray-500 dark:text-gray-400">יתרה שקלית נזילה</span>
            </div>
            <span className="text-sm font-black text-emerald-600 dark:text-emerald-400 shrink-0">
              {maskAmount(`${formatNumber(cashBalances.ils, 0)} ₪`)}
            </span>
          </div>
        )}

        {/* Mobile Total Footer Card */}
        {cashBalances && (
          <div className="p-4 rounded-2xl bg-gray-900 dark:bg-gray-800 text-white flex items-center justify-between gap-3">
            <div>
              <span className="text-[11px] text-gray-400 block">סה&quot;כ שווי התיק (כולל מזומן)</span>
              <span className="text-base font-black text-blue-400">
                {maskAmount(`${formatNumber(openValueILS + (cashBalances.totalILS || 0), 0)} ₪`)}
              </span>
            </div>
            <div
              className={`px-2.5 py-1 rounded-xl text-xs font-bold text-left ${
                isOpenPositive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
              }`}
            >
              <span className="block" dir="ltr">
                {isOpenPositive ? '+' : ''}
                {fmt(openPnLILS, 'ILS')}
              </span>
              <span className="text-[10px] opacity-80 block" dir="ltr">
                {formatPercent(openPnLPct)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Desktop / Tablet Full Table View */}
      <div className="hidden md:block overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-100 dark:border-gray-700/60 text-xs font-semibold text-gray-400 dark:text-gray-400">
            <th className="text-right py-3.5 px-4 font-semibold">נייר</th>
            <th className="text-left py-3.5 px-4 font-semibold">סימבול</th>
            <th className="text-left py-3.5 px-4 font-semibold">כמות</th>
            <th className="text-left py-3.5 px-4 font-semibold">מחיר נוכחי</th>
            <th className="text-left py-3.5 px-4 font-semibold">שינוי יומי</th>
            <th className="text-left py-3.5 px-4 font-semibold">עלות ממוצעת</th>
            <th className="text-left py-3.5 px-4 font-semibold">שווי נוכחי</th>
            <th className="text-left py-3.5 px-4 font-semibold">שווי ב-₪</th>
            <th className="text-left py-3.5 px-4 font-semibold">רווח/הפסד</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50 dark:divide-gray-800">
          {holdings.map((holding, index) => {
            const isProfitable = (holding.pnl || 0) >= 0;
            const isDayPositive = (holding.dayChange || 0) >= 0;
            const currency = holding.currency || 'USD';
            
            return (
              <tr 
                key={holding.id || index}
                className="hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition-colors"
              >
                <td className="py-4 px-4">
                  <a 
                    href={`/stock/${holding.symbol}`}
                    className="font-semibold text-gray-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer block"
                  >
                    {holding.name}
                  </a>
                </td>
                <td className="py-4 px-4">
                  <div className="flex flex-col items-start gap-1">
                    <a 
                      href={`/stock/${holding.symbol}`}
                      className="inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-semibold bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                    >
                      {holding.symbol}
                    </a>
                    {holding.hasLiveQuote ? (
                      <span 
                        className="inline-flex items-center gap-1 text-[11px] text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/40 px-1.5 py-0.5 rounded-md border border-green-200/60 dark:border-green-800"
                        title="ציטוט חי מעודכן מ-Yahoo Finance"
                      >
                        🟢 ציטוט חי
                      </span>
                    ) : (
                      <span 
                        className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded-md border border-amber-200/60 dark:border-amber-800"
                        title="אין ציטוט חי מבורסת תל אביב - המחיר מעודכן לפי העסקה האחרונה בדוח"
                      >
                        ⏱️ מחיר מעסקה
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-4 px-4 text-gray-700 dark:text-gray-300 font-medium">
                  {formatNumber(holding.quantity, holding.quantity % 1 === 0 ? 0 : 4)}
                </td>
                <td className="py-4 px-4 font-semibold text-gray-900 dark:text-white">
                  {fmt(holding.currentPrice || 0, currency)}
                </td>
                <td className="py-4 px-4">
                  {holding.hasLiveQuote ? (
                    <div className={`flex flex-col ${isDayPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      <span className="font-semibold">
                        {isDayPositive ? '+' : ''}{fmt(holding.dayChange || 0, currency)}
                      </span>
                      <span className="text-xs font-medium">
                        {formatPercent(holding.dayChangePercent || 0)}
                      </span>
                    </div>
                  ) : (
                    <span className="text-gray-400 dark:text-gray-500 text-xs">
                      —
                    </span>
                  )}
                </td>
                <td className="py-4 px-4 text-gray-600 dark:text-gray-300">
                  {fmt(holding.avgPrice, currency)}
                </td>
                <td className="py-4 px-4 font-semibold text-gray-900 dark:text-white">
                  {fmt(holding.currentValue || 0, currency)}
                </td>
                <td className="py-4 px-4 font-bold text-gray-900 dark:text-white">
                  {maskAmount(`${formatNumber(holding.currentValueILS || 0, 0)} ₪`)}
                </td>
                <td className="py-4 px-4">
                  <div className={`inline-flex flex-col px-2.5 py-1 rounded-lg text-xs font-semibold ${
                    isProfitable 
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-800/40' 
                      : 'bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-400 border border-rose-100 dark:border-rose-800/40'
                  }`}>
                    <span className="font-bold">
                      {isProfitable ? '+' : ''}{fmt(holding.pnl || 0, currency)}
                    </span>
                    <span className="text-[10px] opacity-80">
                      {formatPercent(holding.pnlPercent || 0)}
                    </span>
                  </div>
                </td>
              </tr>
            );
          })}

          {/* USD Cash Position (matching Meitav Trade's נייר 99028 דולר ארה"ב) */}
          {cashBalances && cashBalances.usd > 0 && (
            <tr className="border-b border-gray-100 dark:border-gray-800 bg-blue-50/20 dark:bg-blue-900/10">
              <td className="py-4 px-4 font-medium text-gray-900 dark:text-white">
                <div className="flex items-center gap-2">
                  <span>🇺🇸</span>
                  <span>דולר ארה"ב (מזומן)</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 font-medium">
                    מזומן מט"ח
                  </span>
                </div>
              </td>
              <td className="py-4 px-4">
                <span className="font-mono text-gray-600 dark:text-gray-400">99028</span>
              </td>
              <td className="py-4 px-4 text-gray-700 dark:text-gray-300">
                {formatNumber(cashBalances.usd, 2)}
              </td>
              <td className="py-4 px-4 text-gray-700 dark:text-gray-300">
                {formatCurrency(1, 'USD')}
              </td>
              <td className="py-4 px-4 text-gray-400 dark:text-gray-500 text-xs">
                —
              </td>
              <td className="py-4 px-4 text-gray-700 dark:text-gray-300">
                {formatCurrency(1, 'USD')}
              </td>
              <td className="py-4 px-4 font-medium text-gray-900 dark:text-white">
                {fmt(cashBalances.usd, 'USD')}
              </td>
              <td className="py-4 px-4 font-semibold text-blue-600 dark:text-blue-400">
                {maskAmount(`${formatNumber(cashBalances.usd * usdIlsRate, 0)} ₪`)}
              </td>
              <td className="py-4 px-4 text-gray-400 dark:text-gray-500 text-xs">
                —
              </td>
            </tr>
          )}

          {/* ILS Cash Position (matching Meitav Trade's יתרה שקלית) */}
          {cashBalances && cashBalances.ils > 0 && (
            <tr className="border-b border-gray-100 dark:border-gray-800 bg-green-50/20 dark:bg-green-900/10">
              <td className="py-4 px-4 font-medium text-gray-900 dark:text-white">
                <div className="flex items-center gap-2">
                  <span>🇮🇱</span>
                  <span>מזומן שקלי (עו"ש)</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300 font-medium">
                    יתרה שקלית
                  </span>
                </div>
              </td>
              <td className="py-4 px-4">
                <span className="font-mono text-gray-600 dark:text-gray-400">ILS</span>
              </td>
              <td className="py-4 px-4 text-gray-700 dark:text-gray-300">
                {formatNumber(cashBalances.ils, 2)}
              </td>
              <td className="py-4 px-4 text-gray-700 dark:text-gray-300">
                {fmt(1, 'ILS')}
              </td>
              <td className="py-4 px-4 text-gray-400 dark:text-gray-500 text-xs">
                —
              </td>
              <td className="py-4 px-4 text-gray-700 dark:text-gray-300">
                {fmt(1, 'ILS')}
              </td>
              <td className="py-4 px-4 font-medium text-gray-900 dark:text-white">
                {fmt(cashBalances.ils, 'ILS')}
              </td>
              <td className="py-4 px-4 font-semibold text-green-600 dark:text-green-400">
                {maskAmount(`${formatNumber(cashBalances.ils, 0)} ₪`)}
              </td>
              <td className="py-4 px-4 text-gray-400 dark:text-gray-500 text-xs">
                —
              </td>
            </tr>
          )}
        </tbody>

        {cashBalances && (() => {
          const openValueILS = holdings.reduce((sum, h) => sum + (h.currentValueILS || 0), 0);
          const openCostILS = holdings.reduce((sum, h) => sum + (h.totalCostILS || 0), 0);
          const openPnLILS = openValueILS - openCostILS;
          const openPnLPct = openCostILS > 0 ? (openPnLILS / openCostILS) * 100 : 0;
          const isOpenPositive = openPnLILS >= 0;
          return (
            <tfoot>
              <tr className="border-t-2 border-gray-200 dark:border-gray-700 font-bold bg-gray-50 dark:bg-gray-800/50">
                <td colSpan={7} className="py-3 px-4 text-right text-gray-900 dark:text-white">
                  סה&quot;כ שווי התיק (כולל יתרות מזומן שקליות ודולריות):
                </td>
                <td className="py-3 px-4 text-blue-600 dark:text-blue-400 text-base font-extrabold">
                  {maskAmount(`${formatNumber(openValueILS + (cashBalances.totalILS || 0), 0)} ₪`)}
                </td>
                <td className="py-3 px-4">
                  <div className={`inline-flex flex-col px-2.5 py-1 rounded-lg text-xs font-bold ${
                    isOpenPositive
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400'
                      : 'bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-400'
                  }`}>
                    <span>{isOpenPositive ? '+' : ''}{fmt(openPnLILS, 'ILS')}</span>
                    <span className="text-[10px] opacity-80">{formatPercent(openPnLPct)}</span>
                  </div>
                </td>
              </tr>
            </tfoot>
          );
        })()}
      </table>
      </div>
    </>
  );
}
