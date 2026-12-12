import type { AffinityView } from '@sylvie/types';

/** 羁绊等级门槛；0 级为初始关系 */
export const AFFINITY_THRESHOLDS = [0, 20, 50, 100, 160, 240] as const;

export const AFFINITY_LABELS = [
  '陌生',
  '相识',
  '信赖',
  '羁绊',
  '挚友',
  '灵魂之伴',
] as const;

export const MAX_AFFINITY = 999;

export function clampAffinity(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(MAX_AFFINITY, Math.round(value)));
}

export function affinityLevel(value: number): {
  level: number;
  label: string;
  nextThreshold?: number;
} {
  const points = clampAffinity(value);
  let level = 0;
  for (let index = 0; index < AFFINITY_THRESHOLDS.length; index += 1) {
    if (points >= AFFINITY_THRESHOLDS[index]!) {
      level = index;
    }
  }
  return {
    level,
    label: AFFINITY_LABELS[level] ?? AFFINITY_LABELS[0],
    nextThreshold: AFFINITY_THRESHOLDS[level + 1],
  };
}

export function addAffinity(
  record: Record<string, number> | undefined,
  memberId: string,
  amount: number,
): Record<string, number> {
  const current = clampAffinity(record?.[memberId] ?? 0);
  return {
    ...(record ?? {}),
    [memberId]: clampAffinity(current + amount),
  };
}

export function buildAffinityViews(
  members: { id: string }[],
  record: Record<string, number> | undefined,
  nameOf: (memberId: string) => string,
): AffinityView[] {
  return members.map((member) => {
    const value = clampAffinity(record?.[member.id] ?? 0);
    const level = affinityLevel(value);
    return {
      memberId: member.id,
      name: nameOf(member.id),
      value,
      level: level.level,
      label: level.label,
      nextThreshold: level.nextThreshold,
    };
  });
}
