import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

import { NextResponse } from 'next/server';

import {
  isValidAtlasKey,
  readPngDimensions,
  sanitizeFrameName,
  validateAtlasDocument,
} from '@sylvie/rpg-content-tools';
import {
  VersionConflictError,
  getFileVersion,
  readVersionedText,
  writeFileAtomic,
  writeJsonAtomic,
} from '@sylvie/rpg-content-tools/editor-io';
import type { AtlasDocument, AtlasValidationIssue } from '@sylvie/rpg-content-tools';

import {
  collectAtlasMapReferences,
  collectAtlasSourceReferences,
} from '@/lib/atlas-references';
import type { AtlasReference } from '@/lib/atlas-references';
import type {
  AtlasLibraryEntry,
  AtlasLibraryResponse,
  AtlasSaveResponse,
} from '@/lib/atlas-types';

const MAX_IMAGE_BYTES = 32 * 1024 * 1024;
const MAX_BODY_CHARS = MAX_IMAGE_BYTES * 2;
const ATLAS_DIR_REL = 'contents/moonlit/game/assets/atlases';
const MAPS_DIR_REL = 'contents/moonlit/game/assets/maps';
const GAME_SRC_REL = 'contents/moonlit/game/src';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 同一进程内串行化图集写入，避免并发保存时 PNG 回滚覆盖另一个请求的新图片。 */
let atlasWriteQueue: Promise<unknown> = Promise.resolve();

function withAtlasWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const run = atlasWriteQueue.catch(() => undefined).then(task);
  atlasWriteQueue = run;
  return run;
}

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readMapDocuments(root: string): Promise<Record<string, unknown>> {
  const mapsDir = path.join(root, MAPS_DIR_REL);
  const result: Record<string, unknown> = {};
  let entries: string[];
  try {
    entries = await fs.readdir(mapsDir);
  } catch {
    return result;
  }
  for (const fileName of entries) {
    if (!fileName.endsWith('.json')) {
      continue;
    }
    try {
      const text = await fs.readFile(path.join(mapsDir, fileName), 'utf8');
      result[fileName.replace(/\.json$/i, '')] = JSON.parse(text) as unknown;
    } catch {
      // 地图解析错误由内容校验脚本处理；这里仅跳过，避免影响图集列表。
    }
  }
  return result;
}

async function readSourceFiles(root: string): Promise<Record<string, string>> {
  const srcDir = path.join(root, GAME_SRC_REL);
  const result: Record<string, string> = {};
  async function walk(dir: string): Promise<void> {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => null);
    if (!entries) {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
        continue;
      }
      if (!/\.(ts|tsx)$/i.test(entry.name)) {
        continue;
      }
      try {
        const stat = await fs.stat(fullPath);
        if (stat.size > 512 * 1024) {
          continue;
        }
        const relative = path.relative(root, fullPath).split(path.sep).join('/');
        result[relative] = await fs.readFile(fullPath, 'utf8');
      } catch {
        // 忽略单个不可读源码文件
      }
    }
  }
  await walk(srcDir);
  return result;
}

function referenceNameSets(atlas: AtlasDocument | null): {
  frameNames: Set<string>;
  animationNames: Set<string>;
} {
  if (!atlas || !isRecord(atlas)) {
    return { frameNames: new Set(), animationNames: new Set() };
  }
  return {
    frameNames: new Set(isRecord(atlas.frames) ? Object.keys(atlas.frames) : []),
    animationNames: new Set(
      isRecord(atlas.animations) ? Object.keys(atlas.animations) : [],
    ),
  };
}

function collectReferences(
  name: string,
  atlas: AtlasDocument | null,
  maps: Record<string, unknown>,
  sourceFiles: Record<string, string>,
): AtlasReference[] {
  const { frameNames, animationNames } = referenceNameSets(atlas);
  return [
    ...collectAtlasMapReferences(name, maps, frameNames, animationNames),
    ...collectAtlasSourceReferences(name, sourceFiles, frameNames, animationNames),
  ];
}

