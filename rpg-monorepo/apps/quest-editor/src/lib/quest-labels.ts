import type { QuestRequirement } from '@sylvie/types';

export interface QuestLabelReferences {
  items: { id: string; name: string }[];
  enemies: { id: string; name: string }[];
}

/** 编辑引用时自动填充的条件说明：优先真实物品/敌人名，其次旗帜或 ID */
export function defaultRequirementLabel(
  requirement: QuestRequirement | undefined,
  references: QuestLabelReferences,
): string {
  if (!requirement) {
    return '';
  }
  if (requirement.type === 'flag') {
    return requirement.flag.trim();
  }
  if (requirement.type === 'item') {
    const item = references.items.find((entry) => entry.id === requirement.itemId);
    return item?.name ?? requirement.itemId.trim();
  }
  const enemy = references.enemies.find((entry) => entry.id === requirement.enemyId);
  return enemy?.name ?? requirement.enemyId.trim();
}

/** 预览/模拟器展示用：优先手写 label，缺失时解析真实物品/敌人名并回退到 ID */
export function requirementDisplayLabel(
  requirement: QuestRequirement | undefined,
  references: QuestLabelReferences,
): string {
  if (!requirement) {
    return '';
  }
  const raw = requirement.label.trim();
  if (raw) {
    return raw;
  }
  if (requirement.type === 'flag') {
    return requirement.flag.trim() || '未设置旗帜';
  }
  if (requirement.type === 'item') {
    const item = references.items.find((entry) => entry.id === requirement.itemId);
    return item?.name || requirement.itemId.trim() || '未选择物品';
  }
  const enemy = references.enemies.find((entry) => entry.id === requirement.enemyId);
  return enemy?.name || requirement.enemyId.trim() || '未选择敌人';
}
