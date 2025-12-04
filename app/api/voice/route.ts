import { NextRequest, NextResponse } from 'next/server';
import { transcribeAudio, parseTransaction } from '@/lib/ai';
import { prisma } from '@/lib/db';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File;

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    // 1. Transcribe Audio
    // Note: In a real edge case, we might need to buffer the file or pass it differently
    // But OpenAI SDK accepts File objects from FormData directly in Node environment usually
    let text = "";
    try {
        text = await transcribeAudio(file);
    } catch (error) {
        console.error("Transcription error:", error);
        return NextResponse.json({ error: 'Transcription failed' }, { status: 500 });
    }

    if (!text) {
        return NextResponse.json({ error: 'No text transcribed' }, { status: 400 });
    }

    // 2. Parse Text with LLM
    const structuredData = await parseTransaction(text);

    // 3. Save to Database
    const { type, transactions, debt, note, raw_text } = structuredData;

    // Map to Prisma Schema
    // type: lowercase from LLM -> Uppercase for DB convention
    const dbType = type.toUpperCase(); 

    // Create Transaction
    const transaction = await prisma.transaction.create({
      data: {
        type: dbType,
        amount: transactions.reduce((sum: number, item: any) => sum + (item.total_amount || 0), 0) + (debt?.amount || 0),
        rawText: raw_text || text,
        items: {
            create: transactions.map((item: any) => ({
                name: item.item_name || "Unknown Item",
                quantity: item.quantity || 1,
                unit: item.unit,
                pricePerUnit: item.price_per_unit || 0,
                totalPrice: item.total_amount || 0
            }))
        },
        debt: (debt && debt.amount) ? {
            create: {
                debtorName: debt.debtor_name || "Unknown",
                amount: debt.amount || 0,
                status: dbType === 'DEBT_PAYMENT' ? 'PAID' : 'UNPAID',
                notes: note
            }
        } : undefined
      },
      include: {
        items: true,
        debt: true
      }
    });

    return NextResponse.json({
      status: 'success',
      text,
      data: transaction,
      message: `Berhasil mencatat ${type}!`
    });

  } catch (error) {
    console.error('Error processing voice:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
