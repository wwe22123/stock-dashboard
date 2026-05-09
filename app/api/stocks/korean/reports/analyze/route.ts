import { NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import fs from 'fs';
import path from 'path';
import { sqliteCache } from '@/lib/cache/sqlite-cache';

const PDF_DIR = path.join(process.cwd(), 'data', 'reports');
const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

const HANKYUNG_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  'Referer': 'https://consensus.hankyung.com/analysis/list?skinType=business',
  'Accept': 'application/pdf,*/*',
};

const PROMPT = `이 증권 분석 보고서를 한국어로 기승전결(起承轉結) 4단계 구조로 요약해주세요.

각 단계별로 2~3문장으로 간결하고 명확하게 작성:
- 기(起): 보고서의 배경과 핵심 주제 — 어떤 기업/섹터를 다루며 분석의 출발점은 무엇인가
- 승(承): 본론의 핵심 분석 내용과 근거 — 실적 현황, 밸류에이션, 업황, 경쟁 구도 등
- 전(轉): 주목할 전환점, 리스크 또는 기회 요인 — 투자자가 고려해야 할 변수
- 결(結): 최종 투자 의견, 목표주가, 결론

반드시 아래 JSON 형식으로만 응답하세요 (다른 텍스트 없이):
{"기":"...","승":"...","전":"...","결":"..."}`;

async function downloadPdf(idx: string): Promise<boolean> {
  const localPath = path.join(PDF_DIR, `${idx}.pdf`);
  if (fs.existsSync(localPath)) return true;
  try {
    const res = await fetch(`https://consensus.hankyung.com/analysis/downpdf?report_idx=${idx}`, {
      headers: HANKYUNG_HEADERS,
    });
    if (!res.ok) return false;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('pdf') && !ct.includes('octet-stream')) return false;
    const buffer = Buffer.from(await res.arrayBuffer());
    if (!fs.existsSync(PDF_DIR)) fs.mkdirSync(PDF_DIR, { recursive: true });
    fs.writeFileSync(localPath, buffer);
    return true;
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const idx = searchParams.get('idx');

  if (!idx || !/^\d+$/.test(idx)) {
    return NextResponse.json({ error: 'Invalid idx' }, { status: 400 });
  }

  // Collect report metadata from query params (passed by the frontend)
  const meta = {
    stockName: searchParams.get('stockName') || '',
    stockCode: searchParams.get('stockCode') || '',
    date: searchParams.get('date') || '',
    firm: searchParams.get('firm') || '',
    analyst: searchParams.get('analyst') || '',
    rating: searchParams.get('rating') || '',
    title: searchParams.get('title') || '',
    targetPrice: searchParams.get('targetPrice') ? Number(searchParams.get('targetPrice')) : null,
    pdfFilename: searchParams.get('pdfFilename') || '',
  };

  // Check cache first
  const cached = sqliteCache.getReportAnalysis(idx);
  if (cached) {
    return NextResponse.json({ success: true, summary: cached, fromCache: true });
  }

  // Ensure PDF is available locally
  const pdfPath = path.join(PDF_DIR, `${idx}.pdf`);
  if (!fs.existsSync(pdfPath)) {
    const ok = await downloadPdf(idx);
    if (!ok) {
      return NextResponse.json({ error: 'PDF를 다운로드할 수 없습니다.' }, { status: 404 });
    }
  }

  const pdfBuffer = fs.readFileSync(pdfPath);

  if (pdfBuffer.length > 20 * 1024 * 1024) {
    return NextResponse.json({ error: 'PDF 파일이 너무 큽니다 (20MB 초과).' }, { status: 413 });
  }

  const base64Data = pdfBuffer.toString('base64');

  const contents = [
    {
      role: 'user',
      parts: [
        { inlineData: { mimeType: 'application/pdf', data: base64Data } },
        { text: PROMPT },
      ],
    },
  ];

  const MAX_RETRIES = 4;
  // 429(rate limit): 15s → 30s → 60s / 503(unavailable): 4s → 8s
  const getDelay = (attempt: number, isRateLimit: boolean) =>
    isRateLimit ? [15000, 30000, 60000, 120000][attempt] ?? 120000
                : [4000, 8000, 16000, 30000][attempt] ?? 30000;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await genAI.models.generateContent({
        model: 'gemini-2.5-flash-lite',
        contents,
      });

      const text = response.text ?? '';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        console.error('[Analyze] Unexpected response:', text);
        return NextResponse.json({ error: 'AI 응답 파싱 실패' }, { status: 500 });
      }

      const summary = JSON.parse(jsonMatch[0]) as { 기: string; 승: string; 전: string; 결: string };
      sqliteCache.setReportAnalysis(idx, summary, meta);

      return NextResponse.json({ success: true, summary });
    } catch (error: any) {
      const msg = error?.message?.toLowerCase() ?? '';
      const isRateLimit = msg.includes('429') || msg.includes('quota') || msg.includes('resource exhausted') || msg.includes('rate limit');
      const isUnavailable = msg.includes('503') || msg.includes('unavailable') || msg.includes('overloaded');
      const isRetryable = isRateLimit || isUnavailable;

      if (isRetryable && attempt < MAX_RETRIES) {
        const delay = getDelay(attempt, isRateLimit);
        console.warn(`[Analyze] ${isRateLimit ? '429 rate limit' : '503'} on attempt ${attempt + 1}, retrying in ${delay / 1000}s...`);
        await new Promise(r => setTimeout(r, delay));
        continue;
      }

      console.error(`[Analyze] Gemini error (attempt ${attempt + 1}):`, error);
      const userMsg = isRateLimit
        ? 'API 요청 한도 초과. 잠시 후 다시 시도해주세요.'
        : 'AI 분석 중 오류가 발생했습니다.';
      return NextResponse.json({ error: userMsg }, { status: isRateLimit ? 429 : 500 });
    }
  }

  return NextResponse.json({ error: '최대 재시도 횟수를 초과했습니다. 잠시 후 다시 시도해주세요.' }, { status: 429 });
}
