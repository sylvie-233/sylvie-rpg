/**
 * 编辑器服务端文件读写底座（仅 Node.js 使用，通过 `@sylvie/rpg-content-tools/editor-io` 引入）。
 * 提供内容版本指纹、乐观并发校验与临时文件 + rename 原子写入，避免多个编辑器
 * 或多标签页同时保存时静默覆盖与半写入文件。
 */

import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface VersionedTextResult {
  text: string;
  version: string;
}

export interface WriteFileOptions {
  /** 期望的磁盘版本；提供时若当前版本不一致则抛出 VersionConflictError */
  expectedVersion?: string;
}

export interface WriteFileResult {
  version: string;
}

export class VersionConflictError extends Error {
  readonly filePath: string;
  readonly expectedVersion: string;
  readonly currentVersion: string;

  constructor(filePath: string, expectedVersion: string, currentVersion: string) {
    super('内容文件已被其它编辑器或标签页修改，请刷新后重试');
    this.name = 'VersionConflictError';
    this.filePath = filePath;
    this.expectedVersion = expectedVersion;
    this.currentVersion = currentVersion;
  }
}

function hashContent(content: string | Uint8Array): string {
  return createHash('sha256').update(content).digest('hex');
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ENOENT'
  );
}

/** 同一进程内按文件串行化版本检查与写入，降低并发请求竞态。 */
const writeQueues = new Map<string, Promise<unknown>>();

async function withFileLock<T>(filePath: string, task: () => Promise<T>): Promise<T> {
  const key = path.resolve(filePath);
  const previous = writeQueues.get(key) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(task);
  writeQueues.set(key, current);
  try {
    return await current;
  } finally {
    if (writeQueues.get(key) === current) {
      writeQueues.delete(key);
    }
  }
}

/** 文件不存在时返回 `missing`，其余情况返回内容 SHA-256。 */
export async function getFileVersion(filePath: string): Promise<string> {
  try {
    const content = await fs.readFile(filePath);
    return hashContent(content);
  } catch (error) {
    if (isNotFound(error)) {
      return 'missing';
    }
    throw error;
  }
}

export async function readVersionedText(filePath: string): Promise<VersionedTextResult> {
  const buffer = await fs.readFile(filePath);
  return { text: buffer.toString('utf8'), version: hashContent(buffer) };
}

export async function readVersionedJson<T>(filePath: string): Promise<{
  data: T;
  version: string;
}> {
  const { text, version } = await readVersionedText(filePath);
  return { data: JSON.parse(text) as T, version };
}

/** 写入临时文件后原子替换目标文件；可选乐观并发校验。 */
export async function writeFileAtomic(
  filePath: string,
  data: string | Uint8Array,
  options: WriteFileOptions = {},
): Promise<WriteFileResult> {
  const resolved = path.resolve(filePath);
  return withFileLock(resolved, async () => {
    if (options.expectedVersion !== undefined) {
      const currentVersion = await getFileVersion(resolved);
      if (options.expectedVersion !== currentVersion) {
        throw new VersionConflictError(resolved, options.expectedVersion, currentVersion);
      }
    }
    await fs.mkdir(path.dirname(resolved), { recursive: true });
    const tempPath = path.join(
      path.dirname(resolved),
      `.${path.basename(resolved)}.${process.pid}.${randomUUID()}.tmp`,
    );
    try {
      await fs.writeFile(tempPath, data);
      await fs.rename(tempPath, resolved);
    } catch (error) {
      await fs.rm(tempPath, { force: true }).catch(() => undefined);
      throw error;
    }
    return { version: hashContent(data) };
  });
}

/** 原子写入格式化 JSON（2 空格缩进 + 末尾换行），返回写入后的版本指纹。 */
export async function writeJsonAtomic(
  filePath: string,
  value: unknown,
  options: WriteFileOptions = {},
): Promise<WriteFileResult> {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  return writeFileAtomic(filePath, text, options);
}
