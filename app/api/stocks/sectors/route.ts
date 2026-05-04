import { NextResponse } from 'next/server';
import { getSectors, syncSectors } from '@/lib/api/korean-stocks';

export const dynamic = 'force-dynamic';

/**
 * GET /api/stocks/sectors
 * Returns list of sectors from SQLite
 */
export async function GET() {
  try {
    let sectors = getSectors();

    // Initial sync if empty
    if (sectors.length === 0) {
      await syncSectors();
      sectors = getSectors();
    }

    return NextResponse.json({ sectors });
  } catch (error) {
    console.error('[API sectors] GET Error:', error);
    return NextResponse.json({ error: 'Failed to fetch sectors' }, { status: 500 });
  }
}

/**
 * POST /api/stocks/sectors
 * Triggers a manual sync of the sector list
 */
export async function POST() {
  try {
    const count = await syncSectors();
    return NextResponse.json({ success: true, count });
  } catch (error) {
    console.error('[API sectors] POST Error:', error);
    return NextResponse.json({ error: 'Sync failed' }, { status: 500 });
  }
}
