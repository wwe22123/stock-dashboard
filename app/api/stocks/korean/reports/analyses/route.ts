import { NextResponse } from 'next/server';
import { sqliteCache } from '@/lib/cache/sqlite-cache';

export async function GET() {
  const analyses = sqliteCache.getAllReportAnalyses();
  return NextResponse.json({ success: true, analyses });
}
