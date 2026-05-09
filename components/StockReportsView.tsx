'use client';

import { useState, useEffect, useMemo } from 'react';
import StockPriceChart from './StockPriceChart';

interface ReportAnalysis {
  기: string;
  승: string;
  전: string;
  결: string;
}

type AnalysisState = ReportAnalysis | 'loading' | 'error';

interface StoredAnalysis {
  report_idx: string;
  summary: ReportAnalysis;
  meta: {
    stockName: string;
    stockCode: string;
    date: string;
    firm: string;
    analyst: string;
    rating: string;
    title: string;
    targetPrice: number | null;
    pdfFilename: string;
  } | null;
  created_at: string;
}

type ViewTab = 'reports' | 'summaries';

interface Report {
  date: string;
  stockName: string;
  stockCode: string;
  title: string;
  targetPrice: number | null;
  currentPrice: number | null;
  rating: string;
  analyst: string;
  firm: string;
  pdfLink: string;
  reportIdx?: string;
  pdfFilename?: string;
}

function todayStr() { return new Date().toISOString().split('T')[0]; }
function currentMonthStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}
function firstOfMonth(month: string) { return `${month}-01`; }
function lastOfMonth(month: string) {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
}

function getRatingStyle(rating: string) {
  const r = rating.toLowerCase();
  if (r.includes('매수') || r.includes('buy') || r.includes('strong') || r.includes('비중확대') || r.includes('outperform')) {
    return { label: rating, bar: 'bg-emerald-500', badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400' };
  }
  if (r.includes('중립') || r.includes('hold') || r.includes('neutral') || r.includes('시장수익')) {
    return { label: rating, bar: 'bg-amber-400', badge: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400' };
  }
  if (r.includes('매도') || r.includes('sell') || r.includes('비중축소') || r.includes('underperform')) {
    return { label: rating, bar: 'bg-red-500', badge: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400' };
  }
  return { label: rating, bar: 'bg-blue-400', badge: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400' };
}

function UpsideBar({ current, target }: { current: number; target: number }) {
  const upside = (target / current - 1) * 100;
  const isUp = upside >= 0;
  const pct = Math.min(Math.abs(upside) / 100, 1); // cap at 100%

  return (
    <div className="mt-3">
      <div className="flex items-center justify-between mb-1.5">
        <div className="flex items-center gap-3 text-xs">
          <span className="text-zinc-400">현재가</span>
          <span className="font-bold text-zinc-800 dark:text-zinc-100">₩{current.toLocaleString()}</span>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="text-zinc-400">목표가</span>
          <span className="font-bold text-amber-600 dark:text-amber-400">₩{target.toLocaleString()}</span>
        </div>
      </div>
      <div className="relative h-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
        {isUp ? (
          <>
            <div className="absolute left-0 top-0 h-full bg-zinc-300 dark:bg-zinc-600 rounded-full" style={{ width: `${(1 / (1 + pct)) * 100}%` }} />
            <div className="absolute top-0 h-full bg-emerald-500 rounded-full" style={{ left: `${(1 / (1 + pct)) * 100}%`, width: `${(pct / (1 + pct)) * 100}%` }} />
          </>
        ) : (
          <>
            <div className="absolute left-0 top-0 h-full bg-red-400 rounded-full" style={{ width: `${pct * 100}%` }} />
            <div className="absolute top-0 h-full bg-zinc-300 dark:bg-zinc-600 rounded-full" style={{ left: `${pct * 100}%`, right: 0 }} />
          </>
        )}
      </div>
      <div className={`text-right text-xs font-bold mt-1 ${isUp ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}`}>
        {isUp ? '+' : ''}{upside.toFixed(1)}% upside
      </div>
    </div>
  );
}

interface CompanySummary {
  name: string;
  code: string;
  count: number;
  avgTargetPrice: number | null;
  avgCurrentPrice: number | null;
  avgUpside: number | null;
  topRating: string;
}

function calcSummary(reports: Report[]): CompanySummary[] {
  const map = new Map<string, {
    name: string; code: string;
    targets: number[]; currents: number[]; ratings: string[];
  }>();

  for (const r of reports) {
    if (!r.stockCode) continue;
    if (!map.has(r.stockCode)) {
      map.set(r.stockCode, { name: r.stockName, code: r.stockCode, targets: [], currents: [], ratings: [] });
    }
    const e = map.get(r.stockCode)!;
    if (r.targetPrice) e.targets.push(r.targetPrice);
    if (r.currentPrice) e.currents.push(r.currentPrice);
    if (r.rating) e.ratings.push(r.rating);
  }

  return [...map.values()]
    .sort((a, b) => b.targets.length - a.targets.length || b.ratings.length - a.ratings.length)
    .slice(0, 5)
    .map(e => {
      const avgTarget = e.targets.length ? e.targets.reduce((s, v) => s + v, 0) / e.targets.length : null;
      const avgCurrent = e.currents.length ? e.currents.reduce((s, v) => s + v, 0) / e.currents.length : null;
      const avgUpside = avgTarget && avgCurrent ? (avgTarget / avgCurrent - 1) * 100 : null;
      const ratingCount = e.ratings.reduce<Record<string, number>>((acc, r) => { acc[r] = (acc[r] || 0) + 1; return acc; }, {});
      const topRating = Object.entries(ratingCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';
      return { name: e.name, code: e.code, count: e.targets.length || e.ratings.length, avgTargetPrice: avgTarget, avgCurrentPrice: avgCurrent, avgUpside, topRating };
    });
}

const PAGE_SIZE = 21;

type SortKey = 'date' | 'upside_desc' | 'upside_asc';

function upside(r: Report) {
  if (r.targetPrice && r.currentPrice) return (r.targetPrice / r.currentPrice - 1) * 100;
  return null;
}

function sortReports(reports: Report[], key: SortKey): Report[] {
  return [...reports].sort((a, b) => {
    if (key === 'date') return b.date.localeCompare(a.date);
    const ua = upside(a), ub = upside(b);
    if (ua === null && ub === null) return 0;
    if (ua === null) return 1;
    if (ub === null) return -1;
    return key === 'upside_desc' ? ub - ua : ua - ub;
  });
}

export default function StockReportsView({ code }: { code?: string }) {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [month, setMonth] = useState(currentMonthStr());
  const [sdate, setSdate] = useState(firstOfMonth(currentMonthStr()));
  const [edate, setEdate] = useState(todayStr());
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [reportPage, setReportPage] = useState(0);
  const [analyses, setAnalyses] = useState<Record<string, AnalysisState>>({});
  const [activeTab, setActiveTab] = useState<ViewTab>('reports');
  const [storedAnalyses, setStoredAnalyses] = useState<StoredAnalysis[]>([]);
  const [storedLoading, setStoredLoading] = useState(false);

  // When month changes, reset date range to that month's full range
  const handleMonthChange = (m: string) => {
    setMonth(m);
    setSdate(firstOfMonth(m));
    setEdate(lastOfMonth(m));
  };

  const fetchReports = async (forceRefresh = false) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (code) params.set('code', code);
      params.set('month', month);
      if (forceRefresh) params.set('refresh', 'true');
      const res = await fetch(`/api/stocks/korean/reports?${params.toString()}`);
      const data = await res.json();
      if (data.success) {
        setReports(data.reports);
        setFromCache(data.fromCache ?? false);
      }
    } catch (err) {
      console.error('Failed to fetch reports:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchAnalysis = async (idx: string, report?: Report) => {
    if (analyses[idx] && analyses[idx] !== 'error') return;
    setAnalyses(prev => ({ ...prev, [idx]: 'loading' }));
    try {
      const params = new URLSearchParams({ idx });
      if (report) {
        if (report.stockName) params.set('stockName', report.stockName);
        if (report.stockCode) params.set('stockCode', report.stockCode);
        if (report.date) params.set('date', report.date);
        if (report.firm) params.set('firm', report.firm);
        if (report.analyst) params.set('analyst', report.analyst);
        if (report.rating) params.set('rating', report.rating);
        if (report.title) params.set('title', report.title);
        if (report.targetPrice) params.set('targetPrice', String(report.targetPrice));
        if (report.pdfFilename) params.set('pdfFilename', report.pdfFilename);
      }
      const res = await fetch(`/api/stocks/korean/reports/analyze?${params}`);
      const data = await res.json();
      if (data.success) {
        setAnalyses(prev => ({ ...prev, [idx]: data.summary as ReportAnalysis }));
        // refresh stored list if summary tab is active
        if (activeTab === 'summaries') fetchStoredAnalyses();
      } else {
        setAnalyses(prev => ({ ...prev, [idx]: 'error' }));
      }
    } catch {
      setAnalyses(prev => ({ ...prev, [idx]: 'error' }));
    }
  };

  const toggleAnalysis = (idx: string, report?: Report) => {
    if (!analyses[idx]) {
      fetchAnalysis(idx, report);
    } else if (analyses[idx] === 'error') {
      fetchAnalysis(idx, report);
    } else {
      setAnalyses(prev => {
        const next = { ...prev };
        delete next[idx];
        return next;
      });
    }
  };

  const fetchStoredAnalyses = async () => {
    setStoredLoading(true);
    try {
      const res = await fetch('/api/stocks/korean/reports/analyses');
      const data = await res.json();
      if (data.success) setStoredAnalyses(data.analyses);
    } catch {
      // silent
    } finally {
      setStoredLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, [code, month]);

  useEffect(() => {
    setReportPage(0);
  }, [sortKey, selectedCode, sdate, edate]);

  useEffect(() => {
    if (activeTab === 'summaries') fetchStoredAnalyses();
  }, [activeTab]);

  // Client-side date range filter
  const dateFilteredReports = reports.filter(r => r.date >= sdate && r.date <= edate);

  // Summary: top 5 companies by report count (based on date-filtered only)
  const summary = useMemo(() => calcSummary(dateFilteredReports), [dateFilteredReports]);

  // Company filter on top of date filter
  const filteredReports = selectedCode
    ? dateFilteredReports.filter(r => r.stockCode === selectedCode)
    : dateFilteredReports;

  const sortedReports = sortReports(filteredReports, sortKey);
  const totalPages = Math.ceil(sortedReports.length / PAGE_SIZE);
  const pagedReports = sortedReports.slice(reportPage * PAGE_SIZE, (reportPage + 1) * PAGE_SIZE);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h3 className="text-xl font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
            <span className="w-2 h-6 bg-blue-500 rounded-full" />
            애널리스트 보고서
          </h3>

          {/* Tab switcher */}
          <div className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-800 rounded-xl p-1">
            <button
              onClick={() => setActiveTab('reports')}
              className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors ${
                activeTab === 'reports'
                  ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-zinc-50 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'
              }`}
            >
              보고서 목록
            </button>
            <button
              onClick={() => setActiveTab('summaries')}
              className={`flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded-lg transition-colors ${
                activeTab === 'summaries'
                  ? 'bg-white dark:bg-zinc-700 text-violet-700 dark:text-violet-300 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'
              }`}
            >
              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12 2a10 10 0 110 20A10 10 0 0112 2zm0 2a8 8 0 100 16A8 8 0 0012 4zm-1 11h2v2h-2v-2zm0-8h2v6h-2V7z" />
              </svg>
              AI 요약 모음
              {storedAnalyses.length > 0 && (
                <span className="bg-violet-200 dark:bg-violet-800 text-violet-700 dark:text-violet-300 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                  {storedAnalyses.length}
                </span>
              )}
            </button>
          </div>

          {activeTab === 'reports' && (
            <>
              {filteredReports.length > 0 && (
                <span className="text-sm text-zinc-400 bg-zinc-100 dark:bg-zinc-800 px-2.5 py-0.5 rounded-full font-medium">
                  {filteredReports.length}{reports.length !== filteredReports.length && `/${reports.length}`}건
                </span>
              )}
              {selectedCode && (
                <button
                  onClick={() => setSelectedCode(null)}
                  className="flex items-center gap-1 text-xs bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 px-2.5 py-0.5 rounded-full font-medium hover:bg-blue-200 dark:hover:bg-blue-800/60 transition-colors"
                >
                  {summary.find(c => c.code === selectedCode)?.name ?? selectedCode}
                  <span className="ml-0.5 text-blue-400">✕</span>
                </button>
              )}
              {fromCache && (
                <span className="text-xs text-zinc-400 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded-full">캐시</span>
              )}
            </>
          )}
        </div>

        {activeTab === 'reports' && <div className="flex flex-wrap items-center gap-2">
          {/* Sort */}
          <select
            value={sortKey}
            onChange={e => setSortKey(e.target.value as SortKey)}
            className="px-3 py-1.5 text-sm bg-zinc-100 dark:bg-zinc-800 border-none rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-zinc-700 dark:text-zinc-300"
          >
            <option value="date">최신순</option>
            <option value="upside_desc">업사이드 높은순</option>
            <option value="upside_asc">업사이드 낮은순</option>
          </select>

          {/* Date range filter (client-side) */}
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={sdate}
              max={edate}
              onChange={e => setSdate(e.target.value)}
              className="px-3 py-1.5 text-sm bg-zinc-100 dark:bg-zinc-800 border-none rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-zinc-700 dark:text-zinc-300"
            />
            <span className="text-zinc-400 text-sm">~</span>
            <input
              type="date"
              value={edate}
              min={sdate}
              onChange={e => setEdate(e.target.value)}
              className="px-3 py-1.5 text-sm bg-zinc-100 dark:bg-zinc-800 border-none rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-zinc-700 dark:text-zinc-300"
            />
          </div>

          {/* Month crawl */}
          <div className="flex items-center gap-1.5 border-l border-zinc-200 dark:border-zinc-700 pl-2">
            <span className="text-xs text-zinc-400">크롤링</span>
            <input
              type="month"
              value={month}
              onChange={e => handleMonthChange(e.target.value)}
              className="px-3 py-1.5 text-sm bg-zinc-100 dark:bg-zinc-800 border-none rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-zinc-700 dark:text-zinc-300"
            />
            <button
              onClick={() => fetchReports(true)}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-blue-500 hover:text-blue-600 font-medium disabled:opacity-50 bg-blue-50 dark:bg-blue-900/20 rounded-xl transition-colors"
            >
              {loading ? (
                <>
                  <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                  </svg>
                  크롤링 중...
                </>
              ) : '새로 크롤링'}
            </button>
          </div>
        </div>}
      </div>

      {/* AI 요약 모음 탭 */}
      {activeTab === 'summaries' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-zinc-500">
              {storedAnalyses.length > 0 ? `총 ${storedAnalyses.length}건의 AI 요약이 저장되어 있습니다.` : '저장된 AI 요약이 없습니다.'}
            </p>
            <button
              onClick={fetchStoredAnalyses}
              disabled={storedLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 rounded-xl transition-colors disabled:opacity-50"
            >
              <svg className={`w-3.5 h-3.5 ${storedLoading ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              새로고침
            </button>
          </div>

          {storedLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 animate-pulse space-y-3">
                  <div className="h-4 w-24 bg-zinc-200 dark:bg-zinc-700 rounded" />
                  <div className="h-5 w-32 bg-zinc-200 dark:bg-zinc-700 rounded" />
                  <div className="h-3 w-full bg-zinc-200 dark:bg-zinc-700 rounded" />
                  <div className="h-3 w-4/5 bg-zinc-200 dark:bg-zinc-700 rounded" />
                </div>
              ))}
            </div>
          ) : storedAnalyses.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {storedAnalyses.map((item) => {
                const m = item.meta;
                const rStyle = m ? getRatingStyle(m.rating) : { bar: 'bg-violet-400', badge: 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-400' };
                const steps = [
                  { key: '기' as const, label: '기(起)', sub: '배경·주제', color: 'border-sky-400 bg-sky-50 dark:bg-sky-950/30' },
                  { key: '승' as const, label: '승(承)', sub: '분석·근거', color: 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/30' },
                  { key: '전' as const, label: '전(轉)', sub: '전환점·리스크', color: 'border-amber-400 bg-amber-50 dark:bg-amber-950/30' },
                  { key: '결' as const, label: '결(結)', sub: '의견·결론', color: 'border-violet-400 bg-violet-50 dark:bg-violet-950/30' },
                ];
                return (
                  <div key={item.report_idx} className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-hidden flex flex-col">
                    <div className={`h-1 w-full ${rStyle.bar}`} />
                    <div className="p-5 flex flex-col gap-3 flex-1">
                      {/* Meta header */}
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-zinc-400">{m?.date ?? '—'}</span>
                        {m?.rating && (
                          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${rStyle.badge}`}>{m.rating}</span>
                        )}
                      </div>
                      <div>
                        <div className="flex items-baseline gap-2">
                          <span className="text-base font-black text-zinc-900 dark:text-zinc-50">{m?.stockName || '—'}</span>
                          <span className="text-xs text-zinc-400 font-mono">{m?.stockCode}</span>
                        </div>
                        {m?.title && (
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 line-clamp-1">{m.title}</p>
                        )}
                        {m?.firm && (
                          <p className="text-xs text-zinc-400 mt-0.5">{m.firm}{m.analyst ? ` · ${m.analyst}` : ''}</p>
                        )}
                      </div>

                      {/* 기승전결 */}
                      <div className="space-y-2 flex-1">
                        {steps.map(({ key, label, sub, color }) => (
                          <div key={key} className={`rounded-lg border-l-4 px-3 py-2 ${color}`}>
                            <div className="flex items-baseline gap-1 mb-0.5">
                              <span className="text-[11px] font-black text-zinc-800 dark:text-zinc-100">{label}</span>
                              <span className="text-[10px] text-zinc-400">{sub}</span>
                            </div>
                            <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">{item.summary[key]}</p>
                          </div>
                        ))}
                      </div>

                      {/* PDF link */}
                      {m?.pdfFilename && (
                        <a
                          href={`/api/stocks/korean/reports/pdf?idx=${item.report_idx}&filename=${encodeURIComponent(m.pdfFilename)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                          </svg>
                          원문 PDF
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-16 flex flex-col items-center gap-3 text-zinc-400">
              <svg className="w-10 h-10 opacity-30" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12 2a10 10 0 110 20A10 10 0 0112 2zm0 2a8 8 0 100 16A8 8 0 0012 4zm-1 11h2v2h-2v-2zm0-8h2v6h-2V7z" />
              </svg>
              <p className="text-sm">아직 AI 요약이 없습니다.</p>
              <p className="text-xs text-zinc-400">보고서 목록에서 "AI 요약" 버튼을 클릭하면 여기에 모입니다.</p>
            </div>
          )}
        </div>
      )}

      {/* Summary + Cards */}
      {activeTab === 'reports' && <div className="flex gap-6 items-start">

        {/* Left: Summary panel */}
        {summary.length > 0 && (
          <div className="w-64 flex-shrink-0 sticky top-6">
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-hidden">
              <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/80">
                <p className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">많이 언급된 기업 Top 5</p>
                <p className="text-[10px] text-zinc-400 mt-0.5">{dateFilteredReports.length}건 기준</p>
              </div>
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {summary.map((co, i) => {
                  const isSelected = selectedCode === co.code;
                  return (
                  <div
                    key={co.code}
                    onClick={() => setSelectedCode(isSelected ? null : co.code)}
                    className={`px-4 py-3 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-50 dark:bg-blue-950/40 border-l-2 border-blue-500'
                        : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50 border-l-2 border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black flex-shrink-0 ${
                        i === 0 ? 'bg-amber-400 text-white' :
                        i === 1 ? 'bg-zinc-400 text-white' :
                        i === 2 ? 'bg-orange-400 text-white' :
                        'bg-zinc-200 dark:bg-zinc-700 text-zinc-500 dark:text-zinc-400'
                      }`}>{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm font-bold truncate ${isSelected ? 'text-blue-700 dark:text-blue-300' : 'text-zinc-900 dark:text-zinc-50'}`}>{co.name}</p>
                        <p className="text-[10px] text-zinc-400 font-mono">{co.code}</p>
                      </div>
                      {isSelected && <span className="text-[10px] text-blue-400 flex-shrink-0">✕</span>}
                    </div>
                    <div className="space-y-1 pl-7">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-400">보고서</span>
                        <span className="font-semibold text-zinc-700 dark:text-zinc-300">{co.count}건</span>
                      </div>
                      {co.avgCurrentPrice && (
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-zinc-400">현재가</span>
                          <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                            ₩{Math.round(co.avgCurrentPrice).toLocaleString()}
                          </span>
                        </div>
                      )}
                      {co.avgTargetPrice && (
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-zinc-400">평균 목표가</span>
                          <span className="font-bold text-amber-600 dark:text-amber-400">
                            ₩{Math.round(co.avgTargetPrice).toLocaleString()}
                          </span>
                        </div>
                      )}
                      {co.avgUpside !== null && (
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-zinc-400">평균 업사이드</span>
                          <span className={`font-bold ${co.avgUpside >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}`}>
                            {co.avgUpside >= 0 ? '+' : ''}{co.avgUpside.toFixed(1)}%
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-400">주요 의견</span>
                        <span className="font-semibold text-zinc-600 dark:text-zinc-300">{co.topRating}</span>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>

          </div>
        )}

        {/* Right: Chart + Cards grid */}
        <div className="flex-1 min-w-0 flex flex-col gap-4">
          {selectedCode && (() => {
            const co = summary.find(c => c.code === selectedCode);
            return co ? <StockPriceChart code={selectedCode} name={co.name} /> : null;
          })()}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {loading ? (
          Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 animate-pulse space-y-3">
              <div className="flex justify-between">
                <div className="h-3 w-16 bg-zinc-200 dark:bg-zinc-700 rounded" />
                <div className="h-5 w-12 bg-zinc-200 dark:bg-zinc-700 rounded-full" />
              </div>
              <div className="h-5 w-28 bg-zinc-200 dark:bg-zinc-700 rounded" />
              <div className="h-4 w-full bg-zinc-200 dark:bg-zinc-700 rounded" />
              <div className="h-4 w-4/5 bg-zinc-200 dark:bg-zinc-700 rounded" />
              <div className="h-2 w-full bg-zinc-200 dark:bg-zinc-700 rounded-full mt-4" />
            </div>
          ))
        ) : pagedReports.length > 0 ? (
          pagedReports.map((report, idx) => {
            const ratingStyle = getRatingStyle(report.rating);
            const hasPrice = report.targetPrice && report.currentPrice;
            return (
              <div
                key={idx}
                className="relative rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 hover:border-zinc-300 dark:hover:border-zinc-700 hover:shadow-md dark:hover:shadow-zinc-900/40 transition-all overflow-hidden flex flex-col"
              >
                {/* Rating accent bar */}
                <div className={`h-1 w-full ${ratingStyle.bar}`} />

                <div className="p-5 flex flex-col flex-1">
                  {/* Top row: date + firm */}
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs text-zinc-400 font-medium">{report.date}</span>
                    <div className="flex items-center gap-1.5">
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${ratingStyle.badge}`}>
                        {report.rating || '—'}
                      </span>
                    </div>
                  </div>

                  {/* Stock name + code */}
                  <div className="flex items-baseline gap-2 mb-1">
                    <span className="text-lg font-black text-zinc-900 dark:text-zinc-50 leading-tight">{report.stockName || '—'}</span>
                    <span className="text-xs text-zinc-400 font-mono">{report.stockCode}</span>
                  </div>

                  {/* Report title */}
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-relaxed mb-3 flex-1">
                    {report.title || '(제목 없음)'}
                  </p>

                  {/* Analyst + firm */}
                  <div className="flex items-center gap-1.5 text-xs text-zinc-400 mb-4">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                    <span className="font-medium text-zinc-500 dark:text-zinc-400">{report.firm}</span>
                    {report.analyst && <><span>·</span><span>{report.analyst}</span></>}
                  </div>

                  {/* Price section */}
                  <div className="border-t border-zinc-100 dark:border-zinc-800 pt-4">
                    {hasPrice ? (
                      <UpsideBar current={report.currentPrice!} target={report.targetPrice!} />
                    ) : (
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 text-zinc-400">
                          <span>현재가</span>
                          <span className="font-bold text-zinc-700 dark:text-zinc-300">
                            {report.currentPrice ? `₩${report.currentPrice.toLocaleString()}` : '—'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-zinc-400">
                          <span>목표가</span>
                          <span className="font-bold text-amber-600 dark:text-amber-400">
                            {report.targetPrice ? `₩${report.targetPrice.toLocaleString()}` : '—'}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Buttons row */}
                    {report.reportIdx && (
                      <div className="mt-3 flex gap-2">
                        <a
                          href={`/api/stocks/korean/reports/pdf?idx=${report.reportIdx}&filename=${encodeURIComponent(report.pdfFilename || report.reportIdx + '.pdf')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                          </svg>
                          PDF
                        </a>
                        <button
                          onClick={() => toggleAnalysis(report.reportIdx!, report)}
                          disabled={analyses[report.reportIdx] === 'loading'}
                          className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition-colors disabled:opacity-60 ${
                            analyses[report.reportIdx] && analyses[report.reportIdx] !== 'loading' && analyses[report.reportIdx] !== 'error'
                              ? 'bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300 hover:bg-violet-200 dark:hover:bg-violet-900/50'
                              : analyses[report.reportIdx] === 'error'
                                ? 'bg-red-50 dark:bg-red-900/20 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/40'
                                : 'bg-violet-50 dark:bg-violet-900/20 text-violet-600 dark:text-violet-400 hover:bg-violet-100 dark:hover:bg-violet-900/40'
                          }`}
                        >
                          {analyses[report.reportIdx] === 'loading' ? (
                            <>
                              <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                              </svg>
                              분석 중...
                            </>
                          ) : analyses[report.reportIdx] === 'error' ? (
                            <>
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                              </svg>
                              재시도
                            </>
                          ) : analyses[report.reportIdx] ? (
                            <>
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                              </svg>
                              요약 닫기
                            </>
                          ) : (
                            <>
                              <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
                                <path d="M12 2a10 10 0 110 20A10 10 0 0112 2zm0 2a8 8 0 100 16A8 8 0 0012 4zm-1 11h2v2h-2v-2zm0-8h2v6h-2V7z" />
                              </svg>
                              AI 요약
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* AI 기승전결 요약 패널 */}
                {report.reportIdx && analyses[report.reportIdx] && analyses[report.reportIdx] !== 'loading' && analyses[report.reportIdx] !== 'error' && (() => {
                  const s = analyses[report.reportIdx] as ReportAnalysis;
                  const steps = [
                    { key: '기', label: '기(起)', sub: '배경 · 주제', color: 'border-sky-400 bg-sky-50 dark:bg-sky-950/30' },
                    { key: '승', label: '승(承)', sub: '분석 · 근거', color: 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/30' },
                    { key: '전', label: '전(轉)', sub: '전환점 · 리스크', color: 'border-amber-400 bg-amber-50 dark:bg-amber-950/30' },
                    { key: '결', label: '결(結)', sub: '투자의견 · 결론', color: 'border-violet-400 bg-violet-50 dark:bg-violet-950/30' },
                  ] as const;
                  return (
                    <div className="border-t border-violet-200 dark:border-violet-800/50 bg-violet-50/50 dark:bg-violet-950/10 px-5 pb-5 pt-4 space-y-3">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-baseline gap-1.5">
                          <p className="text-[10px] font-bold text-violet-500 dark:text-violet-400 uppercase tracking-wider">AI 요약 · 기승전결</p>
                          <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">{report.stockName}</span>
                          <span className="text-[10px] text-zinc-400 font-mono">{report.stockCode}</span>
                        </div>
                        <div className="flex items-center gap-3 text-xs">
                          {report.currentPrice && (
                            <div className="flex items-center gap-1">
                              <span className="text-zinc-400">현재가</span>
                              <span className="font-bold text-zinc-700 dark:text-zinc-200">₩{report.currentPrice.toLocaleString()}</span>
                            </div>
                          )}
                          {report.targetPrice && (
                            <div className="flex items-center gap-1">
                              <span className="text-zinc-400">목표가</span>
                              <span className="font-bold text-amber-600 dark:text-amber-400">₩{report.targetPrice.toLocaleString()}</span>
                            </div>
                          )}
                        </div>
                      </div>
                      {steps.map(({ key, label, sub, color }) => (
                        <div key={key} className={`rounded-xl border-l-4 p-3 ${color}`}>
                          <div className="flex items-baseline gap-1.5 mb-1">
                            <span className="text-xs font-black text-zinc-800 dark:text-zinc-100">{label}</span>
                            <span className="text-[10px] text-zinc-400">{sub}</span>
                          </div>
                          <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">{s[key]}</p>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            );
          })
        ) : (
          <div className="col-span-full py-16 flex flex-col items-center gap-3 text-zinc-400">
            <svg className="w-10 h-10 opacity-30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            <p className="text-sm">보고서가 없습니다. 크롤링을 실행해주세요.</p>
          </div>
        )}
        </div>{/* end cards grid */}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between mt-4">
            <p className="text-sm text-zinc-500">
              {reportPage * PAGE_SIZE + 1}–{Math.min((reportPage + 1) * PAGE_SIZE, sortedReports.length)} / {sortedReports.length}건
            </p>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setReportPage(0)}
                disabled={reportPage === 0}
                className="px-3 py-1.5 text-sm bg-zinc-100 dark:bg-zinc-800 rounded-xl disabled:opacity-40 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
              >
                «
              </button>
              <button
                onClick={() => setReportPage(p => Math.max(0, p - 1))}
                disabled={reportPage === 0}
                className="px-3 py-1.5 text-sm bg-zinc-100 dark:bg-zinc-800 rounded-xl disabled:opacity-40 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
              >
                이전
              </button>
              {Array.from({ length: totalPages }, (_, i) => i)
                .filter(i => Math.abs(i - reportPage) <= 2)
                .map(i => (
                  <button
                    key={i}
                    onClick={() => setReportPage(i)}
                    className={`px-3 py-1.5 text-sm rounded-xl transition-colors ${
                      i === reportPage
                        ? 'bg-blue-500 text-white font-bold'
                        : 'bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {i + 1}
                  </button>
                ))}
              <button
                onClick={() => setReportPage(p => Math.min(totalPages - 1, p + 1))}
                disabled={reportPage >= totalPages - 1}
                className="px-3 py-1.5 text-sm bg-zinc-100 dark:bg-zinc-800 rounded-xl disabled:opacity-40 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
              >
                다음
              </button>
              <button
                onClick={() => setReportPage(totalPages - 1)}
                disabled={reportPage >= totalPages - 1}
                className="px-3 py-1.5 text-sm bg-zinc-100 dark:bg-zinc-800 rounded-xl disabled:opacity-40 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
              >
                »
              </button>
            </div>
          </div>
        )}

        </div>{/* end flex-1 */}
      </div>}{/* end summary + cards flex / end reports tab */}
    </div>
  );
}
