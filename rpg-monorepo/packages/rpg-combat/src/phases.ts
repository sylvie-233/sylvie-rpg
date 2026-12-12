import type { EnemyActionDef, EnemyDef, EnemyPhaseDef } from '@sylvie/types';

/**
 * 根据当前 HP 比例解析敌人所处阶段。
 *
 * 阶段按 `hpBelow` 从高到低配置，取最后一个满足条件的档位；
 * 返回 -1 表示尚未进入任何阶段。
 */
export function resolveEnemyPhase(
  phases: EnemyPhaseDef[] | undefined,
  hpRatio: number,
): number {
  if (!phases || phases.length === 0) {
    return -1;
  }
  let result = -1;
  phases.forEach((phase, index) => {
    if (phase.hpBelow === undefined || hpRatio <= phase.hpBelow) {
      result = index;
    }
  });
  return result;
}

/** 阶段可以覆盖行动表；未配置时回退到敌人的基础行动表 */
export function enemyPhaseActions(
  def: EnemyDef,
  phaseIndex: number,
): EnemyActionDef[] {
  const phase = phaseIndex >= 0 ? def.phases?.[phaseIndex] : undefined;
  if (phase?.actions && phase.actions.length > 0) {
    return phase.actions;
  }
  return def.actions;
}
