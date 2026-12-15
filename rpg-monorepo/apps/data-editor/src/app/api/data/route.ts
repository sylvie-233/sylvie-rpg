import { NextResponse } from 'next/server';

import type { DataTables } from '@/lib/table-model';
import { loadEditorContext, saveTables } from '@/lib/server-content';

export const dynamic = 'force-dynamic';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export async function GET(): Promise<NextResponse> {
  try {
    const context = await loadEditorContext();
    return NextResponse.json({
      ok: true,
      tables: context.tables,
      version: context.version,
      references: context.references,
      resources: context.resources,
      usageIndex: context.usageIndex,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, issues: [error instanceof Error ? error.message : '读取数据表失败'] },
      { status: 500 },
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json()) as {
      tables?: unknown;
      baseVersion?: unknown;
    };
    if (!isRecord(body.tables)) {
      return NextResponse.json({ ok: false, issues: ['缺少数据表'] }, { status: 400 });
    }
    if (
      !isRecord(body.tables.items) ||
      !isRecord(body.tables.skills) ||
      !isRecord(body.tables.enemies) ||
      !isRecord(body.tables.shops) ||
      !isRecord(body.tables.recipes)
    ) {
      return NextResponse.json(
        { ok: false, issues: ['数据表必须包含 items / skills / enemies / shops / recipes'] },
        { status: 400 },
      );
    }
    const baseVersion = typeof body.baseVersion === 'string' ? body.baseVersion : undefined;
    const result = await saveTables(body.tables as unknown as DataTables, { baseVersion });
    if (!result.ok) {
      const status = 'conflict' in result && result.conflict ? 409 : 400;
      return NextResponse.json(result, { status });
    }
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, issues: [error instanceof Error ? error.message : '保存失败'] },
      { status: 500 },
    );
  }
}
