import type { AchievementDef } from '@sylvie/types';

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_elder',
    title: '月光的指引',
    description: '与村长交谈，接受夺回月之泪的委托。',
    condition: { type: 'flag', flag: 'met_elder' },
  },
  {
    id: 'selene_joined',
    title: '月下的同行者',
    description: '邀请塞琳加入队伍。',
    condition: { type: 'flag', flag: 'joined_selene' },
  },
  {
    id: 'gareth_joined',
    title: '骑士的誓言',
    description: '让加雷斯重新举起盾牌。',
    condition: { type: 'flag', flag: 'joined_gareth' },
  },
  {
    id: 'treant_defeated',
    title: '古树的认可',
    description: '击败森林守护者，取得古老钥匙。',
    condition: { type: 'flag', flag: 'treant_defeated' },
  },
  {
    id: 'golem_defeated',
    title: '晶石破碎',
    description: '击败晶石魔像，夺回月之泪的光芒。',
    condition: { type: 'flag', flag: 'golem_defeated' },
  },
  {
    id: 'herb_master',
    title: '月光草药师',
    description: '完成草药师的采集委托。',
    condition: { type: 'quest', questId: 'herb_quest', status: 'completed' },
  },
  {
    id: 'cat_friend',
    title: '小猫的朋友',
    description: '帮小女孩找回走失的小猫。',
    condition: { type: 'quest', questId: 'cat_quest', status: 'completed' },
  },
  {
    id: 'forge_helper',
    title: '铁匠的恩人',
    description: '完成铁匠的矿石委托。',
    condition: { type: 'quest', questId: 'ore_quest', status: 'completed' },
  },
  {
    id: 'wolf_hunter',
    title: '平原猎手',
    description: '讨伐 3 只野狼。',
    condition: { type: 'kill', enemyId: 'wolf', count: 3 },
  },
  {
    id: 'side_quests',
    title: '有求必应',
    description: '完成全部 4 个支线任务。',
    condition: {
      type: 'all',
      conditions: [
        { type: 'quest', questId: 'herb_quest', status: 'completed' },
        { type: 'quest', questId: 'cat_quest', status: 'completed' },
        { type: 'quest', questId: 'ore_quest', status: 'completed' },
        { type: 'quest', questId: 'wolf_hunt', status: 'completed' },
      ],
    },
  },
  {
    id: 'moon_savior',
    title: '月之守护者',
    description: '完成主线「月之泪」。',
    condition: { type: 'quest', questId: 'main_moon', status: 'completed' },
  },
  {
    id: 'star_seer_met',
    title: '星见之约',
    description: '在星落湖畔遇见星见者，取得星见石。',
    condition: { type: 'flag', flag: 'eclipse_stone_found' },
  },
  {
    id: 'eclipse_guardian_defeated',
    title: '蚀月终结',
    description: '击败蚀月守卫，让时间的裂痕闭合。',
    condition: { type: 'flag', flag: 'eclipse_guardian_defeated' },
  },
  {
    id: 'eclipse_savior',
    title: '跨越蚀月',
    description: '完成主线「蚀月之章」。',
    condition: { type: 'quest', questId: 'eclipse_moon', status: 'completed' },
  },
  {
    id: 'two_chapters',
    title: '双月同辉',
    description: '完成「月之泪」与「蚀月之章」两条主线。',
    condition: {
      type: 'all',
      conditions: [
        { type: 'quest', questId: 'main_moon', status: 'completed' },
        { type: 'quest', questId: 'eclipse_moon', status: 'completed' },
      ],
    },
  },
];
