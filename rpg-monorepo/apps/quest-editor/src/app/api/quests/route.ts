import { NextResponse } from 'next/server';

import type { QuestDef } from '@sylvie/types';

import { loadQuests, saveQuests } from '@/lib/server-content';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    return NextResponse.json({ ok: true, quests: await loadQuests() });
  } catch (error) {
    return NextResponse.json(
      { ok: false, issues: [error instanceof Error ? error.message : '读取任务失败'] },
      { status: 500 },
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json()) as { quests?: unknown };
    if (!body.quests || typeof body.quests !== 'object') {
      return NextResponse.json({ ok: false, issues: ['缺少任务数据'] }, { status: 400 });
    }
    const result = await saveQuests(body.quests as Record<string, QuestDef>);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, issues: [error instanceof Error ? error.message : '保存失败'] },
      { status: 500 },
    );
  }
}
