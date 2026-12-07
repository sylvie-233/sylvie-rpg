import { NextResponse } from 'next/server';

import {
  loadMapMetaList,
  loadMaps,
  saveMapToContentPack,
} from '@/lib/server-content';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 32 * 1024 * 1024;

export async function GET() {
  try {
    const [maps, metaList] = await Promise.all([loadMaps(), loadMapMetaList()]);
    return NextResponse.json({ ok: true, maps, metaList });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : '读取地图失败' },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return NextResponse.json(
        { ok: false, error: '地图内容超过 32MB 上限' },
        { status: 413 },
      );
    }
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json(
        { ok: false, error: '请求体不是有效 JSON' },
        { status: 400 },
      );
    }
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { ok: false, error: '请求体格式错误' },
        { status: 400 },
      );
    }
    const record = body as Record<string, unknown>;
    const saved = await saveMapToContentPack(
      record.fileName,
      record.map,
      record.meta,
    );
    return NextResponse.json({ ok: true, ...saved });
  } catch (error) {
    const message = error instanceof Error ? error.message : '保存地图失败';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
