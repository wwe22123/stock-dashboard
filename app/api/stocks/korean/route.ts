import { NextResponse } from 'next/server';
import { getKoreanStocks, syncKoreanStocks, syncCurrentPrices, toggleFavorite, getFavoriteStocks } from '@/lib/api/korean-stocks';

export const dynamic = 'force-dynamic';

/**
 * GET /api/stocks/korean
 * Returns list of Korean stocks with optional search and filtering
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || undefined;
    const market = searchParams.get('market') || undefined;
    const favoritesOnly = searchParams.get('favorites') === 'true';
    const limit = parseInt(searchParams.get('limit') || '50');
    const offset = parseInt(searchParams.get('offset') || '0');
    const orderBy = searchParams.get('orderBy') || undefined;
    const orderDir = searchParams.get('orderDir') || undefined;

    if (favoritesOnly) {
      const stocks = getFavoriteStocks();
      return NextResponse.json({ stocks, total: stocks.length });
    }

    const data = getKoreanStocks({ search, market, limit, offset, orderBy, orderDir });

    // If no stocks found at all, trigger an initial sync in background
    if (data.total === 0 && !search && !market) {
      syncKoreanStocks().catch(console.error);
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('[API stocks/korean] GET Error:', error);
    return NextResponse.json({ error: 'Failed to fetch stocks' }, { status: 500 });
  }
}

/**
 * PATCH /api/stocks/korean
 * Toggles favorite status for a stock
 * Body: { code: string }
 */
export async function PATCH(request: Request) {
  try {
    const { code } = await request.json();
    if (!code) return NextResponse.json({ error: 'Missing code' }, { status: 400 });

    const isFavorite = toggleFavorite(code);
    return NextResponse.json({ success: true, isFavorite });
  } catch (error) {
    console.error('[API stocks/korean] PATCH Error:', error);
    return NextResponse.json({ error: 'Failed to toggle favorite' }, { status: 500 });
  }
}

/**
 * PUT /api/stocks/korean
 * Refreshes current prices for all stocks (fast batch update)
 */
export async function PUT() {
  try {
    const count = await syncCurrentPrices();
    return NextResponse.json({ success: true, count });
  } catch (error) {
    console.error('[API stocks/korean] PUT Error:', error);
    return NextResponse.json({ error: 'Price refresh failed' }, { status: 500 });
  }
}

/**
 * POST /api/stocks/korean
 * Triggers a manual sync of the stock list
 */
export async function POST() {
  try {
    const count = await syncKoreanStocks();
    return NextResponse.json({ success: true, count });
  } catch (error) {
    console.error('[API stocks/korean] POST Error:', error);
    return NextResponse.json({ error: 'Sync failed' }, { status: 500 });
  }
}
