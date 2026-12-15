import { describe, expect, it } from 'vitest';

import { MOONLIT_CONTENT } from '@sylvie/content-moonlit';
import type { EnemyDef, ItemDef, SkillDef } from '@sylvie/types';

import { fromCsv, normalizeEntries, toCsv, validateTables } from '../src/lib/table-model';
import type { DataReferences, DataTables } from '../src/lib/table-model';

const tables: DataTables = {
  items: MOONLIT_CONTENT.items,
  skills: MOONLIT_CONTENT.skills,
  enemies: MOONLIT_CONTENT.enemies,
  shops: MOONLIT_CONTENT.shops,
  recipes: MOONLIT_CONTENT.recipes ?? {},
};

const references: DataReferences = {
  items: Object.values(tables.items).map((entry) => ({ id: entry.id, name: entry.name })),
  skills: Object.values(tables.skills).map((entry) => ({ id: entry.id, name: entry.name })),
  enemies: Object.values(tables.enemies).map((entry) => ({ id: entry.id, name: entry.name })),
  statuses: Object.values(MOONLIT_CONTENT.statusEffects ?? {}).map((status) => ({
    id: status.id,
    name: status.name,
  })),
};

describe('当前内容包数据', () => {
  it('通过数据表编辑器的校验规则', () => {
    expect(validateTables(tables, references)).toEqual([]);
  });

  it('商店与配方 JSON 迁移后与规范化结果等价', () => {
    expect(normalizeEntries('shops', tables.shops)).toEqual(tables.shops);
    expect(normalizeEntries('recipes', tables.recipes)).toEqual(tables.recipes);
    const villageShop = tables.shops.village_shop;
    const marketStall = tables.shops.village_market_stall;
    expect(villageShop?.items).toHaveLength(10);
    expect(marketStall?.items).toEqual(villageShop?.items);
    expect(marketStall?.buyMultiplier).toBe(1.05);
    expect(tables.shops.blacksmith_shop?.sellMultiplier).toBe(0.5);
    expect(tables.shops.traveler_shop?.currencyItemId).toBe('silver-coin');
    expect(tables.recipes.ether?.unlockFlag).toBe('treant_defeated');
  });

  it('技能 CSV 往返保留 heal_all / royal_guard / crystal_beam / life_drain 的 cooldown', () => {
    const csv = toCsv('skills', tables.skills);
    const result = fromCsv('skills', csv);
    expect(result.issues).toEqual([]);
    for (const id of ['heal_all', 'royal_guard', 'crystal_beam', 'life_drain']) {
      expect((result.entries[id] as SkillDef).cooldown).toBe(
        (tables.skills[id] as SkillDef).cooldown,
      );
    }
    for (const [id, skill] of Object.entries(tables.skills)) {
      if (skill.cooldown === undefined) {
        expect(result.entries[id] as SkillDef).not.toHaveProperty('cooldown');
      }
    }
  });

  it('物品 CSV 往返保持可选字段缺省，不给装备写入 usable 标志', () => {
    const csv = toCsv('items', tables.items);
    const result = fromCsv('items', csv);
    expect(result.issues).toEqual([]);
    for (const [id, item] of Object.entries(tables.items)) {
      const roundTrip = result.entries[id] as ItemDef;
      if (item.usableInBattle === undefined) {
        expect(roundTrip).not.toHaveProperty('usableInBattle');
      } else {
        expect(roundTrip.usableInBattle).toBe(item.usableInBattle);
      }
      if (item.usableInField === undefined) {
        expect(roundTrip).not.toHaveProperty('usableInField');
      } else {
        expect(roundTrip.usableInField).toBe(item.usableInField);
      }
      if (item.curesStatuses) {
        expect(roundTrip.curesStatuses).toEqual(item.curesStatuses);
        expect(roundTrip.curePoison).toBe(item.curesStatuses.includes('poison'));
      } else {
        expect(roundTrip).not.toHaveProperty('curesStatuses');
        expect(roundTrip).not.toHaveProperty('curePoison');
      }
      expect(roundTrip.kind).toBe(item.kind);
      expect(roundTrip.stats).toEqual(item.stats);
    }
    expect((result.entries.antidote as ItemDef).curePoison).toBe(true);
    expect((result.entries.elixir as ItemDef).curesStatuses).toEqual(['poison']);
  });

  it('敌人 CSV 往返保留阶段、技能与掉落', () => {
    const csv = toCsv('enemies', tables.enemies);
    const result = fromCsv('enemies', csv);
    expect(result.issues).toEqual([]);
    for (const [id, enemy] of Object.entries(tables.enemies)) {
      const roundTrip = result.entries[id] as EnemyDef;
      expect(roundTrip.actions).toEqual(enemy.actions);
      expect(roundTrip.drops).toEqual(enemy.drops ?? []);
      expect(roundTrip.phases).toEqual(enemy.phases);
    }
  });
});
