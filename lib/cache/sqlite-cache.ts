import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { MarketPrediction } from '../api/gemini';

// Use a path that works in both development and production
const DB_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DB_DIR, 'market-analysis.sqlite');

// Ensure data directory exists
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

export let db: Database.Database;

try {
  db = new Database(DB_PATH);
  
  // Initialize tables
  db.exec(`
    CREATE TABLE IF NOT EXISTS daily_analysis (
      date TEXT,
      model TEXT,
      prediction TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (date, model)
    );
    
    CREATE TABLE IF NOT EXISTS indicator_comments (
      date TEXT,
      symbol TEXT,
      comment TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (date, symbol)
    );

    CREATE TABLE IF NOT EXISTS stock_companies (
      code TEXT PRIMARY KEY,
      name TEXT,
      market TEXT,
      sector TEXT,
      is_favorite INTEGER DEFAULT 0,
      equity REAL,
      roe REAL,
      shares_outstanding INTEGER,
      srim_price REAL,
      srim_updated_at DATETIME,
      current_price REAL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sectors (
      name TEXT PRIMARY KEY,
      change_rate REAL,
      market_cap REAL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Migration: Add is_favorite column if it doesn't exist
  const tableInfo = db.prepare("PRAGMA table_info(stock_companies)").all() as any[];
  const hasIsFavorite = tableInfo.some(column => column.name === 'is_favorite');
  
  if (!hasIsFavorite) {
    console.log('[SQLiteCache] Migrating: Adding is_favorite column to stock_companies');
    db.exec('ALTER TABLE stock_companies ADD COLUMN is_favorite INTEGER DEFAULT 0');
  }

  // Migration: Add S-RIM columns to existing table
  const stockColumns = db.prepare("PRAGMA table_info(stock_companies)").all() as any[];
  const columnsToAdd = [
    { name: 'equity', type: 'REAL' },
    { name: 'roe', type: 'REAL' },
    { name: 'shares_outstanding', type: 'INTEGER' },
    { name: 'srim_price', type: 'REAL' },
    { name: 'srim_updated_at', type: 'DATETIME' },
    { name: 'current_price', type: 'REAL' }
  ];

  for (const col of columnsToAdd) {
    if (!stockColumns.some(c => c.name === col.name)) {
      console.log(`[SQLiteCache] Migrating: Adding ${col.name} column to stock_companies`);
      db.exec(`ALTER TABLE stock_companies ADD COLUMN ${col.name} ${col.type}`);
    }
  }

  // Migration: Ensure sectors table exists and has market_cap
  db.exec(`
    CREATE TABLE IF NOT EXISTS sectors (
      name TEXT PRIMARY KEY,
      change_rate REAL,
      market_cap REAL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const sectorInfo = db.prepare("PRAGMA table_info(sectors)").all() as any[];
  const hasMarketCap = sectorInfo.some(column => column.name === 'market_cap');
  if (!hasMarketCap) {
    console.log('[SQLiteCache] Migrating: Adding market_cap column to sectors');
    db.exec('ALTER TABLE sectors ADD COLUMN market_cap REAL');
  }

  
  db.exec(`
    CREATE TABLE IF NOT EXISTS analyst_reports (
      fetched_date TEXT,
      code_filter TEXT,
      data TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (fetched_date, code_filter)
    );

    CREATE TABLE IF NOT EXISTS report_analyses (
      report_idx TEXT PRIMARY KEY,
      summary TEXT,
      meta TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Migration: add meta column to report_analyses if missing
  const reportAnalysesCols = db.prepare("PRAGMA table_info(report_analyses)").all() as any[];
  if (!reportAnalysesCols.some(c => c.name === 'meta')) {
    console.log('[SQLiteCache] Migrating: Adding meta column to report_analyses');
    db.exec('ALTER TABLE report_analyses ADD COLUMN meta TEXT');
  }

  console.log('[SQLiteCache] Database initialized at', DB_PATH);
} catch (error) {
  console.error('[SQLiteCache] Failed to initialize database:', error);
  // Fallback to in-memory if file fails
  db = new Database(':memory:');
}

export class SQLiteCache {
  /**
   * Get cached prediction for today's date
   */
  getDailyPrediction(model: string): MarketPrediction | null {
    try {
      const today = new Date().toISOString().split('T')[0];
      const stmt = db.prepare('SELECT prediction FROM daily_analysis WHERE date = ? AND model = ?');
      const row = stmt.get(today, model) as { prediction: string } | undefined;

      if (row) {
        console.log(`[SQLiteCache] Hit prediction for ${today} (${model})`);
        return JSON.parse(row.prediction);
      }
    } catch (error) {
      console.error('[SQLiteCache] Error getting prediction:', error);
    }

    return null;
  }

  /**
   * Store prediction for today's date
   */
  setDailyPrediction(model: string, prediction: MarketPrediction): void {
    try {
      const today = new Date().toISOString().split('T')[0];
      const stmt = db.prepare('INSERT OR REPLACE INTO daily_analysis (date, model, prediction) VALUES (?, ?, ?)');
      stmt.run(today, model, JSON.stringify(prediction));
      console.log(`[SQLiteCache] Stored analysis for ${today} (${model})`);
    } catch (error) {
      console.error('[SQLiteCache] Error setting prediction:', error);
    }
  }

  /**
   * Get cached indicator comment for today's date
   */
  getDailyComment(symbol: string): string | null {
    try {
      const today = new Date().toISOString().split('T')[0];
      const stmt = db.prepare('SELECT comment FROM indicator_comments WHERE date = ? AND symbol = ?');
      const row = stmt.get(today, symbol) as { comment: string } | undefined;

      if (row) {
        console.log(`[SQLiteCache] Hit comment for ${today} (${symbol})`);
        return row.comment;
      }
    } catch (error) {
      console.error('[SQLiteCache] Error getting comment:', error);
    }

    return null;
  }

  /**
   * Store indicator comment for today's date
   */
  setDailyComment(symbol: string, comment: string): void {
    try {
      const today = new Date().toISOString().split('T')[0];
      const stmt = db.prepare('INSERT OR REPLACE INTO indicator_comments (date, symbol, comment) VALUES (?, ?, ?)');
      stmt.run(today, symbol, comment);
      console.log(`[SQLiteCache] Stored comment for ${today} (${symbol})`);
    } catch (error) {
      console.error('[SQLiteCache] Error setting comment:', error);
    }
  }

  getCodesWithReportsInPastYear(): string[] {
    try {
      const codes = new Set<string>();

      // Parse all __all__ cache entries fetched within the past year
      const allRows = db.prepare(
        "SELECT data FROM analyst_reports WHERE code_filter LIKE '__all__%' AND fetched_date >= date('now', '-1 year') ORDER BY created_at DESC"
      ).all() as { data: string }[];
      for (const row of allRows) {
        try {
          const reports = JSON.parse(row.data) as { stockCode?: string }[];
          for (const r of reports) {
            if (r.stockCode) codes.add(r.stockCode);
          }
        } catch { /* skip */ }
      }

      // Also include per-code entries from the past year
      const perCodeRows = db.prepare(
        "SELECT code_filter FROM analyst_reports WHERE code_filter NOT LIKE '__all__%' AND fetched_date >= date('now', '-1 year')"
      ).all() as { code_filter: string }[];
      for (const r of perCodeRows) {
        const code = r.code_filter.split('__')[0];
        if (code) codes.add(code);
      }

      return [...codes];
    } catch {
      return [];
    }
  }

  getReportsForCodeInPastYear(code: string): any[] {
    try {
      const allRows = db.prepare(
        "SELECT data FROM analyst_reports WHERE code_filter LIKE '__all__%' AND fetched_date >= date('now', '-1 year') ORDER BY fetched_date DESC"
      ).all() as { data: string }[];

      const seen = new Set<string>();
      const results: any[] = [];

      for (const row of allRows) {
        try {
          const reports = JSON.parse(row.data) as any[];
          for (const r of reports) {
            if (r.stockCode === code) {
              const key = r.reportIdx ?? `${r.date}_${r.title}`;
              if (!seen.has(key)) {
                seen.add(key);
                results.push(r);
              }
            }
          }
        } catch { /* skip */ }
      }

      results.sort((a, b) => b.date.localeCompare(a.date));
      return results;
    } catch {
      return [];
    }
  }

  getReports(codeFilter: string): any[] | null {
    try {
      const row = db.prepare('SELECT data FROM analyst_reports WHERE code_filter = ? ORDER BY created_at DESC LIMIT 1')
        .get(codeFilter) as { data: string } | undefined;
      if (row) {
        console.log(`[SQLiteCache] Hit reports (filter: "${codeFilter}")`);
        return JSON.parse(row.data);
      }
    } catch (error) {
      console.error('[SQLiteCache] Error getting reports:', error);
    }
    return null;
  }

  setReports(codeFilter: string, reports: any[]): void {
    try {
      const today = new Date().toISOString().split('T')[0];
      db.prepare('INSERT OR REPLACE INTO analyst_reports (fetched_date, code_filter, data) VALUES (?, ?, ?)')
        .run(today, codeFilter, JSON.stringify(reports));
      console.log(`[SQLiteCache] Stored ${reports.length} reports for ${today} (filter: "${codeFilter}")`);
    } catch (error) {
      console.error('[SQLiteCache] Error setting reports:', error);
    }
  }

  getReportAnalysis(idx: string): object | null {
    try {
      const row = db.prepare('SELECT summary FROM report_analyses WHERE report_idx = ?').get(idx) as { summary: string } | undefined;
      if (row) {
        console.log(`[SQLiteCache] Hit report analysis for ${idx}`);
        return JSON.parse(row.summary);
      }
    } catch (error) {
      console.error('[SQLiteCache] Error getting report analysis:', error);
    }
    return null;
  }

  setReportAnalysis(idx: string, summary: object, meta?: object): void {
    try {
      db.prepare('INSERT OR REPLACE INTO report_analyses (report_idx, summary, meta) VALUES (?, ?, ?)')
        .run(idx, JSON.stringify(summary), meta ? JSON.stringify(meta) : null);
      console.log(`[SQLiteCache] Stored report analysis for ${idx}`);
    } catch (error) {
      console.error('[SQLiteCache] Error setting report analysis:', error);
    }
  }

  getAllReportAnalyses(): Array<{ report_idx: string; summary: object; meta: object | null; created_at: string }> {
    try {
      const rows = db.prepare('SELECT report_idx, summary, meta, created_at FROM report_analyses ORDER BY created_at DESC').all() as any[];
      return rows.map(r => ({
        report_idx: r.report_idx,
        summary: JSON.parse(r.summary),
        meta: r.meta ? JSON.parse(r.meta) : null,
        created_at: r.created_at,
      }));
    } catch (error) {
      console.error('[SQLiteCache] Error getting all report analyses:', error);
      return [];
    }
  }

  /**
   * Clear old entries (optional maintenance)
   */
  clearOldEntries(daysToKeep: number = 30): void {
    try {
      const stmt = db.prepare("DELETE FROM daily_analysis WHERE created_at < datetime('now', ?)");
      const info = stmt.run(`-${daysToKeep} days`);
      console.log(`[SQLiteCache] Cleaned up ${info.changes} old entries`);
    } catch (error) {
      console.error('[SQLiteCache] Error clearing old entries:', error);
    }
  }
}

export const sqliteCache = new SQLiteCache();
