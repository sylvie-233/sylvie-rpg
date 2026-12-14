import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { NextResponse } from 'next/server';

import { validateAtlasDocument } from '@/lib/sprite-model';
import type { AtlasDocument } from '@/lib/sprite-model';

const MAX_IMAGE_BYTES = 32 * 1024 * 1024;
const NAME_PATTERN = /^[A-Za-z0-9_-]+$/;

function findRepoRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '..'),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '../..'),
    path.resolve(/* turbopackIgnore: true */ process.cwd(), '../../..'),
  ];
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'contents/moonlit/game/assets/maps'))) {
      return candidate;
    }
  }
  throw new Error('无法定位仓库根目录');
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const text = await request.text();
    if (text.length > MAX_IMAGE_BYTES * 2) {
      return NextResponse.json(
        { ok: false, error: '图集数据超过上限' },
        { status: 413 },
      );
    }
    const body = JSON.parse(text) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!NAME_PATTERN.test(name)) {
      return NextResponse.json(
        { ok: false, error: '名称只能包含字母、数字、下划线和短横线' },
        { status: 400 },
      );
    }
    const image = typeof body.image === 'string' ? body.image : '';
    const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(image);
    if (!match?.[1]) {
      return NextResponse.json(
        { ok: false, error: '图集图片必须是 PNG data URL' },
        { status: 400 },
      );
    }
    const bytes = Buffer.from(match[1], 'base64');
    if (bytes.length > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { ok: false, error: 'PNG 超过 32MB 上限' },
        { status: 413 },
      );
    }
    if (!body.json || typeof body.json !== 'object') {
      return NextResponse.json(
        { ok: false, error: '缺少 atlas JSON' },
        { status: 400 },
      );
    }

    const root = findRepoRoot();
    const targetDir = path.join(root, 'contents/moonlit/game/assets/atlases');
    await fs.mkdir(targetDir, { recursive: true });
    const imageName = `${name}.png`;
    const atlas = body.json as {
      meta?: Record<string, unknown>;
      [key: string]: unknown;
    };
    atlas.meta = {
      ...(atlas.meta ?? {}),
      image: imageName,
    };
    const issues = validateAtlasDocument(atlas as unknown as AtlasDocument).filter(
      (issue) => issue.severity === 'error',
    );
    if (issues.length > 0) {
      return NextResponse.json(
        { ok: false, error: issues.map((issue) => issue.message).join('；') },
        { status: 400 },
      );
    }
    await fs.writeFile(path.join(targetDir, imageName), bytes);
    await fs.writeFile(
      path.join(targetDir, `${name}.json`),
      `${JSON.stringify(atlas, null, 2)}\n`,
      'utf8',
    );
    return NextResponse.json({
      ok: true,
      image: `contents/moonlit/game/assets/atlases/${imageName}`,
      json: `contents/moonlit/game/assets/atlases/${name}.json`,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : '保存精灵表失败' },
      { status: 500 },
    );
  }
}
