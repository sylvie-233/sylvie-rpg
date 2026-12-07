import { NextResponse } from 'next/server';

import { loadDialogues, saveDialogues } from '@/lib/server-content';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 16 * 1024 * 1024;

export async function GET() {
  try {
    const dialogues = await loadDialogues();
    return NextResponse.json({ ok: true, dialogues });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : '读取对话失败' },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return NextResponse.json(
        { ok: false, error: '对话数据超过 16MB 上限' },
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
    const dialogues = await saveDialogues(record.dialogues);
    return NextResponse.json({ ok: true, dialogues });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : '保存对话失败' },
      { status: 400 },
    );
  }
}
