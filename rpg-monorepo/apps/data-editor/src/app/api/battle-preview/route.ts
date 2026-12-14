import { NextResponse } from 'next/server';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import type { EnemyDef, ItemDef, RpgContentPack, SkillDef } from '@sylvie/types';

import { runBattlePreview } from '@/lib/battle-preview';
import type { BattlePreviewInput } from '@/lib/battle-preview-types';
import { loadTables } from '@/lib/server-content';
import type { DataTables } from '@/lib/table-model';

export const dynamic = 'force-dynamic';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function buildContent(tables: unknown, latest: DataTables): RpgContentPack {
  const incoming = isRecord(tables) ? tables : {};
  return {
    ...MOONLIT_CONTENT,
    items: isRecord(incoming.items)
      ? (incoming.items as unknown as Record<string, ItemDef>)
      : latest.items,
    skills: isRecord(incoming.skills)
      ? (incoming.skills as unknown as Record<string, SkillDef>)
      : latest.skills,
    enemies: isRecord(incoming.enemies)
      ? (incoming.enemies as unknown as Record<string, EnemyDef>)
      : latest.enemies,
  };
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json()) as Partial<BattlePreviewInput> & {
      tables?: DataTables;
    };
    if (!Array.isArray(body.enemies)) {
      return NextResponse.json({ ok: false, error: '缺少敌人配置' }, { status: 400 });
    }
    const latestTables = await loadTables();
    const result = runBattlePreview(buildContent(body.tables, latestTables), {
      enemies: body.enemies,
      level: Number(body.level ?? 5),
      seed: Number(body.seed ?? 1),
      background: body.background ?? 'plains',
    });
    if ('error' in result) {
      return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : '战斗预览失败' },
      { status: 500 },
    );
  }
}
