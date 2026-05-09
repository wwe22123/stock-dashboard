# 📊 Stock Dashboard

실시간 글로벌 금융 지표 모니터링, AI 시장 분석, 국내 주식 종목 관리를 통합한 투자 대시보드

## 주요 기능

### 📈 글로벌 매크로 지표 (11개)

FRED, Yahoo Finance, CoinGecko에서 실시간으로 11개 핵심 지표를 수집합니다.

| 카테고리 | 지표 | 출처 | 주기 |
|---------|------|------|------|
| **매크로 (6)** | US 10Y Yield | FRED | 일별 |
| | US Dollar Index (DXY) | Yahoo Finance | 일별 |
| | High Yield Spread | FRED | 일별 |
| | M2 Money Supply | FRED | 월별 |
| | Consumer Price Index (CPI) | FRED | 월별 |
| | Total Nonfarm Employment | FRED | 월별 |
| **원자재/자산 (3)** | Crude Oil (WTI) | Yahoo Finance | 일별 |
| | Copper/Gold Ratio | Yahoo Finance | 일별 |
| | Bitcoin (BTC/USD) | CoinGecko | 일별 |
| **시장 심리 (2)** | Manufacturing Confidence | FRED | 월별 |
| | VIX (Fear Index) | Yahoo Finance | 일별 |

- 1D/7D/30D (일별) 및 1M/2M/3M (월별) 다기간 변화율
- 30일/12개월 추세 차트 (Recharts)
- 5분마다 자동 새로고침

### 🤖 AI 시장 분석

- **모델**: Google Gemini 2.5 Flash + Google Search 통합
- **3-Step 분석 프레임워크**: 매크로 레짐 교차 분석(60%) + 뉴스/정책 촉매(20%) + 지정학 리스크(20%)
- **지표별 AI 인사이트**: 11개 지표 각각에 대한 변화 원인 및 시장 영향 (한국어, 2-3문장)
- **캐싱**: Upstash Redis 24시간 캐시 + 쿼터 초과 시 Fallback 자동 선택

### 🇰🇷 국내 주식 관리

#### 종목 리스트
- KOSPI/KOSDAQ 전체 종목 동기화 (Daum Finance API)
- **현재가 빠른 새로고침**: 전체 종목 현재가 일괄 업데이트 (API 2회 호출), 마지막 새로고침 시각 표시
- 관심 종목 즐겨찾기 등록
- 종목명/코드 검색, 시장 필터, 컬럼별 정렬 및 페이지네이션

#### S-RIM 적정가 계산
- **공식**: `적정가 = EPS / 요구수익률(기본 10%)`
- **관심 종목 분석**: 즐겨찾기 종목만 선택적 계산
- **전종목 분석**: KOSPI+KOSDAQ 전체(약 2,500개) 순차 처리
- 현재가 대비 괴리율 표시 (초과 매수/매도 시그널)

#### 마켓 히트맵
- 업종별 등락률 및 거래대금 시각화 (Naver Finance)
- 색상으로 상승/하락 구분

#### 증권사 리포트
- 한국경제 컨센서스에서 리포트 크롤링 (월별 조회)
- 종목코드 검색, 투자의견(매수/중립/매도) 뱃지
- 목표가 vs 현재가 비교
- PDF 로컬 다운로드 및 뷰어
- 종목 클릭 시 주가 차트 팝업

## 기술 스택

| 구분 | 기술 |
|------|------|
| **Frontend** | Next.js 16.1, React 19.2, TypeScript 5, Tailwind CSS 4 |
| **차트** | Recharts 3.6 |
| **AI** | Google Gemini API (`@google/genai`) |
| **캐시** | Upstash Redis (AI 분석), SQLite / better-sqlite3 (종목 데이터) |
| **외부 API** | FRED, Yahoo Finance, CoinGecko, Daum Finance, Naver Finance, 한국경제 컨센서스 |

## 빠른 시작

### 1. 설치

```bash
git clone https://github.com/wwe22123/stock-dashboard.git
cd stock-dashboard
npm install
```

### 2. 환경 변수 설정

`.env.local` 파일 생성:

