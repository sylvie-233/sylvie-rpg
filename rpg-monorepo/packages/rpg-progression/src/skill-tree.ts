import type {
  SkillTreeDef,
  SkillTreeNodeDef,
  SkillTreeState,
  StatKey,
  Stats,
} from '@sylvie/types';

const STAT_KEYS: StatKey[] = [
  'maxHp',
  'maxMp',
  'attack',
  'defense',
  'magic',
  'spirit',
  'speed',
  'luck',
];

export type SkillTreeUnlockReason =
  | 'missing'
  | 'max'
  | 'points'
  | 'requires';

export interface SkillTreeUnlockResult {
  ok: boolean;
  state: SkillTreeState;
  reason?: SkillTreeUnlockReason;
}

export function createSkillTreeState(points = 0): SkillTreeState {
  return {
    points: Math.max(0, Math.floor(Number.isFinite(points) ? points : 0)),
    ranks: {},
  };
}

export function skillTreeRank(state: SkillTreeState | undefined, nodeId: string): number {
  return Math.max(0, Math.floor(state?.ranks[nodeId] ?? 0));
}

export function skillTreeSpentPoints(
  tree: SkillTreeDef | undefined,
  state: SkillTreeState | undefined,
): number {
  if (!tree || !state) {
    return 0;
  }
  let total = 0;
  for (const [nodeId, rank] of Object.entries(state.ranks)) {
    const node = tree.nodes[nodeId];
    if (!node || rank <= 0) {
      continue;
    }
    total += Math.max(0, Math.floor(node.cost)) * Math.min(rank, node.maxRank);
  }
  return total;
}

export function skillTreeRequirementMet(
  tree: SkillTreeDef,
  state: SkillTreeState,
  node: SkillTreeNodeDef,
): boolean {
  return (node.requires ?? []).every(
    (requirement) =>
      tree.nodes[requirement.nodeId] !== undefined &&
      skillTreeRank(state, requirement.nodeId) >= requirement.rank,
  );
}

export function canUnlockSkillNode(
  tree: SkillTreeDef,
  state: SkillTreeState,
  nodeId: string,
): { ok: boolean; reason?: SkillTreeUnlockReason } {
  const node = tree.nodes[nodeId];
  if (!node) {
    return { ok: false, reason: 'missing' };
  }
  if (skillTreeRank(state, nodeId) >= Math.max(1, Math.floor(node.maxRank))) {
    return { ok: false, reason: 'max' };
  }
  if (!skillTreeRequirementMet(tree, state, node)) {
    return { ok: false, reason: 'requires' };
  }
  if (state.points < Math.max(0, Math.floor(node.cost))) {
    return { ok: false, reason: 'points' };
  }
  return { ok: true };
}

export function unlockSkillNode(
  tree: SkillTreeDef,
  state: SkillTreeState,
  nodeId: string,
): SkillTreeUnlockResult {
  const check = canUnlockSkillNode(tree, state, nodeId);
  if (!check.ok) {
    return { ok: false, state, reason: check.reason };
  }
  const node = tree.nodes[nodeId]!;
  const cost = Math.max(0, Math.floor(node.cost));
  return {
    ok: true,
    state: {
      points: Math.max(0, state.points - cost),
      ranks: {
        ...state.ranks,
        [nodeId]: skillTreeRank(state, nodeId) + 1,
      },
    },
  };
}

/** 重置天赋并返还已投入点数 */
export function respecSkillTree(
  tree: SkillTreeDef,
  state: SkillTreeState,
): SkillTreeState {
  return {
    points: state.points + skillTreeSpentPoints(tree, state),
    ranks: {},
  };
}

export function skillTreeStatBonuses(
  tree: SkillTreeDef | undefined,
  state: SkillTreeState | undefined,
): Partial<Stats> {
  const bonuses: Partial<Stats> = {};
  if (!tree || !state) {
    return bonuses;
  }
  for (const [nodeId, rawRank] of Object.entries(state.ranks)) {
    const node = tree.nodes[nodeId];
    const rank = Math.max(0, Math.min(Math.floor(rawRank), node?.maxRank ?? 0));
    if (!node?.statsPerRank || rank <= 0) {
      continue;
    }
    for (const key of STAT_KEYS) {
      const value = node.statsPerRank[key];
      if (value === undefined || !Number.isFinite(value)) {
        continue;
      }
      bonuses[key] = (bonuses[key] ?? 0) + value * rank;
    }
  }
  return bonuses;
}

export function skillTreeGrantedSkills(
  tree: SkillTreeDef | undefined,
  state: SkillTreeState | undefined,
): string[] {
  if (!tree || !state) {
    return [];
  }
  const skills = new Set<string>();
  for (const [nodeId, rawRank] of Object.entries(state.ranks)) {
    const node = tree.nodes[nodeId];
    if (node && rawRank > 0 && node.grantSkillId) {
      skills.add(node.grantSkillId);
    }
  }
  return [...skills];
}
