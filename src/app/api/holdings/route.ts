import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { syncHoldings, getPortfolioStats, calculateCashBalance, isExpiredOptionSecurity } from '@/lib/holdings';
import { US_SECURITY_IDS } from '@/lib/excel/meitavParser';
import { requireApiAuth } from '@/lib/auth';

// Ensure DB repair + deduplication + FIFO sync runs automatically at least once per server instance
let initialSyncCompleted = false;

// GET - Fetch all holdings with optional recalculation
export async function GET(request: NextRequest) {
  const authError = await requireApiAuth();
  if (authError) return authError;

  try {
    const searchParams = request.nextUrl.searchParams;
    const refresh = searchParams.get('refresh') === 'true';

    // Run deep sync on explicit refresh or automatically on initial load of this instance
    if (refresh || !initialSyncCompleted) {
      await syncHoldings();
      initialSyncCompleted = true;
    }

    // Fetch holdings and cash balance in parallel
    const [holdings, cashBalance] = await Promise.all([
      prisma.holding.findMany({
        orderBy: { symbol: 'asc' },
      }),
      calculateCashBalance(),
    ]);

    // Filter out any expired options or closed zero-quantity entries
    const activeHoldings = holdings.filter(
      h => h.quantity > 0.0001 && !isExpiredOptionSecurity(h.symbol, h.name) && !US_SECURITY_IDS[h.symbol]
    );

    // If lingering expired options or legacy numeric IDs were found in DB, trigger full sync asynchronously
    if (activeHoldings.length !== holdings.length) {
      syncHoldings().catch(console.error);
    }

    // Get portfolio stats and deposits (reusing clean active holdings)
    const stats = await getPortfolioStats(activeHoldings);

    return NextResponse.json({
      success: true,
      data: {
        holdings: activeHoldings,
        cashBalance,
        deposits: stats.deposits,
        stats: {
          totalCost: stats.totalCost,
          totalHoldings: stats.totalHoldings,
          totalCommissions: stats.totalCommissions,
          totalDividends: stats.totalDividends,
          totalDepositsILS: stats.deposits.totalDepositsILS,
          totalWithdrawalsILS: stats.deposits.totalWithdrawalsILS,
          netDepositsILS: stats.deposits.netDepositsILS,
        },
      },
    });
  } catch (error) {
    console.error('Error fetching holdings:', error);
    return NextResponse.json(
      { success: false, error: 'שגיאה בטעינת האחזקות' },
      { status: 500 }
    );
  }
}

// POST - Force recalculate all holdings
export async function POST() {
  const authError = await requireApiAuth();
  if (authError) return authError;

  try {
    await syncHoldings();

    const holdings = await prisma.holding.findMany({
      orderBy: { symbol: 'asc' },
    });

    return NextResponse.json({
      success: true,
      message: 'האחזקות חושבו מחדש בהצלחה',
      data: { holdings },
    });
  } catch (error) {
    console.error('Error recalculating holdings:', error);
    return NextResponse.json(
      { success: false, error: 'שגיאה בחישוב האחזקות' },
      { status: 500 }
    );
  }
}
