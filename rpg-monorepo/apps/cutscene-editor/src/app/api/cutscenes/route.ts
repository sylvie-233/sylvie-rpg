import { NextResponse } from 'next/server';

import { isRecord, issueToString } from '@/lib/cutscene-model';
import { loadEditorData, saveCutscenes } from '@/lib/server-content';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const data = await loadEditorData();
    const issues = data.issues.map(issueToString);
    return NextResponse.json({
      ok: true,
      cutscenes: data.cutscenes,
      version: data.version,
      ...(issues.length > 0 ? { issues } : {}),
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        issues: [
          error instanceof Error ? error.message : '读取剧情演出失败',
        ],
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
    if (!isRecord(body.cutscenes)) {
      return NextResponse.json(
        {
          ok: false,
          issues: ['缺少剧情演出数据（cutscenes 必须是以 ID 为键的对象）'],
        },
        { status: 400 },
      );
    }
    if (typeof body.baseVersion !== 'string' || !body.baseVersion) {
      return NextResponse.json(
        { ok: false, issues: ['缺少 baseVersion，请刷新页面后重试'] },
        { status: 400 },
      );
    }
    const result = await saveCutscenes(body.cutscenes, body.baseVersion);
    if (result.ok) {
      return NextResponse.json({
        ok: true,
        version: result.version,
        cutscenes: result.cutscenes,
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
      { status: 400 },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, issues: [error instanceof Error ? error.message : '保存失败'] },
      { status: 500 },
    );
  }
}
