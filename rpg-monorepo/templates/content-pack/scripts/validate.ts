import { validateContentPack } from '@sylvie/rpg-content-tools';

import { CONTENT } from '../src';

const issues = validateContentPack(CONTENT);
const errors = issues.filter((issue) => issue.severity === 'error');
const warnings = issues.filter((issue) => issue.severity === 'warning');

for (const issue of issues) {
  console.log(`[${issue.severity}] ${issue.code} ${issue.path}: ${issue.message}`);
}

console.log('');
console.log(`内容包「${CONTENT.name}」校验完成：${errors.length} 个错误，${warnings.length} 个警告。`);

if (errors.length > 0) {
  process.exitCode = 1;
}