```bash
GEMINI_API_KEY=your_key          # https://makersuite.google.com/app/apikey
FRED_API_KEY=your_key            # https://fred.stlouisfed.org/docs/api/api_key.html
UPSTASH_REDIS_REST_URL=your_url  # https://console.upstash.com
UPSTASH_REDIS_REST_TOKEN=your_token
```

### 3. 실행

```bash
npm run dev   # http://localhost:3000
npm run build # 프로덕션 빌드
npm start     # 프로덕션 서버
npm run lint  # ESLint 검사
```

## 프로젝트 구조

```
stock-dashboard/
├── app/
│   ├── page.tsx                        # 메인 페이지
│   └── api/
│       ├── indicators/                 # 글로벌 지표 11개
│       ├── ai-prediction/              # Gemini 시장 분석
│       ├── indicator-comments/         # 지표별 AI 인사이트
│       └── stocks/
│           ├── korean/                 # 종목 리스트 (GET/POST/PUT/PATCH)
│           ├── korean/[code]/srim/     # 개별 S-RIM 계산
│           ├── korean/[code]/history/  # 종목 가격 히스토리
│           ├── korean/srim-batch/      # 배치 S-RIM 계산
│           ├── korean/reports/         # 증권사 리포트 크롤링
│           ├── korean/reports/pdf/     # PDF 서빙
│           └── sectors/               # 마켓 히트맵 데이터
├── components/
│   ├── Dashboard.tsx                   # 글로벌 지표 대시보드
│   ├── IndicatorCard.tsx               # 지표 카드 (차트 + AI 인사이트)
│   ├── AIPrediction.tsx                # AI 시장 분석 패널
│   ├── KoreanStocksView.tsx            # 국내 종목 전체 뷰
│   ├── MarketHeatmap.tsx               # 업종 히트맵
│   ├── StockReportsView.tsx            # 증권사 리포트
│   ├── StockPriceChart.tsx             # 종목 가격 차트
│   └── MiniChart.tsx                   # 지표 미니 차트
├── lib/
│   ├── api/
│   │   ├── indicators.ts               # 글로벌 지표 fetch 함수
│   │   ├── gemini.ts                   # Gemini API 연동
│   │   └── korean-stocks.ts            # 국내 종목 fetch/DB 함수
│   ├── cache/
│   │   ├── gemini-cache-redis.ts       # Redis 캐시 (AI 분석, 24h)
│   │   ├── indicator-comment-cache.ts  # Redis 캐시 (지표 인사이트, 24h)
│   │   └── sqlite-cache.ts             # SQLite (종목/리포트 로컬 DB)
│   ├── prompts/                        # AI 프롬프트 템플릿
│   ├── constants/                      # Gemini 모델명 상수
│   └── types/                          # TypeScript 인터페이스
└── data/                               # 로컬 DB + PDF (git 제외)
```

## 캐싱 전략

| 데이터 | 저장소 | TTL |
|--------|--------|-----|
| 글로벌 지표 | Next.js Data Cache | 5분 |
| AI 시장 분석 | Upstash Redis | 24시간 |
| 지표별 AI 인사이트 | Upstash Redis | 24시간 |
| 종목 리스트 / 리포트 | SQLite (로컬) | 영구 (수동 갱신) |
| 다운로드 PDF | 로컬 파일시스템 | 영구 |

## API 엔드포인트 요약

| Method | Endpoint | 설명 |
|--------|----------|------|
| GET | `/api/indicators` | 글로벌 지표 11개 |
| GET | `/api/ai-prediction` | Gemini 시장 분석 |
| POST | `/api/indicator-comments` | 지표별 AI 인사이트 |
| GET | `/api/stocks/korean` | 종목 목록 조회 |
| POST | `/api/stocks/korean` | 종목 리스트 동기화 |
| PUT | `/api/stocks/korean` | 현재가 일괄 새로고침 |
| PATCH | `/api/stocks/korean` | 관심 종목 토글 |
| POST | `/api/stocks/korean/srim-batch` | S-RIM 배치 계산 |
| GET | `/api/stocks/korean/reports` | 증권사 리포트 크롤링 |
| GET | `/api/sectors` | 업종 히트맵 데이터 |
