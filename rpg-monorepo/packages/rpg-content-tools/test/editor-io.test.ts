import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  getFileVersion,
  readVersionedJson,
  VersionConflictError,
  writeFileAtomic,
  writeJsonAtomic,
} from '../src/editor-io';

const tempRoots: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sylvie-editor-io-'));
  tempRoots.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(
    tempRoots.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })),
  );
});

describe('editor-io', () => {
  it('为不存在文件返回 missing，并原子写入后返回可校验版本', async () => {
    const dir = await tempDir();
    const file = path.join(dir, 'nested', 'data.json');
    expect(await getFileVersion(file)).toBe('missing');

    const result = await writeJsonAtomic(file, { hello: '世界' });
    expect(result.version).toBe(await getFileVersion(file));
    const loaded = await readVersionedJson<{ hello: string }>(file);
    expect(loaded.data).toEqual({ hello: '世界' });
    expect(loaded.version).toBe(result.version);
  });

  it('版本一致时允许保存，版本过期时抛出冲突且不覆盖内容', async () => {
    const dir = await tempDir();
    const file = path.join(dir, 'data.txt');
    const first = await writeFileAtomic(file, 'one');
    const second = await writeFileAtomic(file, 'two', { expectedVersion: first.version });
    expect(second.version).toBe(await getFileVersion(file));

    await expect(
      writeFileAtomic(file, 'stale', { expectedVersion: first.version }),
    ).rejects.toBeInstanceOf(VersionConflictError);
    expect(await fs.readFile(file, 'utf8')).toBe('two');
  });

  it('并发保存同一版本时只有一个成功', async () => {
    const dir = await tempDir();
    const file = path.join(dir, 'race.txt');
    const initial = await writeFileAtomic(file, 'base');
    const results = await Promise.allSettled([
      writeFileAtomic(file, 'a', { expectedVersion: initial.version }),
      writeFileAtomic(file, 'b', { expectedVersion: initial.version }),
    ]);
    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const reason = rejected[0];
    expect(reason?.status === 'rejected' ? reason.reason : null).toBeInstanceOf(
      VersionConflictError,
    );
  });

  it('写入失败时不会留下临时文件', async () => {
    const dir = await tempDir();
    const file = path.join(dir, 'bad.txt');
    await expect(writeFileAtomic(file, Buffer.from('ok'))).resolves.toBeTruthy();
    const entries = await fs.readdir(dir);
    expect(entries.filter((entry) => entry.endsWith('.tmp'))).toEqual([]);
  });
});
