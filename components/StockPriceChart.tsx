'use client';

import { useState, useEffect } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
} from 'recharts';

interface HistoryPoint {
  date: string;
  value: number;
}

interface StockPriceChartProps {
  code: string;
  name: string;
}

export default function StockPriceChart({ code, name }: StockPriceChartProps) {
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<'5Y' | '1Y' | '3M' | '1M' | '1W'>('5Y');

  useEffect(() => {
    async function fetchHistory() {
      setLoading(true);
      try {
        const res = await fetch(`/api/stocks/korean/${code}/history?range=${range}`);
        if (!res.ok) throw new Error('Failed to fetch history');
        const data = await res.json();
        setHistory(data.history || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error loading chart');
      } finally {
        setLoading(false);
      }
    }
    fetchHistory();
  }, [code, range]);

  if (loading && history.length === 0) {

    return (
      <div className="w-full h-48 flex items-center justify-center bg-zinc-50 dark:bg-zinc-900/50 rounded-xl animate-pulse">
        <p className="text-sm text-zinc-400">Loading chart...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="w-full h-48 flex items-center justify-center bg-red-50 dark:bg-red-900/10 rounded-xl border border-red-100 dark:border-red-900/20">
        <p className="text-sm text-red-500">Failed to load price history</p>
      </div>
    );
  }

  // Calculate stats
  const currentPrice = history.length > 0 ? history[history.length - 1].value : 0;
  const startPrice = history.length > 0 ? history[0].value : 0;
  const change = currentPrice - startPrice;
  const changePercent = startPrice !== 0 ? (change / startPrice) * 100 : 0;
  const isPositive = change >= 0;

  return (
    <div className="w-full bg-white dark:bg-zinc-900/30 rounded-2xl p-4 border border-zinc-200 dark:border-zinc-800">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">{name}</h4>
          <p className="text-xs text-zinc-500 font-mono">{code}</p>
        </div>
        <div className="text-right">
          <p className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
            ₩{currentPrice.toLocaleString()}
          </p>
          <p className={`text-xs font-medium ${isPositive ? 'text-emerald-500' : 'text-rose-500'}`}>
            {isPositive ? '+' : ''}{changePercent.toFixed(2)}% ({range})
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1 mb-4 bg-zinc-100 dark:bg-zinc-800/50 p-1 rounded-lg w-fit">
        {(['5Y', '1Y', '3M', '1M', '1W'] as const).map((r) => (
          <button
            key={r}
            onClick={() => setRange(r)}
            className={`px-3 py-1 text-[10px] font-bold rounded-md transition-all ${
              range === r
                ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-zinc-50 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'
            }`}
          >
            {r}
          </button>
        ))}
      </div>

      <div className="h-40 w-full relative">
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/50 dark:bg-zinc-900/50 z-10 rounded-xl backdrop-blur-[1px]">
            <div className="w-5 h-5 border-2 border-zinc-300 border-t-zinc-800 dark:border-zinc-700 dark:border-t-zinc-200 rounded-full animate-spin"></div>
          </div>
        )}
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={history}>
            <defs>
              <linearGradient id={`colorPrice-${code}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={isPositive ? '#10b981' : '#f43f5e'} stopOpacity={0.3} />
                <stop offset="95%" stopColor={isPositive ? '#10b981' : '#f43f5e'} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isPositive ? '#10b98122' : '#f43f5e22'} />
            <XAxis 
              dataKey="date" 
              tick={{ fontSize: 10, fill: '#888' }}
              tickLine={false}
              axisLine={false}
              minTickGap={30}
              tickFormatter={(value) => {
                const date = new Date(value);
                if (range === '1W') {
                  const day = `${date.getMonth() + 1}/${date.getDate()}`;
                  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
                  return `${day} ${time}`;
                }
                if (range === '5Y') {
                  const yy = date.getFullYear().toString().substring(2);
                  const mm = String(date.getMonth() + 1).padStart(2, '0');
                  return `${yy}/${mm}`;
                }
                return `${date.getMonth() + 1}/${date.getDate()}`;
              }}
            />
            <YAxis 
              tick={{ fontSize: 10, fill: '#888' }}
              tickLine={false}
              axisLine={false}
              width={40}
              domain={['auto', 'auto']}
              tickFormatter={(value) => {
                if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`;
                if (value >= 1000) return `${(value / 1000).toFixed(0)}k`;
                return value;
              }}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  return (
                    <div className="bg-white dark:bg-zinc-800 p-2 rounded-lg shadow-xl border border-zinc-200 dark:border-zinc-700 text-xs">
                      <p className="text-zinc-500">{payload[0].payload.date}</p>
                      <p className="font-bold text-zinc-900 dark:text-zinc-50">₩{payload[0].value?.toLocaleString()}</p>
                    </div>
                  );
                }
                return null;
              }}
            />
            <Area
              type="monotone"
              dataKey="value"
              stroke={isPositive ? '#10b981' : '#f43f5e'}
              strokeWidth={2}
              fillOpacity={1}
              fill={`url(#colorPrice-${code})`}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
