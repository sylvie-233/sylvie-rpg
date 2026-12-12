import { NextResponse } from 'next/server';

import type { DataTables } from '@/lib/table-model';
import { loadTables, saveTables } from '@/lib/server-content';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    return NextResponse.json({ ok: true, tables: await loadTables() });
  } catch (error) {
    return NextResponse.json(
      { ok: false, issues: [error instanceof Error ? error.message : '读取数据表失败'] },
      { status: 500 },
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json()) as { tables?: unknown };
    if (!body.tables || typeof body.tables !== 'object') {
      return NextResponse.json({ ok: false, issues: ['缺少数据表'] }, { status: 400 });
    }
    const result = await saveTables(body.tables as DataTables);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, issues: [error instanceof Error ? error.message : '保存失败'] },
      { status: 500 },
    );
  }
}
