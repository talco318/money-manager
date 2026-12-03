import prisma from '@/lib/prisma';
import {
  US_SECURITY_IDS,
  formatIsraelDate,
  canonicalizeSymbolForHash,
} from '@/lib/excel/meitavParser';
import { resolveForeignTickerByName } from '@/lib/market/yahooFinance';

/**
 * Determine structurally (without any hardcoded ticker list) whether a transaction is USD-denominated
 */
function isUsdTransactionStructurally(tx: {
  symbol?: string | null;
  currency?: string | null;
  rawType?: string | null;
  totalAmountUSD?: number | null;
}): boolean {
  const sym = (tx.symbol || '').toUpperCase().trim();
  const rt = tx.rawType || '';
  if (Math.abs(tx.totalAmountUSD || 0) > 0) return true;
  if (rt.includes('חול') || rt.includes('מטח')) return true;
  // Alphabetic ticker (e.g. AAPL, PLTR, BRK.B, QQQ) that is not ILS
  if (sym && /^[A-Z][A-Z0-9.-]{0,6}$/.test(sym) && sym !== 'ILS') return true;
  if (!/^\d+$/.test(sym) && (tx.currency || '').toUpperCase() === 'USD') return true;
  return false;
}

export function isExpiredOptionSecurity(
  symbol: string | null | undefined,
  name: string | null | undefined,
  rawType?: string | null
): boolean {
  const sym = (symbol || '').trim();
  const nm = (name || '').trim();
  const rt = (rawType || '').trim();
  return (
    rt.includes('מעוף') ||
    sym === '83135707' ||
    sym === '83172544' ||
    sym === '86542701' ||
    /^8[36]\d{6}$/.test(sym) ||
    nm.includes('מעוף') ||
    /^[תPC]\s*0*\d{3,5}[A-Z]\d{2,4}/i.test(nm) ||
    /^(P|C)\d{4,6}/i.test(nm)
  );
}

interface HoldingData {
  symbol: string;
  name: string;
  quantity: number;
  avgPrice: number;
  totalCost: number;
  currency: string;
}

interface TransactionForCalculation {
  id: string;
  date: Date;
  type: string;
  symbol: string | null;
  name: string | null;
  quantity: number | null;
  price: number | null;
  currency: string;
}

/**
 * Calculate holdings from all transactions using FIFO method
 * Returns a map of symbol -> holding data
 */
