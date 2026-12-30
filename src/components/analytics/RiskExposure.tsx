'use client';

import React from 'react';
import type { TrueExposureStats } from '@/lib/analytics/intelligence';
import { Globe, Flag, PieChart, Shield } from 'lucide-react';
import { usePrivacy } from '@/contexts/PrivacyContext';

interface RiskExposureProps {
  stats: TrueExposureStats;
  isLoading: boolean;
}

function formatILS(val: number): string {
  return new Intl.NumberFormat('he-IL', {
    style: 'currency',
    currency: 'ILS',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(val);
}

export function RiskExposure({ stats, isLoading }: RiskExposureProps) {
  const { maskAmount } = usePrivacy();

  if (isLoading) {
    return (
      <div className="py-16 text-center text-gray-500 dark:text-gray-400">
        טוען ניתוח חשיפות מטבע וריכוזיות...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Currency & Geographic Exposure Card */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-gray-100 dark:border-gray-700/60 shadow-xs">
        <div className="flex items-center gap-2 mb-2">
          <Globe className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
          <h3 className="text-base font-bold text-gray-900 dark:text-white">
            חשיפה כלכלית אמיתית (מטבעות ושווקים)
          </h3>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-6">
          משקלל מניות זרות וקרנות ישראליות שמחקות מדדי חו״ל (כמו S&amp;P 500 ו-MSCI ACWI) כנכסים גלובליים
        </p>

        {/* Visual Bar */}
        <div className="h-6 w-full bg-gray-100 dark:bg-gray-700 rounded-2xl overflow-hidden flex mb-4">
          <div
            style={{ width: `${stats.foreignGlobalPercent}%` }}
            className="bg-blue-600 dark:bg-blue-500 h-full flex items-center justify-center text-[11px] font-extrabold text-white overflow-hidden"
          >
            {stats.foreignGlobalPercent > 15 && (
              <span className="truncate px-1">
                {stats.foreignGlobalPercent}%<span className="hidden sm:inline"> ארה״ב וגלובלי</span>
              </span>
            )}
          </div>
          <div
            style={{ width: `${stats.domesticIsraelPercent}%` }}
            className="bg-indigo-400 dark:bg-indigo-600 h-full flex items-center justify-center text-[11px] font-extrabold text-white overflow-hidden"
          >
            {stats.domesticIsraelPercent > 10 && (
              <span className="truncate px-1">
                {stats.domesticIsraelPercent}%<span className="hidden sm:inline"> ישראל</span>
              </span>
            )}
          </div>
        </div>

        {/* Legend */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/40">
            <div className="flex items-center gap-2 mb-1">
              <span className="w-3 h-3 rounded-full bg-blue-600" />
              <span className="text-xs font-bold text-blue-900 dark:text-blue-300">
                גלובלי וארה״ב (צמוד דולר)
              </span>
            </div>
            <p className="text-xl font-black text-gray-900 dark:text-white">
              {stats.foreignGlobalPercent}%
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              {maskAmount(formatILS(stats.foreignGlobalValueILS))}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/40">
            <div className="flex items-center gap-2 mb-1">
              <span className="w-3 h-3 rounded-full bg-indigo-400 dark:bg-indigo-600" />
              <span className="text-xs font-bold text-indigo-900 dark:text-indigo-300">
                כלכלת ישראל (שקל + כספיות)
              </span>
            </div>
            <p className="text-xl font-black text-gray-900 dark:text-white">
              {stats.domesticIsraelPercent}%
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              {maskAmount(formatILS(stats.domesticIsraelValueILS))}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/40">
            <div className="flex items-center gap-2 mb-1">
              <span className="w-3 h-3 rounded-full bg-emerald-500" />
              <span className="text-xs font-bold text-emerald-900 dark:text-emerald-300">
                מזומן נזיל (₪ + $)
              </span>
            </div>
            <p className="text-xl font-black text-gray-900 dark:text-white">
              {stats.cashPercent}%
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              {stats.externalMoneyMarketILS > 0
                ? `+ ${maskAmount(formatILS(stats.externalMoneyMarketILS))} בכספיות חיצוניות`
                : 'נזילות בחשבון המסחר'}
            </p>
          </div>
        </div>
      </div>

      {/* Concentration Risk */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-gray-100 dark:border-gray-700/60 shadow-xs">
        <div className="flex items-center gap-2 mb-4">
          <PieChart className="w-5 h-5 text-purple-600 dark:text-purple-400 shrink-0" />
          <h3 className="text-base font-bold text-gray-900 dark:text-white">
            מדד ריכוזיות (5 האחזקות הגדולות ביותר בתיק)
          </h3>
        </div>

        <div className="space-y-3.5">
          {stats.topHoldingsConcentration.map((h, idx) => (
            <div key={h.symbol} className="space-y-1">
              <div className="flex justify-between items-center gap-2 text-xs font-bold">
                <span className="text-gray-900 dark:text-white flex items-center gap-1.5 min-w-0 truncate">
                  <span className="text-gray-400 text-[10px] shrink-0">#{idx + 1}</span>
                  <span className="shrink-0">{h.symbol}</span>
                  <span className="shrink-0">•</span>
                  <span className="font-normal text-gray-500 truncate">{h.name}</span>
                </span>
                <span className="text-gray-900 dark:text-white shrink-0">
                  {h.weightPercent}% ({maskAmount(formatILS(h.valueILS))})
                </span>
              </div>
              <div className="h-2 w-full bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
                <div
                  className="h-full bg-purple-500 dark:bg-purple-400 rounded-full"
                  style={{ width: `${Math.min(100, h.weightPercent * 2)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

