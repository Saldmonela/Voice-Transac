import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function GET() {
  try {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date();
    end.setHours(23, 59, 59, 999);

    const [salesAgg, purchaseAgg, debtAgg] = await Promise.all([
      prisma.transaction.aggregate({
        _sum: { amount: true },
        where: {
          type: 'SALE',
          createdAt: {
            gte: start,
            lte: end,
          },
        },
      }),
      prisma.transaction.aggregate({
        _sum: { amount: true },
        where: {
          type: 'PURCHASE',
          createdAt: {
            gte: start,
            lte: end,
          },
        },
      }),
      prisma.debt.aggregate({
        _sum: { amount: true },
        _count: { _all: true },
        where: { status: 'UNPAID' },
      }),
    ]);

    const sales = salesAgg._sum.amount || 0;
    const purchases = purchaseAgg._sum.amount || 0;
    const activeDebt = debtAgg._sum.amount || 0;
    const activeDebtors = debtAgg._count._all || 0;

    return NextResponse.json({
      sales,
      purchases,
      profit: sales - purchases,
      activeDebt,
      activeDebtors,
    });
  } catch (error) {
    console.error('Failed to fetch summary', error);
    return NextResponse.json({ error: 'Failed to fetch summary' }, { status: 500 });
  }
}
