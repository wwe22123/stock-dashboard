import { sqliteCache } from '../cache/sqlite-cache';
import Database from 'better-sqlite3';
import path from 'path';

const DB_PATH = path.join(process.cwd(), 'data', 'market-analysis.sqlite');
const db = new Database(DB_PATH);

export interface KStock {
  code: string;
  name: string;
  market: string;
  sector?: string;
  is_favorite: number;
  equity?: number;
  roe?: number;
  shares_outstanding?: number;
  srim_price?: number;
  srim_updated_at?: string;
  current_price?: number;
  updated_at?: string;
}

export interface Sector {
  name: string;
  change_rate: number;
  market_cap: number;
  updated_at: string;
}

/**
 * Sync current prices for all stocks from Daum Finance list API (fast batch update)
 */
export async function syncCurrentPrices() {
  console.log('[syncCurrentPrices] Starting price refresh...');

  const markets = ['KOSPI', 'KOSDAQ'];
  let totalUpdated = 0;

  const stmt = db.prepare(`
    UPDATE stock_companies SET current_price = ?, updated_at = CURRENT_TIMESTAMP WHERE code = ?
  `);

  for (const market of markets) {
    try {
      const url = `https://finance.daum.net/api/quotes/stocks?market=${market}`;
      const response = await fetch(url, {
        headers: {
          'Referer': `https://finance.daum.net/quotes/${market}`,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        }
      });

      if (!response.ok) throw new Error(`Failed to fetch ${market} prices`);

      const json = await response.json();
      const stocks = json.data || [];

      const transaction = db.transaction((items: any[]) => {
        for (const item of items) {
          if (!item.tradePrice) continue;
          const code = item.symbolCode.startsWith('A') ? item.symbolCode.substring(1) : item.symbolCode;
          stmt.run(item.tradePrice, code);
          totalUpdated++;
        }
      });

      transaction(stocks);
      console.log(`[syncCurrentPrices] Updated ${stocks.length} prices from ${market}`);
    } catch (error) {
      console.error(`[syncCurrentPrices] Error syncing ${market}:`, error);
    }
  }

  console.log(`[syncCurrentPrices] Completed. Total updated: ${totalUpdated}`);
  return totalUpdated;
}

/**
 * Fetch and sync Korean stock listings from Daum Finance
 */
export async function syncKoreanStocks() {
  console.log('[syncKoreanStocks] Starting sync...');
  
  const markets = ['KOSPI', 'KOSDAQ'];
  let totalSynced = 0;

  for (const market of markets) {
    try {
      const url = `https://finance.daum.net/api/quotes/stocks?market=${market}`;
      const response = await fetch(url, {
        headers: {
          'Referer': `https://finance.daum.net/quotes/${market}`,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        }
      });

      if (!response.ok) throw new Error(`Failed to fetch ${market} list`);

      const json = await response.json();
      const stocks = json.data || [];

      console.log(`[syncKoreanStocks] Fetched ${stocks.length} items from ${market}`);

      const stmt = db.prepare(`
        INSERT OR REPLACE INTO stock_companies (code, name, market, updated_at)
        VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      `);

      const transaction = db.transaction((items) => {
        for (const item of items) {
          // symbolCode is like 'A005930', we store '005930'
          const code = item.symbolCode.startsWith('A') ? item.symbolCode.substring(1) : item.symbolCode;
          stmt.run(code, item.name, market);
        }
      });

      transaction(stocks);
      totalSynced += stocks.length;
    } catch (error) {
      console.error(`[syncKoreanStocks] Error syncing ${market}:`, error);
    }
  }

  console.log(`[syncKoreanStocks] Completed. Total items synced: ${totalSynced}`);
  return totalSynced;
}

/**
 * Get list of Korean stocks from SQLite
 */
export function getKoreanStocks(params: {
  search?: string;
  market?: string;
  limit?: number;
  offset?: number;
  orderBy?: string;
  orderDir?: string;
}) {
  const { search, market, limit = 50, offset = 0, orderBy = 'name', orderDir = 'ASC' } = params;
  
  let query = 'SELECT *, ((srim_price - current_price) / current_price * 100) as gap FROM stock_companies';
  const conditions: string[] = [];
  const args: any[] = [];

  if (search) {
    conditions.push('(name LIKE ? OR code LIKE ?)');
    args.push(`%${search}%`, `%${search}%`);
  }

  if (market && market !== 'ALL') {
    conditions.push('market = ?');
    args.push(market);
  }

  if (conditions.length > 0) {
    query += ' WHERE ' + conditions.join(' AND ');
  }

  // Sanitize sort column and direction
  const allowedCols = ['code', 'name', 'market', 'roe', 'current_price', 'srim_price', 'gap'];
  const sortCol = allowedCols.includes(orderBy) ? orderBy : 'name';
  const sortDir = orderDir.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';

  query += ` ORDER BY ${sortCol} ${sortDir} LIMIT ? OFFSET ?`;
  args.push(limit, offset);

  const stmt = db.prepare(query);
  const stocks = stmt.all(...args) as KStock[];

  // Get total count for pagination
  let countQuery = 'SELECT COUNT(*) as count FROM stock_companies';
  if (conditions.length > 0) {
    countQuery += ' WHERE ' + conditions.join(' AND ');
  }
  const countStmt = db.prepare(countQuery);
  const total = (countStmt.get(...args.slice(0, args.length - 2)) as any).count;

  return {
    stocks,
    total,
    limit,
    offset
  };
}

/**
 * Toggle favorite status for a stock
 */
export function toggleFavorite(code: string) {
  const stmt = db.prepare('UPDATE stock_companies SET is_favorite = 1 - is_favorite WHERE code = ?');
  stmt.run(code);
  
  const getStmt = db.prepare('SELECT is_favorite FROM stock_companies WHERE code = ?');
  const result = getStmt.get(code) as { is_favorite: number };
  return result.is_favorite === 1;
}

