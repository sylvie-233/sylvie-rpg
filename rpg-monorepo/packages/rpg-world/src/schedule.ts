import type { DayPhase } from '@sylvie/types';

const DAY_PHASES: DayPhase[] = ['dawn', 'day', 'dusk'];

function isDayPhase(value: string): value is DayPhase {
  return value === 'dawn' || value === 'day' || value === 'dusk' || value === 'night';
}

/**
 * 解析地图 NPC 的 schedule 属性。
 * 支持 always / day / night / 逗号分隔的阶段；always 或空值返回 null（始终可见）。
 */
export function parseNpcSchedule(
  value: string | null | undefined,
): DayPhase[] | null {
  const normalized = value?.trim().toLowerCase();
  if (!normalized || normalized === 'always') {
    return null;
  }
  if (normalized === 'day') {
    return [...DAY_PHASES];
  }
  if (normalized === 'night') {
    return ['night'];
  }
  const phases = normalized
    .split(',')
    .map((part) => part.trim())
    .filter(isDayPhase);
  return phases.length > 0 ? [...new Set(phases)] : null;
}

export function isNpcVisible(
  phases: DayPhase[] | null | undefined,
  phase: DayPhase,
): boolean {
  return !phases || phases.length === 0 || phases.includes(phase);
}

export function describeNpcSchedule(phases: DayPhase[] | null): string {
  if (!phases) {
    return '始终出现';
  }
  if (phases.length === 1 && phases[0] === 'night') {
    return '夜间出现';
  }
  if (DAY_PHASES.every((phase) => phases.includes(phase)) && !phases.includes('night')) {
    return '白天出现';
  }
  return phases
    .map((phase) => ({ dawn: '黎明', day: '白天', dusk: '黄昏', night: '夜晚' })[phase])
    .join('、');
}
