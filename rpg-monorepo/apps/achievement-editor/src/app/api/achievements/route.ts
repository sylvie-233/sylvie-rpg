import { NextResponse } from 'next/server';

import { isRecord } from '@/lib/achievement-model';
import {
  loadAchievementsState,
  saveAchievements,
} from '@/lib/server-content';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const state = await loadAchievementsState();
    return NextResponse.json({
      ok: true,
      achievements: state.achievements,
      version: state.version,
      ...(state.issues.length > 0 ? { issues: state.issues } : {}),
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, issues: [error instanceof Error ? error.message : '读取成就失败'] },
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
    if (!Array.isArray(body.achievements)) {
      return NextResponse.json(
        { ok: false, issues: ['缺少成就数据（achievements 必须是数组）'] },
        { status: 400 },
      );
    }
    if (typeof body.baseVersion !== 'string' || !body.baseVersion) {
      return NextResponse.json(
        { ok: false, issues: ['缺少 baseVersion，请刷新页面后重试'] },
        { status: 400 },
      );
    }
    const result = await saveAchievements(body.achievements, body.baseVersion);
    if (result.ok) {
      return NextResponse.json({ ok: true, version: result.version });
    }
    if (result.conflict) {
      return NextResponse.json(
        {
          ok: false,
          conflict: true,
          issues: result.issues,
          currentVersion: result.currentVersion,
        },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { ok: false, issues: result.issues },
      { status: 400 },
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, issues: [error instanceof Error ? error.message : '保存失败'] },
      { status: 500 },
    );
  }
}
