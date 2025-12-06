import { NextRequest, NextResponse } from 'next/server';

// TODO: Replace this stub with actual LLM call
// import { parseTransaction } from '@/lib/ai';

interface ParseRequest {
  raw_text: string;
}

interface ParsedTransaction {
  type: 'sale' | 'purchase' | 'debt_add' | 'debt_payment';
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

/**
 * POST /api/parse-text
 * 
 * Parses raw Indonesian text into structured transaction JSON.
 * This is a stub implementation for demo purposes.
 * 
 * TODO: Replace with real LLM call to parseTransaction(raw_text)
 */
export async function POST(req: NextRequest) {
  try {
    const body: ParseRequest = await req.json();
    const { raw_text } = body;

    if (!raw_text || typeof raw_text !== 'string') {
      return NextResponse.json(
        { error: 'Missing or invalid raw_text' },
        { status: 400 }
      );
    }

    // --- Stub Parser ---
    // TODO: Replace this with actual LLM call:
    // const parsed = await parseTransaction(raw_text);
    // return NextResponse.json(parsed);

    const parsed = stubParseTransaction(raw_text);
    return NextResponse.json(parsed);

  } catch (error) {
    console.error('[parse-text] Error:', error);
    return NextResponse.json(
      { error: 'Failed to parse text' },
      { status: 500 }
    );
  }
}

/**
 * Stub parser that simulates LLM parsing logic.
 * Detects keywords and returns mock structured data.
 */
function stubParseTransaction(text: string): ParsedTransaction {
  const lowerText = text.toLowerCase();
  
  // Simple keyword detection
  let type: ParsedTransaction['type'] = 'sale';
  if (lowerText.includes('beli') || lowerText.includes('kulak')) {
    type = 'purchase';
  } else if (lowerText.includes('utang') || lowerText.includes('ngutang')) {
    type = lowerText.includes('bayar') ? 'debt_payment' : 'debt_add';
  }

  // Extract simple patterns (very basic regex)
  const quantityMatch = text.match(/(\d+)\s*(kilo|kg|bungkus|pak|dus|liter|pcs)?/i);
  const priceMatch = text.match(/(\d+)\s*(ribu|rb|k)?/gi);

  let quantity = quantityMatch ? parseInt(quantityMatch[1]) : 1;
  let unit = quantityMatch?.[2] || 'pcs';
  let price = 0;

  if (priceMatch && priceMatch.length > 0) {
    const lastPrice = priceMatch[priceMatch.length - 1];
    const numMatch = lastPrice.match(/(\d+)/);
    if (numMatch) {
      price = parseInt(numMatch[1]);
      if (lastPrice.toLowerCase().includes('ribu') || lastPrice.toLowerCase().includes('rb') || lastPrice.toLowerCase().includes('k')) {
        price *= 1000;
      }
    }
  }

  // Extract item name (simple heuristic)
  const words = text.split(/\s+/);
  const skipWords = ['jual', 'beli', 'kulak', 'bayar', 'utang', 'ngutang', 'ribu', 'rb', 'kilo', 'kg', 'bungkus', 'pak', 'dus', 'liter', 'pcs'];
  const itemWords = words.filter(w => 
    !skipWords.includes(w.toLowerCase()) && 
    isNaN(Number(w)) &&
    w.length > 1
  );
  const itemName = itemWords.slice(0, 2).join(' ') || 'barang';

  // Build response
  const transactions = type !== 'debt_payment' ? [{
    item_name: itemName,
    quantity,
    unit: unit.toLowerCase().replace('kilo', 'kg'),
    price_per_unit: price,
    total_amount: quantity * price,
  }] : [];

  // Check for debtor name (Bu X, Mas X, Pak X pattern)
  const debtorMatch = text.match(/(bu|mas|pak|mbak|ibu|bapak)\s+(\w+)/i);
  const debtorName = debtorMatch ? `${debtorMatch[1]} ${debtorMatch[2]}` : null;

  return {
    type,
    transactions,
    debt: {
      debtor_name: debtorName,
      amount: type.includes('debt') ? price : null,
    },
    note: null,
    raw_text: text,
  };
}
