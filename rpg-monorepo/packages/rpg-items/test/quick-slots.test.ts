import { describe, expect, it } from 'vitest';

import type { ItemDef } from '@sylvie/types';

import { buildQuickSlots, chooseQuickItemTarget } from '../src/quick-slots';
import type { QuickTargetMember } from '../src/quick-slots';

function item(id: string, patch: Partial<ItemDef> = {}): ItemDef {
  return {
    id,
    name: id,
    description: '',
    kind: 'consumable',
    icon: id,
    price: 10,
    usableInField: true,
    ...patch,
  };
}

const HERB = item('herb', { healHp: 60 });
const ETHER = item('ether', { healMp: 40 });
const PHOENIX = item('phoenix', { reviveRatio: 0.5 });
const ANTIDOTE = item('antidote', { curePoison: true });
const SWORD = item('sword', { kind: 'weapon', usableInField: false });

describe('快捷栏构建', () => {
  it('只保留可在场景外使用且数量大于 0 的道具', () => {
    const slots = buildQuickSlots([
      { item: SWORD, count: 1 },
      { item: HERB, count: 0 },
      { item: ETHER, count: 3 },
    ]);
    expect(slots.map((entry) => entry.item.id)).toEqual(['ether']);
  });

  it('复活与回复类优先，并遵守槽位上限', () => {
    const slots = buildQuickSlots(
      [
        { item: ANTIDOTE, count: 2 },
        { item: ETHER, count: 2 },
        { item: HERB, count: 2 },
        { item: PHOENIX, count: 1 },
      ],
      3,
    );
    expect(slots.map((entry) => entry.item.id)).toEqual(['phoenix', 'herb', 'ether']);
  });
});

describe('快捷道具自动目标', () => {
  const members: QuickTargetMember[] = [
    { id: 'hero', hp: 80, mp: 30, maxHp: 100, maxMp: 30 },
    { id: 'selene', hp: 25, mp: 10, maxHp: 60, maxMp: 50 },
    { id: 'gareth', hp: 0, mp: 0, maxHp: 120, maxMp: 20 },
  ];

  it('可复活道具优先选择倒下队友', () => {
    expect(chooseQuickItemTarget(members, PHOENIX)).toBe('gareth');
  });

  it('回复 HP 选择血量比例最低的存活队友', () => {
    expect(chooseQuickItemTarget(members.filter((m) => m.hp > 0), HERB)).toBe('selene');
  });

  it('只有 MP 不足时选择 MP 比例最低的队友', () => {
    const healthy = members.filter((member) => member.id !== 'gareth');
    expect(chooseQuickItemTarget(healthy, ETHER)).toBe('selene');
  });

  it('没有需要回复的队友时回退到队长，空队伍返回 null', () => {
    const full: QuickTargetMember[] = [
      { id: 'hero', hp: 100, mp: 30, maxHp: 100, maxMp: 30 },
      { id: 'selene', hp: 60, mp: 50, maxHp: 60, maxMp: 50 },
    ];
    expect(chooseQuickItemTarget(full, HERB)).toBe('hero');
    expect(chooseQuickItemTarget([], HERB)).toBeNull();
  });
});
