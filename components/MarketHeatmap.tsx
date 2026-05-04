'use client';

import { useState, useEffect } from 'react';
import { Sector } from '@/lib/api/korean-stocks';
import { Treemap, ResponsiveContainer, Tooltip } from 'recharts';

export default function MarketHeatmap() {
  const [sectors, setSectors] = useState<Sector[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  const fetchSectors = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/stocks/sectors');
      const data = await res.json();
      const list: Sector[] = data.sectors || [];
      setSectors(list);
      if (list.length > 0) setUpdatedAt(list[0].updated_at);
    } catch (err) {
      console.error('Failed to fetch sectors:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSectors();
  }, []);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await fetch('/api/stocks/sectors', { method: 'POST' });
      await fetchSectors();
    } catch (err) {
      console.error('Sync failed:', err);
    } finally {
      setSyncing(false);
    }
  };

  const rising = sectors.filter(s => s.change_rate > 0).length;
  const falling = sectors.filter(s => s.change_rate < 0).length;
  const flat = sectors.filter(s => s.change_rate === 0).length;
  const topGainer = sectors.reduce((a, b) => (a.change_rate > b.change_rate ? a : b), sectors[0] || { name: '', change_rate: 0 });
  const topLoser = sectors.reduce((a, b) => (a.change_rate < b.change_rate ? a : b), sectors[0] || { name: '', change_rate: 0 });

  const getColor = (change: number) => {
    // Korean convention: red = up, blue = down
    const t = Math.min(Math.abs(change) / 3, 1); // 3% = full intensity
    const alpha = 0.25 + t * 0.75;
    if (change > 0) return `rgba(239, 68, 68, ${alpha})`;
    if (change < 0) return `rgba(59, 130, 246, ${alpha})`;
    return 'rgba(161, 161, 170, 0.35)';
  };

  const chartData = sectors
    .filter(s => s.market_cap > 0)
    .map(s => ({
      name: s.name,
      size: s.market_cap,
      change: s.change_rate,
      fill: getColor(s.change_rate),
    }));

  const CustomizedContent = (props: any) => {
    const { x, y, width, height, name, change, fill } = props;
    if (width < 8 || height < 8) return null;

    const showText = width > 45 && height > 30;
    const showChange = width > 45 && height > 52;
    const fontSize = Math.min(Math.max(width / 9, 9), 13);

    return (
      <g>
        <rect
          x={x + 1}
          y={y + 1}
          width={width - 2}
          height={height - 2}
          rx={5}
          ry={5}
          style={{ fill, stroke: 'rgba(0,0,0,0.12)', strokeWidth: 1 }}
        />
        {showText && (
          <text
            x={x + width / 2}
            y={y + height / 2 + (showChange ? -9 : 4)}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#fff"
            fontSize={fontSize}
            fontWeight="700"
            style={{ filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.6))' }}
          >
            {name.length > 7 ? name.slice(0, 6) + '…' : name}
          </text>
        )}
        {showChange && (
          <text
            x={x + width / 2}
            y={y + height / 2 + 10}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="rgba(255,255,255,0.85)"
            fontSize={Math.max(fontSize - 1, 9)}
            fontWeight="600"
            style={{ filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.5))' }}
          >
            {(change ?? 0) > 0 ? '+' : ''}{Number(change ?? 0).toFixed(2)}%
          </text>
        )}
      </g>
    );
  };

  const formatTime = (ts: string) => {
    try {
      const d = new Date(ts);
      return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')} 기준`;
    } catch {
      return '';
    }
  };

  return (
    <div className="w-full">
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
            <span className="w-2 h-6 bg-amber-500 rounded-full" />
            업종별 시세 히트맵
          </h2>
          <p className="text-sm text-zinc-500 mt-0.5">
            거래대금 비중 기준
            {updatedAt && <span className="ml-2 text-zinc-400 text-xs">{formatTime(updatedAt)}</span>}
          </p>
        </div>
        <button
          onClick={handleSync}
          disabled={syncing}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 rounded-xl transition-all disabled:opacity-50"
        >
          <svg className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          {syncing ? '갱신 중...' : '시세 갱신'}
        </button>
      </div>

      {/* Stats bar */}
      {sectors.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mb-4 px-1">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" />
            <span className="text-red-500 font-bold text-sm">{rising}</span>
            <span className="text-zinc-500 text-sm">상승</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />
            <span className="text-blue-500 font-bold text-sm">{falling}</span>
            <span className="text-zinc-500 text-sm">하락</span>
          </div>
          {flat > 0 && (
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-zinc-400 inline-block" />
              <span className="text-zinc-400 font-bold text-sm">{flat}</span>
              <span className="text-zinc-500 text-sm">보합</span>
            </div>
          )}
          <div className="h-4 w-px bg-zinc-200 dark:bg-zinc-700 mx-1" />
          {topGainer.name && (
            <div className="flex items-center gap-1.5 text-xs text-zinc-500">
              <span>강세</span>
              <span className="text-red-500 font-bold">{topGainer.name}</span>
              <span className="text-red-500 font-semibold">+{topGainer.change_rate.toFixed(2)}%</span>
            </div>
          )}
          {topLoser.name && topLoser.change_rate < 0 && (
            <div className="flex items-center gap-1.5 text-xs text-zinc-500">
              <span>약세</span>
              <span className="text-blue-500 font-bold">{topLoser.name}</span>
              <span className="text-blue-500 font-semibold">{topLoser.change_rate.toFixed(2)}%</span>
            </div>
          )}
          <div className="ml-auto text-xs text-zinc-400">총 {sectors.length}개 업종</div>
        </div>
      )}

      {/* Treemap */}
      <div className="rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/40" style={{ height: 500 }}>
        {loading && sectors.length === 0 ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3">
            <div className="w-8 h-8 border-2 border-zinc-300 dark:border-zinc-600 border-t-zinc-600 dark:border-t-zinc-300 rounded-full animate-spin" />
            <p className="text-sm text-zinc-400">업종 데이터를 불러오는 중...</p>
          </div>
        ) : chartData.length === 0 ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3">
            <p className="text-sm text-zinc-400">업종 데이터가 없습니다.</p>
            <button onClick={handleSync} className="text-xs text-blue-500 hover:underline font-medium">
              시세 갱신하기
            </button>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <Treemap
              data={chartData}
              dataKey="size"
              aspectRatio={16 / 9}
              stroke="transparent"
              content={<CustomizedContent />}
            >
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0].payload;
                  const isUp = d.change > 0;
                  const isDown = d.change < 0;
                  return (
                    <div className="bg-white dark:bg-zinc-900 px-4 py-3 rounded-xl shadow-2xl border border-zinc-200 dark:border-zinc-700 text-xs min-w-[160px]">
                      <p className="font-bold text-zinc-900 dark:text-zinc-50 text-sm mb-2">{d.name}</p>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-6">
                          <span className="text-zinc-400">등락률</span>
                          <span className={`font-black text-base ${isUp ? 'text-red-500' : isDown ? 'text-blue-500' : 'text-zinc-400'}`}>
                            {isUp ? '+' : ''}{Number(d.change).toFixed(2)}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-6">
                          <span className="text-zinc-400">거래대금</span>
                          <span className="text-zinc-700 dark:text-zinc-300 font-semibold">
                            ₩{(d.size / 100).toFixed(0)}억
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
            </Treemap>
          </ResponsiveContainer>
        )}
      </div>

      {/* Legend */}
      <div className="mt-3 flex items-center justify-end gap-5 text-[10px] text-zinc-400 uppercase tracking-widest font-bold">
        <div className="flex items-center gap-1.5">
          <div className="flex gap-0.5">
            <div className="w-3 h-3 rounded-sm bg-red-200" />
            <div className="w-3 h-3 rounded-sm bg-red-400" />
            <div className="w-3 h-3 rounded-sm bg-red-600" />
          </div>
          <span>상승 강도</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="flex gap-0.5">
            <div className="w-3 h-3 rounded-sm bg-blue-200" />
            <div className="w-3 h-3 rounded-sm bg-blue-400" />
            <div className="w-3 h-3 rounded-sm bg-blue-600" />
          </div>
          <span>하락 강도</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-sm bg-zinc-300 dark:bg-zinc-600" />
          <span>보합</span>
        </div>
        <span className="text-zinc-300 dark:text-zinc-600">크기 = 거래대금</span>
      </div>
    </div>
  );
}
