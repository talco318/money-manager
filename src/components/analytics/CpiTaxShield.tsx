'use client';

import React, { useState } from 'react';
import type { CpiTaxShieldResult } from '@/lib/analytics/intelligence';
import { usePrivacy } from '@/contexts/PrivacyContext';
import {
  ShieldCheck,
  TrendingUp,
  Calendar,
  Sparkles,
  Zap,
  CheckCircle2,
  AlertTriangle,
  Sliders,
  HelpCircle,
  Plus,
  Trash2,
  Building2,
} from 'lucide-react';

interface CpiTaxShieldProps {
  stats: CpiTaxShieldResult;
  isLoading?: boolean;
  onDataChanged?: () => Promise<void> | void;
}

const FUND_PRESETS = [
  {
    label: 'איילון כספית (דיסקונט)',
    institution: 'בנק דיסקונט',
    fundNumber: '5117700',
    fundName: 'איילון כספית',
    managementFeePct: 0.19,
  },
  {
    label: 'קסם אקטיב כספית כשרה (דיסקונט)',
    institution: 'בנק דיסקונט',
    fundNumber: '5142377',
    fundName: 'קסם אקטיב כספית כשרה',
    managementFeePct: 0.15,
  },
  {
    label: 'מיטב כספית שקלית (מיטב)',
    institution: 'מיטב טרייד',
    fundNumber: '5138474',
    fundName: 'מיטב כספית שקלית',
    managementFeePct: 0.16,
  },
  {
    label: 'הראל כספית ניהול נזילות',
    institution: 'בנק דיסקונט',
    fundNumber: '5129671',
    fundName: 'הראל כספית ניהול נזילות',
    managementFeePct: 0.15,
  },
];

