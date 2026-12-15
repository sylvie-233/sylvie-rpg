import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createGenerator } from 'ts-json-schema-generator';

const here = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(here, '..');
const typesRoot = path.resolve(packageRoot, '../types');

/**
 * ts-json-schema-generator 为递归类型生成的 alias 名称包含源码字符位置，
 * 会随换行符（Local CRLF / CI LF）与文件位置变化，导致不同平台生成不同 schema。
 * 这里按别名的语义结构生成稳定哈希名，并同步重写所有 $ref，保证跨平台可复现。
 */
function normalizeAliasNames(schema) {
  const definitions = schema.definitions;
  if (!definitions || typeof definitions !== 'object') {
    return;
  }
  const aliasKeys = Object.keys(definitions)
    .filter((key) => key.startsWith('alias--'))
    .sort();
  if (aliasKeys.length === 0) {
    return;
  }
  const canonicalize = (value) => {
    if (Array.isArray(value)) {
      return value.map(canonicalize);
    }
    if (value && typeof value === 'object') {
      const result = {};
      for (const [key, entry] of Object.entries(value)) {
        if (
          typeof entry === 'string' &&
          (entry.startsWith('#/definitions/alias--') || entry.startsWith('#/definitions/alias-'))
        ) {
          result[key] = '#/definitions/__alias__';
        } else {
          result[key] = canonicalize(entry);
        }
      }
      return result;
    }
    return value;
  };
  const renames = new Map();
  const used = new Set();
  for (const oldKey of aliasKeys) {
    const canonical = JSON.stringify(canonicalize(definitions[oldKey]));
    const digest = createHash('sha256').update(canonical).digest('hex').slice(0, 12);
    let nextKey = `alias-${digest}`;
    let suffix = 2;
    while (used.has(nextKey)) {
      nextKey = `alias-${digest}-${suffix}`;
      suffix += 1;
    }
    used.add(nextKey);
    renames.set(oldKey, nextKey);
  }
  const rewriteRefs = (value) => {
    if (Array.isArray(value)) {
      return value.map(rewriteRefs);
    }
    if (value && typeof value === 'object') {
      const result = {};
      for (const [key, entry] of Object.entries(value)) {
        if (typeof entry === 'string' && entry.startsWith('#/definitions/')) {
          const target = entry.slice('#/definitions/'.length);
          result[key] = renames.has(target)
            ? `#/definitions/${renames.get(target)}`
            : entry;
        } else {
          result[key] = rewriteRefs(entry);
        }
      }
      return result;
    }
    return value;
  };
  const nextDefinitions = {};
  for (const [key, value] of Object.entries(definitions)) {
    nextDefinitions[renames.get(key) ?? key] = rewriteRefs(value);
  }
  schema.definitions = nextDefinitions;
  for (const [key, value] of Object.entries(schema)) {
    if (key !== 'definitions') {
      schema[key] = rewriteRefs(value);
    }
  }
}

const generator = createGenerator({
  path: path.join(typesRoot, 'src/index.ts'),
  tsconfig: path.join(typesRoot, 'tsconfig.json'),
  type: 'RpgContentPack',
  skipTypeCheck: true,
  expose: 'none',
  additionalProperties: false,
  sortProps: true,
});

const schema = generator.createSchema('RpgContentPack');
normalizeAliasNames(schema);
schema.$schema = 'http://json-schema.org/draft-07/schema#';
schema.title = 'RpgContentPack';
schema.description =
  '通用 2D RPG 内容包契约。用于编辑器提示、JSON 内容校验与外部工具。';

const outputDir = path.join(packageRoot, 'schema');
fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(
  path.join(outputDir, 'content-pack.schema.json'),
  `${JSON.stringify(schema, null, 2)}\n`,
  'utf8',
);
console.log(`JSON Schema 已生成：${path.join(outputDir, 'content-pack.schema.json')}`);
