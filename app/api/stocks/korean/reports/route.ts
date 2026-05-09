import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import fs from 'fs';
import path from 'path';
import { db, sqliteCache } from '@/lib/cache/sqlite-cache';

const PDF_DIR = path.join(process.cwd(), 'data', 'reports');
if (!fs.existsSync(PDF_DIR)) fs.mkdirSync(PDF_DIR, { recursive: true });

const HANKYUNG_HEADERS = {
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'ko-KR,ko;q=0.9',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
};

async function downloadPdf(reportIdx: string, filename: string): Promise<boolean> {
  const localPath = path.join(PDF_DIR, `${reportIdx}.pdf`);
  if (fs.existsSync(localPath)) return true;
  try {
    const res = await fetch(`https://consensus.hankyung.com/analysis/downpdf?report_idx=${reportIdx}`, {
      headers: { ...HANKYUNG_HEADERS, 'Referer': 'https://consensus.hankyung.com/analysis/list?skinType=business', 'Accept': 'application/pdf,*/*' },
    });
    if (!res.ok) return false;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('pdf') && !ct.includes('octet-stream')) return false;
    const buffer = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(localPath, buffer);
    console.log(`[PDF] Saved ${reportIdx}.pdf (${(buffer.length / 1024).toFixed(0)} KB)`);
    return true;
  } catch {
    return false;
  }
}

async function downloadAllPdfs(reports: any[]) {
  const toDownload = reports.filter(r => r.reportIdx);
  if (toDownload.length === 0) return;
  console.log(`[PDF] Downloading ${toDownload.length} PDFs...`);
  const BATCH = 3;
  for (let i = 0; i < toDownload.length; i += BATCH) {
    await Promise.allSettled(
      toDownload.slice(i, i + BATCH).map(r => downloadPdf(r.reportIdx, r.pdfFilename || `${r.reportIdx}.pdf`))
    );
    if (i + BATCH < toDownload.length) await new Promise(r => setTimeout(r, 300));
  }
  console.log('[PDF] Download complete.');
}

function parseRows($: cheerio.CheerioAPI, dbInstance: typeof db): any[] {
  const rows: any[] = [];
  $('table').first().find('tr').each((i, el) => {
    if (i === 0) return;
    const cells = $(el).find('td');
    if (cells.length < 6) return;

    const date = cells.eq(0).text().trim();
    if (!date.match(/^\d{4}-\d{2}-\d{2}$/)) return;

    const anchor = cells.eq(1).find('a').first();
    const titleFull = (anchor.length > 0 ? anchor.text() : cells.eq(1).text()).replace(/\s+/g, ' ').trim();
    const match = titleFull.match(/^(.+?)\((\d{6})\)\s*(.*)$/);
    const stockName = match ? match[1].trim() : '';
    const stockCode = match ? match[2] : '';
    const title = match ? match[3] : titleFull;

    const targetPriceRaw = cells.eq(2).text().trim().replace(/,/g, '');
    const rating = cells.eq(3).text().trim();
    const analyst = cells.eq(4).text().trim();
    const firm = cells.eq(5).text().trim();

    const pdfAnchor = $(el).find('a[href*="downpdf"]').first();
    const pdfHref = pdfAnchor.attr('href');
    const pdfFilename = pdfAnchor.attr('title') || '';
    const reportIdxMatch = pdfHref?.match(/report_idx=(\d+)/);
    const reportIdx = reportIdxMatch ? reportIdxMatch[1] : null;
    let pdfLink: string | undefined = pdfHref;
    if (pdfLink && !pdfLink.startsWith('http')) pdfLink = 'https://consensus.hankyung.com' + pdfLink;

    let currentPrice = null;
    if (stockCode) {
      try {
        const row = dbInstance.prepare('SELECT current_price FROM stock_companies WHERE code = ?').get(stockCode) as any;
        currentPrice = row?.current_price || null;
      } catch { /* ignore */ }
    }

    rows.push({
      date, stockName, stockCode, title,
      targetPrice: targetPriceRaw === '0' || isNaN(parseInt(targetPriceRaw)) ? null : parseInt(targetPriceRaw),
      currentPrice, rating, analyst, firm,
      pdfLink, reportIdx, pdfFilename,
    });
  });
  return rows;
}

