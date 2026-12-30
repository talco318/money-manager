'use client';

import React, { useState } from 'react';
import type { PortfolioXrayResult } from '@/lib/analytics/portfolioXray';
import { usePrivacy } from '@/contexts/PrivacyContext';
import {
  Layers,
  AlertTriangle,
  Percent,
  Sparkles,
  Building2,
  Coins,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
} from 'lucide-react';

interface PortfolioXrayProps {
  stats: PortfolioXrayResult;
  isLoading?: boolean;
}

export function PortfolioXray({ stats, isLoading }: PortfolioXrayProps) {
  const { isPrivate } = usePrivacy();
  const [expandedCompany, setExpandedCompany] = useState<string | null>(null);

  const fmtILS = (val: number) => {
    if (isPrivate) return '•••• ₪';
    return `₪${Math.round(val).toLocaleString()}`;
  };

  if (isLoading) {
    return (
      <div className="py-16 text-center text-gray-500 dark:text-gray-400">
        מנתח חפיפות נסתרות ודמי ניהול פנימיים...
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top 4 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-indigo-500/10 via-indigo-500/5 to-transparent border border-indigo-500/30">
          <div className="flex items-center justify-between text-indigo-500 mb-2">
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300">
              חפיפה בין קרנות ומניות
            </span>
            <Layers className="w-5 h-5 text-indigo-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-indigo-600 dark:text-indigo-400">
            {stats.overlapWarnings.length} מוקדים
          </p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
            הערכת חפיפה: ~{stats.duplicationScorePercent}% מהתיק
          </p>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-gray-800/80 border border-gray-100 dark:border-gray-700/60 shadow-xs">
          <div className="flex items-center justify-between text-amber-500 mb-2">
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300">
              דמי ניהול משוקללים (TER)
            </span>
            <Percent className="w-5 h-5 text-amber-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">
            {stats.feeXray.weightedAverageTerPercent.toFixed(2)}%
          </p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
            ממוצע שנתי פנימי בקרנות ובכספיות
          </p>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-gray-800/80 border border-gray-100 dark:border-gray-700/60 shadow-xs">
          <div className="flex items-center justify-between text-rose-500 mb-2">
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300">
              עלות דמי ניהול פנימיים בשנה
            </span>
            <Coins className="w-5 h-5 text-rose-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-rose-600 dark:text-rose-400">
            {fmtILS(stats.feeXray.totalAnnualInternalFeesILS)}
          </p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
            שחיקה מצטברת ל-10 שנים: {fmtILS(stats.feeXray.tenYearProjectedFeeDragILS)}
          </p>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-transparent border border-emerald-500/30">
          <div className="flex items-center justify-between text-emerald-500 mb-2">
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300">
              חיסכון שנתי פוטנציאלי בדמי ניהול
            </span>
            <Sparkles className="w-5 h-5 text-emerald-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">
            {fmtILS(stats.feeXray.potentialAnnualSavingsILS)}
          </p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
            מעבר לקרנות זולות על אותו מדד
          </p>
        </div>
      </div>

      {/* Overlap Warnings */}
      {stats.overlapWarnings.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-500" />
            <span>אזהרות חפיפה וכפילות נסתרת בתיק</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {stats.overlapWarnings.map((w) => (
              <div
                key={w.id}
                className={`p-4 rounded-2xl border space-y-2 ${
                  w.severity === 'high'
                    ? 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/50'
                    : w.severity === 'medium'
                    ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/50'
                    : 'bg-blue-50/50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-900/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-black text-gray-900 dark:text-white">
                    {w.title}
                  </h4>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white/80 dark:bg-gray-900/60 text-gray-700 dark:text-gray-300 shrink-0">
                    {fmtILS(w.overlapAmountILS)}
                  </span>
                </div>
                <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                  {w.description}
                </p>
                <div className="flex items-center gap-1.5 flex-wrap pt-1">
                  {w.overlappingSymbols.map((sym) => (
                    <span
                      key={sym}
                      className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300"
                    >
                      {sym}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Underlying Companies Look-Through X-Ray */}
      <div className="p-4 sm:p-6 rounded-2xl bg-white dark:bg-gray-800/80 border border-gray-100 dark:border-gray-700/60 shadow-xs space-y-4">
        <div>
          <h3 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
            <Building2 className="w-5 h-5 text-blue-500" />
            <span>רנטגן חשיפה אפקטיבית לחברות בודדות (ETF Look-Through)</span>
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            משקלל החזקה ישירה במניה + חשיפה עקיפה מתוך קרנות הסל (S&amp;P 500, ACWI, EM, QQQ, ת&quot;א 125 ובנקים). לחץ על שורה לפירוט המקורות.
          </p>
        </div>

        <div className="space-y-2.5">
          {stats.topUnderlyingCompanies.map((c, idx) => {
            const isOpen = expandedCompany === c.companyKey;
            return (
              <div
                key={c.companyKey}
                className="rounded-xl border border-gray-100 dark:border-gray-700/60 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedCompany(isOpen ? null : c.companyKey)}
                  className="w-full p-3.5 flex items-center justify-between gap-3 hover:bg-gray-50/70 dark:hover:bg-gray-800/60 transition-colors text-right cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-black text-xs flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-gray-900 dark:text-white truncate">
                          {c.companyName}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
                          {c.ticker}
                        </span>
                        {c.directValueILS > 0 && c.indirectEtfValueILS > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">
                            ישיר + קרנות סל
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                        {c.directValueILS > 0 && <span>ישיר: {fmtILS(c.directValueILS)} • </span>}
                        <span>דרך קרנות סל: {fmtILS(c.indirectEtfValueILS)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-left">
                      <p className="text-sm font-black text-gray-900 dark:text-white">
                        {c.effectivePortfolioPercent.toFixed(2)}%
                      </p>
                      <p className="text-[11px] text-blue-600 dark:text-blue-400 font-bold">
                        {fmtILS(c.totalEffectiveValueILS)}
                      </p>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-gray-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-gray-400" />
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="px-4 pb-3.5 pt-1 bg-gray-50/70 dark:bg-gray-900/40 border-t border-gray-100 dark:border-gray-800 space-y-1.5">
                    {c.sources.map((src) => (
                      <div
                        key={`${c.companyKey}-${src.holdingSymbol}`}
                        className="flex items-center justify-between gap-2 text-xs py-1"
                      >
                        <span className="text-gray-700 dark:text-gray-300 min-w-0 truncate">
                          <strong>{src.holdingSymbol}</strong> ({src.holdingName}) —{' '}
                          {src.isDirect ? 'החזקה ישירה (100%)' : `משקל בקרן ~${src.weightInHoldingPercent}%`}
                        </span>
                        <span className="font-bold text-gray-900 dark:text-white shrink-0">
                          {fmtILS(src.contributedValueILS)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Internal Fund Fees (TER) X-Ray Table */}
      <div className="p-4 sm:p-6 rounded-2xl bg-white dark:bg-gray-800/80 border border-gray-100 dark:border-gray-700/60 shadow-xs space-y-4">
        <div>
          <h3 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
            <Percent className="w-5 h-5 text-amber-500" />
            <span>רנטגן דמי ניהול פנימיים (TER) ושחיקה ל-10 שנים</span>
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            דמי ניהול שנתיים היורדים אוטומטית מתוך שווי הקרן מאחורי הקלעים (כולל קרנות כספיות חיצוניות שהזנת)
          </p>
        </div>

        <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
          <table className="w-full min-w-[740px] text-right text-xs">
            <thead>
              <tr className="border-b border-gray-100 dark:border-gray-700/60 text-gray-400 font-semibold">
                <th className="py-2.5 px-3">נייר / קרן</th>
                <th className="py-2.5 px-3">מוסד</th>
                <th className="py-2.5 px-3">שווי נוכחי</th>
                <th className="py-2.5 px-3">דמי ניהול (TER)</th>
                <th className="py-2.5 px-3">עלות שנתית</th>
                <th className="py-2.5 px-3">שחיקה ל-10 שנים</th>
                <th className="py-2.5 px-3">תובנת התייעלות</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 dark:divide-gray-800">
              {stats.feeXray.items.map((item) => (
                <tr key={`${item.institution}-${item.symbol}`} className="hover:bg-gray-50/50 dark:hover:bg-gray-800/40">
                  <td className="py-3 px-3">
                    <div className="font-bold text-gray-900 dark:text-white">{item.symbol}</div>
                    <div className="text-[10px] text-gray-400 truncate max-w-[160px]">{item.name}</div>
                  </td>
                  <td className="py-3 px-3 text-gray-600 dark:text-gray-300">{item.institution}</td>
                  <td className="py-3 px-3 font-semibold text-gray-900 dark:text-white">{fmtILS(item.valueILS)}</td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-md font-bold ${
                        item.annualTerPercent === 0
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400'
                          : item.annualTerPercent <= 0.10
                          ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400'
                      }`}
                    >
                      {item.annualTerPercent.toFixed(2)}%
                    </span>
                  </td>
                  <td className="py-3 px-3 font-bold text-rose-600 dark:text-rose-400">
                    {fmtILS(item.annualFeeILS)}
                  </td>
                  <td className="py-3 px-3 font-semibold text-gray-700 dark:text-gray-300">
                    {fmtILS(item.tenYearCompoundedDragILS)}
                  </td>
                  <td className="py-3 px-3 text-[11px] text-gray-600 dark:text-gray-300 max-w-[260px]">
                    {item.optimizationTip}
                    {item.cheaperAlternative && (
                      <div className="mt-1 inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        חלופה: {item.cheaperAlternative.name} ({item.cheaperAlternative.terPercent}%) — חיסכון {fmtILS(item.cheaperAlternative.annualSavingsILS)}/שנה
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-900/40 border border-gray-100 dark:border-gray-800 flex items-start gap-2 text-[11px] text-gray-500 dark:text-gray-400">
          <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
          <span>
            הערה: משקלי המניות בתוך תעודות הסל (S&amp;P 500, MSCI ACWI, QQQ, ת&quot;א 125) מבוססים על הרכבי המדדים הרשמיים העדכניים ומשתנים מעט מדי רבעון. חישוב השחיקה ל-10 שנים מניח תשואה ברוטו ממוצעת של 7.5% בשנה.
          </span>
        </div>
      </div>
    </div>
  );
}
