import { NextResponse } from 'next/server';
import { getFavoriteStocks, syncSRIM, syncAllSRIM } from '@/lib/api/korean-stocks';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const isAll = searchParams.get('all') === 'true';
    const rate = parseFloat(searchParams.get('rate') || '0.10');

    if (isAll) {
      const count = await syncAllSRIM(rate);
      return NextResponse.json({ success: true, count });
    } else {
      const stocksToProcess = getFavoriteStocks();
      console.log(`[API srim-batch] Starting batch for ${stocksToProcess.length} stocks...`);

      const results = [];
      for (const stock of stocksToProcess) {
        try {
          const res = await syncSRIM(stock.code, rate);
          if (res) results.push(res);
          // Sleep to avoid rate limiting
          await new Promise(resolve => setTimeout(resolve, 300));
        } catch (e) {
          console.error(`Failed batch S-RIM for ${stock.code}:`, e);
        }
      }
      return NextResponse.json({ success: true, count: results.length });
    }
  } catch (error) {
    console.error('[API srim-batch] Error:', error);
    return NextResponse.json({ error: 'Batch failed' }, { status: 500 });
  }
}
