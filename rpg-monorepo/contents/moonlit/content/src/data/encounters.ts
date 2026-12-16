import type { EncounterDef } from '@sylvie/types';

export const ENCOUNTERS: Record<string, EncounterDef> = {
  plains_slimes: {
    id: 'plains_slimes',
    enemies: ['slime', 'slime'],
    background: 'plains',
  },
  plains_bats: {
    id: 'plains_bats',
    enemies: ['bat'],
    background: 'plains',
  },
  plains_wolves: {
    id: 'plains_wolves',
    enemies: ['wolf'],
    background: 'plains',
  },
  plains_goblin: {
    id: 'plains_goblin',
    enemies: ['goblin'],
    background: 'plains',
  },
  plains_mixed: {
    id: 'plains_mixed',
    enemies: ['slime', 'bat'],
    background: 'plains',
  },
  forest_mushrooms: {
    id: 'forest_mushrooms',
    enemies: ['mushroom', 'mushroom'],
    background: 'forest',
  },
  forest_spiders: {
    id: 'forest_spiders',
    enemies: ['spider'],
    background: 'forest',
  },
  forest_wolves: {
    id: 'forest_wolves',
    enemies: ['wolf', 'wolf'],
    background: 'forest',
  },
  forest_imps: {
    id: 'forest_imps',
    enemies: ['imp'],
    background: 'forest',
  },
  forest_mixed: {
    id: 'forest_mixed',
    enemies: ['mushroom', 'spider'],
    background: 'forest',
  },
  cave_skeletons: {
    id: 'cave_skeletons',
    enemies: ['skeleton'],
    background: 'cave',
  },
  cave_golems: {
    id: 'cave_golems',
    enemies: ['golem'],
    background: 'cave',
  },
  cave_wraiths: {
    id: 'cave_wraiths',
    enemies: ['wraith'],
    background: 'cave',
  },
  cave_mixed: {
    id: 'cave_mixed',
    enemies: ['skeleton', 'wraith'],
    background: 'cave',
  },
  lake_wraiths: {
    id: 'lake_wraiths',
    enemies: ['wraith'],
    background: 'forest',
  },
  lake_bats: {
    id: 'lake_bats',
    enemies: ['bat', 'bat'],
    background: 'forest',
  },
  lake_mixed: {
    id: 'lake_mixed',
    enemies: ['wraith', 'bat'],
    background: 'forest',
  },
  ruins_skeletons: {
    id: 'ruins_skeletons',
    enemies: ['skeleton'],
    background: 'cave',
  },
  ruins_golems: {
    id: 'ruins_golems',
    enemies: ['golem'],
    background: 'cave',
  },
  ruins_mixed: {
    id: 'ruins_mixed',
    enemies: ['skeleton', 'wraith'],
    background: 'cave',
  },
  boss_eclipse_guardian: {
    id: 'boss_eclipse_guardian',
    enemies: ['eclipse_guardian'],
    background: 'cave',
    boss: true,
    noFlee: true,
    victoryFlag: 'eclipse_guardian_defeated',
    intro: '蚀月守卫从星图下抬起了剑。',
    victoryEffects: [
      { type: 'setFlag', flag: 'eclipse_guardian_defeated' },
      { type: 'advanceQuest', questId: 'eclipse_moon' },
      { type: 'notify', text: '蚀月守卫倒下了，裂痕正在闭合。回风见村向村长报告吧。' },
    ],
  },
  trial_moon: {
    id: 'trial_moon',
    enemies: ['moon_echo'],
    background: 'cave',
    boss: true,
    noFlee: true,
    victoryFlag: 'trial_moon_cleared',
    intro: '月影回响从遗迹深处浮现，回应了你们的挑战。',
    victoryEffects: [
      { type: 'setFlag', flag: 'trial_moon_cleared' },
      { type: 'completeQuest', questId: 'trial_moon' },
      { type: 'notify', text: '月影回响消散了。月影祭司向你们微微颔首。' },
    ],
  },
  boss_star_echo: {
    id: 'boss_star_echo',
    enemies: ['star_echo'],
    background: 'plains',
    boss: true,
    noFlee: true,
    victoryFlag: 'star_echo_cleared',
    intro: '湖面亮起星图，星之回响回应了试炼。',
    victoryEffects: [
      { type: 'setFlag', flag: 'star_echo_cleared' },
      { type: 'completeQuest', questId: 'star_trial' },
      { type: 'notify', text: '星之回响化作星光散去，星见者留下了最后的祝福。' },
    ],
  },
  boss_treant: {
    id: 'boss_treant',
    enemies: ['treant'],
    background: 'forest',
    boss: true,
    noFlee: true,
    victoryFlag: 'treant_defeated',
    intro: '森林守护者挡住了去路！',
    victoryEffects: [
      { type: 'setFlag', flag: 'treant_defeated' },
      { type: 'giveItem', itemId: 'ancient-key', count: 1 },
      { type: 'advanceQuest', questId: 'main_moon' },
      { type: 'notify', text: '获得了「古老钥匙」！通往幽晶洞窟的道路打开了。' },
    ],
  },
  arena_trial: {
    id: 'arena_trial',
    enemies: ['goblin', 'wolf'],
    background: 'plains',
    intro: '竞技场的观众席响起一阵喝彩。',
    victoryEffects: [
      { type: 'giveGold', amount: 80 },
      { type: 'giveItem', itemId: 'potion', count: 1 },
      { type: 'notify', text: '竞技场试炼胜利！获得额外奖励。' },
    ],
  },
  boss_golem: {
    id: 'boss_golem',
    enemies: ['crystal_golem'],
    background: 'cave',
    boss: true,
    noFlee: true,
    victoryFlag: 'golem_defeated',
    intro: '晶石魔像苏醒了！',
    victoryEffects: [
      { type: 'setFlag', flag: 'golem_defeated' },
      { type: 'advanceQuest', questId: 'main_moon' },
      { type: 'notify', text: '月之泪恢复了光芒。回风见村向村长报告吧。' },
    ],
  },
};

export function getEncounter(id: string): EncounterDef | undefined {
  return ENCOUNTERS[id];
}