/**
 * Get all favorite stocks
 */
export function getFavoriteStocks() {
  const stmt = db.prepare('SELECT * FROM stock_companies WHERE is_favorite = 1 ORDER BY name ASC');
  return stmt.all() as KStock[];
}

/**
 * Sync sectors from Naver Finance
 */
export async function syncSectors() {
  console.log('[syncSectors] Starting sync...');
  
  try {
    const url = 'https://finance.naver.com/sise/sise_group.naver?type=upjong';
    const response = await fetch(url);
    const buffer = await response.arrayBuffer();
    
    // Naver uses EUC-KR
    const iconv = require('iconv-lite');
    const cheerio = require('cheerio');
    const html = iconv.decode(Buffer.from(buffer), 'euc-kr');
    const $ = cheerio.load(html);
    
    const sectors: { name: string; change_rate: number; market_cap: number }[] = [];
    
    // Select the table with class type_1 (confirmed by inspection)
    $('table.type_1 tbody tr').each((i: number, el: any) => {
      // Find the first td that contains an anchor tag (the industry name)
      const nameLink = $(el).find('td').eq(0).find('a');
      const name = nameLink.text().trim();
      
      // The change rate is in the second td
      const changeText = $(el).find('td').eq(1).text().trim();
      
      // The transaction value is in the 7th td (index 6)
      const capText = $(el).find('td').eq(6).text().trim();
      
      if (name && changeText && (changeText.includes('%') || changeText.includes('0.00'))) {
        const change = parseFloat(changeText.replace('%', '').replace('+', ''));
        const marketCap = parseFloat(capText.replace(/,/g, '')) || 0;
        
        if (!isNaN(change)) {
          sectors.push({ name, change_rate: change, market_cap: marketCap });
        }
      }
    });

    if (sectors.length === 0) {
      console.warn('[syncSectors] No sectors found. Check selectors.');
      return 0;
    }

    const stmt = db.prepare(`
      INSERT OR REPLACE INTO sectors (name, change_rate, market_cap, updated_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    `);

    const transaction = db.transaction((items) => {
      for (const item of items) {
        stmt.run(item.name, item.change_rate, item.market_cap);
      }
    });

    transaction(sectors);
    console.log(`[syncSectors] Completed. Synced ${sectors.length} sectors.`);
    return sectors.length;
  } catch (error) {
    console.error('[syncSectors] Error:', error);
    throw error;
  }
}

/**
 * Get all sectors from SQLite
 */
export function getSectors() {
  const stmt = db.prepare('SELECT * FROM sectors ORDER BY ABS(change_rate) DESC');
  return stmt.all() as Sector[];
}

/**
 * Sync S-RIM for ALL stocks (Highly Reliable Sequential Scan)
 */
export async function syncAllSRIM(requiredRate: number = 0.10) {
  console.log(`[syncAllSRIM] Starting full market S-RIM scan using Mobile API...`);
  
  const stocks = db.prepare('SELECT code FROM stock_companies').all() as { code: string }[];
  console.log(`[syncAllSRIM] Found ${stocks.length} stocks to process.`);

  let totalProcessed = 0;
  let successCount = 0;

  for (const stock of stocks) {
    try {
      const res = await syncSRIM(stock.code, requiredRate);
      if (res) {
        successCount++;
      }
      totalProcessed++;
      
      if (totalProcessed % 50 === 0) {
        console.log(`[syncAllSRIM] Progress: ${totalProcessed}/${stocks.length} (${successCount} successful)`);
      }

      // 300ms delay to be gentle on Naver's servers
      await new Promise(resolve => setTimeout(resolve, 300));
    } catch (e) {
      console.error(`[syncAllSRIM] Error processing ${stock.code}:`, e);
    }
  }

  console.log(`[syncAllSRIM] Full scan complete. Processed ${totalProcessed} stocks, Success: ${successCount}.`);
  return successCount;
}

/**
 * Calculate S-RIM score for a stock
 */
export async function syncSRIM(code: string, requiredRate: number = 0.10) {
  console.log(`[syncSRIM] Processing ${code} via Daum API...`);
  
  try {
    const url = `https://finance.daum.net/api/quotes/A${code}`;
    const response = await fetch(url, {
      headers: {
        'Referer': `https://finance.daum.net/quotes/A${code}`,
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    });
    
    if (!response.ok) {
        console.error(`[syncSRIM] API error for ${code}: ${response.status}`);
        return null;
    }

    const data = await response.json();
    
    const bps = data.bps;
    const eps = data.eps;
    const currentPrice = data.tradePrice;
    
    if (!bps || !eps || !currentPrice) {
      console.warn(`[syncSRIM] Incomplete data from Daum for ${code}: BPS=${bps}, EPS=${eps}`);
      return null;
    }

    // Calculate ROE from BPS/EPS (TTM ROE)
    const roe = (eps / bps) * 100;
    
    // S-RIM Formula: Value = BPS * (ROE / R)
    // This simplifies to EPS / R if we use TTM ROE
    const srimPrice = eps / requiredRate;

    // Update DB
    const stmt = db.prepare(`
      UPDATE stock_companies 
      SET roe = ?, srim_price = ?, current_price = ?, srim_updated_at = CURRENT_TIMESTAMP
      WHERE code = ?
    `);
    
    stmt.run(roe, srimPrice, currentPrice, code);
    
    return {
      code,
      roe,
      srimPrice,
      currentPrice
    };
  } catch (error) {
    console.error(`[syncSRIM] Error for ${code}:`, error);
    return null;
  }
}
