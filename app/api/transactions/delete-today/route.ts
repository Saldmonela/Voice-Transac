import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function DELETE(req: NextRequest) {
  try {
    // Get today's date range
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    // Delete all transactions from today
    const deleted = await prisma.transaction.deleteMany({
      where: {
        createdAt: {
          gte: today,
          lt: tomorrow,
        },
      },
    });

    console.log(`[API] Deleted ${deleted.count} transactions from today`);
    
    return NextResponse.json({ 
      success: true, 
      count: deleted.count,
      message: `${deleted.count} transaksi hari ini dihapus`
    });
  } catch (error: any) {
    console.error('Delete all error:', error);
    return NextResponse.json({ error: 'Failed to delete transactions' }, { status: 500 });
  }
}
