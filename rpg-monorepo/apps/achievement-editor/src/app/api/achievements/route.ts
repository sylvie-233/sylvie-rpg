import { NextResponse } from 'next/server';

import type { AchievementDef } from '@sylvie/types';

import { loadAchievements, saveAchievements } from '@/lib/server-content';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    return NextResponse.json({ ok: true, achievements: await loadAchievements() });
  } catch (error) {
    return NextResponse.json(
      { ok: false, issues: [error instanceof Error ? error.message : '读取成就失败'] },
      { status: 500 },
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json()) as { achievements?: unknown };
    if (!Array.isArray(body.achievements)) {
      return NextResponse.json({ ok: false, issues: ['缺少成就数据'] }, { status: 400 });
    }
    const result = await saveAchievements(body.achievements as AchievementDef[]);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, issues: [error instanceof Error ? error.message : '保存失败'] },
      { status: 500 },
    );
  }
}
