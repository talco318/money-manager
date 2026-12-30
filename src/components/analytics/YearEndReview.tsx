'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type {
  PositionLifecycle,
  TaxHarvestingStats,
  BehavioralAuditStats,
  YearEndReviewData,
} from '@/lib/analytics/intelligence';
import { usePrivacy } from '@/contexts/PrivacyContext';
import {
  ClipboardCheck,
  Trophy,
  AlertTriangle,
  Sparkles,
  Copy,
  Check,
  Save,
  ShieldCheck,
  Scale,
  PieChart,
  Bell,
  Lock,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Sliders,
} from 'lucide-react';

interface TradeLessonRow {
  id: string;
  year: number;
  symbol: string;
  entryReason: string | null;
  whatWorked: string | null;
  whatToAvoid: string | null;
  aiTakeaway: string | null;
  updatedAt: string;
}

interface HoldingAuditRow {
  id: string;
  targetYear: number;
  symbol: string;
  decision: 'keep' | 'trim' | 'exit' | 'stop_loss';
  stopLossPrice: number | null;
  note: string | null;
}

interface SecurityCheckRow {
  key: string;
  label: string;
  category: string;
  checked: boolean;
  lastCheckedAt: string | null;
  note: string;
}

interface YearEndReviewProps {
  review: YearEndReviewData;
  positions: PositionLifecycle[];
  taxHarvesting: TaxHarvestingStats;
  behavioralAudit: BehavioralAuditStats;
  onJumpToTaxTab: () => void;
}

