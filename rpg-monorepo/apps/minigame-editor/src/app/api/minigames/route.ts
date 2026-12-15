import { NextResponse } from 'next/server';

import { isRecord } from '@/lib/minigame-model';
import { loadEditorData, saveMinigames } from '@/lib/server-content';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const data = await loadEditorData();
    return NextResponse.json({
      ok: true,
      minigames: data.minigames,
      version: data.version,
      items: data.items,
      flags: data.flags,
      issues: data.issues,
      project: data.project,
      warnings: data.warnings,
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        issues: [error instanceof Error ? error.message : '读取小游戏数据失败'],
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, issues: ['请求体不是有效的 JSON'] },
      { status: 400 },
    );
  }
  try {
    if (!isRecord(body)) {
      return NextResponse.json(
        { ok: false, issues: ['请求体必须是对象'] },
        { status: 400 },
      );
    }
    if (!isRecord(body.minigames)) {
      return NextResponse.json(
        {
          ok: false,
          issues: ['缺少小游戏数据（minigames 必须是以 ID 为键的对象）'],
        },
        { status: 400 },
      );
    }
    if (Object.keys(body.minigames).length === 0) {
      return NextResponse.json(
        { ok: false, issues: ['至少需要保留一个小游戏定义'] },
        { status: 400 },
      );
    }
    if (typeof body.baseVersion !== 'string' || !body.baseVersion) {
      return NextResponse.json(
        { ok: false, issues: ['缺少 baseVersion，请刷新页面后重试'] },
        { status: 400 },
      );
    }
    const result = await saveMinigames(body.minigames, {
      baseVersion: body.baseVersion,
    });
    if (result.ok) {
      return NextResponse.json({
        ok: true,
        version: result.version,
        minigames: result.minigames,
        warnings: result.warnings,
      });
    }
    if (result.conflict) {
      return NextResponse.json(
        {
          ok: false,
          conflict: true,
          issues: result.issues,
          currentVersion: result.currentVersion,
          ...(result.warnings ? { warnings: result.warnings } : {}),
        },
        { status: 409 },
      );
    }
    return NextResponse.json(
      {
        ok: false,
        issues: result.issues,
        ...(result.warnings ? { warnings: result.warnings } : {}),
      },
      { status: 422 },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, issues: [error instanceof Error ? error.message : '保存失败'] },
      { status: 500 },
    );
  }
}
