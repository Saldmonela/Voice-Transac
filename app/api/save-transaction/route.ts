import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

interface ParsedTransaction {
  type: string;
  transactions: Array<{
    item_name: string | null;
    quantity: number | null;
    unit: string | null;
    price_per_unit: number | null;
    total_amount: number | null;
  }>;
  debt: {
    debtor_name: string | null;
    amount: number | null;
  };
  note: string | null;
  raw_text: string;
}

export async function POST(req: NextRequest) {
  try {
    const parsed: ParsedTransaction = await req.json();
    
    if (!parsed || !parsed.type) {
      return NextResponse.json({ error: 'Invalid data' }, { status: 400 });
    }

    const dbType = parsed.type.toUpperCase();
    
    // Calculate amount correctly
    let totalAmount: number;
    if (dbType === 'DEBT_ADD' || dbType === 'DEBT_PAYMENT') {
      totalAmount = parsed.debt?.amount || 0;
    } else {
      totalAmount = parsed.transactions?.reduce((sum, t) => sum + (t.total_amount || 0), 0) || 0;
    }

    const transaction = await prisma.transaction.create({
      data: {
        type: dbType,
        amount: totalAmount,
        rawText: parsed.raw_text || '',
        items: {
          create: (parsed.transactions || [])
            .filter(t => t.item_name)
            .map(t => ({
              name: t.item_name || 'Unknown',
              quantity: t.quantity || 1,
              unit: t.unit || 'pcs',
              pricePerUnit: t.price_per_unit || 0,
              totalPrice: t.total_amount || 0,
            }))
        },
        debt: (parsed.debt?.amount && parsed.debt?.debtor_name) ? {
          create: {
            debtorName: parsed.debt.debtor_name,
            amount: parsed.debt.amount,
            status: dbType === 'DEBT_PAYMENT' ? 'PAID' : 'UNPAID',
            notes: parsed.note,
          }
        } : undefined,
      },
      include: { items: true, debt: true }
    });

    console.log('[API] Transaction saved:', transaction.id);
    
    return NextResponse.json({ 
      success: true, 
      transaction,
      message: 'Transaksi berhasil disimpan'
    });
  } catch (error: any) {
    console.error('Save error:', error);
    return NextResponse.json({ error: 'Failed to save transaction' }, { status: 500 });
  }
}