export function CpiTaxShield({ stats, onDataChanged }: CpiTaxShieldProps) {
  const { isPrivate } = usePrivacy();
  const [simulatedCpiHike, setSimulatedCpiHike] = useState<number>(0.5);
  const [showExplanation, setShowExplanation] = useState<boolean>(false);
  const [showAddForm, setShowAddForm] = useState<boolean>(!stats.hasLots);

  // Manual Money Market Lot form state
  const [institution, setInstitution] = useState('בנק דיסקונט');
  const [fundNumber, setFundNumber] = useState('5117700');
  const [fundName, setFundName] = useState('איילון כספית');
  const [buyDate, setBuyDate] = useState('');
  const [investedAmountILS, setInvestedAmountILS] = useState('');
  const [currentValueILS, setCurrentValueILS] = useState('');
  const [managementFeePct, setManagementFeePct] = useState('0.19');
  const [includeInNetWorth, setIncludeInNetWorth] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const formatILS = (val: number) => {
    if (isPrivate) return '•••• ₪';
    return `₪${Math.round(val).toLocaleString()}`;
  };

  const formatPercent = (val: number) => {
    const prefix = val > 0 ? '+' : '';
    return `${prefix}${val.toFixed(2)}%`;
  };

  const applyPreset = (preset: (typeof FUND_PRESETS)[number]) => {
    setInstitution(preset.institution);
    setFundNumber(preset.fundNumber);
    setFundName(preset.fundName);
    setManagementFeePct(String(preset.managementFeePct));
    setShowAddForm(true);
  };

  const handleAddLot = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!fundName || !buyDate || !investedAmountILS || !currentValueILS) {
      setFormError('יש למלא שם קרן, תאריך רכישה, סכום קנייה מקורי ושווי נוכחי');
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch('/api/money-market', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          institution,
          fundNumber,
          fundName,
          buyDate,
          investedAmountILS: Number(investedAmountILS),
          currentValueILS: Number(currentValueILS),
          managementFeePct: Number(managementFeePct) || 0.15,
          includeInNetWorth,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        throw new Error(json.error || 'שגיאה בשמירה');
      }
      setBuyDate('');
      setInvestedAmountILS('');
      setCurrentValueILS('');
      setShowAddForm(false);
      if (onDataChanged) await onDataChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'שגיאה בשמירה');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteLot = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/money-market?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (json.success && onDataChanged) {
        await onDataChanged();
      }
    } finally {
      setDeletingId(null);
    }
  };

  // What-If CPI Simulation on real user lots
  const simulatedLots = stats.lots.map((lot) => {
    const simRatio = (lot.currentCpi * (1 + simulatedCpiHike / 100)) / Math.max(0.01, lot.baseCpi);
    const simAdjCost = lot.costILS * simRatio;
    const simRealGain = lot.currentValueILS - simAdjCost;
    const simShield = simRealGain < 0 ? Math.abs(simRealGain) * 0.25 : 0;
    return { ...lot, simRealGain, simShield };
  });
  const totalSimulatedShield = simulatedLots.reduce((acc, l) => acc + l.simShield, 0);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-transparent border border-emerald-500/30">
          <div className="flex items-center justify-between text-emerald-500 mb-2">
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300">
              מגן מס זמין מקרנות כספיות
            </span>
            <ShieldCheck className="w-5 h-5 text-emerald-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">
            {formatILS(stats.totalTaxShieldAvailableILS)}
          </p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
            25% מס רווחי הון לקיזוז מול מניות
          </p>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-gray-800/80 border border-gray-100 dark:border-gray-700/60 shadow-xs">
          <div className="flex items-center justify-between text-blue-500 mb-2">
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300">
              סה&quot;כ קרנות כספיות במעקב
            </span>
            <Building2 className="w-5 h-5 text-blue-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">
            {formatILS(stats.totalMoneyMarketValueILS)}
          </p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
            {stats.lots.length} שכבות (Lots) מדווחות
          </p>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-gray-800/80 border border-gray-100 dark:border-gray-700/60 shadow-xs">
          <div className="flex items-center justify-between text-purple-500 mb-2">
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300">
              מדד המחירים לצרכן (למ&quot;ס 120010)
            </span>
            <TrendingUp className="w-5 h-5 text-purple-500" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-purple-600 dark:text-purple-400">
            {stats.latestCpiValue > 0 ? stats.latestCpiValue.toFixed(1) : '—'}
          </p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1 truncate">
            {stats.dataSource === 'cbs_live' ? `🟢 חי מהלמ"ס: ${stats.latestCpiMonth}` : 'לא זמין כרגע'}
          </p>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-gray-800/80 border border-gray-100 dark:border-gray-700/60 shadow-xs">
          <div className="flex items-center justify-between text-amber-500 mb-2">
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300">
              פרסום המדד הבא (ה-15 לחודש)
            </span>
            <Calendar className="w-5 h-5 text-amber-500" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white">
            בעוד {stats.daysUntilNextCpi} ימים
          </p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
            {stats.nextCpiReleaseDate}
          </p>
        </div>
      </div>

      {/* Caveats / Cross-Broker Tax Warning */}
      {stats.caveats && stats.caveats.length > 0 && (
        <div className="space-y-2">
          {stats.caveats.map((c, idx) => (
            <div
              key={idx}
              className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 flex items-start gap-3 text-xs text-amber-950 dark:text-amber-200 leading-relaxed"
            >
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <span>{c}</span>
            </div>
          ))}
        </div>
      )}

      {/* Active Arbitrage Hero Banner (ONLY when real arbitrage exists!) */}
      {stats.activeOpportunitiesCount > 0 && (
        <div className="p-4 sm:p-6 rounded-2xl sm:rounded-3xl bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-700 text-white shadow-md">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="space-y-2 max-w-2xl">
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-full text-xs font-black bg-white/20 text-amber-300 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 fill-current" />
                  זוהה ארביטראז&apos; מדד פעיל ({stats.activeOpportunitiesCount} שכבות)
                </span>
              </div>
              <h3 className="text-xl sm:text-2xl font-black leading-tight">
                מכור וקנה מחדש את הקרן הכספית: נעל רווח שקלי של {formatILS(stats.totalNominalGainsLockedILS)} ב-0 ₪ מס!
              </h3>
              <p className="text-xs sm:text-sm text-emerald-100 leading-relaxed">
                שיעור עליית מדד הלמ&quot;ס עקף את התשואה הנומינלית של הקרן מאז הרכישה. מכירה כעת פטורה ממס ומייצרת מגן מס של {formatILS(stats.totalTaxShieldAvailableILS)} (עמלות קנייה/מכירה בקרנות כספיות הן 0 ₪ לפי הוראות בנק ישראל).
              </p>
            </div>
            <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 border border-white/20 text-center shrink-0 min-w-[190px]">
              <span className="text-[11px] text-emerald-200 block mb-1">שווי מגן המס שייווצר</span>
              <span className="text-2xl sm:text-3xl font-black text-white block">
                {formatILS(stats.totalTaxShieldAvailableILS)}
              </span>
              <span className="text-[10px] text-emerald-100 block mt-1">
                חיסכון מס ישיר: {formatILS(stats.totalTaxSavedILS)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Manual External Money Market Funds Entry Panel */}
      <div className="p-4 sm:p-6 rounded-2xl bg-white dark:bg-gray-800/80 border border-gray-100 dark:border-gray-700/60 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
              <span>מעקב Lots בקרנות כספיות שקליות (כולל בנק דיסקונט / חיצוני)</span>
              <button
                onClick={() => setShowExplanation(!showExplanation)}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-gray-400 hover:text-blue-500 transition-colors cursor-pointer shrink-0"
                title="כיצד עובד כלל המדד הידוע (ה-15 לחודש)?"
              >
                <HelpCircle className="w-4 h-4" />
              </button>
            </h4>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              מציג קרנות כספיות שקליות אמיתיות בלבד (ללא תעודות סל מנייתיות). הזן שכבות קנייה מבנק דיסקונט לקבלת חישוב מדויק מול מדד הלמ&quot;ס.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowAddForm(!showAddForm)}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors self-start sm:self-auto cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{showAddForm ? 'סגור טופס' : 'הוסף קרן כספית (דיסקונט / אחר)'}</span>
          </button>
        </div>

        {showExplanation && (
          <div className="p-4 rounded-xl bg-blue-50/80 dark:bg-blue-950/20 border border-blue-200/60 dark:border-blue-900/40 text-xs text-blue-900 dark:text-blue-200 leading-relaxed space-y-1.5">
            <p className="font-bold">📘 כלל &quot;המדד הידוע&quot; (סעיף 91 לפקודת מס הכנסה):</p>
            <p>
              מדד המחירים לצרכן מתפרסם ב-15 לכל חודש בשעה 18:30 עבור החודש הקודם. רכישה בין ה-1 ל-15 בחודש מוצמדת למדד שלפני חודשיים; רכישה מה-16 בחודש מוצמדת למדד החודש הקודם.
            </p>
            <p>
              <strong>איך למצוא עלות ותאריך באפליקציית דיסקונט?</strong> לחץ על שם הקרן (איילון כספית / קסם אקטיב כספית כשרה) ← לשונית &quot;פרטי אחזקה / שכבות / תנועות&quot; כדי לראות את תאריך הקנייה ושער העלות.
            </p>
          </div>
        )}

        {/* Quick-Add Form */}
        {showAddForm && (
          <form
            onSubmit={handleAddLot}
            className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-700 space-y-4"
          >
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-gray-700 dark:text-gray-300 block">
                מילוי מהיר לקרנות נפוצות:
              </span>
              <div className="flex flex-wrap gap-2">
                {FUND_PRESETS.map((p) => (
                  <button
                    key={p.fundNumber}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className={`px-3 py-1.5 min-h-[44px] sm:min-h-0 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                      fundNumber === p.fundNumber
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-blue-400'
                    }`}
                  >
                    {p.label} ({p.fundNumber})
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-bold text-gray-600 dark:text-gray-400 block mb-1">
                  בנק / ברוקר
                </label>
                <input
                  type="text"
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-base sm:text-xs min-h-[44px] sm:min-h-0 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white"
                  placeholder="בנק דיסקונט"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-600 dark:text-gray-400 block mb-1">
                  שם הקרן הכספית
                </label>
                <input
                  type="text"
                  value={fundName}
                  onChange={(e) => setFundName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-base sm:text-xs min-h-[44px] sm:min-h-0 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white"
                  placeholder="איילון כספית"
                  required
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-600 dark:text-gray-400 block mb-1">
                  מספר נייר
                </label>
                <input
                  type="text"
                  value={fundNumber}
                  onChange={(e) => setFundNumber(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-base sm:text-xs min-h-[44px] sm:min-h-0 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white"
                  placeholder="5117700"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-600 dark:text-gray-400 block mb-1">
                  תאריך רכישה (קובע מדד בסיס)
                </label>
                <input
                  type="date"
                  value={buyDate}
                  onChange={(e) => setBuyDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-base sm:text-xs min-h-[44px] sm:min-h-0 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white"
                  required
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-600 dark:text-gray-400 block mb-1">
                  סכום רכישה מקורי (₪)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={investedAmountILS}
                  onChange={(e) => setInvestedAmountILS(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-base sm:text-xs min-h-[44px] sm:min-h-0 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white"
                  placeholder="למשל 21000"
                  required
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-600 dark:text-gray-400 block mb-1">
                  שווי נוכחי היום (₪)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={currentValueILS}
                  onChange={(e) => setCurrentValueILS(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-base sm:text-xs min-h-[44px] sm:min-h-0 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white"
                  placeholder="למשל 21444.65"
                  required
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-4 flex-wrap">
                <label className="inline-flex items-center gap-2 min-h-[44px] text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeInNetWorth}
                    onChange={(e) => setIncludeInNetWorth(e.target.checked)}
                    className="w-5 h-5 rounded accent-blue-600"
                  />
                  <span>כלול בשווי ההון הכולל (Net Worth) ובחשיפות</span>
                </label>
                <div className="inline-flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-400">
                  <span>דמי ניהול (%):</span>
                  <input
                    type="number"
                    step="0.01"
                    value={managementFeePct}
                    onChange={(e) => setManagementFeePct(e.target.value)}
                    className="w-20 sm:w-16 px-2 py-1 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-base sm:text-xs min-h-[44px] sm:min-h-0 text-gray-900 dark:text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? 'שומר ומחשב מול למ"ס...' : 'שמור וחשב ארביטראז\''}
              </button>
            </div>

            {formError && <p className="text-xs font-bold text-rose-600">{formError}</p>}
          </form>
        )}

        {/* Lots Table or Clean Empty State */}
        {stats.lots.length > 0 ? (
          <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[820px] text-right text-xs">
              <thead>
                <tr className="border-b border-gray-100 dark:border-gray-700/60 text-gray-400 font-semibold">
                  <th className="py-2.5 px-3">קרן כספית / מוסד</th>
                  <th className="py-2.5 px-3">תאריך קנייה (מדד בסיס)</th>
                  <th className="py-2.5 px-3">עלות מקור</th>
                  <th className="py-2.5 px-3">שווי נוכחי</th>
                  <th className="py-2.5 px-3">תשואה נומינלית</th>
                  <th className="py-2.5 px-3">עליית המדד (למ&quot;ס)</th>
                  <th className="py-2.5 px-3">רווח/הפסד ריאלי</th>
                  <th className="py-2.5 px-3">חבות מס</th>
                  <th className="py-2.5 px-3 text-left">מגן מס</th>
                  <th className="py-2.5 px-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 dark:divide-gray-800">
                {stats.lots.map((lot) => (
                  <tr
                    key={lot.id}
                    className={`transition-colors ${
                      lot.isArbitrageActive
                        ? 'bg-emerald-50/40 dark:bg-emerald-950/20'
                        : 'hover:bg-gray-50/50 dark:hover:bg-gray-800/40'
                    }`}
                  >
                    <td className="py-3.5 px-3">
                      <div className="font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
                        <span>{lot.name}</span>
                        {lot.isArbitrageActive && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">
                            ארביטראז&apos; ⚡
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-gray-400">
                        {lot.symbol} • {lot.institution}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-gray-600 dark:text-gray-300">
                      <div>{lot.buyDate} ({lot.holdingDays} ימים)</div>
                      <div className="text-[10px] text-gray-400">מדד בסיס: {lot.knownBaseMonth}</div>
                    </td>
                    <td className="py-3.5 px-3 font-semibold text-gray-800 dark:text-gray-200">
                      {formatILS(lot.costILS)}
                    </td>
                    <td className="py-3.5 px-3 font-bold text-gray-900 dark:text-white">
                      {formatILS(lot.currentValueILS)}
                    </td>
                    <td className="py-3.5 px-3 font-bold text-blue-600 dark:text-blue-400">
                      {formatPercent(lot.nominalReturnPercent)}
                    </td>
                    <td className="py-3.5 px-3 font-bold text-amber-600 dark:text-amber-400">
                      {formatPercent(lot.cpiChangePercent)}
                    </td>
                    <td
                      className={`py-3.5 px-3 font-black ${
                        lot.realGainLossILS < 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-gray-700 dark:text-gray-300'
                      }`}
                    >
                      {formatPercent(lot.realReturnPercent)} ({formatILS(lot.realGainLossILS)})
                    </td>
                    <td className="py-3.5 px-3">
                      {lot.taxOwedILS === 0 ? (
                        <span className="inline-block px-2 py-0.5 rounded text-[11px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                          0 ₪ (פטור!)
                        </span>
                      ) : (
                        <span className="text-gray-600 dark:text-gray-400 font-bold">
                          {formatILS(lot.taxOwedILS)}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-left">
                      {lot.isArbitrageActive ? (
                        <span className="inline-block px-2.5 py-1 rounded-lg text-xs font-black bg-gradient-to-r from-emerald-500 to-teal-600 text-white">
                          +{formatILS(lot.createdTaxShieldILS)}
                        </span>
                      ) : (
                        <span className="text-[11px] text-gray-400">אין מגן</span>
                      )}
                    </td>
                    <td className="py-3.5 px-2 text-left">
                      {lot.manualLotId && (
                        <button
                          type="button"
                          onClick={() => handleDeleteLot(lot.manualLotId)}
                          disabled={deletingId === lot.manualLotId}
                          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-gray-400 hover:text-rose-500 transition-colors cursor-pointer"
                          title="מחק שכבה"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-8 text-center rounded-2xl bg-gray-50/70 dark:bg-gray-900/30 border border-dashed border-gray-200 dark:border-gray-700 space-y-2">
            <Sparkles className="w-8 h-8 text-blue-500 mx-auto" />
            <p className="font-bold text-sm text-gray-900 dark:text-white">
              לא נמצאו קרנות כספיות שקליות בתיק מיטב טרייד
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 max-w-md mx-auto">
              הזן בטופס למעלה את הקרנות הכספיות שלך מבנק דיסקונט (איילון כספית 5117700 / קסם אקטיב כספית כשרה 5142377) כולל תאריך ועלות קנייה, והמערכת תחשב ארביטראז&apos; מדד בזמן אמת מול נתוני הלמ&quot;ס הרשמיים.
            </p>
          </div>
        )}
      </div>

      {/* What-If CPI Simulator (when lots exist) */}
      {stats.lots.length > 0 && (
        <div className="p-4 sm:p-6 rounded-2xl bg-white dark:bg-gray-800/80 border border-gray-100 dark:border-gray-700/60 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-purple-50 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                <Sliders className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-base font-black text-gray-900 dark:text-white">
                  סימולטור &quot;מה יקרה במדד הבא ב-15 לחודש?&quot;
                </h4>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  בדוק כיצד הפתעת מדד משפיעה על מגן המס בשכבות שלך
                </p>
              </div>
            </div>
            <div className="text-right sm:text-left">
              <span className="text-[10px] text-gray-400 block">מגן מס חזוי בתרחיש</span>
              <span className="text-xl font-black text-emerald-600 dark:text-emerald-400">
                {formatILS(totalSimulatedShield)}
              </span>
            </div>
          </div>

          <div className="space-y-2 p-4 rounded-xl bg-gray-50 dark:bg-gray-900/40 border border-gray-100 dark:border-gray-800">
            <div className="flex justify-between text-xs font-bold">
              <span className="text-gray-700 dark:text-gray-300">
                עליית מדד משוערת: <span className="text-blue-600 dark:text-blue-400">+{simulatedCpiHike.toFixed(2)}%</span>
              </span>
              <span className="text-gray-400">
                מדד יעד: {(stats.latestCpiValue * (1 + simulatedCpiHike / 100)).toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={-0.3}
              max={1.5}
              step={0.05}
              value={simulatedCpiHike}
              onChange={(e) => setSimulatedCpiHike(parseFloat(e.target.value))}
              className="w-full h-8 accent-blue-600 cursor-pointer"
            />
          </div>
        </div>
      )}

      {/* Step-by-Step Guide */}
      <div className="p-4 sm:p-6 rounded-2xl bg-white dark:bg-gray-800/80 border border-gray-100 dark:border-gray-700/60 shadow-xs space-y-4">
        <h4 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-500" />
          <span>מדריך ביצוע והמלצות מס פרקטיות</span>
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {stats.stepByStepGuide.map((step, idx) => (
            <div
              key={idx}
              className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900/40 border border-gray-100 dark:border-gray-800 flex items-start gap-3"
            >
              <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 flex items-center justify-center font-black text-xs shrink-0 mt-0.5">
                {idx + 1}
              </span>
              <p className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed">{step}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
