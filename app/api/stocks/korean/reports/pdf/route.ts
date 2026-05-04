import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const PDF_DIR = path.join(process.cwd(), 'data', 'reports');

if (!fs.existsSync(PDF_DIR)) {
  fs.mkdirSync(PDF_DIR, { recursive: true });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const idx = searchParams.get('idx');
  const filename = searchParams.get('filename') || `${idx}.pdf`;

  if (!idx) {
    return NextResponse.json({ error: 'idx is required' }, { status: 400 });
  }

  const localPath = path.join(PDF_DIR, `${idx}.pdf`);

  // Serve from local file if already saved
  if (fs.existsSync(localPath)) {
    const buffer = fs.readFileSync(localPath);
    return new Response(buffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(filename)}`,
        'Content-Length': buffer.length.toString(),
      },
    });
  }

  // Fetch from Hankyung and save
  try {
    const url = `https://consensus.hankyung.com/analysis/downpdf?report_idx=${idx}`;
    const response = await fetch(url, {
      headers: {
        'Referer': 'https://consensus.hankyung.com/analysis/list?skinType=business',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept': 'application/pdf,*/*',
      },
    });

    if (!response.ok) {
      return NextResponse.json({ error: `Hankyung returned ${response.status}` }, { status: 502 });
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('pdf') && !contentType.includes('octet-stream')) {
      return NextResponse.json({ error: 'Response is not a PDF' }, { status: 502 });
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    fs.writeFileSync(localPath, buffer);
    console.log(`[PDF] Saved ${idx}.pdf (${buffer.length} bytes)`);

    return new Response(buffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(filename)}`,
        'Content-Length': buffer.length.toString(),
      },
    });
  } catch (error: any) {
    console.error('[PDF] Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
