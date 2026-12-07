import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createGenerator } from 'ts-json-schema-generator';

const here = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(here, '..');
const typesRoot = path.resolve(packageRoot, '../types');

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