export async function calculateHoldings(): Promise<Map<string, HoldingData>> {
  // Fetch all relevant transactions, ordered by date
  const transactions = await prisma.transaction.findMany({
    where: {
      type: { in: ['buy', 'sell', 'split', 'capital_reduction', 'stock_dividend'] },
      symbol: { not: null },
    },
    orderBy: [
      { date: 'asc' },
      { createdAt: 'asc' },
    ],
    select: {
      id: true,
      date: true,
      type: true,
      rawType: true,
      symbol: true,
      name: true,
      quantity: true,
      price: true,
      currency: true,
      commission: true,
      additionalFees: true,
      totalAmountUSD: true,
      totalAmountILS: true,
      createdAt: true,
    },
  });

  // Intra-day ordering: For transactions on the same date, always process buys/splits before sells.
  // This guarantees that day-trades (bought and sold same day) or options that were closed
  // have the required lots to sell from and cleanly resolve to 0 holdings.
  const TYPE_PRIORITY: Record<string, number> = {
    split: 1,
    stock_dividend: 1,
    buy: 2,
    capital_reduction: 3,
    sell: 4,
  };

  transactions.sort((a, b) => {
    const dateA = formatIsraelDate(a.date);
    const dateB = formatIsraelDate(b.date);
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    const pA = TYPE_PRIORITY[a.type] || 5;
    const pB = TYPE_PRIORITY[b.type] || 5;
    if (pA !== pB) return pA - pB;
    const timeDiff = a.date.getTime() - b.date.getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  // Group transactions by symbol
  const holdingsMap = new Map<string, HoldingData>();
  
  // FIFO lots for each symbol: array of { quantity, price }
  const lotsMap = new Map<string, Array<{ quantity: number; price: number }>>();

  for (const tx of transactions) {
    if (
      !tx.symbol || 
      tx.quantity === null || 
      tx.quantity === undefined ||
      tx.type === 'currency_exchange' ||
      tx.type === 'deposit' ||
      tx.type === 'withdrawal' ||
      tx.type === 'dividend' ||
      tx.type === 'tax' ||
      tx.type === 'fee' ||
      tx.symbol.toUpperCase() === 'USD' ||
      tx.symbol.toUpperCase() === 'ILS' ||
      tx.symbol === '99028' ||
      ['9993983', '9992983', '9992985', '9992975', '9999905', '900', 'TAX_ILS'].includes(tx.symbol) ||
      isExpiredOptionSecurity(tx.symbol, tx.name, tx.rawType)
    ) continue;

    const rawSymUpper = tx.symbol.toUpperCase().replace(/\.US$/i, '').trim();
    const symbol = US_SECURITY_IDS[rawSymUpper] || rawSymUpper;
    const quantity = Math.abs(tx.quantity);
    const price = tx.price || 0;
    const isUSD = isUsdTransactionStructurally({ ...tx, symbol });
    const effectiveCurrency = isUSD ? 'USD' : 'ILS';

    // Initialize if needed
    if (!lotsMap.has(symbol)) {
      lotsMap.set(symbol, []);
    }
    if (!holdingsMap.has(symbol)) {
      holdingsMap.set(symbol, {
        symbol,
        name: tx.name || symbol,
        quantity: 0,
        avgPrice: 0,
        totalCost: 0,
        currency: effectiveCurrency,
      });
    }

    const lots = lotsMap.get(symbol)!;
    const holding = holdingsMap.get(symbol)!;
    holding.currency = effectiveCurrency;

    if (tx.type === 'buy') {
      // Match Meitav Trade's purchase cost basis ("עלות הרכישה"):
      // Include buy commissions by using actual total cash paid (totalAmountUSD / totalAmountILS) when present
      let lotTotalCost = quantity * price;
      if (effectiveCurrency === 'USD' && tx.totalAmountUSD && Math.abs(tx.totalAmountUSD) > 0) {
        lotTotalCost = Math.abs(tx.totalAmountUSD);
      } else if (effectiveCurrency === 'ILS' && tx.totalAmountILS && Math.abs(tx.totalAmountILS) > 0) {
        lotTotalCost = Math.abs(tx.totalAmountILS);
      } else if ((tx.commission || 0) + (tx.additionalFees || 0) > 0) {
        lotTotalCost = quantity * price + (tx.commission || 0) + (tx.additionalFees || 0);
      }
      const unitCost = quantity > 0 ? lotTotalCost / quantity : price;

      // Add a new lot
      lots.push({ quantity, price: unitCost });
      
      // Update holding totals
      holding.quantity += quantity;
      holding.totalCost += lotTotalCost;
      holding.avgPrice = holding.quantity > 0 ? holding.totalCost / holding.quantity : 0;
      
      // Update name if we have a better one
      if (tx.name && tx.name !== symbol) {
        holding.name = tx.name;
      }
    } else if (tx.type === 'sell') {
      // FIFO: remove from oldest lots first
      let remainingToSell = quantity;
      let costBasisSold = 0;

      while (remainingToSell > 0 && lots.length > 0) {
        const oldestLot = lots[0];
        
        if (oldestLot.quantity <= remainingToSell) {
          // Sell entire lot
          costBasisSold += oldestLot.quantity * oldestLot.price;
          remainingToSell -= oldestLot.quantity;
          lots.shift(); // Remove the lot
        } else {
          // Partial sell from this lot
          costBasisSold += remainingToSell * oldestLot.price;
          oldestLot.quantity -= remainingToSell;
          remainingToSell = 0;
        }
      }

      // Update holding totals
      holding.quantity -= quantity;
      holding.totalCost -= costBasisSold;
      
      // Ensure non-negative values
      if (holding.quantity < 0.0001) {
        holding.quantity = 0;
        holding.totalCost = 0;
        holding.avgPrice = 0;
        lots.length = 0; // Clear any lot rounding residues
      } else {
        holding.totalCost = Math.max(0, holding.totalCost);
        holding.avgPrice = holding.totalCost / holding.quantity;
      }
    } else if (tx.type === 'split' || tx.type === 'stock_dividend') {
      // Stock split / bonus shares / dividend in shares
      // These ADD shares with $0 cost basis
      // The new shares are "free" so they reduce the average cost
      lots.push({ quantity, price: 0 });
      
      holding.quantity += quantity;
      // Total cost stays the same, but avg price decreases
      holding.avgPrice = holding.quantity > 0 ? holding.totalCost / holding.quantity : 0;
      
      console.log(`Split/Bonus: ${symbol} added ${quantity} shares, new total: ${holding.quantity}, new avg: ${holding.avgPrice.toFixed(2)}`);
      
      // Update name if we have a better one
      if (tx.name && tx.name !== symbol) {
        holding.name = tx.name;
      }
    } else if (tx.type === 'capital_reduction') {
      // Capital reduction removes shares without selling
      // This is like a reverse split or share cancellation
      let remainingToRemove = quantity;
      let costBasisRemoved = 0;

      while (remainingToRemove > 0 && lots.length > 0) {
        const oldestLot = lots[0];
        
        if (oldestLot.quantity <= remainingToRemove) {
          costBasisRemoved += oldestLot.quantity * oldestLot.price;
          remainingToRemove -= oldestLot.quantity;
          lots.shift();
        } else {
          costBasisRemoved += remainingToRemove * oldestLot.price;
          oldestLot.quantity -= remainingToRemove;
          remainingToRemove = 0;
        }
      }

      holding.quantity -= quantity;
      holding.totalCost -= costBasisRemoved;
      
      if (holding.quantity < 0.0001) {
        holding.quantity = 0;
        holding.totalCost = 0;
        holding.avgPrice = 0;
        lots.length = 0;
      } else {
        holding.totalCost = Math.max(0, holding.totalCost);
        holding.avgPrice = holding.totalCost / holding.quantity;
      }
      
      console.log(`Capital reduction: ${symbol} removed ${quantity} shares, new total: ${holding.quantity}`);
    }
  }

  // Filter out holdings with zero quantity and expired options/derivatives
  const activeHoldings = new Map<string, HoldingData>();
  for (const [symbol, holding] of holdingsMap) {
    if (isExpiredOptionSecurity(symbol, holding.name)) {
      continue;
    }

    if (holding.quantity > 0.0001) {
      // Disambiguate Alphabet Class A vs Class C display names cleanly
      if (symbol === 'GOOG' && holding.name.toLowerCase().includes('alphabet')) {
        holding.name = 'Alphabet Inc (GOOG)';
      } else if (symbol === 'GOOGL' && holding.name.toLowerCase().includes('alphabet')) {
        holding.name = 'Alphabet Inc (GOOGL)';
      }
      activeHoldings.set(symbol, holding);
    }
  }

  return activeHoldings;
}

/**
 * Automatically repair any legacy transactions that were imported with older buggy mapping
 * (e.g. Israeli ETFs mapped to US tickers VOO/SPY/ACWI/EEM, or prices divided by 3.6).
 */
export async function repairLegacyTransactions(): Promise<number> {
  try {
    const legacyTransactions = await prisma.transaction.findMany({
      where: {
        OR: [
          { symbol: { in: ['VOO', 'SPY', 'ACWI', 'EEM', 'TA125.TA', 'BKIR.TA'] } },
          { name: { contains: 'SPX 500' } },
          { name: { contains: 'S&P500' } },
          { name: { contains: 'MSCI' } },
          { name: { contains: 'ת"א 125' } },
          { name: { contains: 'בנק ישר' } },
        ],
      },
    });

    let repairedCount = 0;

    for (const tx of legacyTransactions) {
      let targetSymbol: string | null = null;
      let targetCurrency: string = tx.currency;
      const name = tx.name || '';
      const sym = tx.symbol || '';

      if (sym === 'VOO' || name.includes('SPX 500')) {
        targetSymbol = '1159250';
        targetCurrency = 'ILS';
      } else if (sym === 'SPY' || name.includes('אינ.חוץS&P500') || name.includes('אינ.חוץ S&P500')) {
        targetSymbol = '1183441';
        targetCurrency = 'ILS';
      } else if (sym === 'ACWI' || name.includes('MSCIACW') || name.includes('MS ACWI')) {
        targetSymbol = '1159235';
        targetCurrency = 'ILS';
      } else if (sym === 'EEM' || name.includes('MSCI EM')) {
        targetSymbol = '1159169';
        targetCurrency = 'ILS';
      } else if (sym === 'TA125.TA' || name.includes('ת"א 125')) {
        targetSymbol = '1238203';
        targetCurrency = 'ILS';
      } else if (sym === 'BKIR.TA' || name.includes('בנק ישר')) {
        targetSymbol = '1148949';
        targetCurrency = 'ILS';
      }

      if (targetSymbol) {
        let targetPrice = tx.price;
        // If price was divided by 3.6 during legacy import, restore real price from totalAmountILS / quantity
        if (tx.totalAmountILS && tx.quantity && tx.quantity > 0) {
          const truePrice = Math.abs(tx.totalAmountILS / tx.quantity);
          if (tx.price && Math.abs(tx.price * 3.6 - truePrice) < 5) {
            targetPrice = Math.round(truePrice * 100) / 100;
          }
        }

        await prisma.transaction.update({
          where: { id: tx.id },
          data: {
            symbol: targetSymbol,
            currency: targetCurrency,
            price: targetPrice,
          },
        });
        repairedCount++;
      }
    }

    // Repair negative cash transfers ("העברה מזומן בשח" with negative totalAmountILS) that were stored as 'deposit' instead of 'withdrawal'
    const negativeDeposits = await prisma.transaction.updateMany({
      where: {
        type: 'deposit',
        OR: [
          { totalAmountILS: { lt: 0 } },
          { name: { contains: 'העברה ל:' } },
        ],
      },
      data: {
        type: 'withdrawal',
      },
    });
    repairedCount += negativeDeposits.count;

    // Repair any Alphabet transactions with security number 60032877 that were mapped to NVDA
    const repairedAlphabet = await prisma.transaction.updateMany({
      where: {
        symbol: 'NVDA',
        name: { contains: 'Alphabet' },
      },
      data: {
        symbol: 'GOOGL',
        currency: 'USD',
      },
    });
    repairedCount += repairedAlphabet.count;

    // Repair Alphabet Class C transactions with security number 60354768 to GOOG
    const repairedGoogC = await prisma.transaction.updateMany({
      where: {
        name: { contains: '60354768' },
        symbol: { not: 'GOOG' },
      },
      data: {
        symbol: 'GOOG',
        currency: 'USD',
      },
    });
    repairedCount += repairedGoogC.count;

    // Canonicalize all Meitav domestic numeric IDs for US stocks (e.g. 119636 -> NVDA, 112243 -> QQQ, 20001058 -> UBER)
    await Promise.all(
      Object.entries(US_SECURITY_IDS).map(async ([numericId, usTicker]) => {
        const res = await prisma.transaction.updateMany({
          where: { symbol: numericId },
          data: { symbol: usTicker, currency: 'USD' },
        });
        repairedCount += res.count;
      })
    );

    // Fix any foreign currency transactions that were mistakenly tagged as 'ILS' (without hardcoded ticker sets)
    const repairedUsdCurrency = await prisma.transaction.updateMany({
      where: {
        currency: 'ILS',
        OR: [
          { rawType: { contains: 'חול' } },
          { rawType: { contains: 'מטח' } },
          { totalAmountUSD: { gt: 0 } },
          { totalAmountUSD: { lt: 0 } },
        ],
      },
      data: {
        currency: 'USD',
      },
    });
    repairedCount += repairedUsdCurrency.count;

    // Dynamically resolve any future foreign stock whose symbol is still a numeric Meitav ID (via Yahoo Finance Search)
    const unresolvedForeign = await prisma.transaction.findMany({
      where: {
        currency: 'USD',
        type: { in: ['buy', 'sell', 'split', 'stock_dividend', 'capital_reduction'] },
        symbol: { not: null },
      },
      select: { id: true, symbol: true, name: true },
    });

    const numericForeignGroups = new Map<string, { name: string; ids: string[] }>();
    for (const row of unresolvedForeign) {
      const s = (row.symbol || '').trim();
      if (/^\d{5,9}$/.test(s) && s !== '99028' && row.name) {
        const existing = numericForeignGroups.get(s);
        if (existing) {
          existing.ids.push(row.id);
        } else {
          numericForeignGroups.set(s, { name: row.name, ids: [row.id] });
        }
      }
    }

    for (const [, group] of numericForeignGroups) {
      const resolvedTicker = await resolveForeignTickerByName(group.name);
      if (resolvedTicker) {
        const updated = await prisma.transaction.updateMany({
          where: { id: { in: group.ids } },
          data: { symbol: resolvedTicker, currency: 'USD' },
        });
        repairedCount += updated.count;
      }
    }

    // Convert any legacy 'מס ששולם' / 'זיכוי מס' rows with non-zero ILS cash flow into canonical TAX_ILS tax entries
    await prisma.transaction.updateMany({
      where: {
        symbol: { in: ['9993983', '9992983'] },
        OR: [{ totalAmountILS: { gt: 0 } }, { totalAmountILS: { lt: 0 } }],
        name: { contains: 'מס' },
      },
      data: {
        type: 'tax',
        symbol: 'TAX_ILS',
        currency: 'ILS',
      },
    });

    // Remove any internal zero-cash Meitav tax-shield / bank sweep pseudo-transactions
    const deletedInternalTax = await prisma.transaction.deleteMany({
      where: {
        symbol: { not: 'TAX_ILS' },
        OR: [
          { symbol: { in: ['9993983', '9992983', '9992985', '9992975', '9999905'] } },
          { name: { contains: 'מגן מס' } },
          { name: { contains: 'מס לשלם' } },
          { name: { contains: 'מס עתידי' } },
          { name: { contains: 'איפוס מגן מס' } },
          { name: { contains: 'פח"ק בבנק' } },
        ],
      },
    });
    repairedCount += deletedInternalTax.count;

    if (repairedCount > 0) {
      console.log(`Repaired ${repairedCount} legacy transactions in database`);
    }

    // Delete any lingering holding records for expired options or numeric US security IDs
    await prisma.holding.deleteMany({
      where: {
        OR: [
          { symbol: { in: ['83135707', '83172544', '86542701', ...Object.keys(US_SECURITY_IDS)] } },
          { symbol: { startsWith: '831' } },
          { symbol: { startsWith: '865' } },
          { name: { contains: '01360M' } },
          { name: { contains: '001330M' } },
          { name: { contains: 'מעוף' } },
        ],
      },
    });

    return repairedCount;
  } catch (error) {
    console.error('Error during legacy transaction repair:', error);
    return 0;
  }
}

/**
 * Automatically find and remove duplicate transactions based on their unique financial signature:
 * (date, type, symbol, currency, quantity, totalAmount).
 * Keeps the oldest/primary record and removes duplicate records created by overlapping imports.
 */
export async function deduplicateTransactions(): Promise<{ removedCount: number }> {
  try {
    const allTransactions = await prisma.transaction.findMany({
      orderBy: [
        { date: 'asc' },
        { createdAt: 'asc' },
      ],
      select: {
        id: true,
        date: true,
        type: true,
        rawType: true,
        symbol: true,
        name: true,
        currency: true,
        quantity: true,
        price: true,
        totalAmountUSD: true,
        totalAmountILS: true,
        createdAt: true,
      },
    });

    const seenSignatures = new Map<string, { id: string; symbol: string | null }>();
    const duplicateIds: string[] = [];

    for (const tx of allTransactions) {
      // NEVER delete legitimate multiple option contracts/day-trades or bonus split events:
      if (
        isExpiredOptionSecurity(tx.symbol, tx.name, tx.rawType) ||
        tx.type === 'split' ||
        tx.type === 'stock_dividend'
      ) {
        continue;
      }

      const dateStr = formatIsraelDate(tx.date);
      const rawTotalUSD = Math.abs(tx.totalAmountUSD || 0);
      const rawTotalILS = Math.abs(tx.totalAmountILS || 0);
      const effectiveCurrency = rawTotalUSD > 0 ? 'USD' : (tx.currency || 'USD');

      let effectiveType = tx.type;
      if (effectiveType === 'deposit' && (tx.totalAmountILS || 0) < 0) {
        effectiveType = 'withdrawal';
      }

      const symbol = canonicalizeSymbolForHash(
        tx.symbol,
        effectiveType,
        effectiveCurrency,
        tx.totalAmountUSD
      );
      const quantity = Math.abs(tx.quantity || 0).toFixed(3);
      const total = Math.round(rawTotalUSD > 0 ? rawTotalUSD : rawTotalILS);

      const signature = `${dateStr}_${effectiveType}_${symbol}_${effectiveCurrency}_${quantity}_${total}`;

      const existing = seenSignatures.get(signature);
      if (existing) {
        // For USD dividends/taxes, prefer keeping the row with a specific stock symbol (e.g. MSFT) over generic '99028'
        const existingIsGeneric = !existing.symbol || existing.symbol === '99028' || existing.symbol === 'USD';
        const currentHasTicker = Boolean(tx.symbol && tx.symbol !== '99028' && tx.symbol !== 'USD');
        if (symbol === 'USD_DIV_TAX' && existingIsGeneric && currentHasTicker) {
          duplicateIds.push(existing.id);
          seenSignatures.set(signature, { id: tx.id, symbol: tx.symbol });
        } else {
          duplicateIds.push(tx.id);
        }
      } else {
        seenSignatures.set(signature, { id: tx.id, symbol: tx.symbol });
      }
    }

    if (duplicateIds.length > 0) {
      console.log(`Found ${duplicateIds.length} duplicate transactions to delete.`);
      // Delete duplicates in chunks of 500
      for (let i = 0; i < duplicateIds.length; i += 500) {
        const chunk = duplicateIds.slice(i, i + 500);
        await prisma.transaction.deleteMany({
          where: { id: { in: chunk } },
        });
      }
      console.log(`Successfully removed ${duplicateIds.length} duplicate transactions.`);
    }

    return { removedCount: duplicateIds.length };
  } catch (error) {
    console.error('Error during transaction deduplication:', error);
    return { removedCount: 0 };
  }
}

/**
 * Sync holdings table with calculated values
 * This updates the Holding table in the database
 */
export async function syncHoldings(): Promise<void> {
  // 1. Repair corrupted/legacy transactions FIRST so symbols, types, and currencies are canonical
  await repairLegacyTransactions();

  // 2. Deduplicate overlapping/duplicate transactions using canonical signatures
  await deduplicateTransactions();

  const calculatedHoldings = await calculateHoldings();

  // Get existing holdings from DB
  const existingHoldings = await prisma.holding.findMany();

  // Upsert each calculated holding in parallel
  await Promise.all(
    Array.from(calculatedHoldings.entries()).map(([symbol, holding]) =>
      prisma.holding.upsert({
        where: { symbol },
        create: {
          symbol: holding.symbol,
          name: holding.name,
          quantity: holding.quantity,
          avgPrice: holding.avgPrice,
          totalCost: holding.totalCost,
          currency: holding.currency,
        },
        update: {
          name: holding.name,
          quantity: holding.quantity,
          avgPrice: holding.avgPrice,
          totalCost: holding.totalCost,
          currency: holding.currency,
        },
      })
    )
  );

  // Delete holdings that no longer exist (sold completely or expired options)
  const calculatedSymbols = new Set(calculatedHoldings.keys());
  const idsToDelete = existingHoldings
    .filter(existing => !calculatedSymbols.has(existing.symbol))
    .map(existing => existing.id);

  if (idsToDelete.length > 0) {
    await prisma.holding.deleteMany({
      where: { id: { in: idsToDelete } },
    });
  }
}

/**
 * Get current cash balance from transactions
 */
export async function calculateCashBalance(): Promise<{ usd: number; ils: number }> {
  // Get the latest transaction with cash balance (from Meitav's "יתרה שקלית" column)
  const latestWithBalance = await prisma.transaction.findFirst({
    where: {
      cashBalance: { not: null },
    },
    orderBy: [
      { date: 'desc' },
      { createdAt: 'desc' },
    ],
    select: { cashBalance: true },
  });

  // Sum up USD transactions (foreign stock trades, foreign dividends, dividend taxes, currency exchanges)
  const usdTransactions = await prisma.transaction.aggregate({
    _sum: { totalAmountUSD: true },
  });

  const rawUSD = usdTransactions._sum.totalAmountUSD || 0;
  const rawILS = latestWithBalance?.cashBalance || 0;

  return {
    usd: Math.max(0, Number(rawUSD.toFixed(2))),
    ils: Number(rawILS.toFixed(2)),
  };
}

/**
 * Calculate total deposits, withdrawals, and net invested capital (in ILS)
 * from bank cash transfers ("העברה מזומן בשח") and manual deposit/withdrawal entries.
 */
export async function calculateDeposits(): Promise<{
  totalDepositsILS: number;
  totalWithdrawalsILS: number;
  netDepositsILS: number;
}> {
  const cashMovements = await prisma.transaction.findMany({
    where: {
      OR: [
        { type: { in: ['deposit', 'withdrawal'] } },
        { rawType: { contains: 'העברה מזומן' } },
      ],
    },
    select: {
      type: true,
      rawType: true,
      symbol: true,
      name: true,
      totalAmountILS: true,
      totalAmountUSD: true,
      quantity: true,
      price: true,
      currency: true,
    },
  });

  let totalDepositsILS = 0;
  let totalWithdrawalsILS = 0;

  for (const tx of cashMovements) {
    const rawType = (tx.rawType || '').trim();
    const name = (tx.name || '').trim();
    const sym = (tx.symbol || '').trim();

    // Skip internal tax-shield movements ("מגן מס", "מס עתידי", "מס לשלם", etc.)
    if (
      sym === '9993983' ||
      sym === '9992983' ||
      sym === '9992985' ||
      sym === '9992975' ||
      name.includes('מגן מס') ||
      name.includes('מס עתידי') ||
      name.includes('מס לשלם') ||
      name.includes('איפוס מגן מס') ||
      rawType.includes('דיבידנד') ||
      rawType.includes('מס')
    ) {
      continue;
    }

    let amountILS = tx.totalAmountILS ?? 0;

    // Fallback for manual deposit/withdrawal entries if totalAmountILS wasn't populated
    if (amountILS === 0 && tx.price && tx.quantity) {
      const rawVal = tx.price * tx.quantity;
      amountILS = tx.currency === 'USD' ? rawVal * 3.7 : rawVal;
    }

    if (amountILS === 0) continue;

    // If explicitly marked as withdrawal (or negative amount from Meitav's "העברה מזומן בשח")
    if (tx.type === 'withdrawal' || amountILS < 0 || name.includes('העברה ל:')) {
      totalWithdrawalsILS += Math.abs(amountILS);
    } else {
      totalDepositsILS += Math.abs(amountILS);
    }
  }

  const netDepositsILS = totalDepositsILS - totalWithdrawalsILS;

  return {
    totalDepositsILS: Number(totalDepositsILS.toFixed(2)),
    totalWithdrawalsILS: Number(totalWithdrawalsILS.toFixed(2)),
    netDepositsILS: Number(netDepositsILS.toFixed(2)),
  };
}

/**
 * Get portfolio summary statistics
 */
export async function getPortfolioStats(existingHoldings?: Array<{ totalCost: number }>) {
  const [commissions, dividends, deposits, holdings] = await Promise.all([
    prisma.transaction.aggregate({
      _sum: { commission: true, additionalFees: true },
    }),
    prisma.transaction.aggregate({
      where: { type: 'dividend' },
      _sum: { totalAmountUSD: true },
    }),
    calculateDeposits(),
    existingHoldings ? Promise.resolve(existingHoldings) : prisma.holding.findMany(),
  ]);

  const totalCost = holdings.reduce((sum, h) => sum + h.totalCost, 0);
  const totalHoldings = holdings.length;

  const totalCommissions = (commissions._sum.commission || 0) + (commissions._sum.additionalFees || 0);
  const totalDividends = Math.abs(dividends._sum.totalAmountUSD || 0);

  return {
    totalCost,
    totalHoldings,
    totalCommissions,
    totalDividends,
    deposits,
    holdings,
  };
}
