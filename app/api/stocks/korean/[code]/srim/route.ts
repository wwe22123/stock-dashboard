import { NextResponse } from 'next/server';
import { syncSRIM } from '@/lib/api/korean-stocks';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await params;
    const { searchParams } = new URL(request.url);
    const rate = parseFloat(searchParams.get('rate') || '0.10');

    const result = await syncSRIM(code, rate);

    if (!result) {
      return NextResponse.json({ error: 'Failed to calculate S-RIM' }, { status: 400 });
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error('[API srim] POST Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