async function fetchPage(baseUrl: string, page: number): Promise<{ rows: any[]; hasMore: boolean }> {
  const url = `${baseUrl}&now_page=${page}`;
  const res = await fetch(url, { headers: HANKYUNG_HEADERS });
  if (!res.ok) throw new Error(`Hankyung page ${page} returned ${res.status}`);
  const $ = cheerio.load(await res.text());
  const rows = parseRows($, db);

  // Check if there's a next page link
  const hasMore = $(`a[href*="now_page=${page + 1}"]`).length > 0;
  return { rows, hasMore };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const code = searchParams.get('code') || '';

  // Fast path: return codes that have any cached report within the past year
  if (searchParams.get('codesOnly') === 'true') {
    const codes = sqliteCache.getCodesWithReportsInPastYear();
    return NextResponse.json({ codes });
  }

  // Return all reports for a specific code across the past year (from cache only)
  if (searchParams.get('allYear') === 'true' && code) {
    const reports = sqliteCache.getReportsForCodeInPastYear(code);
    return NextResponse.json({ success: true, reports });
  }

  const refresh = searchParams.get('refresh') === 'true';

  // Crawl unit: month (YYYY-MM), default = current month
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month = searchParams.get('month') || defaultMonth;
  const [year, mon] = month.split('-').map(Number);
  const sdate = `${month}-01`;
  const edate = `${month}-${String(new Date(year, mon, 0).getDate()).padStart(2, '0')}`;

  const cacheKey = `${code || '__all__'}__${month}`;

  if (!refresh) {
    const cached = sqliteCache.getReports(cacheKey);
    if (cached) {
      return NextResponse.json({ success: true, reports: cached, fromCache: true, month });
    }
  }

  try {
    let baseUrl = `https://consensus.hankyung.com/analysis/list?skinType=business&sdate=${sdate}&edate=${edate}&order_type=`;
    if (code) baseUrl += `&search_text=${code}&search_type=stk_cd`;

    // Load existing reports and build known-idx set for deduplication
    const existingReports: any[] = sqliteCache.getReports(cacheKey) ?? [];
    const existingIdx = new Set(existingReports.map((r: any) => r.reportIdx).filter(Boolean));

    const newReports: any[] = [];
    const MAX_PAGES = 50;

    console.log(`[Reports] Fetching ${month} (${sdate} ~ ${edate}), ${existingReports.length} existing...`);

    for (let page = 1; page <= MAX_PAGES; page++) {
      const { rows, hasMore } = await fetchPage(baseUrl, page);
      if (rows.length === 0) break;

      const fresh = rows.filter(r => !r.reportIdx || !existingIdx.has(r.reportIdx));
      newReports.push(...fresh);
      console.log(`[Reports] Page ${page}: ${rows.length} rows, ${fresh.length} new (total new: ${newReports.length})`);

      // All rows on this page already known → no need to go further
      if (fresh.length === 0) {
        console.log('[Reports] All rows already in DB, stopping early.');
        break;
      }

      if (!hasMore) break;
      await new Promise(r => setTimeout(r, 200));
    }

    // Merge new + existing, deduplicate by reportIdx, sort newest first
    const merged = [...newReports, ...existingReports];
    const seen = new Set<string>();
    const allReports = merged.filter(r => {
      const key = r.reportIdx ?? `${r.date}_${r.stockCode}_${r.title}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).sort((a, b) => b.date.localeCompare(a.date));

    // Fill in missing current prices for new reports only
    const missingCodes = [...new Set(newReports.filter(r => r.stockCode && r.currentPrice === null).map(r => r.stockCode))];
    if (missingCodes.length > 0) {
      const livePrices = await Promise.allSettled(
        missingCodes.map(async (stockCode) => {
          const res = await fetch(`https://finance.daum.net/api/quotes/A${stockCode}`, {
            headers: { 'Referer': `https://finance.daum.net/quotes/A${stockCode}`, 'User-Agent': HANKYUNG_HEADERS['User-Agent'] },
          });
          if (!res.ok) return { stockCode, price: null };
          const data = await res.json();
          return { stockCode, price: data.tradePrice ?? null };
        })
      );
      const priceMap: Record<string, number | null> = {};
      for (const r of livePrices) {
        if (r.status === 'fulfilled' && r.value.price !== null) priceMap[r.value.stockCode] = r.value.price;
      }
      for (const report of newReports) {
        if (report.currentPrice === null && priceMap[report.stockCode] !== undefined) {
          report.currentPrice = priceMap[report.stockCode];
        }
      }
    }

    // Download PDFs for new reports only
    await downloadAllPdfs(newReports);

    if (newReports.length > 0) {
      sqliteCache.setReports(cacheKey, allReports);
    }
    console.log(`[Reports] Done. ${newReports.length} new, ${allReports.length} total for ${month}.`);
    return NextResponse.json({ success: true, reports: allReports, fromCache: false, month, newCount: newReports.length });
  } catch (error: any) {
    console.error('[Consensus API] Error:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
