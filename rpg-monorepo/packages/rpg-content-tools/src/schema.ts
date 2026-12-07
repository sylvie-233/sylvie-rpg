import Ajv from 'ajv';
import type { RpgContentPack } from '@sylvie/types';

import schema from '../schema/content-pack.schema.json';
import { validateContentPack } from './validate';
import type { ContentIssue, ContentValidationOptions } from './validate';

export interface ContentShapeIssue {
  path: string;
  message: string;
}

const ajv = new Ajv({
  allErrors: true,
  strict: false,
  allowUnionTypes: true,
});
const validateShape = ajv.compile(schema);

export function validateContentPackShape(input: unknown): {
  valid: boolean;
  issues: ContentShapeIssue[];
} {
  const valid = validateShape(input) as boolean;
  if (valid) {
    return { valid: true, issues: [] };
  }
  return {
    valid: false,
    issues: (validateShape.errors ?? []).map((error) => ({
      path: error.instancePath || '/',
      message: `${error.message ?? 'schema 校验失败'}${
        error.params ? ` ${JSON.stringify(error.params)}` : ''
      }`,
    })),
  };
}

export interface ParsedContentPack {
  content: RpgContentPack | null;
  issues: ContentIssue[];
}

/**
 * 校验任意 JSON / unknown 输入：
 * 1. JSON Schema 形状校验；
 * 2. 内容引用与规则校验。
 */
export function parseContentPack(
  input: unknown,
  options: ContentValidationOptions = {},
): ParsedContentPack {
  const shape = validateContentPackShape(input);
  if (!shape.valid) {
    return {
      content: null,
      issues: shape.issues.map((issue) => ({
        severity: 'error',
        code: 'schema',
        path: issue.path,
        message: issue.message,
      })),
    };
  }
  const content = input as RpgContentPack;
  return {
    content,
    issues: validateContentPack(content, options),
  };
}
