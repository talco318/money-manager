import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireApiAuth } from '@/lib/auth';

// GET - List all manual/external money market lots
export async function GET() {
  const authError = await requireApiAuth();
  if (authError) return authError;

  try {
    const lots = await prisma.moneyMarketLot.findMany({
      orderBy: { buyDate: 'asc' },
    });
    return NextResponse.json({ success: true, data: lots });
  } catch (error) {
    console.error('Error fetching money market lots:', error);
    return NextResponse.json({ success: true, data: [] });
  }
}

// POST - Add a new money market fund lot (e.g. Discount Bank)
export async function POST(request: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;

  try {
    const body = await request.json();
    const {
      institution = 'בנק דיסקונט',
      fundNumber,
      fundName,
      buyDate,
      investedAmountILS,
      currentValueILS,
      managementFeePct = 0.15,
      includeInNetWorth = true,
      notes,
    } = body;

    if (!fundName || !buyDate || !investedAmountILS || !currentValueILS) {
      return NextResponse.json(
        { success: false, error: 'יש למלא שם קרן, תאריך רכישה, עלות מקורית ושווי נוכחי' },
        { status: 400 }
      );
    }

    const parsedDate = new Date(buyDate);
    if (isNaN(parsedDate.getTime())) {
      return NextResponse.json(
        { success: false, error: 'תאריך רכישה לא תקין' },
        { status: 400 }
      );
    }

    const created = await prisma.moneyMarketLot.create({
      data: {
        institution: String(institution).trim(),
        fundNumber: String(fundNumber || '5117700').trim(),
        fundName: String(fundName).trim(),
        buyDate: parsedDate,
        investedAmountILS: Math.abs(Number(investedAmountILS)),
        currentValueILS: Math.abs(Number(currentValueILS)),
        managementFeePct: Number(managementFeePct) || 0.15,
        includeInNetWorth: Boolean(includeInNetWorth),
        notes: notes ? String(notes).trim() : null,
      },
    });

    return NextResponse.json({ success: true, data: created });
  } catch (error) {
    console.error('Error creating money market lot:', error);
    return NextResponse.json(
      { success: false, error: 'שגיאה בשמירת הקרן הכספית' },
      { status: 500 }
    );
  }
}

// PATCH - Update an existing money market lot (e.g. update current value)
export async function PATCH(request: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;

  try {
    const body = await request.json();
    const { id, currentValueILS, investedAmountILS, buyDate, managementFeePct, includeInNetWorth } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: 'חסר מזהה רשומה' }, { status: 400 });
    }

    const updated = await prisma.moneyMarketLot.update({
      where: { id },
      data: {
        ...(currentValueILS !== undefined && { currentValueILS: Math.abs(Number(currentValueILS)) }),
        ...(investedAmountILS !== undefined && { investedAmountILS: Math.abs(Number(investedAmountILS)) }),
        ...(buyDate !== undefined && { buyDate: new Date(buyDate) }),
        ...(managementFeePct !== undefined && { managementFeePct: Number(managementFeePct) }),
        ...(includeInNetWorth !== undefined && { includeInNetWorth: Boolean(includeInNetWorth) }),
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Error updating money market lot:', error);
    return NextResponse.json({ success: false, error: 'שגיאה בעדכון הקרן' }, { status: 500 });
  }
}

// DELETE - Remove a money market lot
export async function DELETE(request: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'חסר מזהה למחיקה' }, { status: 400 });
    }

    await prisma.moneyMarketLot.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting money market lot:', error);
    return NextResponse.json({ success: false, error: 'שגיאה במחיקת הקרן' }, { status: 500 });
  }
}

