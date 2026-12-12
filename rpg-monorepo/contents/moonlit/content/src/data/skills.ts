import type { SkillDef } from '@sylvie/types';

import skillsJson from './skills.json';

/** 技能数据由 `skills.json` 维护，数据表编辑器直接读写该文件 */
export const SKILLS = skillsJson as unknown as Record<string, SkillDef>;

export function getSkill(id: string): SkillDef | undefined {
  return SKILLS[id];
}
