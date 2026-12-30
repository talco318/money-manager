'use client';

import React, { useState } from 'react';
import { TaxHarvestingStats } from '@/lib/analytics/intelligence';
import { usePrivacy } from '@/contexts/PrivacyContext';
import {
  Scale,
  Calendar,
  AlertTriangle,
  ArrowRightLeft,
  Sparkles,
  Info,
  CheckCircle2,
  TrendingDown,
  TrendingUp,
  RefreshCw,
} from 'lucide-react';

interface TaxLossHarvestingProps {
  stats: TaxHarvestingStats;
}

export function TaxLossHarvesting({ stats }: TaxLossHarvestingProps) {
  const { isPrivate } = usePrivacy();
  const [filingAnnualReturn, setFilingAnnualReturn] = useState(false);

  const formatILS = (val: number) => {
    if (isPrivate) return '•••• ₪';
    const rounded = Math.round(val);
    return rounded < 0 ? `-₪${Math.abs(rounded).toLocaleString()}` : `₪${rounded.toLocaleString()}`;
  };

  const hasCandidates = stats.candidates.length > 0;
  const worthwhileGross = stats.worthwhileGrossTaxShieldILS ?? stats.totalPotentialTaxSavingsILS;
  const worthwhileCosts = stats.worthwhileTotalCostsILS ?? 0;
  const taxPaidCap = stats.hasTaxLedgerData
    ? stats.currentYearTaxPaidILS
    : stats.currentYearNetTaxableILS * 0.25;

  const displayedNetBenefit = filingAnnualReturn
    ? stats.totalNetBenefitAfterCostsILS
    : (stats.netCashBenefitTodayILS ?? stats.totalNetBenefitAfterCostsILS);

  const isCappedBelowFees =
    !filingAnnualReturn && stats.worthwhileCandidatesCount > 0 && taxPaidCap < worthwhileCosts;

  const effectiveScore = filingAnnualReturn
    ? stats.totalNetBenefitAfterCostsILS >= 100
      ? 'high'
      : 'medium'
    : stats.harvestOpportunityScore;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Annual Tax Return Toggle Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 sm:px-5 rounded-2xl bg-white dark:bg-gray-800/80 border border-gray-200/80 dark:border-gray-700/60 shadow-xs">
        <div className="text-xs text-gray-600 dark:text-gray-300">
          <span className="font-bold text-gray-900 dark:text-white">מצב חישוב קיזוז:</span>{' '}
          {filingAnnualReturn
            ? 'מגיש דוח שנתי למס הכנסה — מגן מס לא מנוצל נשמר לשנים הבאות'
            : 'ללא הגשת דוח שנתי — החזר מוגבל למס ששולם בפועל השנה בלבד (יתרה לא מנוצלת מתאפסת ב-31.12 במיטב)'}
        </div>
        <label className="inline-flex items-center gap-2.5 cursor-pointer shrink-0 select-none min-h-[44px] py-1">
          <input
            type="checkbox"
            checked={filingAnnualReturn}
            onChange={(e) => setFilingAnnualReturn(e.target.checked)}
            className="w-5 h-5 accent-indigo-600 rounded"
          />
          <span className="text-xs font-bold text-gray-900 dark:text-white">
            אני מגיש דוח שנתי (1301)
          </span>
        </label>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Potential Net Tax Savings After Fees (Capped vs Carryforward) */}
        <div
          className={`p-4 sm:p-5 rounded-2xl border ${
            displayedNetBenefit > 0
              ? 'bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-transparent border-emerald-500/30'
              : 'bg-gradient-to-br from-rose-500/10 via-rose-500/5 to-transparent border-rose-500/30'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
              {filingAnnualReturn
                ? 'תועלת מס נטו (כולל העברה לשנה הבאה)'
                : 'החזר מזומן נטו השנה (אחרי עמלות)'}
            </span>
            <Scale className={`w-5 h-5 ${displayedNetBenefit > 0 ? 'text-emerald-500' : 'text-rose-500'}`} />
          </div>
          <p
            className={`text-xl sm:text-2xl font-black ${
              displayedNetBenefit > 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {displayedNetBenefit > 0 ? '+' : ''}
            {formatILS(displayedNetBenefit)}
          </p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
            מגן ברוטו למשתלמות: {formatILS(worthwhileGross)} ({stats.worthwhileCandidatesCount ?? stats.candidates.length} פוזיציות) | עמלות+מרווח: ~{formatILS(worthwhileCosts)}
          </p>
        </div>

        {/* Card 2: Unrealized Losses */}
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-gray-800/80 border border-gray-100 dark:border-gray-700/60 shadow-xs">
          <div className="flex items-center justify-between text-rose-500 mb-2">
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
              הפסדים צבורים ברי-קצירה
            </span>
            <TrendingDown className="w-5 h-5 text-rose-500" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-rose-600 dark:text-rose-400">
            {formatILS(stats.totalUnrealizedLossILS)}
          </p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
            {stats.candidates.length} פוזיציות כרגע בהפסד
          </p>
        </div>

        {/* Card 3: Real Tax Paid / Realized Gains Year to Date */}
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-gray-800/80 border border-gray-100 dark:border-gray-700/60 shadow-xs">
          <div className="flex items-center justify-between text-blue-500 mb-2">
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
              {stats.hasTaxLedgerData ? 'מס ששולם בפועל השנה' : 'רווחי הון ממומשים השנה'}
            </span>
            <Sparkles className="w-5 h-5 text-blue-500" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-blue-600 dark:text-blue-400">
            {formatILS(stats.hasTaxLedgerData ? stats.currentYearTaxPaidILS : stats.currentYearRealizedGainILS)}
          </p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
            {stats.hasTaxLedgerData
              ? `החזר משוער מקצירה: ${formatILS(stats.estimatedRefundILS)}`
              : `חייבים במס רווחי הון לשנת ${new Date().getFullYear()}`}
          </p>
        </div>

        {/* Card 4: Year End Deadline */}
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-gray-800/80 border border-gray-100 dark:border-gray-700/60 shadow-xs">
          <div className="flex items-center justify-between text-amber-500 mb-2">
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
              מועד סוף שנת המס
            </span>
            <Calendar className="w-5 h-5 text-amber-500" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white">
            {stats.daysUntilYearEnd} ימים
          </p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
            עד ל-31 בדצמבר לקיזוז השנה
          </p>
        </div>
      </div>

      {/* Actionable Strategy Advice Banner */}
      <div
        className={`p-4 sm:p-5 rounded-2xl border flex items-start gap-3.5 ${
          isCappedBelowFees
            ? 'bg-amber-500/10 border-amber-500/40 text-amber-950 dark:text-amber-200'
            : effectiveScore === 'high'
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-950 dark:text-emerald-200'
            : effectiveScore === 'medium'
            ? 'bg-blue-500/10 border-blue-500/30 text-blue-950 dark:text-blue-200'
            : 'bg-gray-100 dark:bg-gray-800/60 border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-300'
        }`}
      >
        <div className="w-9 h-9 rounded-xl bg-white dark:bg-gray-800 flex items-center justify-center shrink-0 shadow-xs mt-0.5">
          {isCappedBelowFees ? (
            <AlertTriangle className="w-5 h-5 text-amber-500" />
          ) : effectiveScore === 'high' ? (
            <Sparkles className="w-5 h-5 text-emerald-500" />
          ) : (
            <Info className="w-5 h-5 text-blue-500" />
          )}
        </div>
        <div className="space-y-1">
          <h4 className="text-sm font-bold flex items-center gap-2 flex-wrap">
            המלצה אסטרטגית למיטוב מס:
            {isCappedBelowFees ? (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500 text-white font-bold">
                לא משתלם לקצור הכל ללא דוח שנתי
              </span>
            ) : effectiveScore === 'high' ? (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500 text-white font-bold">
                הזדמנות גבוהה
              </span>
            ) : null}
          </h4>
          <p className="text-xs sm:text-sm leading-relaxed opacity-90">
            {filingAnnualReturn
              ? `במצב הגשת דוח שנתי (1301): ניתן לנצל את מלוא מגן המס של ${stats.worthwhileCandidatesCount} הפוזיציות המשתלמות (${formatILS(worthwhileGross)} ברוטו, ${formatILS(stats.totalNetBenefitAfterCostsILS)} נטו אחרי עמלות ומרווח) ולהעביר את היתרה לקיזוז בשנים הבאות.`
              : stats.actionableSummary}
          </p>
        </div>
      </div>

      {/* Duplicate GOOG/GOOGL Consolidation Banner */}
      {stats.consolidationTip && (() => {
        const tip = stats.consolidationTip;
        const consolidatedCosts = tip.combinedTaxShieldILS - tip.netBenefitILS;
        const cappedNet = Math.min(tip.combinedTaxShieldILS, taxPaidCap) - consolidatedCosts;
        const effectiveConsolidationNet = filingAnnualReturn ? tip.netBenefitILS : cappedNet;
        const isNetPositive = effectiveConsolidationNet > 0;
        return (
          <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-l from-blue-500/10 via-indigo-500/5 to-transparent border border-blue-500/30 flex items-start gap-3.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h4 className="text-sm font-black text-blue-950 dark:text-blue-200 flex flex-wrap items-center gap-2">
                זוהתה כפילות ({tip.symbols.join(' + ')}) — איחוד ב-3 פעולות במקום 4
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full text-white font-bold ${
                    isNetPositive ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                >
                  {filingAnnualReturn ? 'נטו (כולל העברה): ' : 'נטו השנה: '}
                  {effectiveConsolidationNet > 0 ? '+' : ''}
                  {formatILS(effectiveConsolidationNet)}
                </span>
              </h4>
              <p className="text-xs text-blue-900/90 dark:text-blue-200/90 leading-relaxed">
                {tip.summary}
                {!filingAnnualReturn && !isNetPositive && (
                  <span className="block mt-1 font-semibold text-amber-800 dark:text-amber-300">
                    שים לב: ללא הגשת דוח שנתי ההחזר מוגבל למס ששולם השנה ({formatILS(taxPaidCap)}) — לכן המהלך משתלם רק אם ממילא רצית לנקות את הכפילות (החזר המס מכסה את רוב עמלות האיחוד).
                  </span>
                )}
              </p>
            </div>
          </div>
        );
      })()}

      {/* Candidates Table */}
      <div className="bg-white dark:bg-gray-800/80 rounded-2xl border border-gray-100 dark:border-gray-700/60 overflow-hidden shadow-xs">
        <div className="p-4 sm:p-5 border-b border-gray-100 dark:border-gray-700/60 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-gray-900 dark:text-white text-base">
              פוזיציות פוטנציאליות לקצירת הפסד
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              ניירות שנמצאים כרגע במחיר נמוך ממחיר העלות הממוצע שלך
            </p>
          </div>
          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-rose-500/10 text-rose-500">
            {stats.candidates.length} פוזיציות
          </span>
        </div>

        {hasCandidates ? (
          <div className="divide-y divide-gray-100 dark:divide-gray-700/50">
            {stats.candidates.map((c) => {
              const totalCostEst = (c.estimatedRoundTripCommissionILS || 0) + (c.estimatedSpreadILS || 0);
              const rawNet = c.netBenefitAfterCostsILS ?? c.potentialTaxSavingsILS;
              const cappedNet = Math.min(c.potentialTaxSavingsILS, taxPaidCap) - totalCostEst;
              const effectiveNet = filingAnnualReturn ? rawNet : cappedNet;
              const isWorthwhile = (c.isEconomicallyWorthwhile ?? true) && effectiveNet > 15;
              const badgeText = !c.isEconomicallyWorthwhile
                ? c.verdictLabel
                : !filingAnnualReturn && cappedNet <= 15
                ? 'מוגבל ע״י תקרת המס ששולם השנה'
                : effectiveNet <= 40
                ? 'גבולי מאוד אחרי עמלות ומרווח'
                : filingAnnualReturn
                ? 'משתלם (עם העברה בדוח שנתי)'
                : 'משתלם מול החזר מס אמיתי';
              return (
              <div
                key={c.symbol}
                className={`p-4 sm:p-5 space-y-3 transition-colors ${
                  isWorthwhile
                    ? 'hover:bg-gray-50/50 dark:hover:bg-gray-800/40'
                    : 'bg-gray-50/60 dark:bg-gray-900/30 opacity-75'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-black text-gray-900 dark:text-white text-base">
                        {c.symbol}
                      </span>
                      <span className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                        • {c.name}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          !isWorthwhile
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                            : effectiveNet <= 40
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                        }`}
                      >
                        {badgeText}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                      החזקה: {c.quantity.toLocaleString()} יחידות | עלות ממוצעת: {c.avgPrice} {c.currency} | מחיר נוכחי: {c.currentPrice} {c.currency}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 sm:text-left w-full sm:w-auto justify-between sm:justify-end">
                    <div>
                      <p className="text-[10px] text-gray-500 dark:text-gray-400">הפסד מס מוכר</p>
                      <p className="font-bold text-rose-600 dark:text-rose-400 text-sm">
                        {formatILS(c.unrealizedLossILS)} ({c.unrealizedLossPercent.toFixed(1)}%)
                      </p>
                    </div>

                    <div>
                      <p className="text-[10px] text-gray-500 dark:text-gray-400">מגן ברוטו / עמלות+מרווח</p>
                      <p className="font-bold text-gray-700 dark:text-gray-300 text-xs">
                        {formatILS(c.potentialTaxSavingsILS)} / -{formatILS(totalCostEst)}
                      </p>
                    </div>

                    <div
                      className={`px-3 py-1.5 rounded-xl text-left border flex-1 sm:flex-none ${
                        isWorthwhile
                          ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-500/20'
                          : 'bg-rose-50 dark:bg-rose-950/30 border-rose-500/20'
                      }`}
                    >
                      <p
                        className={`text-[10px] font-bold ${
                          isWorthwhile
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {filingAnnualReturn ? 'נטו אחרי עמלות' : 'החזר נטו השנה (בנפרד)'}
                      </p>
                      <p
                        className={`font-black text-sm ${
                          isWorthwhile
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {effectiveNet > 0 ? '+' : ''}
                        {formatILS(effectiveNet)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Replacement Recommendation (only show if economically worthwhile) */}
                {isWorthwhile && c.replacementSuggestion && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-gray-900/60 border border-slate-200 dark:border-gray-700 flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                    <ArrowRightLeft className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-gray-900 dark:text-white">
                        חלופה מקבילה על אותו מדד/נכס:
                      </span>{' '}
                      מעבר ל-<strong>{c.replacementSuggestion.name} ({c.replacementSuggestion.symbol})</strong>.
                      <p className="text-gray-500 dark:text-gray-400 mt-0.5">
                        {c.replacementSuggestion.reason}
                      </p>
                    </div>
                  </div>
                )}
              </div>
              );
            })}
          </div>
        ) : (
          <div className="p-8 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
            <p className="font-bold text-gray-900 dark:text-white">
              כל הפוזיציות שלך ברווח! 🚀
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 max-w-sm mx-auto">
              לא זוהו פוזיציות בהפסד כרגע בתיק. התיק שלך בצמיחה ירוקה ולא נדרשת קצירת הפסדים.
            </p>
          </div>
        )}
        {/* Caveats / Disclaimers */}
        {stats.caveats && stats.caveats.length > 0 && (
          <div className="p-4 border-t border-gray-100 dark:border-gray-700/60 bg-gray-50/60 dark:bg-gray-900/30 space-y-1.5">
            {stats.caveats.map((c, idx) => (
              <p key={idx} className="text-[11px] text-gray-500 dark:text-gray-400 flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                <span>{c}</span>
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Israeli Tax-Gain Step-Up Pairing (Cost-Basis Shift / Deferral — only when excess loss exists) */}
      <div className="bg-white dark:bg-gray-800/80 rounded-2xl border border-indigo-200/70 dark:border-indigo-800/50 overflow-hidden shadow-xs">
        <div className="p-4 sm:p-5 border-b border-indigo-100 dark:border-indigo-900/40 bg-gradient-to-l from-indigo-50/70 via-white to-white dark:from-indigo-950/30 dark:via-gray-800/80 dark:to-gray-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-gray-900 dark:text-white text-base flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-indigo-500" />
              הזזת בסיס עלות / דחיית מס (Cost-Basis Step-Up)
            </h3>
            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
              רלוונטי רק אם נותר עודף הפסד מעבר למס שכבר שולם השנה — וברצונך להשתמש בו בלי להגיש דוח שנתי
            </p>
          </div>
          {stats.totalFutureTaxStepUpSavingsILS > 0 && (
            <span className="text-xs font-black px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20 self-start sm:self-auto">
              דחיית מס (בסיס עלות): {formatILS(stats.totalFutureTaxStepUpSavingsILS)}
            </span>
          )}
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/40 text-xs text-amber-950 dark:text-amber-200 leading-relaxed flex items-start gap-2.5">
            <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{stats.israeliTaxRulesNote}</span>
          </div>

          {stats.gainStepUpCandidates && stats.gainStepUpCandidates.length > 0 && hasCandidates ? (
            <div className="space-y-2.5">
              <p className="text-xs font-bold text-gray-700 dark:text-gray-300">
                עודף הפסד לא מנוצל מעבר למס ששולם השנה: {formatILS(stats.remainingLossForStepUpILS)} (שים לב לעלות העמלות לפני ביצוע):
              </p>
              <div className="divide-y divide-gray-100 dark:divide-gray-700/50 border border-gray-100 dark:border-gray-700/60 rounded-xl overflow-hidden">
                {stats.gainStepUpCandidates.map((g) => (
                  <div
                    key={g.symbol}
                    className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-gray-900/30 hover:bg-gray-50/70 dark:hover:bg-gray-800/50 transition-colors"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <TrendingUp className="w-4 h-4 text-emerald-500" />
                        <span className="font-black text-gray-900 dark:text-white text-sm">
                          {g.symbol}
                        </span>
                        <span className="text-xs text-gray-500 dark:text-gray-400">
                          • {g.name}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                        רווח צבור כולל: <strong className="text-emerald-600 dark:text-emerald-400">+{formatILS(g.unrealizedGainILS)} (+{g.unrealizedGainPercent.toFixed(1)}%)</strong> | מחזיק {g.quantity.toLocaleString()} יח&apos;
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 sm:text-left w-full sm:w-auto justify-between sm:justify-end">
                      <div className="flex-1 sm:flex-none px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200/60 dark:border-blue-800/40">
                        <p className="text-[10px] font-bold text-blue-600 dark:text-blue-400">
                          כמות מומלצת לזיווג עודף הפסד
                        </p>
                        <p className="text-sm font-black text-blue-900 dark:text-blue-200">
                          {g.suggestedSharesToSell.toLocaleString()} יחידות
                        </p>
                      </div>
                      <div className="flex-1 sm:flex-none px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-800/40">
                        <p className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                          העלאת בסיס עלות (דחיית מס)
                        </p>
                        <p className="text-sm font-black text-indigo-700 dark:text-indigo-300">
                          {formatILS(g.futureTaxEliminatedILS)}
                        </p>
                      </div>
                      <div className="flex-1 sm:flex-none px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800/40">
                        <p className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
                          עלות עמלות+מרווח משוערת
                        </p>
                        <p className="text-sm font-black text-amber-800 dark:text-amber-300">
                          -{formatILS((g.estimatedRoundTripCommissionILS || 0) + (g.estimatedSpreadILS || 0))}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-800/40 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>
                {hasCandidates
                  ? 'אין צורך ב-Step-Up — המס שכבר שילמת השנה מכסה את ההפסדים במזומן, ואין סיבה למכור מניות ברווח ולשלם עליהן עמלות מיותרות.'
                  : 'כרגע אין פוזיציות בהפסד לייצור מגן מס לזיווג.'}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Explanatory Guide Box */}
      <div className="p-5 rounded-2xl bg-white dark:bg-gray-800/80 border border-gray-100 dark:border-gray-700/60 space-y-3">
        <h4 className="font-bold text-sm text-gray-900 dark:text-white flex items-center gap-2">
          <Info className="w-4 h-4 text-blue-500" />
          איך עובדת קצירת הפסדי מס (Tax-Loss Harvesting)?
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-gray-600 dark:text-gray-400">
          <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-900/40">
            <span className="font-bold text-gray-900 dark:text-white block mb-1">
              1. נעילת ההפסד
            </span>
            מכירת נייר ערך שירד זמנית כדי לקבע הפסד הון חשבונאי מול רשויות המס ומיטב.
          </div>
          <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-900/40">
            <span className="font-bold text-gray-900 dark:text-white block mb-1">
              2. רכישת נייר תחליפי
            </span>
            קנייה מידית של קרן או מניה מקבילה (למשל מקרן S&P של iShares לקרן של Invesco) כדי שהכסף לא יעמוד בצד ולא יפספס עליות.
          </div>
          <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-900/40">
            <span className="font-bold text-gray-900 dark:text-white block mb-1">
              3. זיכוי מס בחשבון
            </span>
            מגן המס מקזז מיידית מס רווחי הון ששולם על עסקאות אחרות השנה, או מועבר לשנים הבאות ללא הגבלת זמן (רק באמצעות הגשת דוח שנתי למס הכנסה; במיטב היתרה הלא מנוצלת מתאפסת ב-31 בדצמבר).
          </div>
        </div>
      </div>
    </div>
  );
}

