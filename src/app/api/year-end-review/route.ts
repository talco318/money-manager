import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireApiAuth } from '@/lib/auth';

export const DEFAULT_SECURITY_CHECKS = [
  {
    key: 'meitav_2fa',
    label: 'מיטב טרייד — סיסמה ייחודית חזקה + אימות דו-שלבי (2FA / SMS / אפליקציה)',
    category: 'ברוקר',
  },
  {
    key: 'discount_2fa',
    label: 'בנק דיסקונט (קרנות כספיות ועו"ש) — סיסמה ייחודית + זיהוי ביומטרי/דו-שלבי',
    category: 'בנק',
  },
  {
    key: 'google_2fa',
    label: 'חשבון Google (כניסה למערכת הזו ולמייל) — 2FA פעיל (Authenticator / Passkey)',
    category: 'מייל וגישה',
  },
  {
    key: 'password_manager',
    label: 'מנהל סיסמאות — אין שימוש בסיסמאות חוזרות, תאריכי לידה, ת"ז או טלפון',
    category: 'היגיינת סיסמאות',
  },
  {
    key: 'phishing_recovery',
    label: 'בדיקת מייל שחזור, מכשירים מחוברים והתראות משיכה/פעולות חריגות',
    category: 'הגנה מפריצה',
  },
];

// GET /api/year-end-review
export async function GET(request: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);
    const targetYear = Number(searchParams.get('targetYear') || new Date().getFullYear() + 1);

    const [lessons, audits, dbSecurity, settings] = await Promise.all([
      prisma.tradeLesson.findMany({ orderBy: { updatedAt: 'desc' } }),
      prisma.holdingAudit.findMany({
        where: { targetYear },
        orderBy: { symbol: 'asc' },
      }),
      prisma.securityCheckItem.findMany(),
      prisma.settings.findUnique({ where: { id: 'default' } }),
    ]);

    const dbSecMap = new Map(dbSecurity.map((s) => [s.key, s]));
    const securityChecks = DEFAULT_SECURITY_CHECKS.map((def) => {
      const existing = dbSecMap.get(def.key);
      return {
        key: def.key,
        label: existing?.label || def.label,
        category: def.category,
        checked: existing?.checked ?? false,
        lastCheckedAt: existing?.lastCheckedAt ? existing.lastCheckedAt.toISOString() : null,
        note: existing?.note || '',
      };
    });

    return NextResponse.json({
      lessons,
      audits,
      securityChecks,
      targetEtfPercent: settings?.targetEtfPercent ?? 80,
    });
  } catch (error) {
    console.error('Error fetching year-end review data:', error);
    return NextResponse.json({ error: 'Failed to fetch year-end review data' }, { status: 500 });
  }
}

// POST /api/year-end-review
export async function POST(request: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;

  try {
    const body = await request.json();
    const action = String(body.action || '');

    if (action === 'save_lesson') {
      const year = Number(body.year ?? 0);
      const symbol = String(body.symbol || '').trim().toUpperCase();
      if (!symbol) {
        return NextResponse.json({ error: 'Missing symbol' }, { status: 400 });
      }

      const lesson = await prisma.tradeLesson.upsert({
        where: { year_symbol: { year, symbol } },
        update: {
          entryReason: body.entryReason != null ? String(body.entryReason) : null,
          whatWorked: body.whatWorked != null ? String(body.whatWorked) : null,
          whatToAvoid: body.whatToAvoid != null ? String(body.whatToAvoid) : null,
          aiTakeaway: body.aiTakeaway != null ? String(body.aiTakeaway) : null,
        },
        create: {
          year,
          symbol,
          entryReason: body.entryReason != null ? String(body.entryReason) : null,
          whatWorked: body.whatWorked != null ? String(body.whatWorked) : null,
          whatToAvoid: body.whatToAvoid != null ? String(body.whatToAvoid) : null,
          aiTakeaway: body.aiTakeaway != null ? String(body.aiTakeaway) : null,
        },
      });

      return NextResponse.json({ lesson });
    }

    if (action === 'save_audit') {
      const targetYear = Number(body.targetYear || new Date().getFullYear() + 1);
      const symbol = String(body.symbol || '').trim().toUpperCase();
      const decision = String(body.decision || 'keep');
      const allowed = new Set(['keep', 'trim', 'exit', 'stop_loss']);
      if (!symbol || !allowed.has(decision)) {
        return NextResponse.json({ error: 'Invalid symbol or decision' }, { status: 400 });
      }

      const stopLossPrice =
        body.stopLossPrice != null && Number.isFinite(Number(body.stopLossPrice)) && Number(body.stopLossPrice) > 0
          ? Number(body.stopLossPrice)
          : null;

      const audit = await prisma.holdingAudit.upsert({
        where: { targetYear_symbol: { targetYear, symbol } },
        update: {
          decision,
          stopLossPrice,
          note: body.note != null ? String(body.note) : null,
        },
        create: {
          targetYear,
          symbol,
          decision,
          stopLossPrice,
          note: body.note != null ? String(body.note) : null,
        },
      });

      let createdAlert = null;
      if (body.createStopLossAlert && stopLossPrice && stopLossPrice > 0) {
        createdAlert = await prisma.alert.create({
          data: {
            symbol,
            name: body.name ? String(body.name) : symbol,
            type: 'price_below',
            targetPrice: stopLossPrice,
            isActive: true,
          },
        });
      }

      return NextResponse.json({ audit, createdAlert });
    }

    if (action === 'toggle_security') {
      const key = String(body.key || '').trim();
      const def = DEFAULT_SECURITY_CHECKS.find((d) => d.key === key);
      if (!key) {
        return NextResponse.json({ error: 'Missing key' }, { status: 400 });
      }
      const checked = Boolean(body.checked);
      const item = await prisma.securityCheckItem.upsert({
        where: { key },
        update: {
          checked,
          lastCheckedAt: checked ? new Date() : null,
          note: body.note != null ? String(body.note) : undefined,
        },
        create: {
          key,
          label: String(body.label || def?.label || key),
          checked,
          lastCheckedAt: checked ? new Date() : null,
          note: body.note != null ? String(body.note) : null,
        },
      });

      return NextResponse.json({ item });
    }

    if (action === 'save_target_etf') {
      const targetEtfPercent = Math.min(100, Math.max(0, Number(body.targetEtfPercent ?? 80)));
      const settings = await prisma.settings.upsert({
        where: { id: 'default' },
        update: { targetEtfPercent },
        create: {
          id: 'default',
          targetEtfPercent,
        },
      });
      return NextResponse.json({ targetEtfPercent: settings.targetEtfPercent });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    console.error('Error saving year-end review data:', error);
    return NextResponse.json({ error: 'Failed to save year-end review data' }, { status: 500 });
  }
}
