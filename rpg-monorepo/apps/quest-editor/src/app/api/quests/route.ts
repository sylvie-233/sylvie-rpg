import { NextResponse } from 'next/server';

import { isPlainObject } from '@/lib/quest-model';
import { loadQuests, saveQuests } from '@/lib/server-content';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const loaded = await loadQuests();
    return NextResponse.json({
      ok: true,
      quests: loaded.quests,
      version: loaded.version,
      issues: loaded.issues,
      warnings: loaded.warnings,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, issues: [error instanceof Error ? error.message : '读取任务失败'] },
      { status: 500 },
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ ok: false, issues: ['请求体不是合法 JSON'] }, { status: 400 });
    }
    if (!isPlainObject(body)) {
      return NextResponse.json(
        { ok: false, issues: ['请求体必须是包含 quests 与 baseVersion 的对象'] },
        { status: 400 },
      );
    }
    const baseVersion = typeof body.baseVersion === 'string' ? body.baseVersion : undefined;
    const result = await saveQuests(body.quests, baseVersion);
    if (result.ok) {
      return NextResponse.json({
        ok: true,
        version: result.version,
        quests: result.quests,
        warnings: result.warnings,
      });
    }
    const status = result.conflict ? 409 : 400;
    return NextResponse.json(result, { status });
  } catch (error) {
    return NextResponse.json(
      { ok: false, issues: [error instanceof Error ? error.message : '保存失败'] },
      { status: 500 },
    );
  }
}
