import { IndicatorData } from '@/lib/types/indicators';
import MiniChart from './MiniChart';

const DESCRIPTIONS: Record<string, string> = {
  US10Y:  '미국 장기금리 기준. 상승 시 성장주·채권 가격 하락 압력',
  DXY:    '달러 강세 척도. 상승 시 신흥국·원자재 전반 부담',
  HYS:    '정크본드 가산금리. 상승 시 신용위험 확대·위험회피 신호',
  M2:     '시중 유동성 총량. 감소 시 금융시장 유동성 축소',
  CPI:    '인플레이션 측정. 상승 시 연준 긴축 압력 증가',
  PAYEMS: '미국 경기 바로미터. 고용 강세는 소비·금리 상승으로 연결',
  OIL:    '글로벌 경기·에너지 비용 지표. 원가·물가에 직접 영향',
  'Cu/Au':'경기낙관(구리) vs 안전자산(금) 비율. 상승 시 경기회복 기대',
  BTC:    '위험자산 심리·유동성 선행 지표',
  MFG:    '제조업 경기 방향성. 100 상회 시 확장, 하회 시 수축',
  VIX:    '시장 변동성·불확실성. 20↑ 불안, 30↑ 공포 국면',
  KOSPI:  '한국 대표 주가지수. 외국인 수급·환율 영향 민감',
  KOSDAQ: '한국 중소·기술주 지수. 성장주 심리 반영',
  SAMSUNG:'삼성전자 주가. 반도체 업황·KOSPI 전체 방향성과 연동',
};

interface IndicatorCardProps {
  indicator: IndicatorData;
  aiComment?: string;
  isLoadingComments?: boolean;
  index?: number;
}

