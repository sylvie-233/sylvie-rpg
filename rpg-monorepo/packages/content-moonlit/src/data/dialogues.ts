import type { DialogueCondition, DialogueDef, DialogueNodeDef } from '@sylvie/types';

function line(text: string, extra: Partial<DialogueNodeDef> = {}): DialogueNodeDef {
  return { text, ...extra };
}

/** 条件路由节点：条件成立走 next，否则走 fallback */
function route(condition: DialogueCondition, next: string, fallback: string): DialogueNodeDef {
  return { text: '', condition, next, fallback };
}

export const DIALOGUES: Record<string, DialogueDef> = {
  elder: {
    id: 'elder',
    entry: 'completed_check',
    speaker: '村长',
    portrait: 'elder',
    nodes: {
      completed_check: route({ flag: 'main_completed' }, 'completed', 'golem_check'),
      completed: line('月之泪安静地散发着光辉，风见村一切安好。\n愿月光永远照亮你们的旅途。'),
      golem_check: route({ flag: 'golem_defeated' }, 'after_golem_1', 'treant_check'),
      after_golem_1: line('月之泪的光芒……回来了。', {
        next: 'after_golem_2',
      }),
      after_golem_2: line(
        '你们击败了晶石魔像，取回了月之泪的力量。风见村躲过了一场灾难。',
        { next: 'after_golem_3' },
      ),
      after_golem_3: line(
        '这是村中世代相传的谢礼。收下吧。\n从今往后，你们就是风见村的英雄。',
        {
          effects: [
            { type: 'completeQuest', questId: 'main_moon' },
            { type: 'setFlag', flag: 'main_completed' },
            { type: 'ending' },
          ],
        },
      ),
      treant_check: route({ flag: 'treant_defeated' }, 'after_treant_1', 'reminder_check'),
      after_treant_1: line('古老的钥匙……你们击败了森林守护者？', {
        next: 'after_treant_2',
      }),
      after_treant_2: line(
        '洞窟深处的晶石魔像正是异变的源头。带上钥匙，穿过森林东侧的道路吧。\n小心，那家伙的力量远超普通魔物。',
      ),
      reminder_check: route({ flag: 'met_elder' }, 'reminder', 'first_1'),
      reminder: line('塞琳的家在广场东侧。她是我们村里最了解月之泪的人。\n你们一定要小心。'),
      first_1: line('艾伦，你来得正好。', { next: 'first_2' }),
      first_2: line(
        '昨夜，村中守护的水晶「月之泪」忽然失去了光辉。没有它，森林的结界会逐渐衰弱。',
        { next: 'first_3' },
      ),
      first_3: line(
        '我老了，无法远行。请你先去找塞琳，她是村里最了解月之泪的人。\n这些药草你带上，路上小心。',
        {
          effects: [
            { type: 'startQuest', questId: 'main_moon' },
            { type: 'setFlag', flag: 'met_elder' },
            { type: 'advanceQuest', questId: 'main_moon' },
            { type: 'giveItem', itemId: 'herb', count: 2 },
          ],
        },
      ),
    },
  },

  selene: {
    id: 'selene',
    entry: 'elder_check',
    speaker: '塞琳',
    portrait: 'selene',
    nodes: {
      elder_check: route({ flag: 'met_elder' }, 'joined_check', 'not_yet'),
      not_yet: line('你是……艾伦？村长正在找你，快去吧。'),
      joined_check: route({ flag: 'joined_selene' }, 'already', 'join_1'),
      already: line('月之泪的光辉，就拜托你们了。'),
      join_1: line('月之泪黯淡，是因为洞窟深处的晶石魔像吸走了它的力量。', {
        next: 'join_2',
      }),
      join_2: line(
        '我在古书上读到过。魔像的核心里，封存着月之泪失去的光。',
        { next: 'join_3' },
      ),
      join_3: line('我可以帮上忙。让我和你一起去吧。', {
        effects: [
          { type: 'joinParty', memberId: 'selene' },
          { type: 'setFlag', flag: 'joined_selene' },
          { type: 'advanceQuest', questId: 'main_moon' },
          { type: 'giveItem', itemId: 'ether', count: 1 },
        ],
      }),
    },
  },

  gareth: {
    id: 'gareth',
    entry: 'joined_check',
    speaker: '加雷斯',
    portrait: 'gareth',
    nodes: {
      joined_check: route({ flag: 'joined_gareth' }, 'already', 'join_1'),
      already: line('我的盾，永远为你们而举。'),
      join_1: line('咳……你们是来救我的吗？', { next: 'join_2' }),
      join_2: line(
        '我是加雷斯，王国骑士。森林守护者把我打伤了，若不是你们赶到，恐怕……',
        { next: 'join_3' },
      ),
      join_3: line('如果你们要前往洞窟，让我同行。我的盾还能挡住几下。', {
        effects: [
          { type: 'joinParty', memberId: 'gareth' },
          { type: 'setFlag', flag: 'joined_gareth' },
          { type: 'advanceQuest', questId: 'main_moon' },
        ],
      }),
    },
  },

  merchant: {
    id: 'merchant',
    entry: 'hello',
    speaker: '商人',
    portrait: 'merchant',
    nodes: {
      hello: line('欢迎光临月见道具店！旅行者，准备好药草和装备了吗？', {
        effects: [{ type: 'openShop', shopId: 'village_shop' }],
      }),
    },
  },

  innkeeper: {
    id: 'innkeeper',
    entry: 'hello',
    speaker: '旅店老板',
    portrait: 'innkeeper',
    nodes: {
      hello: line('欢迎来到旅人旅店。要休息一晚吗？20 金币。', {
        choices: [
          {
            label: '住宿（20 G）',
            condition: { minGold: 20 },
            effects: [{ type: 'rest', cost: 20 }],
            next: 'rested',
          },
          { label: '打听消息', next: 'rumor' },
          { label: '离开' },
        ],
      }),
      rested: line('晚安……祝你们做个好梦。\n队伍已经完全恢复了。'),
      rumor: line(
        '听说洞窟里的晶石魔像怕雷。还有，森林守护者好像怕火。\n准备对应的技能会轻松很多。',
      ),
    },
  },

  herbalist: {
    id: 'herbalist',
    entry: 'completed_check',
    speaker: '草药师',
    portrait: 'herbalist',
    nodes: {
      completed_check: route({ questId: 'herb_quest', questStatus: 'completed' }, 'thanks', 'turnin_check'),
      turnin_check: route(
        {
          questId: 'herb_quest',
          questStatus: 'active',
          itemId: 'forest-herb',
          minItem: 3,
        },
        'turnin',
        'active_check',
      ),
      active_check: route({ questId: 'herb_quest', questStatus: 'active' }, 'progress', 'offer'),
      offer: line('你是艾伦吧？能帮我个忙吗？我需要 3 株月见草。\n森林里的毒蘑菇身上常常带着这种草。', {
        choices: [
          {
            label: '接受委托',
            effects: [{ type: 'startQuest', questId: 'herb_quest' }],
            next: 'accepted',
          },
          { label: '暂时不了' },
        ],
      }),
      accepted: line('太好了！月见草的花只在月光下才会出现。\n采集到 3 株后回来找我。'),
      progress: line('还差一些月见草。毒蘑菇和影蛛身上可能有。'),
      turnin: line('哦，这些月见草品质很好！', {
        choices: [
          {
            label: '交出 3 株月见草',
            effects: [
              { type: 'takeItem', itemId: 'forest-herb', count: 3 },
              { type: 'completeQuest', questId: 'herb_quest' },
            ],
            next: 'thanks',
          },
          { label: '再等等' },
        ],
      }),
      thanks: line('谢谢！这些药水你拿着，路上小心。'),
    },
  },

  girl: {
    id: 'girl',
    entry: 'completed_check',
    speaker: '小女孩',
    portrait: 'girl',
    nodes: {
      completed_check: route({ questId: 'cat_quest', questStatus: 'completed' }, 'thanks', 'turnin_check'),
      turnin_check: route(
        { questId: 'cat_quest', questStatus: 'active', flag: 'cat_found' },
        'turnin',
        'active_check',
      ),
      active_check: route({ questId: 'cat_quest', questStatus: 'active' }, 'progress', 'offer'),
      offer: line('呜……我的小猫不见了。它有橘色的毛，脖子上挂着铃铛。', {
        choices: [
          {
            label: '我帮你找找',
            effects: [{ type: 'startQuest', questId: 'cat_quest' }],
            next: 'accepted',
          },
          { label: '再问问别人吧' },
        ],
      }),
      accepted: line('有人说在清风平原东边的岩石堆看到过它……\n拜托你了！'),
      progress: line('小猫还没找到吗？它一定很害怕……'),
      turnin: line('你找到它了！', {
        choices: [
          {
            label: '把小猫带回来',
            effects: [
              { type: 'takeItem', itemId: 'cat-bell', count: 1 },
              { type: 'completeQuest', questId: 'cat_quest' },
            ],
            next: 'thanks',
          },
          { label: '再陪它一会儿' },
        ],
      }),
      thanks: line('谢谢你！这个护符送给你，是妈妈给我的幸运符。'),
    },
  },

  blacksmith: {
    id: 'blacksmith',
    entry: 'completed_check',
    speaker: '铁匠',
    portrait: 'blacksmith',
    nodes: {
      completed_check: route({ questId: 'ore_quest', questStatus: 'completed' }, 'thanks', 'turnin_check'),
      turnin_check: route(
        { questId: 'ore_quest', questStatus: 'active', itemId: 'iron-ore', minItem: 1 },
        'turnin',
        'active_check',
      ),
      active_check: route({ questId: 'ore_quest', questStatus: 'active' }, 'progress', 'offer'),
      offer: line('艾伦！来得正好。我的炉子还缺一块硬矿石。\n幽晶洞窟里的岩石魔像身上应该有。', {
        choices: [
          {
            label: '接下委托',
            effects: [{ type: 'startQuest', questId: 'ore_quest' }],
            next: 'accepted',
          },
          {
            label: '看看装备',
            effects: [{ type: 'openShop', shopId: 'blacksmith_shop' }],
          },
          { label: '离开' },
        ],
      }),
      accepted: line('洞窟在月影森林东边。带上足够药草，那里可不是闹着玩的。'),
      progress: line('铁矿石还没找到吗？岩石魔像身上应该就有。', {
        choices: [
          {
            label: '看看装备',
            effects: [{ type: 'openShop', shopId: 'blacksmith_shop' }],
          },
          { label: '离开' },
        ],
      }),
      turnin: line('这块铁矿石不错！', {
        choices: [
          {
            label: '交出铁矿石',
            effects: [
              { type: 'takeItem', itemId: 'iron-ore', count: 1 },
              { type: 'completeQuest', questId: 'ore_quest' },
            ],
            next: 'thanks',
          },
          { label: '再等等' },
        ],
      }),
      thanks: line('拿着这件铠甲，算是我的谢礼。', {
        choices: [
          {
            label: '看看装备',
            effects: [{ type: 'openShop', shopId: 'blacksmith_shop' }],
          },
          { label: '离开' },
        ],
      }),
    },
  },

  hunter: {
    id: 'hunter',
    entry: 'completed_check',
    speaker: '猎人',
    portrait: 'hunter',
    nodes: {
      completed_check: route({ questId: 'wolf_hunt', questStatus: 'completed' }, 'thanks', 'turnin_check'),
      turnin_check: route(
        {
          questId: 'wolf_hunt',
          questStatus: 'active',
          killEnemyId: 'wolf',
          minKills: 3,
        },
        'turnin',
        'active_check',
      ),
      active_check: route({ questId: 'wolf_hunt', questStatus: 'active' }, 'progress', 'offer'),
      offer: line('最近野狼越来越多了，我一个人对付不过来。\n你能帮我讨伐 3 只吗？', {
        choices: [
          {
            label: '交给我吧',
            effects: [{ type: 'startQuest', questId: 'wolf_hunt' }],
            next: 'accepted',
          },
          { label: '现在没空' },
        ],
      }),
      accepted: line('拜托了。野狼常在平原和森林交界处出没。'),
      progress: line('还差几只野狼，加油。'),
      turnin: line('干得漂亮！这些是报酬。', {
        choices: [
          {
            label: '完成任务',
            effects: [{ type: 'completeQuest', questId: 'wolf_hunt' }],
            next: 'thanks',
          },
          { label: '再等等' },
        ],
      }),
      thanks: line('有了你们，平原上的旅人终于能安心赶路了。'),
    },
  },

  cat: {
    id: 'cat',
    entry: 'found_check',
    speaker: '小猫',
    portrait: 'cat',
    nodes: {
      found_check: route({ flag: 'cat_found' }, 'found', 'first'),
      first: line('喵～', {
        effects: [
          { type: 'setFlag', flag: 'cat_found' },
          { type: 'giveItem', itemId: 'cat-bell', count: 1 },
          { type: 'notify', text: '小猫的铃铛到手了。带回去给小女孩吧。' },
        ],
      }),
      found: line('喵？（小猫歪着头看着你，尾巴轻轻摆动）'),
    },
  },

  guard: {
    id: 'guard',
    entry: 'hello',
    speaker: '卫兵',
    portrait: 'guard',
    nodes: {
      hello: line('出了村子就是清风平原。草丛里会有魔物，别大意。\n往东走可以到月影森林，不过森林深处的路最近被什么东西堵住了。'),
    },
  },

  villager: {
    id: 'villager',
    entry: 'hello',
    speaker: '村民',
    portrait: 'villager',
    nodes: {
      hello: line('四栋房子分别是村长家、旅店、道具店和塞琳的家。\n广场的水井是村子的中心，迷路的时候回到这里就好。'),
    },
  },

  traveler: {
    id: 'traveler',
    entry: 'hello',
    speaker: '旅行者',
    portrait: 'hunter',
    nodes: {
      hello: line('哦？你们要去找回月之泪？\n记住：森林守护者怕火，晶石魔像的弱点则是雷。准备对应的技能会轻松很多。'),
    },
  },

  treant_boss: {
    id: 'treant_boss',
    entry: 'warn_1',
    speaker: '森林守护者',
    portrait: null,
    nodes: {
      warn_1: line('……闯……入……者……', { next: 'warn_2' }),
      warn_2: line('……此地……封印……不可……逾越……', { next: 'warn_3' }),
      warn_3: line('……回去吧……否则……化为……森林的养分……', {
        effects: [{ type: 'startBattle', encounterId: 'boss_treant' }],
      }),
    },
  },

  crystal_golem_boss: {
    id: 'crystal_golem_boss',
    entry: 'warn_1',
    speaker: '晶石魔像',
    portrait: null,
    nodes: {
      warn_1: line('……月之泪……力量……属于……我……', { next: 'warn_2' }),
      warn_2: line('……侵入者……排除……', {
        effects: [{ type: 'startBattle', encounterId: 'boss_golem' }],
      }),
    },
  },
};

export function getDialogue(id: string): DialogueDef | undefined {
  return DIALOGUES[id];
}
