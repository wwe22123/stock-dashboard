'use client';

import { useState, useEffect, useCallback, useRef, Fragment } from 'react';
import { KStock } from '@/lib/api/korean-stocks';
import MarketHeatmap from './MarketHeatmap';
import StockReportsView from './StockReportsView';

interface InlineReport {
  date: string;
  title: string;
  rating: string;
  firm: string;
  analyst: string;
  targetPrice: number | null;
  reportIdx?: string;
  pdfLink?: string;
}

function ratingBadge(rating: string) {
  const r = rating.toLowerCase();
  if (r.includes('매수') || r.includes('buy') || r.includes('비중확대') || r.includes('outperform'))
    return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400';
  if (r.includes('중립') || r.includes('hold') || r.includes('neutral'))
    return 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400';
  if (r.includes('매도') || r.includes('sell') || r.includes('비중축소'))
    return 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400';
  return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400';
}

export default function KoreanStocksView() {
  const [stocks, setStocks] = useState<KStock[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [expandedCode, setExpandedCode] = useState<string | null>(null);
  const [rowReports, setRowReports] = useState<Record<string, InlineReport[]>>({});
  const [rowReportsLoading, setRowReportsLoading] = useState<string | null>(null);
  const [codesWithReports, setCodesWithReports] = useState<Set<string>>(new Set());
  const [syncing, setSyncing] = useState(false);
  const [priceRefreshing, setPriceRefreshing] = useState(false);
  const [lastPriceRefresh, setLastPriceRefresh] = useState<Date | null>(null);
  const priceRefreshInitialized = useRef(false);
  const [srimSyncing, setSrimSyncing] = useState(false);
  const [search, setSearch] = useState('');
  const [market, setMarket] = useState('ALL');
  const [offset, setOffset] = useState(0);
  const [sortBy, setSortBy] = useState('name');
  const [sortDir, setSortDir] = useState<'ASC' | 'DESC'>('ASC');
  const limit = 50;

  const fetchStocks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/stocks/korean?search=${encodeURIComponent(search)}&market=${market}&offset=${offset}&limit=${limit}&orderBy=${sortBy}&orderDir=${sortDir}`);
      const data = await res.json();
      setStocks(data.stocks || []);
      setTotal(data.total || 0);
      if (!priceRefreshInitialized.current) {
        const updatedAt = data.stocks?.[0]?.updated_at;
        if (updatedAt) setLastPriceRefresh(new Date(updatedAt));
        priceRefreshInitialized.current = true;
      }
    } catch (err) {
      console.error('Failed to fetch stocks:', err);
    } finally {
      setLoading(false);
    }
  }, [search, market, offset, sortBy, sortDir]);

  useEffect(() => {
    fetchStocks();
  }, [fetchStocks]);

  useEffect(() => {
    fetch('/api/stocks/korean/reports?codesOnly=true')
      .then(r => r.json())
      .then(data => setCodesWithReports(new Set(data.codes || [])))
      .catch(() => {});
  }, []);

  const handleRowClick = async (code: string) => {
    if (expandedCode === code) {
      setExpandedCode(null);
      return;
    }
    setExpandedCode(code);
    if (rowReports[code]) return; // already fetched

    setRowReportsLoading(code);
    try {
      const res = await fetch(`/api/stocks/korean/reports?code=${code}&allYear=true`);
      const data = await res.json();
      setRowReports(prev => ({ ...prev, [code]: data.reports || [] }));
    } catch {
      setRowReports(prev => ({ ...prev, [code]: [] }));
    } finally {
      setRowReportsLoading(null);
    }
  };

  const handlePriceRefresh = async () => {
    setPriceRefreshing(true);
    try {
      await fetch('/api/stocks/korean', { method: 'PUT' });
      setLastPriceRefresh(new Date());
      fetchStocks();
    } catch (err) {
      console.error('Price refresh failed:', err);
    } finally {
      setPriceRefreshing(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      await fetch('/api/stocks/korean', { method: 'POST' });
      fetchStocks();
    } catch (err) {
      console.error('Sync failed:', err);
    } finally {
      setSyncing(false);
    }
  };

  const handleSrimBatch = async () => {
    setSrimSyncing(true);
    try {
      await fetch('/api/stocks/korean/srim-batch', { method: 'POST' });
      fetchStocks();
    } catch (err) {
      console.error('S-RIM Batch failed:', err);
    } finally {
      setSrimSyncing(false);
    }
  };

  const handleSrimAll = async () => {
    if (!confirm('전체 종목(약 2,500개) 분석은 시간이 오래 걸립니다(약 15분). 진행하시겠습니까?')) return;
    setSrimSyncing(true);
    try {
      await fetch('/api/stocks/korean/srim-batch?all=true', { method: 'POST' });
      fetchStocks();
    } catch (err) {
      console.error('S-RIM Full Scan failed:', err);
    } finally {
      setSrimSyncing(false);
    }
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
    setOffset(0); // Reset to first page on search
  };

  const handleMarketChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setMarket(e.target.value);
    setOffset(0);
  };

  const toggleFavorite = async (code: string) => {
    try {
      const res = await fetch('/api/stocks/korean', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      if (res.ok) {
        setStocks(stocks.map(s => s.code === code ? { ...s, is_favorite: 1 - s.is_favorite } : s));
      }
    } catch (err) {
      console.error('Failed to toggle favorite:', err);
    }
  };

  const handleSort = (column: string) => {
    if (sortBy === column) {
      setSortDir(sortDir === 'ASC' ? 'DESC' : 'ASC');
    } else {
      setSortBy(column);
      setSortDir('DESC'); // Default to DESC for new column (usually more useful for finance)
    }
    setOffset(0);
  };

  const SortIcon = ({ column }: { column: string }) => {
    if (sortBy !== column) return (
      <svg className="w-3 h-3 ml-1 text-zinc-400 opacity-0 group-hover:opacity-100 transition-opacity" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
      </svg>
    );
    return sortDir === 'ASC' ? (
      <svg className="w-3 h-3 ml-1 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
      </svg>
    ) : (
      <svg className="w-3 h-3 ml-1 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
      </svg>
    );
  };

  return (
    <div className="w-full">
      <div className="mb-12">
        <StockReportsView />
      </div>

      <div className="border-t border-zinc-200 dark:border-zinc-800 pt-8 mb-8">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2 mb-2">
          <span className="w-2 h-6 bg-blue-500 rounded-full"></span>
          국내 기업 리스트
        </h2>
        <p className="text-sm text-zinc-500">관심 있는 기업을 찾고 차트를 확인하세요</p>
      </div>

      <div className="flex flex-col md:flex-row items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-4 w-full md:w-auto">
          <div className="relative flex-1 md:w-64">
            <input
              type="text"
              placeholder="Search code or name..."
              value={search}
              onChange={handleSearchChange}
              className="w-full pl-10 pr-4 py-2 bg-zinc-100 dark:bg-zinc-800 border-none rounded-xl focus:ring-2 focus:ring-blue-500 transition-all outline-none"
            />
            <svg className="absolute left-3 top-2.5 w-5 h-5 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          <select
            value={market}
            onChange={handleMarketChange}
            className="px-4 py-2 bg-zinc-100 dark:bg-zinc-800 border-none rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
          >
            <option value="ALL">All Markets</option>
            <option value="KOSPI">KOSPI</option>
            <option value="KOSDAQ">KOSDAQ</option>
          </select>
        </div>
        
        <div className="flex items-center gap-2">
          <button
            onClick={handleSrimBatch}
            disabled={srimSyncing}
            className="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl transition-all disabled:opacity-50 text-sm font-bold shadow-lg shadow-amber-500/20"
            title="관심 종목들에 대해 S-RIM 적정 주가를 계산합니다"
          >
            <svg className={`w-4 h-4 ${srimSyncing ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
            {srimSyncing ? '계산 중...' : 'S-RIM 분석(관심)'}
          </button>

          <button
            onClick={handleSrimAll}
            disabled={srimSyncing}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition-all disabled:opacity-50 text-sm font-bold shadow-lg shadow-emerald-500/20"
            title="상장된 모든 종목(약 2,500개)에 대해 S-RIM 적정 주가를 계산합니다"
          >
            <svg className={`w-4 h-4 ${srimSyncing ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            {srimSyncing ? '전체 분석 중...' : 'S-RIM 전종목 분석'}
          </button>

          <div className="flex flex-col items-end gap-0.5">
            <button
              onClick={handlePriceRefresh}
              disabled={priceRefreshing}
              className="flex items-center gap-2 px-4 py-2 bg-sky-500 hover:bg-sky-600 text-white rounded-xl transition-all disabled:opacity-50 text-sm font-medium shadow-lg shadow-sky-500/20"
              title="현재가만 빠르게 새로고침합니다"
            >
              <svg className={`w-4 h-4 ${priceRefreshing ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              {priceRefreshing ? '새로고침 중...' : '현재가 새로고침'}
            </button>
            {lastPriceRefresh && (
              <span className="text-xs text-zinc-400 dark:text-zinc-500 pr-1">
                {lastPriceRefresh.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 기준
              </span>
            )}
          </div>

          <button
            onClick={handleSync}
            disabled={syncing}
            className="flex items-center gap-2 px-4 py-2 bg-zinc-900 dark:bg-zinc-50 text-white dark:text-zinc-900 rounded-xl transition-all disabled:opacity-50 text-sm font-medium"
          >
            <svg className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            {syncing ? 'Syncing...' : 'Sync List'}
          </button>
        </div>
      </div>

      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-zinc-50 dark:bg-zinc-900/50">
              <tr>
                <th className="px-6 py-4 text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  <button onClick={() => handleSort('code')} className="flex items-center group">
                    Symbol <SortIcon column="code" />
                  </button>
                </th>
                <th className="px-6 py-4 text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  <button onClick={() => handleSort('name')} className="flex items-center group">
                    Name <SortIcon column="name" />
                  </button>
                </th>
                <th className="px-6 py-4 text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  <button onClick={() => handleSort('market')} className="flex items-center group">
                    Market <SortIcon column="market" />
                  </button>
                </th>
                <th className="px-6 py-4 text-xs font-semibold text-zinc-500 uppercase tracking-wider text-right">
                  <button onClick={() => handleSort('roe')} className="flex items-center justify-end group w-full">
                    ROE (%) <SortIcon column="roe" />
                  </button>
                </th>
                <th className="px-6 py-4 text-xs font-semibold text-zinc-500 uppercase tracking-wider text-right">
                  <button onClick={() => handleSort('current_price')} className="flex items-center justify-end group w-full">
                    현재가 <SortIcon column="current_price" />
                  </button>
                </th>
                <th className="px-6 py-4 text-xs font-semibold text-zinc-500 uppercase tracking-wider text-right text-amber-600 dark:text-amber-400">
                  <button onClick={() => handleSort('srim_price')} className="flex items-center justify-end group w-full">
                    S-RIM 적정가 <SortIcon column="srim_price" />
                  </button>
                </th>
                <th className="px-6 py-4 text-xs font-semibold text-zinc-500 uppercase tracking-wider text-right">
                  <button onClick={() => handleSort('gap')} className="flex items-center justify-end group w-full">
                    괴리율 <SortIcon column="gap" />
                  </button>
                </th>
                <th className="px-6 py-4 text-xs font-semibold text-zinc-500 uppercase tracking-wider text-center">관심</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-6 py-4"><div className="h-4 w-16 bg-zinc-200 dark:bg-zinc-700 rounded"></div></td>
                    <td className="px-6 py-4"><div className="h-4 w-32 bg-zinc-200 dark:bg-zinc-700 rounded"></div></td>
                    <td className="px-6 py-4"><div className="h-4 w-20 bg-zinc-200 dark:bg-zinc-700 rounded"></div></td>
                    <td className="px-6 py-4"><div className="h-4 w-12 bg-zinc-200 dark:bg-zinc-700 rounded ml-auto"></div></td>
                    <td className="px-6 py-4"><div className="h-4 w-20 bg-zinc-200 dark:bg-zinc-700 rounded ml-auto"></div></td>
                    <td className="px-6 py-4"><div className="h-4 w-20 bg-zinc-200 dark:bg-zinc-700 rounded ml-auto"></div></td>
                    <td className="px-6 py-4"><div className="h-4 w-16 bg-zinc-200 dark:bg-zinc-700 rounded ml-auto"></div></td>
                    <td className="px-6 py-4"><div className="h-6 w-6 mx-auto bg-zinc-200 dark:bg-zinc-700 rounded-full"></div></td>
                  </tr>
                ))
              ) : stocks.length > 0 ? (
                stocks.map((stock) => {
                  const gap = stock.srim_price && stock.current_price
                    ? ((stock.srim_price - stock.current_price) / stock.current_price) * 100
                    : null;
                  const hasReports = codesWithReports.has(stock.code);
                  const isExpanded = expandedCode === stock.code;
                  const reports = rowReports[stock.code];
                  const isLoadingReports = rowReportsLoading === stock.code;

                  return (
                    <Fragment key={stock.code}>
                      <tr
                        onClick={hasReports ? () => handleRowClick(stock.code) : undefined}
                        className={`transition-colors ${hasReports ? 'cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50' : ''} ${isExpanded ? 'bg-zinc-50 dark:bg-zinc-800/30' : ''}`}
                      >
                        <td className="px-6 py-4 font-mono text-sm">
                          <div className="flex items-center gap-1.5">
                            {hasReports && (
                              <svg className={`w-3 h-3 text-zinc-400 flex-shrink-0 transition-transform ${isExpanded ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                              </svg>
                            )}
                            {stock.code}
                          </div>
                        </td>
                        <td className="px-6 py-4 font-medium text-zinc-900 dark:text-zinc-100">{stock.name}</td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 rounded-md text-xs font-medium ${
                            stock.market === 'KOSPI' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' : 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300'
                          }`}>
                            {stock.market}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right font-mono text-sm text-zinc-600 dark:text-zinc-400">
                          {stock.roe ? `${stock.roe.toFixed(2)}%` : '-'}
                        </td>
                        <td className="px-6 py-4 text-right font-mono text-sm text-zinc-900 dark:text-zinc-100">
                          {stock.current_price ? `₩${Math.round(stock.current_price).toLocaleString()}` : '-'}
                        </td>
                        <td className="px-6 py-4 text-right font-bold text-amber-600 dark:text-amber-400">
                          {stock.srim_price ? `₩${Math.round(stock.srim_price).toLocaleString()}` : '-'}
                        </td>
                        <td className="px-6 py-4 text-right">
                          {gap !== null ? (
                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                              gap > 0
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400'
                            }`}>
                              {gap > 0 ? '+' : ''}{gap.toFixed(1)}%
                            </span>
                          ) : '-'}
                        </td>
                        <td className="px-6 py-4 text-center">
                          <button
                            onClick={(e) => { e.stopPropagation(); toggleFavorite(stock.code); }}
                            className={`transition-all hover:scale-125 ${stock.is_favorite ? 'text-rose-500' : 'text-zinc-300 dark:text-zinc-600'}`}
                          >
                            <svg className="w-6 h-6" fill={stock.is_favorite ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                            </svg>
                          </button>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-zinc-50/80 dark:bg-zinc-900/40">
                          <td colSpan={8} className="px-8 py-3 border-b border-zinc-200 dark:border-zinc-800">
                            {isLoadingReports ? (
                              <div className="flex items-center gap-2 py-2 text-sm text-zinc-400">
                                <svg className="w-4 h-4 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                </svg>
                                리포트 조회 중...
                              </div>
                            ) : reports && reports.length > 0 ? (
                              <div className="space-y-0 divide-y divide-zinc-200 dark:divide-zinc-700/50">
                                {reports.slice(0, 5).map((r, i) => (
                                  <div key={i} className="flex items-center gap-4 py-2 text-xs">
                                    <span className="text-zinc-400 w-20 flex-shrink-0">{r.date}</span>
                                    <span className={`px-1.5 py-0.5 rounded text-xs font-medium flex-shrink-0 ${ratingBadge(r.rating)}`}>{r.rating}</span>
                                    <span className="text-zinc-700 dark:text-zinc-300 flex-1 truncate">{r.title}</span>
                                    <span className="text-zinc-400 flex-shrink-0">{r.firm} · {r.analyst}</span>
                                    {r.targetPrice && (
                                      <span className="text-amber-600 dark:text-amber-400 font-mono font-medium flex-shrink-0">
                                        TP ₩{r.targetPrice.toLocaleString()}
                                      </span>
                                    )}
                                    {r.reportIdx && (
                                      <a
                                        href={`/api/stocks/korean/reports/pdf?idx=${r.reportIdx}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="flex-shrink-0 text-blue-500 hover:text-blue-600"
                                        title="PDF 보기"
                                      >
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                                        </svg>
                                      </a>
                                    )}
                                  </div>
                                ))}
                                {reports.length > 5 && (
                                  <p className="pt-2 text-xs text-zinc-400">+{reports.length - 5}개 더 있음 — 상단 리포트 탭에서 전체 확인</p>
                                )}
                              </div>
                            ) : (
                              <p className="py-2 text-xs text-zinc-400">이번 달 리포트가 없습니다.</p>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
              })
            ) : (
              <tr>
                <td colSpan={8} className="px-6 py-12 text-center text-zinc-500">
                  No stocks found. Click Sync to fetch the latest list.
                </td>
              </tr>
            )}
            </tbody>
          </table>
        </div>
      </div>

      {total > limit && (
        <div className="flex items-center justify-between mt-6">
          <p className="text-sm text-zinc-500">
            Showing {offset + 1} to {Math.min(offset + limit, total)} of {total} results
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setOffset(Math.max(0, offset - limit))}
              disabled={offset === 0}
              className="px-4 py-2 bg-zinc-100 dark:bg-zinc-800 rounded-xl disabled:opacity-50 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
            >
              Previous
            </button>
            <button
              onClick={() => setOffset(offset + limit)}
              disabled={offset + limit >= total}
              className="px-4 py-2 bg-zinc-100 dark:bg-zinc-800 rounded-xl disabled:opacity-50 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
            >
              Next
            </button>
          </div>
        </div>
      )}

      <div className="border-t border-zinc-200 dark:border-zinc-800 pt-12 mt-12">
        <MarketHeatmap />
      </div>

    </div>
  );
}