export default function IndicatorCard({ indicator, aiComment, isLoadingComments = false, index = 0 }: IndicatorCardProps) {
  const getChangeColor = (change: number) => {
    return change >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400';
  };

  const getBgColor = (change: number) => {
    return change >= 0 ? 'bg-green-50 dark:bg-green-900/60' : 'bg-red-50 dark:bg-red-900/60';
  };

  // Check if this is monthly data (uses 1M/2M/3M periods)
  const isMonthlyData = ['MFG', 'M2', 'CPI', 'PAYEMS'].includes(indicator.symbol);

  // Filter history to show only last N calendar days (not just N entries)
  const getFilteredHistory = (history: typeof indicator.history, days: number) => {
    if (!history || history.length === 0) return [];

    const lastDate = new Date(history[history.length - 1].date);
    const cutoffDate = new Date(lastDate);
    cutoffDate.setDate(cutoffDate.getDate() - days);

    return history.filter(point => new Date(point.date) >= cutoffDate);
  };

  return (
    <div
      className="glass-card rounded-xl p-6 h-full flex flex-col gap-4 opacity-0 group"
      style={{
        animation: 'fadeInUp 0.5s ease-out forwards',
        animationDelay: `${index * 50}ms`,
      }}
    >
      <div className="flex flex-col gap-4 flex-1">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-sm font-medium text-zinc-500 dark:text-zinc-300">
              {indicator.name}
            </h3>
            <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-0.5">
              {indicator.symbol}
            </p>
            {DESCRIPTIONS[indicator.symbol] && (
              <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-1.5 leading-relaxed">
                {DESCRIPTIONS[indicator.symbol]}
              </p>
            )}
          </div>
        </div>

        <div>
          <p className="text-3xl font-bold text-zinc-900 dark:text-zinc-50">
            {indicator.value.toFixed(2)}
            {indicator.unit && (
              <span className="text-lg font-normal text-zinc-500 dark:text-zinc-300 ml-1">
                {indicator.unit}
              </span>
            )}
          </p>
        </div>

        {/* Period changes: 1D, 7D, 30D (or 1M, 2M, 3M for monthly data) */}
        <div className="space-y-2">
          {/* Period 1 change */}
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              {isMonthlyData ? '1M' : '1D'}
            </span>
            <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded ${getBgColor(indicator.change)}`}>
              <span className={`text-xs font-semibold ${getChangeColor(indicator.change)}`}>
                {indicator.change >= 0 ? '↑' : '↓'}
              </span>
              <span className={`text-xs font-semibold ${getChangeColor(indicator.change)}`}>
                {indicator.change >= 0 ? '+' : ''}{indicator.change.toFixed(2)}
              </span>
              <span className={`text-xs font-semibold ${getChangeColor(indicator.change)}`}>
                ({indicator.change >= 0 ? '+' : ''}{indicator.changePercent.toFixed(2)}%)
              </span>
            </div>
          </div>

          {/* Period 2 change */}
          {indicator.changePercent7d !== undefined && (
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {isMonthlyData ? '2M' : '7D'}
              </span>
              <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded ${getBgColor(indicator.change7d!)}`}>
                <span className={`text-xs font-semibold ${getChangeColor(indicator.change7d!)}`}>
                  {indicator.change7d! >= 0 ? '↑' : '↓'}
                </span>
                <span className={`text-xs font-semibold ${getChangeColor(indicator.change7d!)}`}>
                  {indicator.change7d! >= 0 ? '+' : ''}{indicator.change7d!.toFixed(2)}
                </span>
                <span className={`text-xs font-semibold ${getChangeColor(indicator.change7d!)}`}>
                  ({indicator.change7d! >= 0 ? '+' : ''}{indicator.changePercent7d!.toFixed(2)}%)
                </span>
              </div>
            </div>
          )}

          {/* Period 3 change */}
          {indicator.changePercent30d !== undefined && (
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {isMonthlyData ? '3M' : '30D'}
              </span>
              <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded ${getBgColor(indicator.change30d!)}`}>
                <span className={`text-xs font-semibold ${getChangeColor(indicator.change30d!)}`}>
                  {indicator.change30d! >= 0 ? '↑' : '↓'}
                </span>
                <span className={`text-xs font-semibold ${getChangeColor(indicator.change30d!)}`}>
                  {indicator.change30d! >= 0 ? '+' : ''}{indicator.change30d!.toFixed(2)}
                </span>
                <span className={`text-xs font-semibold ${getChangeColor(indicator.change30d!)}`}>
                  ({indicator.change30d! >= 0 ? '+' : ''}{indicator.changePercent30d!.toFixed(2)}%)
                </span>
              </div>
            </div>
          )}
        </div>

        {indicator.history && indicator.history.length > 0 && (
          <div className="pt-2">
            <p className="text-xs text-zinc-400 dark:text-zinc-400 mb-2">
              {isMonthlyData ? 'Last 12 months' : 'Last 30 days'}
            </p>
            <MiniChart
              data={
                isMonthlyData
                  ? indicator.history.slice(-12) // Monthly data: show last 12 entries (12 months)
                  : getFilteredHistory(indicator.history, 30) // Daily data: show last 30 calendar days
              }
              isPositive={
                isMonthlyData && indicator.history.length >= 2
                  ? indicator.history[indicator.history.length - 1].value >= indicator.history[0].value // 12-month change
                  : (indicator.change30d !== undefined ? indicator.change30d >= 0 : indicator.change >= 0) // 30D or 1D change
              }
            />

            {/* AI Comment - 차트 바로 아래에 배치 */}
            {isLoadingComments && !aiComment ? (
              <div className="mt-3 p-3 bg-purple-50/80 dark:bg-purple-950/20 rounded-lg border border-purple-100/50 dark:border-purple-800/50 backdrop-blur-sm">
                <div className="flex items-start gap-2">
                  <span className="text-xs text-purple-600 dark:text-purple-400 font-semibold shrink-0">
                    AI 분석
                  </span>
                  <div className="flex items-center gap-2">
                    <div
                      className="w-4 h-4 bg-purple-600 dark:bg-purple-400 rounded-full"
                      style={{ animation: 'wiggle 2s ease-in-out infinite' }}
                    ></div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      분석 중...
                    </p>
                  </div>
                </div>
              </div>
            ) : aiComment ? (
              <div className="mt-3 p-3 bg-purple-50/80 dark:bg-purple-950/20 rounded-lg border border-purple-100/50 dark:border-purple-800/50 backdrop-blur-sm">
                <div className="flex items-start gap-2">
                  <span className="text-xs text-purple-600 dark:text-purple-400 font-semibold shrink-0">
                    AI 분석
                  </span>
                  <p className="text-xs text-zinc-700 dark:text-zinc-200 leading-relaxed">
                    {aiComment}
                  </p>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>

      <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 mt-auto">
        <p className="text-xs text-zinc-400 dark:text-zinc-400">
          Updated: {new Date(indicator.lastUpdated).toLocaleTimeString()}
        </p>
      </div>
    </div>
  );
}