async function buildLibraryEntry(
  root: string,
  name: string,
  maps: Record<string, unknown>,
  sourceFiles: Record<string, string>,
): Promise<AtlasLibraryEntry> {
  const targetDir = path.join(root, ATLAS_DIR_REL);
  const jsonName = `${name}.json`;
  const imageName = `${name}.png`;
  const jsonPath = path.join(targetDir, jsonName);
  const imagePath = path.join(targetDir, imageName);
  const hasJson = existsSync(jsonPath);
  const hasPng = existsSync(imagePath);
  const issues: AtlasValidationIssue[] = [];
  let atlas: AtlasDocument | null = null;
  let version = 'missing';
  let image: string | null = null;
  let dimensions: { width: number; height: number } | null = null;

  if (!isValidAtlasKey(name)) {
    issues.push({
      severity: 'error',
      code: 'atlas.name',
      message: '图集文件名只能包含字母、数字、下划线和短横线',
    });
  }
  if (hasJson) {
    try {
      const loaded = await readVersionedText(jsonPath);
      version = loaded.version;
      const parsed = JSON.parse(loaded.text) as unknown;
      if (isRecord(parsed)) {
        atlas = parsed as unknown as AtlasDocument;
      } else {
        issues.push({
          severity: 'error',
          code: 'atlas.parse',
          message: '图集 JSON 顶层必须是对象',
        });
      }
    } catch (error) {
      issues.push({
        severity: 'error',
        code: 'atlas.parse',
        message: `图集 JSON 解析失败：${error instanceof Error ? error.message : String(error)}`,
      });
    }
  } else {
    issues.push({
      severity: 'error',
      code: 'atlas.pair',
      message: '缺少同名 JSON 文件',
    });
  }

  if (hasPng) {
    try {
      const bytes = await fs.readFile(imagePath);
      image = `data:image/png;base64,${bytes.toString('base64')}`;
      dimensions = readPngDimensions(bytes);
      if (!dimensions) {
        issues.push({
          severity: 'error',
          code: 'atlas.png',
          message: 'PNG 签名或 IHDR 头无效',
        });
      }
    } catch (error) {
      issues.push({
        severity: 'error',
        code: 'atlas.png',
        message: `无法读取 PNG：${error instanceof Error ? error.message : String(error)}`,
      });
    }
  } else {
    issues.push({
      severity: 'error',
      code: 'atlas.pair',
      message: '缺少同名 PNG 文件',
    });
  }

  if (atlas) {
    issues.push(...validateAtlasDocument(atlas));
    const meta = isRecord(atlas.meta) ? atlas.meta : null;
    const size = meta && isRecord(meta.size) ? meta.size : null;
    if (dimensions && size && typeof size.w === 'number' && typeof size.h === 'number') {
      if (size.w !== dimensions.width || size.h !== dimensions.height) {
        issues.push({
          severity: 'error',
          code: 'atlas.size',
          message: `PNG 尺寸 ${dimensions.width}×${dimensions.height} 与 meta.size ${size.w}×${size.h} 不一致`,
        });
      }
    }
    if (meta && typeof meta.image === 'string' && meta.image.trim() && meta.image !== imageName) {
      issues.push({
        severity: 'error',
        code: 'atlas.pair',
        message: `meta.image 应为 ${imageName}`,
      });
    }
  }

  const references = collectReferences(name, atlas, maps, sourceFiles);
  const frameCount = atlas && isRecord(atlas.frames) ? Object.keys(atlas.frames).length : 0;
  const animationCount =
    atlas && isRecord(atlas.animations) ? Object.keys(atlas.animations).length : 0;
  const metaSize =
    atlas && isRecord(atlas.meta) && isRecord(atlas.meta.size)
      ? {
          width: Number(atlas.meta.size.w) || 0,
          height: Number(atlas.meta.size.h) || 0,
        }
      : dimensions
        ? { width: dimensions.width, height: dimensions.height }
        : null;

  return {
    name,
    jsonName,
    imageName,
    hasJson,
    hasPng,
    json: atlas,
    image,
    version,
    issues,
    references,
    meta: metaSize
      ? {
          width: metaSize.width,
          height: metaSize.height,
          frameCount,
          animationCount,
        }
      : null,
  };
}

