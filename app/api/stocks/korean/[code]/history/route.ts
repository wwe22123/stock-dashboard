import { NextResponse } from 'next/server';
import { fetchYahooFinanceData } from '@/lib/api/indicators';
import Database from 'better-sqlite3';
import path from 'path';

const DB_PATH = path.join(process.cwd(), 'data', 'market-analysis.sqlite');
const db = new Database(DB_PATH);

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await params;
    const { searchParams } = new URL(request.url);
    const rangeParam = searchParams.get('range') || '5Y';
    
    // Map custom range to Yahoo Finance parameters
    let yahooRange = '5y';
    let yahooInterval = '1wk';
    
    switch (rangeParam) {
      case '1W':
        yahooRange = '5d';
        yahooInterval = '15m';
        break;
      case '1M':
        yahooRange = '1mo';
        yahooInterval = '1d';
        break;
      case '3M':
        yahooRange = '3mo';
        yahooInterval = '1d';
        break;
      case '1Y':
        yahooRange = '1y';
        yahooInterval = '1d';
        break;
      case '5Y':
      default:
        yahooRange = '5y';
        yahooInterval = '1wk';
        break;
    }
    
    // Get market from DB
    const stmt = db.prepare('SELECT market FROM stock_companies WHERE code = ?');
    const row = stmt.get(code) as { market: string } | undefined;
    
    if (!row) {
      return NextResponse.json({ error: 'Stock not found' }, { status: 404 });
    }
    
    const suffix = row.market === 'KOSPI' ? '.KS' : '.KQ';
    const symbol = `${code}${suffix}`;
    
    console.log(`[API stocks/history] Fetching history for ${symbol}, range=${yahooRange}`);
    
    const yahooUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?range=${yahooRange}&interval=${yahooInterval}`;

    const response = await fetch(yahooUrl);
    
    if (!response.ok) throw new Error('Failed to fetch from Yahoo Finance');
    
    const data = await response.json();
    const result = data.chart.result[0];
    const timestamps = result.timestamp;
    const quotes = result.indicators.quote[0].close;
    
    const history = timestamps.map((ts: number, i: number) => ({
      date: new Date(ts * 1000).toISOString().split('T')[0],
      value: quotes[i] || 0
    })).filter((item: any) => item.value !== 0);

    return NextResponse.json({
      code,
      symbol,
      history
    });
  } catch (error) {
    console.error('[API stocks/history] Error:', error);
    return NextResponse.json({ error: 'Failed to fetch history' }, { status: 500 });
  }
}