export function YearEndReview({
  review,
  positions,
  taxHarvesting,
  behavioralAudit,
  onJumpToTaxTab,
}: YearEndReviewProps) {
  const { isPrivate } = usePrivacy();

  const [selectedYear, setSelectedYear] = useState<number>(review.reviewYear);
  const [lessonsMap, setLessonsMap] = useState<Record<string, TradeLessonRow>>({});
  const [auditsMap, setAuditsMap] = useState<Record<string, HoldingAuditRow>>({});
  const [securityChecks, setSecurityChecks] = useState<SecurityCheckRow[]>([]);
  const [targetEtfPercent, setTargetEtfPercent] = useState<number>(80);

  const [expandedTradeKey, setExpandedTradeKey] = useState<string | null>(null);
  const [draftLesson, setDraftLesson] = useState({
    entryReason: '',
    whatWorked: '',
    whatToAvoid: '',
    aiTakeaway: '',
  });
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [customStopPrices, setCustomStopPrices] = useState<Record<string, string>>({});

  const formatILS = (val: number) => {
    if (isPrivate) return '•••• ₪';
    return `₪${Math.round(val).toLocaleString()}`;
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  };

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch(`/api/year-end-review?targetYear=${review.targetYear}`);
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;

        const lMap: Record<string, TradeLessonRow> = {};
        for (const l of data.lessons || []) {
          lMap[`${l.year}:${l.symbol}`] = l;
        }
        setLessonsMap(lMap);

        const aMap: Record<string, HoldingAuditRow> = {};
        for (const a of data.audits || []) {
          aMap[a.symbol] = a;
        }
        setAuditsMap(aMap);

        setSecurityChecks(data.securityChecks || []);
        if (typeof data.targetEtfPercent === 'number') {
          setTargetEtfPercent(data.targetEtfPercent);
        }
      } catch (err) {
        console.error('Failed loading year-end review state:', err);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [review.targetYear]);

  // Filter closed positions by selected year (0 = all time)
  const closedPositionsForYear = useMemo(() => {
    return positions.filter((p) => {
      if (p.isOpen || p.totalSoldQty <= 0) return false;
      if (selectedYear === 0) return true;
      return p.lastDate.startsWith(String(selectedYear));
    });
  }, [positions, selectedYear]);

  const top3Winners = useMemo(() => {
    return [...closedPositionsForYear]
      .filter((p) => p.netRealizedProfitILS > 0)
      .sort((a, b) => b.netRealizedProfitILS - a.netRealizedProfitILS)
      .slice(0, 3);
  }, [closedPositionsForYear]);

  const top3Losers = useMemo(() => {
    return [...closedPositionsForYear]
      .filter((p) => p.netRealizedProfitILS < 0)
      .sort((a, b) => a.netRealizedProfitILS - b.netRealizedProfitILS)
      .slice(0, 3);
  }, [closedPositionsForYear]);

  const openEditor = (symbol: string) => {
    const key = `${selectedYear}:${symbol}`;
    if (expandedTradeKey === key) {
      setExpandedTradeKey(null);
      return;
    }
    const existing = lessonsMap[key];
    setDraftLesson({
      entryReason: existing?.entryReason || '',
      whatWorked: existing?.whatWorked || '',
      whatToAvoid: existing?.whatToAvoid || '',
      aiTakeaway: existing?.aiTakeaway || '',
    });
    setExpandedTradeKey(key);
  };

  const handleSaveLesson = async (symbol: string) => {
    const key = `${selectedYear}:${symbol}`;
    setSavingKey(key);
    try {
      const res = await fetch('/api/year-end-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_lesson',
          year: selectedYear,
          symbol,
          ...draftLesson,
        }),
      });
      if (res.ok) {
        const { lesson } = await res.json();
        setLessonsMap((prev) => ({ ...prev, [key]: lesson }));
        showToast(`הפקת הלקחים עבור ${symbol} נשמרה בהצלחה`);
      }
    } finally {
      setSavingKey(null);
    }
  };

  const handleCopyAiPrompt = async () => {
    const yearLabel = selectedYear === 0 ? 'כל הזמנים' : String(selectedYear);
    const formatTradeLine = (p: PositionLifecycle, idx: number) => {
      const lesson = lessonsMap[`${selectedYear}:${p.symbol}`];
      const parts = [
        `${idx + 1}. ${p.symbol} (${p.name}) | כניסה: ${p.firstDate}, יציאה: ${p.lastDate} (${p.holdingDays} ימים) | רווח/הפסד נטו: ₪${Math.round(p.netRealizedProfitILS).toLocaleString()} (${p.realizedPnLPercent.toFixed(1)}%)`,
      ];
      if (lesson?.entryReason) parts.push(`   - סיבת כניסה: ${lesson.entryReason}`);
      if (lesson?.whatWorked) parts.push(`   - מה עבד טוב: ${lesson.whatWorked}`);
      if (lesson?.whatToAvoid) parts.push(`   - ממה להימנע: ${lesson.whatToAvoid}`);
      return parts.join('\n');
    };

    const promptText = [
      `אתה מאמן השקעות וניהול סיכונים. עזור לי לעשות פוסט-מורטם והפקת לקחים לשנת ${yearLabel} לקראת ${review.targetYear}.`,
      `העיקרון המנחה: לזהות מה עבד לי טוב כדי לשכפל אותו, וממה פשוט להימנע בעתיד.`,
      '',
      `=== 3 הטריידים הטובים ביותר (${yearLabel}) ===`,
      top3Winners.length > 0
        ? top3Winners.map(formatTradeLine).join('\n')
        : 'אין עסקאות סגורות רווחיות בתקופה זו.',
      '',
      `=== 3 הטריידים הגרועים ביותר (${yearLabel}) ===`,
      top3Losers.length > 0
        ? top3Losers.map(formatTradeLine).join('\n')
        : 'אין עסקאות סגורות מפסידות בתקופה זו.',
      '',
      `=== נתוני משמעת רגשית (FOMO Audit) ===`,
      `- ציון תזמון כללי: ${behavioralAudit.overallTimingScore}/100 (${behavioralAudit.disciplineRating})`,
      `- עסקאות FOMO שזוהו: ${behavioralAudit.fomoTradesCount} | קניות בשפל (Dip): ${behavioralAudit.dipBuysCount} | מכירות מוקדמות: ${behavioralAudit.panicSellsCount}`,
      '',
      `=== מבנה התיק הנוכחי ===`,
      `- תעודות סל/מדדים (מתוך המניות): ${review.coreSatellite.etfPercentOfEquities}% (יעד: ${targetEtfPercent}%)`,
      `- מניות בודדות אקטיביות (מתוך המניות): ${review.coreSatellite.activePercentOfEquities}% (יעד: ${100 - targetEtfPercent}%)`,
      '',
      `בבקשה נתח:`,
      `1. אילו דפוסים חוזרים מופיעים בעסקאות המנצחות שלי שכדאי לי לחזק ב-${review.targetYear}?`,
      `2. מאילו טעויות או סוגי עסקאות עליי פשוט להימנע לחלוטין?`,
      `3. תן לי 3 כללי ברזל קונקרטיים ליומן המסחר שלי ל-${review.targetYear}.`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedPrompt(true);
      showToast('פרומפט התחקיר הועתק! הדבק ב-Gemini / ChatGPT / Claude');
      setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      showToast('לא ניתן להעתיק אוטומטית בדפדפן זה');
    }
  };

  const handleSaveAudit = async (
    symbol: string,
    name: string,
    decision: 'keep' | 'trim' | 'exit' | 'stop_loss',
    stopLossPrice?: number | null,
    createStopLossAlert = false
  ) => {
    setSavingKey(`audit:${symbol}`);
    try {
      const res = await fetch('/api/year-end-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_audit',
          targetYear: review.targetYear,
          symbol,
          name,
          decision,
          stopLossPrice: stopLossPrice ?? auditsMap[symbol]?.stopLossPrice ?? null,
          note: auditsMap[symbol]?.note || '',
          createStopLossAlert,
        }),
      });
      if (res.ok) {
        const { audit } = await res.json();
        setAuditsMap((prev) => ({ ...prev, [symbol]: audit }));
        showToast(
          createStopLossAlert
            ? `נוצרה התראת Stop-Loss עבור ${symbol} במחיר ${stopLossPrice}`
            : `החלטה עבור ${symbol} נשמרה`
        );
      }
    } finally {
      setSavingKey(null);
    }
  };

  const handleToggleSecurity = async (item: SecurityCheckRow) => {
    const nextChecked = !item.checked;
    setSecurityChecks((prev) =>
      prev.map((c) =>
        c.key === item.key
          ? { ...c, checked: nextChecked, lastCheckedAt: nextChecked ? new Date().toISOString() : null }
          : c
      )
    );
    await fetch('/api/year-end-review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'toggle_security',
        key: item.key,
        label: item.label,
        checked: nextChecked,
      }),
    });
  };

  const handleSaveTargetEtf = async (val: number) => {
    setTargetEtfPercent(val);
    await fetch('/api/year-end-review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save_target_etf', targetEtfPercent: val }),
    });
  };

  // Checklist progress metrics
  const lessonsCountForYear = Object.values(lessonsMap).filter(
    (l) => l.year === selectedYear && (l.entryReason || l.whatWorked || l.whatToAvoid)
  ).length;
  const auditedHoldingsCount = review.openHoldings.filter((h) => Boolean(auditsMap[h.symbol])).length;
  const checkedSecurityCount = securityChecks.filter((c) => c.checked).length;

  // Core vs Satellite rebalancing math
  const cs = review.coreSatellite;
  const targetEtfILS = (cs.totalEquitiesILS * targetEtfPercent) / 100;
  const etfDeltaILS = targetEtfILS - cs.etfValueILS; // >0 means need more ETF, <0 means overweight ETF

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {toastMessage && (
        <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] text-center px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-bold shadow-xl border border-slate-700 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          {toastMessage}
        </div>
      )}

      {/* Top Checklist Summary Header */}
      <div className="p-4 sm:p-6 rounded-2xl sm:rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/70 border border-slate-800 text-white shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 text-[11px] font-bold">
              <ClipboardCheck className="w-3.5 h-3.5" />
              צ&apos;קליסט סוף שנה והפקת לקחים לקראת {review.targetYear}
            </div>
            <h2 className="text-xl sm:text-2xl font-black">
              5 פעולות ההכנה לשנת {review.targetYear}
            </h2>
            <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
              תחקיר טריידים והפקת לקחים עם AI, ניקוי תיק ו-Stop-Loss, קיזוז מס ישראלי (Step-Up), איזון ETF מול מניות אקטיביות, והקשחת אבטחה ו-2FA.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 shrink-0">
            <div className="p-3 rounded-2xl bg-slate-800/70 border border-slate-700/60 text-center">
              <p className="text-[10px] text-slate-400">לקחים מתועדים</p>
              <p className="text-lg font-black text-emerald-400">{lessonsCountForYear}</p>
            </div>
            <div className="p-3 rounded-2xl bg-slate-800/70 border border-slate-700/60 text-center">
              <p className="text-[10px] text-slate-400">אחזקות שנבדקו</p>
              <p className="text-lg font-black text-blue-400">
                {auditedHoldingsCount}/{review.openHoldings.length}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-slate-800/70 border border-slate-700/60 text-center">
              <p className="text-[10px] text-slate-400">אבטחה ו-2FA</p>
              <p className="text-lg font-black text-amber-400">
                {checkedSecurityCount}/{securityChecks.length || 5}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* SECTION 1: Trade Post-Mortem (Top 3 Best & Worst + AI)   */}
      {/* ======================================================== */}
      <section className="bg-white dark:bg-gray-800/80 rounded-2xl sm:rounded-3xl border border-gray-100 dark:border-gray-700/60 p-4 sm:p-6 space-y-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-black text-gray-900 dark:text-white flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-500" />
              1. תחקיר טריידים והפקת לקחים (3 הטובים + 3 הגרועים)
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              &quot;במקום לנסות לתקן תכונות רעות — פשוט הימנע מהן וחזק את מה שכבר עובד טוב.&quot;
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="px-3 py-1.5 rounded-xl text-base sm:text-xs min-h-[40px] sm:min-h-0 font-bold bg-gray-100 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200"
            >
              {review.availableYears.map((y) => (
                <option key={y} value={y}>
                  שנת {y}
                </option>
              ))}
              <option value={0}>כל הזמנים</option>
            </select>

            <button
              onClick={handleCopyAiPrompt}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold min-h-[40px] sm:min-h-0 bg-indigo-600 hover:bg-indigo-700 text-white transition-colors shadow-xs"
            >
              {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedPrompt ? 'הועתק ללוח!' : 'העתק תיק תחקיר ל-AI'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Top 3 Winners */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-black text-emerald-700 dark:text-emerald-400">
              <Sparkles className="w-4 h-4" />
              3 הטריידים הטובים ביותר ({top3Winners.length})
            </div>
            {top3Winners.length === 0 ? (
              <div className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-900/40 text-xs text-gray-500">
                אין עסקאות סגורות רווחיות בשנת {selectedYear === 0 ? 'כל הזמנים' : selectedYear}. נסה לבחור &quot;כל הזמנים&quot;.
              </div>
            ) : (
              top3Winners.map((pos) => {
                const key = `${selectedYear}:${pos.symbol}`;
                const saved = lessonsMap[key];
                const isExpanded = expandedTradeKey === key;
                return (
                  <div
                    key={pos.symbol}
                    className="rounded-2xl border border-emerald-200/70 dark:border-emerald-800/40 bg-emerald-50/40 dark:bg-emerald-950/15 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-black text-gray-900 dark:text-white">{pos.symbol}</span>
                          <span className="text-[11px] text-gray-500 dark:text-gray-400 truncate max-w-[160px]">
                            {pos.name}
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                          {pos.firstDate} ← {pos.lastDate} ({pos.holdingDays} ימים)
                        </p>
                      </div>
                      <div className="text-left">
                        <p className="font-black text-emerald-600 dark:text-emerald-400 text-sm">
                          +{formatILS(pos.netRealizedProfitILS)}
                        </p>
                        <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          +{pos.realizedPnLPercent.toFixed(1)}%
                        </p>
                      </div>
                    </div>

                    {saved && !isExpanded && (saved.entryReason || saved.whatWorked) && (
                      <div className="text-[11px] text-gray-700 dark:text-gray-300 bg-white/70 dark:bg-gray-900/50 rounded-xl p-2.5 space-y-1">
                        {saved.entryReason && <p><strong>סיבת כניסה:</strong> {saved.entryReason}</p>}
                        {saved.whatWorked && <p className="text-emerald-700 dark:text-emerald-400"><strong>לשכפל:</strong> {saved.whatWorked}</p>}
                      </div>
                    )}

                    <button
                      onClick={() => openEditor(pos.symbol)}
                      className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1"
                    >
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      {saved ? 'ערוך הפקת לקחים' : 'כתוב סיבת כניסה והפקת לקחים'}
                    </button>

                    {isExpanded && (
                      <div className="space-y-2.5 pt-2 border-t border-emerald-200/50 dark:border-emerald-800/40">
                        <textarea
                          rows={2}
                          placeholder="למה נכנסתי לטרייד הזה? (טריגר, דוח, מחיר, תזה...)"
                          value={draftLesson.entryReason}
                          onChange={(e) => setDraftLesson({ ...draftLesson, entryReason: e.target.value })}
                          className="w-full text-base sm:text-xs min-h-[40px] sm:min-h-0 p-2.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
                        />
                        <textarea
                          rows={2}
                          placeholder="מה עבד כאן מצוין שצריך לשכפל ב-2027?"
                          value={draftLesson.whatWorked}
                          onChange={(e) => setDraftLesson({ ...draftLesson, whatWorked: e.target.value })}
                          className="w-full text-base sm:text-xs min-h-[40px] sm:min-h-0 p-2.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
                        />
                        <textarea
                          rows={2}
                          placeholder="תובנת AI / סיכום אישי (אופציונלי)"
                          value={draftLesson.aiTakeaway}
                          onChange={(e) => setDraftLesson({ ...draftLesson, aiTakeaway: e.target.value })}
                          className="w-full text-base sm:text-xs min-h-[40px] sm:min-h-0 p-2.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
                        />
                        <button
                          onClick={() => handleSaveLesson(pos.symbol)}
                          disabled={savingKey === key}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold min-h-[40px] sm:min-h-0 bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {savingKey === key ? 'שומר...' : 'שמור לקח'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Top 3 Losers */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-black text-rose-700 dark:text-rose-400">
              <AlertTriangle className="w-4 h-4" />
              3 הטריידים הגרועים ביותר ({top3Losers.length})
            </div>
            {top3Losers.length === 0 ? (
              <div className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-900/40 text-xs text-gray-500">
                אין עסקאות סגורות מפסידות בשנת {selectedYear === 0 ? 'כל הזמנים' : selectedYear}.
              </div>
            ) : (
              top3Losers.map((pos) => {
                const key = `${selectedYear}:${pos.symbol}`;
                const saved = lessonsMap[key];
                const isExpanded = expandedTradeKey === key;
                return (
                  <div
                    key={pos.symbol}
                    className="rounded-2xl border border-rose-200/70 dark:border-rose-800/40 bg-rose-50/40 dark:bg-rose-950/15 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-black text-gray-900 dark:text-white">{pos.symbol}</span>
                          <span className="text-[11px] text-gray-500 dark:text-gray-400 truncate max-w-[160px]">
                            {pos.name}
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                          {pos.firstDate} ← {pos.lastDate} ({pos.holdingDays} ימים)
                        </p>
                      </div>
                      <div className="text-left">
                        <p className="font-black text-rose-600 dark:text-rose-400 text-sm">
                          {formatILS(pos.netRealizedProfitILS)}
                        </p>
                        <p className="text-[11px] font-bold text-rose-700 dark:text-rose-300">
                          {pos.realizedPnLPercent.toFixed(1)}%
                        </p>
                      </div>
                    </div>

                    {saved && !isExpanded && (saved.entryReason || saved.whatToAvoid) && (
                      <div className="text-[11px] text-gray-700 dark:text-gray-300 bg-white/70 dark:bg-gray-900/50 rounded-xl p-2.5 space-y-1">
                        {saved.entryReason && <p><strong>סיבת כניסה:</strong> {saved.entryReason}</p>}
                        {saved.whatToAvoid && <p className="text-rose-700 dark:text-rose-400"><strong>להימנע מ:</strong> {saved.whatToAvoid}</p>}
                      </div>
                    )}

                    <button
                      onClick={() => openEditor(pos.symbol)}
                      className="text-xs font-bold text-rose-700 dark:text-rose-400 hover:underline flex items-center gap-1"
                    >
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      {saved ? 'ערוך הפקת לקחים' : 'כתוב סיבת כניסה וממה להימנע'}
                    </button>

                    {isExpanded && (
                      <div className="space-y-2.5 pt-2 border-t border-rose-200/50 dark:border-rose-800/40">
                        <textarea
                          rows={2}
                          placeholder="למה נכנסתי לטרייד הזה? (FOMO? שמועה? בלי סטופ?)"
                          value={draftLesson.entryReason}
                          onChange={(e) => setDraftLesson({ ...draftLesson, entryReason: e.target.value })}
                          className="w-full text-base sm:text-xs min-h-[40px] sm:min-h-0 p-2.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
                        />
                        <textarea
                          rows={2}
                          placeholder="ממה להימנע לחלוטין ב-2027?"
                          value={draftLesson.whatToAvoid}
                          onChange={(e) => setDraftLesson({ ...draftLesson, whatToAvoid: e.target.value })}
                          className="w-full text-base sm:text-xs min-h-[40px] sm:min-h-0 p-2.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
                        />
                        <textarea
                          rows={2}
                          placeholder="תובנת AI / סיכום אישי (אופציונלי)"
                          value={draftLesson.aiTakeaway}
                          onChange={(e) => setDraftLesson({ ...draftLesson, aiTakeaway: e.target.value })}
                          className="w-full text-base sm:text-xs min-h-[40px] sm:min-h-0 p-2.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
                        />
                        <button
                          onClick={() => handleSaveLesson(pos.symbol)}
                          disabled={savingKey === key}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold min-h-[40px] sm:min-h-0 bg-rose-600 hover:bg-rose-700 text-white"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {savingKey === key ? 'שומר...' : 'שמור לקח'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* SECTION 2: Portfolio Cleanup Audit for 2027 + Stop-Loss  */}
      {/* ======================================================== */}
      <section className="bg-white dark:bg-gray-800/80 rounded-2xl sm:rounded-3xl border border-gray-100 dark:border-gray-700/60 p-4 sm:p-6 space-y-4 shadow-xs">
        <div>
          <h3 className="text-base sm:text-lg font-black text-gray-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-500" />
            2. ניקוי תיק ההשקעות — &quot;האם עם התיק הזה אני נכנס ל-{review.targetYear}?&quot;
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            קבל החלטה מודעת לכל אחזקה פתוחה, או הצב התראת Stop-Loss אוטומטית כדי לנקות שולחן בלי להחמיץ עליות.
          </p>
        </div>

        <div className="divide-y divide-gray-100 dark:divide-gray-700/50 border border-gray-100 dark:border-gray-700/60 rounded-2xl overflow-hidden">
          {review.openHoldings.map((h) => {
            const currentAudit = auditsMap[h.symbol];
            const decision = currentAudit?.decision;
            const stop5 = Number((h.currentPrice * 0.95).toFixed(2));
            const stop10 = Number((h.currentPrice * 0.9).toFixed(2));
            const customVal = customStopPrices[h.symbol] ?? (currentAudit?.stopLossPrice ? String(currentAudit.stopLossPrice) : '');

            return (
              <div
                key={h.symbol}
                className="p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-white dark:bg-gray-900/20"
              >
                <div className="min-w-[220px]">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-black text-sm text-gray-900 dark:text-white">{h.symbol}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        h.assetClass === 'etf'
                          ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                          : 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300'
                      }`}
                    >
                      {h.assetClass === 'etf' ? 'תעודת סל' : 'מניה אקטיבית'}
                    </span>
                    <span className="text-[11px] text-gray-500 dark:text-gray-400">
                      משקל {h.weightPercent}%
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 truncate max-w-[260px] mt-0.5">
                    {h.name}
                  </p>
                  <p className="text-[11px] mt-1 font-medium text-gray-600 dark:text-gray-300">
                    שווי: <strong>{formatILS(h.currentValueILS)}</strong> | רווח/הפסד:{' '}
                    <span className={h.unrealizedPnLILS >= 0 ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-rose-600 dark:text-rose-400 font-bold'}>
                      {h.unrealizedPnLILS >= 0 ? '+' : ''}{formatILS(h.unrealizedPnLILS)} ({h.unrealizedPnLPercent.toFixed(1)}%)
                    </span>
                  </p>
                </div>

                {/* Decision Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: 'keep', label: `שמור ל-${review.targetYear}`, activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                      { id: 'trim', label: 'צמצם', activeCls: 'bg-amber-500 text-white border-amber-500' },
                      { id: 'exit', label: 'מכור / נקה', activeCls: 'bg-rose-600 text-white border-rose-600' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => handleSaveAudit(h.symbol, h.name, opt.id)}
                      disabled={savingKey === `audit:${h.symbol}`}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold min-h-[40px] sm:min-h-0 border transition-colors ${
                        decision === opt.id
                          ? opt.activeCls
                          : 'bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}

                  {/* Quick Stop-Loss Alert Triggers */}
                  <div className="flex flex-wrap items-center gap-1.5 bg-gray-50 dark:bg-gray-800/80 p-1.5 w-full sm:w-auto rounded-xl border border-gray-200 dark:border-gray-700">
                    <button
                      onClick={() => handleSaveAudit(h.symbol, h.name, 'stop_loss', stop5, true)}
                      title={`צור התראת ירידה מתחת ל-${stop5} ${h.currency}`}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold min-h-[40px] sm:min-h-0 text-amber-700 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-amber-900/30"
                    >
                      <Bell className="w-3 h-3" />
                      SL -5%
                    </button>
                    <button
                      onClick={() => handleSaveAudit(h.symbol, h.name, 'stop_loss', stop10, true)}
                      title={`צור התראת ירידה מתחת ל-${stop10} ${h.currency}`}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold min-h-[40px] sm:min-h-0 text-rose-700 dark:text-rose-300 hover:bg-rose-100/70 dark:hover:bg-rose-900/30"
                    >
                      <Bell className="w-3 h-3" />
                      SL -10%
                    </button>
                    <input
                      type="number"
                      step="any"
                      placeholder={`מחיר (${h.currency})`}
                      value={customVal}
                      onChange={(e) => setCustomStopPrices((p) => ({ ...p, [h.symbol]: e.target.value }))}
                      className="flex-1 min-w-[90px] sm:flex-none sm:w-20 min-h-[40px] sm:min-h-0 px-2 py-1 text-base sm:text-[11px] rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
                    />
                    {Number(customVal) > 0 && (
                      <button
                        onClick={() => handleSaveAudit(h.symbol, h.name, 'stop_loss', Number(customVal), true)}
                        className="px-2 py-1 rounded-lg text-[11px] font-bold min-h-[40px] sm:min-h-0 bg-slate-800 text-white hover:bg-slate-700"
                      >
                        הצב
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ======================================================== */}
      {/* SECTION 3: Israeli Tax-Loss + Step-Up Summary Card       */}
      {/* ======================================================== */}
      <section className="bg-white dark:bg-gray-800/80 rounded-2xl sm:rounded-3xl border border-emerald-200/70 dark:border-emerald-800/50 p-4 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-black text-gray-900 dark:text-white flex items-center gap-2">
              <Scale className="w-5 h-5 text-emerald-500" />
              3. קיזוז מס ו-Step-Up בישראל (עד 31 בדצמבר)
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              מכירת הפסדים מול רווחים או מס ששולם השנה — וקנייה מחדש כבר למחרת ללא חוק Wash Sale.
            </p>
          </div>
          <button
            onClick={onJumpToTaxTab}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold min-h-[40px] sm:min-h-0 bg-emerald-600 hover:bg-emerald-700 text-white self-start sm:self-auto"
          >
            פתח מחשבון קיזוז מס מלא
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-900/50">
            <p className="text-[11px] text-gray-500">הפסדים ברי-קצירה</p>
            <p className="text-lg font-black text-rose-600 dark:text-rose-400">
              {formatILS(taxHarvesting.totalUnrealizedLossILS)}
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-900/50">
            <p className="text-[11px] text-gray-500">תועלת נטו (אחרי עמלות)</p>
            <p className="text-lg font-black text-emerald-600 dark:text-emerald-400">
              {formatILS(taxHarvesting.totalNetBenefitAfterCostsILS ?? taxHarvesting.totalPotentialTaxSavingsILS)}
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-900/50">
            <p className="text-[11px] text-gray-500">החזר מס משוער במזומן</p>
            <p className="text-lg font-black text-indigo-600 dark:text-indigo-400">
              {formatILS(taxHarvesting.estimatedRefundILS)}
            </p>
          </div>
          <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-900/50">
            <p className="text-[11px] text-gray-500">ימים עד סוף שנת המס</p>
            <p className="text-lg font-black text-amber-600 dark:text-amber-400">
              {taxHarvesting.daysUntilYearEnd} ימים
            </p>
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* SECTION 4: Passive ETF vs. Active Individual Stocks      */}
      {/* ======================================================== */}
      <section className="bg-white dark:bg-gray-800/80 rounded-2xl sm:rounded-3xl border border-gray-100 dark:border-gray-700/60 p-4 sm:p-6 space-y-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-black text-gray-900 dark:text-white flex items-center gap-2">
              <PieChart className="w-5 h-5 text-indigo-500" />
              4. איזון תעודות סל (פסיבי) מול מניות אקטיביות (Core vs. Satellite)
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              החלק הפסיבי נותן שקט וצמיחה ארוכת טווח; החלק האקטיבי הוא לבחירות ממוקדות.
            </p>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto bg-gray-50 dark:bg-gray-900/60 px-3.5 py-2 rounded-2xl border border-gray-200 dark:border-gray-700">
            <Sliders className="w-4 h-4 text-indigo-500 shrink-0" />
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300 shrink-0">יעד תעודות סל:</span>
            <input
              type="range"
              min={20}
              max={100}
              step={5}
              value={targetEtfPercent}
              onChange={(e) => handleSaveTargetEtf(Number(e.target.value))}
              className="flex-1 sm:w-24 h-8 accent-indigo-600"
            />
            <span className="text-xs font-black text-indigo-600 dark:text-indigo-400 w-10 text-left shrink-0">
              {targetEtfPercent}%
            </span>
          </div>
        </div>

        {/* Visual Split Bar (Equities only) */}
        <div className="space-y-2">
          <div className="h-7 w-full rounded-2xl overflow-hidden bg-gray-100 dark:bg-gray-700 flex">
            <div
              style={{ width: `${cs.etfPercentOfEquities}%` }}
              className="bg-blue-600 h-full flex items-center justify-center text-[11px] font-black text-white transition-all overflow-hidden"
            >
              {cs.etfPercentOfEquities >= 12 && (
                <span className="truncate px-1">
                  {cs.etfPercentOfEquities}%<span className="hidden sm:inline"> תעודות סל (ETF)</span>
                </span>
              )}
            </div>
            <div
              style={{ width: `${cs.activePercentOfEquities}%` }}
              className="bg-purple-600 h-full flex items-center justify-center text-[11px] font-black text-white transition-all overflow-hidden"
            >
              {cs.activePercentOfEquities >= 12 && (
                <span className="truncate px-1">
                  {cs.activePercentOfEquities}%<span className="hidden sm:inline"> מניות אקטיביות</span>
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="p-3.5 rounded-2xl bg-blue-50/60 dark:bg-blue-950/20 border border-blue-200/50 dark:border-blue-800/40">
              <p className="text-[11px] font-bold text-blue-700 dark:text-blue-300">
                תעודות סל ומדדים (Core)
              </p>
              <p className="text-xl font-black text-gray-900 dark:text-white mt-0.5">
                {cs.etfPercentOfEquities}%{' '}
                <span className="text-xs font-medium text-gray-500">(יעד {targetEtfPercent}%)</span>
              </p>
              <p className="text-xs text-gray-500 mt-0.5">
                {formatILS(cs.etfValueILS)} • {cs.etfHoldings.length} קרנות
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-purple-50/60 dark:bg-purple-950/20 border border-purple-200/50 dark:border-purple-800/40">
              <p className="text-[11px] font-bold text-purple-700 dark:text-purple-300">
                מניות בודדות אקטיביות (Satellite)
              </p>
              <p className="text-xl font-black text-gray-900 dark:text-white mt-0.5">
                {cs.activePercentOfEquities}%{' '}
                <span className="text-xs font-medium text-gray-500">(יעד {100 - targetEtfPercent}%)</span>
              </p>
              <p className="text-xs text-gray-500 mt-0.5">
                {formatILS(cs.activeStocksValueILS)} • {cs.activeHoldings.length} מניות
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/50 dark:border-emerald-800/40">
              <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                כרית נזילות (מזומן + כספיות)
              </p>
              <p className="text-xl font-black text-gray-900 dark:text-white mt-0.5">
                {cs.cashAndMoneyMarketPercentOfTotal}%{' '}
                <span className="text-xs font-medium text-gray-500">מההון הכולל</span>
              </p>
              <p className="text-xs text-gray-500 mt-0.5">{formatILS(cs.cashAndMoneyMarketILS)}</p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-900/50 text-xs text-gray-700 dark:text-gray-300">
            {Math.abs(etfDeltaILS) < 1500 ? (
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                ✓ התיק שלך מאוזן מצוין סביב היעד של {targetEtfPercent}% תעודות סל / {100 - targetEtfPercent}% מניות אקטיביות.
              </span>
            ) : etfDeltaILS > 0 ? (
              <span>
                כדי להגיע ליעד של <strong>{targetEtfPercent}% תעודות סל</strong>, מומלץ להפנות את ההפקדות הקרובות (כ-<strong>{formatILS(etfDeltaILS)}</strong>) לתעודות סל מחקות מדד.
              </span>
            ) : (
              <span>
                החלק של תעודות הסל גבוה מהיעד שלך בכ-<strong>{formatILS(Math.abs(etfDeltaILS))}</strong> (שמרני ורגוע יותר מהיעד שהגדרת).
              </span>
            )}
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* SECTION 5: Account Security & 2FA Checklist for 2027     */}
      {/* ======================================================== */}
      <section className="bg-white dark:bg-gray-800/80 rounded-2xl sm:rounded-3xl border border-gray-100 dark:border-gray-700/60 p-4 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base sm:text-lg font-black text-gray-900 dark:text-white flex items-center gap-2">
              <Lock className="w-5 h-5 text-amber-500" />
              5. צ&apos;קליסט אבטחת חשבונות ואימות דו-שלבי (2FA) לקראת {review.targetYear}
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              הגנה מפני פישינג והשתלטות על חשבונות מסחר — סמן כל בדיקה שווידאת (נשמר עם תאריך אימות).
            </p>
          </div>
          <span className="text-xs font-black px-3 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 self-start sm:self-auto shrink-0">
            {checkedSecurityCount}/{securityChecks.length} הושלמו
          </span>
        </div>

        <div className="space-y-2">
          {securityChecks.map((item) => (
            <label
              key={item.key}
              className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition-colors ${
                item.checked
                  ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/50'
                  : 'bg-gray-50/70 dark:bg-gray-900/30 border-gray-200/70 dark:border-gray-700/60 hover:bg-gray-100/70 dark:hover:bg-gray-800/60'
              }`}
            >
              <input
                type="checkbox"
                checked={item.checked}
                onChange={() => handleToggleSecurity(item)}
                className="mt-0.5 w-5 h-5 accent-emerald-600 rounded shrink-0"
              />
              <div className="flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                    {item.category}
                  </span>
                  <span
                    className={`text-xs font-bold ${
                      item.checked ? 'line-through text-gray-400' : 'text-gray-900 dark:text-white'
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
                {item.lastCheckedAt && (
                  <p className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-1">
                    אומת לאחרונה: {new Date(item.lastCheckedAt).toLocaleDateString('he-IL')}
                  </p>
                )}
              </div>
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}