export async function GET(): Promise<NextResponse<AtlasLibraryResponse>> {
  try {
    const root = findRepoRoot();
    const targetDir = path.join(root, ATLAS_DIR_REL);
    let entries: string[] = [];
    try {
      entries = await fs.readdir(targetDir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
    const names = new Set<string>();
    for (const entry of entries) {
      if (entry.endsWith('.json')) {
        names.add(entry.slice(0, -'.json'.length));
      } else if (entry.endsWith('.png')) {
        names.add(entry.slice(0, -'.png'.length));
      }
    }
    const [maps, sourceFiles] = await Promise.all([
      readMapDocuments(root),
      readSourceFiles(root),
    ]);
    const atlases: AtlasLibraryEntry[] = [];
    for (const name of [...names].sort((left, right) => left.localeCompare(right))) {
      atlases.push(await buildLibraryEntry(root, name, maps, sourceFiles));
    }
    return NextResponse.json({ ok: true, atlases });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : '读取图集列表失败',
      },
      { status: 500 },
    );
  }
}

export async function POST(
  request: Request,
): Promise<NextResponse<AtlasSaveResponse>> {
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_CHARS) {
      return NextResponse.json(
        { ok: false, error: '图集数据超过上限' },
        { status: 413 },
      );
    }
    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(text);
    } catch {
      return NextResponse.json(
        { ok: false, error: '请求体不是有效 JSON' },
        { status: 400 },
      );
    }
    if (!isRecord(parsedBody)) {
      return NextResponse.json(
        { ok: false, error: '请求体格式错误' },
        { status: 400 },
      );
    }
    const body = parsedBody;
    const rawName = typeof body.name === 'string' ? body.name.trim() : '';
    const name = sanitizeFrameName(rawName);
    if (!rawName || name !== rawName || !isValidAtlasKey(name)) {
      return NextResponse.json(
        {
          ok: false,
          error: rawName
            ? `名称只能包含字母、数字、下划线和短横线，建议使用「${name}」`
            : '图集名称不能为空',
        },
        { status: 400 },
      );
    }
    const imageData = typeof body.image === 'string' ? body.image : '';
    const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(imageData);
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
    const dimensions = readPngDimensions(bytes);
    if (!dimensions) {
      return NextResponse.json(
        { ok: false, error: 'PNG 签名或 IHDR 头无效' },
        { status: 400 },
      );
    }
    if (!isRecord(body.json)) {
      return NextResponse.json(
        { ok: false, error: '缺少 atlas JSON' },
        { status: 400 },
      );
    }
    const atlas = body.json as unknown as AtlasDocument;
    const rawMeta = isRecord(atlas.meta) ? atlas.meta : {};
    const imageName = `${name}.png`;
    atlas.meta = {
      ...(rawMeta as AtlasDocument['meta']),
      image: imageName,
    };
    const validationIssues = validateAtlasDocument(atlas);
    const errors = validationIssues.filter((issue) => issue.severity === 'error');
    const metaSize = isRecord(atlas.meta) && isRecord(atlas.meta.size) ? atlas.meta.size : null;
    if (
      metaSize &&
      typeof metaSize.w === 'number' &&
      typeof metaSize.h === 'number' &&
      (metaSize.w !== dimensions.width || metaSize.h !== dimensions.height)
    ) {
      errors.push({
        severity: 'error',
        code: 'atlas.size',
        message: `PNG 尺寸 ${dimensions.width}×${dimensions.height} 与 meta.size ${metaSize.w}×${metaSize.h} 不一致`,
      });
    }
    if (errors.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: errors.map((issue) => issue.message).join('；'),
          issues: validationIssues,
        },
        { status: 400 },
      );
    }

    const root = findRepoRoot();
    const targetDir = path.join(root, ATLAS_DIR_REL);
    const jsonPath = path.join(targetDir, `${name}.json`);
    const imagePath = path.join(targetDir, imageName);
    const expectedVersion =
      typeof body.expectedVersion === 'string' && body.expectedVersion
        ? body.expectedVersion
        : undefined;

    return withAtlasWriteLock(async (): Promise<NextResponse<AtlasSaveResponse>> => {
      const existed = existsSync(jsonPath) || existsSync(imagePath);
      // 先校验版本再询问覆盖：文件被其它标签页修改时，不弹出误导性的覆盖确认。
      if (expectedVersion !== undefined) {
        const currentVersion = await getFileVersion(jsonPath);
        if (currentVersion !== expectedVersion) {
          return NextResponse.json(
            {
              ok: false,
              code: 'version_conflict',
              error: '图集已被其它编辑器或标签页修改，请刷新后重试',
            },
            { status: 409 },
          );
        }
      }
      const overwrite = body.overwrite === true;
      if (existed && !overwrite) {
        let existingAtlas: AtlasDocument | null = null;
        try {
          const existingText = await fs.readFile(jsonPath, 'utf8');
          const existingJson = JSON.parse(existingText) as unknown;
          if (isRecord(existingJson)) {
            existingAtlas = existingJson as unknown as AtlasDocument;
          }
        } catch {
          existingAtlas = null;
        }
        const [maps, sourceFiles] = await Promise.all([
          readMapDocuments(root),
          readSourceFiles(root),
        ]);
        const oldRefs = collectReferences(name, existingAtlas, maps, sourceFiles);
        const newRefs = collectReferences(name, atlas, maps, sourceFiles);
        const merged = new Map<string, AtlasReference>();
        for (const reference of [...oldRefs, ...newRefs]) {
          const key = `${reference.kind}:${reference.source}:${reference.objectName ?? ''}:${reference.sprite ?? ''}:${reference.animation ?? ''}:${reference.frame ?? ''}`;
          if (!merged.has(key)) {
            merged.set(key, reference);
          }
        }
        return NextResponse.json(
          {
            ok: false,
            code: 'exists',
            error: `图集「${name}」已存在，覆盖需要确认`,
            references: [...merged.values()],
          },
          { status: 409 },
        );
      }

      await fs.mkdir(targetDir, { recursive: true });
      let oldImage: Buffer | null = null;
      try {
        oldImage = await fs.readFile(imagePath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw error;
        }
      }
      const imageWrite = await writeFileAtomic(imagePath, bytes);
      let jsonWrite: { version: string };
      try {
        jsonWrite = await writeJsonAtomic(
          jsonPath,
          atlas,
          expectedVersion !== undefined ? { expectedVersion } : {},
        );
      } catch (error) {
        // 回滚先写入的 PNG，避免新旧图片与 JSON 错配。
        try {
          if (oldImage) {
            await writeFileAtomic(imagePath, oldImage);
          } else {
            await fs.rm(imagePath, { force: true });
          }
        } catch {
          // 回滚失败时保留原始错误
        }
        throw error;
      }

      return NextResponse.json({
        ok: true,
        name,
        image: `${ATLAS_DIR_REL}/${imageName}`,
        json: `${ATLAS_DIR_REL}/${name}.json`,
        version: jsonWrite.version,
        versions: { image: imageWrite.version, json: jsonWrite.version },
        meta: atlas.meta,
        width: dimensions.width,
        height: dimensions.height,
        frameCount: isRecord(atlas.frames) ? Object.keys(atlas.frames).length : 0,
        animationCount: isRecord(atlas.animations)
          ? Object.keys(atlas.animations).length
          : 0,
        overwritten: existed,
      });
    });
  } catch (error) {
    if (error instanceof VersionConflictError) {
      return NextResponse.json(
        {
          ok: false,
          code: 'version_conflict',
          error: error.message,
        },
        { status: 409 },
      );
    }
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : '保存图集失败',
      },
      { status: 500 },
    );
  }
}
