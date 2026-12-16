/** 四方向朝向 */
export type Direction = 'down' | 'up' | 'left' | 'right';

/** 战斗属性：物理、火、冰、雷、光、暗 */
export type Element = 'physical' | 'fire' | 'ice' | 'thunder' | 'holy' | 'dark';

/** 八项基础属性键 */
export type StatKey =
  | 'maxHp'
  | 'maxMp'
  | 'attack'
  | 'defense'
  | 'magic'
  | 'spirit'
  | 'speed'
  | 'luck';

export type Stats = Record<StatKey, number>;

/* ------------------------------------------------------------------ */
/* 游戏时间 / 昼夜                                                     */
/* ------------------------------------------------------------------ */

export interface GameTime {
  /** 从第 1 天开始 */
  day: number;
  /** 当天 0:00 起的分钟数，0–1439 */
  minuteOfDay: number;
}

export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night';

export interface TimeOfDayConfig {
  startDay?: number;
  startHour?: number;
  startMinute?: number;
  /** 每移动一格推进的分钟数，缺省 1 */
  minutesPerStep?: number;
  /** 白天开始小时，缺省 6 */
  dayStartHour?: number;
  /** 夜晚开始小时，缺省 18 */
  nightStartHour?: number;
}

export interface GameClockView extends GameTime {
  hour: number;
  minute: number;
  phase: DayPhase;
  isNight: boolean;
  /** 例如“第 2 天 08:35” */
  label: string;
}

/* ------------------------------------------------------------------ */
/* 状态效果                                                            */
/* ------------------------------------------------------------------ */

export interface StatusApplicationDef {
  statusId: string;
  /** 0-1，缺省 1 */
  chance?: number;
  /** 覆盖状态定义默认持续回合 */
  duration?: number;
}

export interface StatusEffectDef {
  id: string;
  name: string;
  description: string;
  icon: string;
  /** 默认持续回合 */
  duration: number;
  /** 每回合固定伤害 / 最大 HP 比例伤害 */
  tickDamage?: number;
  tickDamageRatio?: number;
  /** 每回合固定回复 / 最大 HP 比例回复 */
  tickHeal?: number;
  tickHealRatio?: number;
  /** 属性倍率，例如 attack: 1.25 */
  statMultipliers?: Partial<Record<StatKey, number>>;
  /** 受到伤害倍率，例如 0.8 = 减伤 20% */
  damageTakenMultiplier?: number;
  /** 无法行动（麻痹/冰冻等） */
  preventsAction?: boolean;
  /** 无法使用技能（沉默） */
  preventsSkills?: boolean;
}

/** 战斗或场景中实际挂载的状态实例；可序列化 */
export interface ActiveStatusState {
  id: string;
  remaining: number;
  appliedRound: number;
}

export interface BattleStatusView {
  id: string;
  name: string;
  icon: string;
  remaining: number;
}

export type EquipmentSlot = 'weapon' | 'armor' | 'accessory';

/** 战斗站位：后排降低物理伤害输出与承受 */
export type PartyRow = 'front' | 'back';

export interface EquipmentSet {
  weapon: string | null;
  armor: string | null;
  accessory: string | null;
}

/** 套装档位：装备指定件数后激活的累计属性加成 */
export interface EquipmentSetTierDef {
  /** 需要的套装件数 */
  pieces: number;
  label?: string;
  stats?: Partial<Stats>;
}

/** 内容包声明的装备套装 */
export interface EquipmentSetDef {
  id: string;
  name: string;
  description?: string;
  /** 属于该套装的物品 id */
  members: string[];
  /** 按件数递增的加成档位，可同时激活多个 */
  bonuses: EquipmentSetTierDef[];
}

/** UI 快照中的已激活套装信息 */
export interface EquipmentSetBonusView {
  setId: string;
  name: string;
  pieces: number;
  totalPieces: number;
  activeTiers: { pieces: number; label?: string; stats?: Partial<Stats> }[];
  /** 所有已激活档位的累计属性 */
  stats: Partial<Stats>;
}

export interface SkillTreeNodeRequirement {
  nodeId: string;
  rank: number;
}

export interface SkillTreeNodeDef {
  id: string;
  name: string;
  description: string;
  icon: string;
  /** 每级消耗点数 */
  cost: number;
  maxRank: number;
  requires?: SkillTreeNodeRequirement[];
  /** 每级提供的属性加成 */
  statsPerRank?: Partial<Stats>;
  /** 解锁后获得技能 */
  grantSkillId?: string;
}

export interface SkillTreeDef {
  id: string;
  name: string;
  description?: string;
  nodes: Record<string, SkillTreeNodeDef>;
}

export interface SkillTreeState {
  points: number;
  ranks: Record<string, number>;
}

export interface SkillTreeRules {
  /** 每提升一级获得的点数 */
  pointsPerLevel?: number;
  /** 新角色初始点数 */
  initialPoints?: number;
}

export type ItemKind = 'consumable' | 'weapon' | 'armor' | 'accessory' | 'key' | 'material' | 'fish';

/** 物品定义（同时用于背包展示、商店与战斗道具） */
export interface ItemDef {
  id: string;
  name: string;
  description: string;
  kind: ItemKind;
  /** 图标资源名（不含扩展名） */
  icon: string;
  price: number;
  /** 缺省 true；关键道具不可出售 */
  sellable?: boolean;
  /** 缺省 true */
  stackable?: boolean;
  usableInBattle?: boolean;
  usableInField?: boolean;
  /** 装备属性加成 */
  stats?: Partial<Stats>;
  healHp?: number;
  healMp?: number;
  curePoison?: boolean;
  /** 复活比例（0-1），0 表示不能复活 */
  reviveRatio?: number;
  /** 道具伤害（战斗中使用） */
  damage?: number;
  damageElement?: Element;
  damageAll?: boolean;
  /** 使用后解除的状态 ID */
  curesStatuses?: string[];
}

export type SkillTarget = 'enemy' | 'all-enemies' | 'ally' | 'all-allies' | 'self';

export type SkillKind = 'physical' | 'magic' | 'heal' | 'revive' | 'guard';

export interface SkillDef {
  id: string;
  name: string;
  description: string;
  mpCost: number;
  target: SkillTarget;
  kind: SkillKind;
  element: Element;
  /** 物理为攻击倍率，魔法为魔力倍率，治疗为治疗倍率 */
  power: number;
  /** 命中率 0-1，缺省按 0.95 */
  accuracy?: number;
  /** 暴击率加成 0-1 */
  critBonus?: number;
  /** 中毒概率 0-1（兼容旧内容；等价于 inflicts poison） */
  poisonChance?: number;
  /** 命中后附加的状态效果 */
  inflicts?: StatusApplicationDef[];
  /** 图标资源名 */
  icon: string;
  /** 冷却回合数；缺省 0 */
  cooldown?: number;
}

export interface EnemyActionDef {
  skillId: string;
  weight: number;
}

export interface DropDef {
  itemId: string;
  chance: number;
}

export interface EnemyPhaseDef {
  id: string;
  /** 阶段名，用于日志与 UI */
  name?: string;
  /** 当前 HP 比例低于等于该值时进入；缺省表示任意 HP。多档时取最后一个满足的档位 */
  hpBelow?: number;
  /** 进入阶段时写入战斗日志 */
  message?: string;
  /** 覆盖敌人的行动技能表 */
  actions?: EnemyActionDef[];
  /** 覆盖弱点 */
  weakness?: Element;
  /** 覆盖抗性 */
  resist?: Element;
}

export interface EnemyDef {
  id: string;
  name: string;
  description: string;
  /** 敌人图片资源名 */
  sprite: string;
  stats: Stats;
  element: Element;
  weakness?: Element;
  resist?: Element;
  exp: number;
  gold: number;
  actions: EnemyActionDef[];
  drops?: DropDef[];
  boss?: boolean;
  /** 按 HP 阈值切换的战术阶段；按 hpBelow 从高到低配置 */
  phases?: EnemyPhaseDef[];
}

export interface CharacterDef {
  id: string;
  name: string;
  title: string;
  /** 头像资源名 */
  portrait: string;
  /** 行走图资源名 */
  sprite: string;
  baseStats: Stats;
  growth: Stats;
  initialEquipment: Partial<EquipmentSet>;
  /** 等级解锁技能 */
  skills: { level: number; skillId: string }[];
}

/** 任务进度显示所需的额外条件 */
export type QuestRequirement =
  | { type: 'flag'; flag: string; label: string }
  | { type: 'item'; itemId: string; count: number; label: string }
  | { type: 'kill'; enemyId: string; count: number; label: string };

export interface QuestStageMarkerDef {
  mapId: string;
  /** 目标格坐标 */
  x: number;
  y: number;
  /** 可选目标名称 */
  label?: string;
}

export interface QuestStageDef {
  objective: string;
  requirement?: QuestRequirement;
  /** 地图目标标记与路线引导；缺省不显示标记 */
  marker?: QuestStageMarkerDef;
}

export interface QuestRewardDef {
  gold?: number;
  exp?: number;
  items?: { itemId: string; count: number }[];
}

export interface QuestDef {
  id: string;
  title: string;
  summary: string;
  kind: 'main' | 'side';
  stages: QuestStageDef[];
  rewards?: QuestRewardDef;
}

export interface QuestProgress {
  status: 'active' | 'completed';
  stage: number;
}

/* ------------------------------------------------------------------ */
/* 对话与剧情                                                          */
/* ------------------------------------------------------------------ */

/** 对话条件 OR 分组（anyOf）的最大嵌套深度：根条件为第 0 层，anyOf 每嵌套一层深度 +1 */
export const DIALOGUE_CONDITION_MAX_DEPTH = 4;

export type DialogueCondition = {
  flag?: string;
  notFlag?: string;
  itemId?: string;
  minItem?: number;
  questId?: string;
  questStage?: number;
  questStatus?: 'active' | 'completed';
  killEnemyId?: string;
  minKills?: number;
  minGold?: number;
  affinityMemberId?: string;
  minAffinity?: number;
  /**
   * 任一满足（OR）分组：非空时至少一个子条件成立；为空数组时按无额外约束处理。
   * 与条件自身的其它字段仍为 AND 关系；子条件可递归包含 anyOf。
   */
  anyOf?: DialogueCondition[];
};

export type GameEffect =
  | { type: 'giveItem'; itemId: string; count: number }
  | { type: 'takeItem'; itemId: string; count: number }
  | { type: 'giveGold'; amount: number }
  | { type: 'takeGold'; amount: number }
  | { type: 'healParty' }
  | { type: 'joinParty'; memberId: string }
  | { type: 'startQuest'; questId: string }
  | { type: 'advanceQuest'; questId: string }
  | { type: 'completeQuest'; questId: string }
  | { type: 'setFlag'; flag: string; value?: boolean }
  | { type: 'startBattle'; encounterId: string }
  | { type: 'openShop'; shopId: string }
  | { type: 'rest'; cost: number }
  | { type: 'warp'; mapId: string; spawn: string }
  | { type: 'ending' }
  | { type: 'affinity'; memberId: string; amount: number }
  | { type: 'puzzleSwitch'; puzzleId: string; switchId: string }
  | { type: 'playCutscene'; cutsceneId: string }
  | { type: 'startMiniGame'; miniGameId: string }
  | { type: 'openCustomScreen'; screenId: string; payload?: Record<string, unknown> }
  | { type: 'notify'; text: string };

/* ------------------------------------------------------------------ */
/* 剧情演出（Cutscene）                                                */
/* ------------------------------------------------------------------ */

export type CutsceneTriggerDef =
  | { type: 'flag'; flag: string; value?: boolean }
  | { type: 'achievement'; achievementId: string }
  | { type: 'enter-map'; mapId: string }
  | { type: 'manual' };

export interface CutsceneStepBase {
  /** 进入该步骤时先应用的状态效果（例如动画结束后改变旗帜/地图状态） */
  effects?: GameEffect[];
  /** 为 false 时当前步骤不可跳过 */
  skippable?: boolean;
  /** 可选步骤说明，便于编辑器与调试 */
  label?: string;
}

export type CutsceneStepDef = CutsceneStepBase &
  (
    | {
        type: 'video';
        /** 资源键或直接 URL；由宿主资源解析器解析 */
        src: string;
        poster?: string;
        volume?: number;
        muted?: boolean;
        loop?: boolean;
        /** 视频加载失败时的兜底停留毫秒 */
        fallbackDuration?: number;
      }
    | {
        type: 'image';
        src: string;
        caption?: string;
        /** 自动推进时长；缺省或为 0 时等待玩家确认 */
        duration?: number;
        fit?: 'cover' | 'contain';
        waitForInput?: boolean;
      }
    | {
        type: 'text';
        text: string;
        speaker?: string;
        /** 自动推进时长；缺省或为 0 时等待玩家确认 */
        duration?: number;
        waitForInput?: boolean;
      }
    | { type: 'wait'; duration: number }
    | { type: 'fade'; direction?: 'in' | 'out'; color?: string; duration?: number }
    | { type: 'flash'; color?: string; duration?: number; intensity?: number }
    | {
        type: 'command';
        /** 宿主（Phaser/其他引擎）命令名，例如 camera.shake / world.refresh */
        command: string;
        args?: Record<string, unknown>;
        /** 缺省 true：等待命令执行完成；false 时发出后立即继续 */
        wait?: boolean;
      }
  );

export interface CutsceneDef {
  id: string;
  title?: string;
  description?: string;
  triggers?: CutsceneTriggerDef[];
  /** 默认 true：同一存档内只自动触发一次 */
  once?: boolean;
  /** 默认 true：允许玩家跳过 */
  skippable?: boolean;
  steps: CutsceneStepDef[];
}

export interface CutsceneView {
  id: string;
  title?: string;
  step: CutsceneStepDef;
  stepIndex: number;
  totalSteps: number;
  skippable: boolean;
}

export interface DialogueChoiceDef {
  label: string;
  condition?: DialogueCondition;
  effects?: GameEffect[];
  next?: string;
}

export interface DialogueNodeDef {
  speaker?: string;
  portrait?: string | null;
  text: string;
  condition?: DialogueCondition;
  /** 离开本节点时执行 */
  effects?: GameEffect[];
  choices?: DialogueChoiceDef[];
  /** 无选项时的下一节点；缺省结束对话 */
  next?: string;
  /** 条件不满足时的跳转目标（用于分支路由节点） */
  fallback?: string;
  /** 编辑器标签（如 #start、#shop）；运行时忽略 */
  tags?: string[];
  /** 编辑器备注；运行时忽略 */
  note?: string;
}

export interface DialogueDef {
  id: string;
  entry: string;
  speaker?: string;
  portrait?: string | null;
  nodes: Record<string, DialogueNodeDef>;
  /** 编辑器节点坐标；运行时忽略 */
  layout?: Record<string, { x: number; y: number }>;
}

export interface ShopEntry {
  itemId: string;
  /** 覆盖物品基础价格 */
  price?: number;
  /** 每次补货的库存；缺省表示无限 */
  stock?: number;
}

export interface ShopStockState {
  /** 最近一次补货的游戏天数 */
  day: number;
  /** itemId -> 剩余数量；仅记录配置了 stock 的商品 */
  remaining: Record<string, number>;
}

export interface ShopDef {
  id: string;
  name: string;
  /** 旧版简单商品列表；与 items 二选一 */
  itemIds?: string[];
  items?: ShopEntry[];
  /** 购买价格倍率，默认 1 */
  buyMultiplier?: number;
  /** 出售价格倍率，默认 0.5 */
  sellMultiplier?: number;
  /** 补货周期，默认 never */
  restock?: 'never' | 'daily';
  /** 特殊货币物品；缺省使用金币 */
  currencyItemId?: string;
  /** 共享库存组；同组商店共用库存，缺省按商店 id 独立 */
  stockGroup?: string;
  /** 营业时间窗口，例如 "08:00-20:00" 或 "08:00-12:00,13:00-18:00"；缺省全天营业 */
  hours?: string;
}

export interface CraftingIngredientDef {
  itemId: string;
  count: number;
}

export interface PuzzleSwitchDef {
  id: string;
  label: string;
}

export interface PuzzleRewardDef {
  gold?: number;
  items?: CraftingIngredientDef[];
}

export interface PuzzleDef {
  id: string;
  name: string;
  description: string;
  switches: PuzzleSwitchDef[];
  /** 全部开关打开时设置的旗帜 */
  solvedFlag: string;
  solvedText?: string;
  rewards?: PuzzleRewardDef;
}

export interface PuzzleState {
  switches: Record<string, boolean>;
  solved: boolean;
}


/* ------------------------------------------------------------------ */
/* 小游戏（MiniGame）                                                  */
/* ------------------------------------------------------------------ */

/** 小游戏定义：kind 对应插件类型，config 由插件自行解释与校验 */
export interface MiniGameDef {
  id: string;
  name: string;
  description?: string;
  /** 插件类型，例如 fishing */
  kind: string;
  /** 插件专属配置（可序列化 JSON） */
  config: Record<string, unknown>;
  /** 进入前需要的旗帜 */
  requiresFlag?: string;
  /** 进入消耗（金币/物品） */
  cost?: {
    gold?: number;
    itemId?: string;
    count?: number;
  };
}

export interface MiniGameRewardDef {
  itemId: string;
  count: number;
  label?: string;
}

/** 小游戏结束结果：由插件生成，交由会话统一发放奖励与旗帜 */
export interface MiniGameResult {
  outcome: 'completed' | 'abandoned';
  rewards: MiniGameRewardDef[];
  gold?: number;
  flags?: Record<string, boolean>;
  message?: string;
  metadata?: Record<string, unknown>;
}

/** 插件配置校验结果（供内容工具与编辑器复用） */
export interface MiniGameConfigIssue {
  severity: 'error' | 'warning';
  path?: string;
  message: string;
}

/** 自定义界面快照：id 与可选 JSON 负载，由游戏 UI 层按 id 渲染 */
export interface CustomScreenView {
  id: string;
  payload?: Record<string, unknown>;
}

/** UI 快照中的当前小游戏视图 */
export interface MiniGameView {
  id: string;
  name: string;
  description?: string;
  kind: string;
  config: Record<string, unknown>;
  /** 小游戏引用的物品定义，便于 UI 展示图标/名称/售价 */
  items: Record<string, ItemDef>;
  /** 当前世界旗帜快照，供插件条件（例如稀有鱼解锁）使用 */
  flags?: Record<string, boolean>;
}

export interface EnhancementDef {
  id: string;
  name: string;
  description: string;
  sourceItemId: string;
  resultItemId: string;
  materials: CraftingIngredientDef[];
  gold?: number;
}

export interface CraftingRecipeDef {
  id: string;
  name: string;
  description: string;
  output: { itemId: string; count: number };
  materials: CraftingIngredientDef[];
  gold?: number;
  category?: string;
  /** 需要该旗帜为 true 才解锁 */
  unlockFlag?: string;
  /** 队长达到该等级才解锁 */
  unlockLevel?: number;
  /** 自定义解锁提示 */
  unlockHint?: string;
}

export interface CraftingMaterialView {
  item: ItemDef;
  required: number;
  owned: number;
  enough: boolean;
}

export interface CraftingRecipeView {
  id: string;
  name: string;
  description: string;
  output: ItemDef;
  outputCount: number;
  gold: number;
  materials: CraftingMaterialView[];
  canCraft: boolean;
  maxCrafts: number;
  locked: boolean;
  unlockHint?: string;
}

export interface EnhancementView {
  id: string;
  name: string;
  description: string;
  source: ItemDef;
  result: ItemDef;
  sourceOwned: number;
  gold: number;
  materials: CraftingMaterialView[];
  canEnhance: boolean;
  maxTimes: number;
}

/* ------------------------------------------------------------------ */
/* 地图与遭遇                                                          */
/* ------------------------------------------------------------------ */

export interface EncounterDef {
  id: string;
  enemies: string[];
  background: 'plains' | 'forest' | 'cave';
  boss?: boolean;
  noFlee?: boolean;
  victoryFlag?: string;
  intro?: string;
  victoryEffects?: GameEffect[];
}

export interface MapEncounterWeight {
  encounterId: string;
  weight: number;
}

export interface MapWorldPlacement {
  /** 世界地图节点坐标（抽象网格，建议 0–10） */
  x: number;
  y: number;
  /** 所属区域名称，用于世界地图分组与探索度 */
  region?: string;
  /** 节点图标名 */
  icon?: string;
  /** 隐藏节点（例如室内地图）不显示在世界地图画布上 */
  hidden?: boolean;
}

export interface MapFastTravelDef {
  /** 快速旅行显示名 */
  name: string;
  /** 到达时使用的出生点名 */
  spawn: string;
  /** 额外解锁条件；仍需先激活本地传送石 */
  requiresFlag?: string;
}

export interface MapMeta {
  id: string;
  name: string;
  width: number;
  height: number;
  safe: boolean;
  encounterRate: number;
  encounters: MapEncounterWeight[];
  /** 世界地图位置与区域 */
  world?: MapWorldPlacement;
  /** 快速旅行点配置；缺省表示不可快速旅行 */
  fastTravel?: MapFastTravelDef;
}

/* ------------------------------------------------------------------ */
/* 状态与存档                                                          */
/* ------------------------------------------------------------------ */

export type TextSpeed = 'slow' | 'normal' | 'fast';
export type BattleSpeed = 'slow' | 'normal' | 'fast';
export type UiScale = 'small' | 'normal' | 'large';

export interface Settings {
  textSpeed: TextSpeed;
  battleSpeed: BattleSpeed;
  muted: boolean;
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  voiceVolume: number;
  /** 界面文字缩放 */
  uiScale: UiScale;
  /** 减少 UI 动画与过渡 */
  reducedMotion: boolean;
  /** 高对比度主题 */
  highContrast: boolean;
  /** 难度 id；空字符串表示使用内容包默认难度 */
  difficultyId: string;
  /** 语言 id；空字符串表示使用内容包默认语言 */
  localeId: string;
}

export interface PartyMemberState {
  id: string;
  level: number;
  /** 战斗站位；缺省前排 */
  row?: PartyRow;
  exp: number;
  hp: number;
  mp: number;
  equipment: EquipmentSet;
  skillTree?: SkillTreeState;
  /** 战斗结束后保留、在场景中继续结算的状态 */
  statuses?: ActiveStatusState[];
}

export interface InventoryStack {
  itemId: string;
  count: number;
}

export type PlayerFacing = Direction;

export interface WorldObjectState {
  /** 最近一次使用/击败时的游戏内绝对分钟（day * 1440 + minuteOfDay） */
  usedAtMinute?: number;
  /** 可再次交互的绝对分钟；缺省表示无冷却 */
  respawnAtMinute?: number;
  /** 累计交互次数 */
  usedCount?: number;
}

export interface GameState {
  version: number;
  party: PartyMemberState[];
  /** 后备队伍；不出战、不参与战斗 */
  reserve: PartyMemberState[];
  inventory: InventoryStack[];
  gold: number;
  flags: Record<string, boolean>;
  /** 击杀计数：enemyId -> count */
  kills: Record<string, number>;
  quests: Record<string, QuestProgress>;
  /** 角色羁绊值：characterId -> affinity */
  affinity?: Record<string, number>;
  /** 自定义成就条件键：由游戏逻辑通过 RpgSession.setCustomKey 写入；旧存档缺省为空 */
  custom?: Record<string, boolean>;
  achievements: Record<string, { unlockedAt: number }>;
  /** 已播放的剧情演出记录；旧存档缺省为空 */
  playedCutscenes?: Record<string, { playedAt: number }>;
  bestiary: Record<
    string,
    { seen: number; defeated: number; firstSeenAt: number; firstDefeatedAt: number }
  >;
  currentMap: string;
  playerX: number;
  playerY: number;
  facing: PlayerFacing;
  /** 世界内时间；旧存档默认第 1 天 08:00 */
  time: GameTime;
  /** 当前天气；内容包未启用天气时缺省 */
  weather?: WeatherState;
  /** 商店限购库存；旧存档缺省为空 */
  shopStocks?: Record<string, ShopStockState>;
  /** 解谜开关状态；旧存档缺省为空 */
  puzzles?: Record<string, PuzzleState>;
  /** 伙伴状态；旧存档缺省为空 */
  companions?: CompanionState;
  /** 世界对象动态状态（采集/可破坏冷却、明雷敌人刷新等）；旧存档缺省为空 */
  worldObjects?: Record<string, WorldObjectState>;
  /** 已到访地图记录：mapId -> true；旧存档缺省为空 */
  visitedMaps?: Record<string, boolean>;
  playtime: number;
  settings: Settings;
  createdAt: number;
  updatedAt: number;
}

export interface SaveSummary {
  slot: number;
  exists: boolean;
  leaderName: string;
  leaderLevel: number;
  locationName: string;
  partyNames: string[];
  playtime: number;
  savedAt: number;
  mainQuestTitle: string;
  /** 存档截图 data URL；旧存档缺省 */
  thumbnail?: string;
}

export interface SavePayload {
  version: number;
  savedAt: number;
  state: GameState;
  summary: SaveSummary;
}


/* ------------------------------------------------------------------ */
/* 通用内容包契约                                                      */
/* ------------------------------------------------------------------ */

export interface ExpCurve {
  base: number;
  exponent: number;
  maxLevel: number;
}

export type AchievementCondition =
  | { type: 'flag'; flag: string; value?: boolean }
  | { type: 'kill'; enemyId: string; count: number }
  | { type: 'item'; itemId: string; count: number }
  | { type: 'quest'; questId: string; status?: 'active' | 'completed' }
  | { type: 'all'; conditions: AchievementCondition[] }
  | { type: 'any'; conditions: AchievementCondition[] }
  | { type: 'custom'; key: string };

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  hidden?: boolean;
  /** 成就点数；缺省按 0 处理 */
  points?: number;
  /** 图标资源名；缺省使用通用成就图标 */
  icon?: string;
  /** 分组/平台/章节分类；缺省未分类 */
  category?: string;
  condition: AchievementCondition;
}

export interface AchievementProgress {
  unlockedAt: number;
}

export type AchievementState = Record<string, AchievementProgress>;

export interface RpgDisplayConfig {
  width: number;
  height: number;
  tileSize: number;
}

export interface PartyJoinRule {
  minLevel?: number;
  levelOffset?: number;
}

export interface RpgEndingVariant {
  id: string;
  title: string;
  paragraphs: string[];
  /** 满足该角色羁绊下限时使用此结局 */
  affinityMemberId: string;
  minAffinity: number;
}

export interface RpgEndingConfig {
  title: string;
  paragraphs: string[];
  /** 按羁绊等条件覆盖默认结局文本 */
  variants?: RpgEndingVariant[];
}

export type WeatherEffect = 'clear' | 'rain' | 'snow' | 'fog' | 'storm';

/** 战斗环境修正；由天气等来源注入 */
export interface BattleModifiers {
  /** 指定元素的伤害倍率；缺省 1 */
  elementDamage?: Partial<Record<Element, number>>;
  /** 命中率修正（-0.2 ~ 0.2） */
  accuracyModifier?: number;
  /** 野外先手：party 玩家先制，enemy 敌方偷袭；仅作用于第一回合行动顺序 */
  ambush?: 'party' | 'enemy';
}

export interface WeatherDef {
  id: string;
  name: string;
  /** UI 图标名 */
  icon: string;
  /** 视觉层类型 */
  effect: WeatherEffect;
  description?: string;
  /** 遇敌率倍率，缺省 1 */
  encounterMultiplier?: number;
  /** 战斗环境修正 */
  battle?: BattleModifiers;
}

export interface WeatherRules {
  weathers: Record<string, WeatherDef>;
  /** 初始天气；缺省使用第一个定义 */
  initial?: string;
  minDurationMinutes?: number;
  maxDurationMinutes?: number;
  /** 固定轮换顺序；提供时优先于 weights */
  cycle?: string[];
  /** 随机天气权重 */
  weights?: Record<string, number>;
}

export interface WeatherState {
  id: string;
  remainingMinutes: number;
}

export interface WeatherView {
  id: string;
  name: string;
  icon: string;
  effect: WeatherEffect;
  description?: string;
  remainingMinutes: number;
}

/** 难度定义 */
export interface DifficultyDef {
  id: string;
  name: string;
  description?: string;
  /** 敌人属性倍率，缺省 1 */
  enemyStatsMultiplier?: number;
  /** 经验倍率，缺省 1 */
  expMultiplier?: number;
  /** 金币倍率，缺省 1 */
  goldMultiplier?: number;
}

export interface DifficultyView {
  id: string;
  name: string;
  description?: string;
}

/** 可选语言；messages 以内容中的原文为 key，便于渐进式翻译 */
export interface RpgLocaleDef {
  id: string;
  name: string;
  /** 该语言的字体栈；缺省使用主题字体 */
  fontFamily?: string;
  messages?: Record<string, string>;
}

export interface LocaleView {
  id: string;
  name: string;
  fontFamily?: string;
}

/** 二周目敌方与奖励缩放 */
export interface NewGamePlusRules {
  /** 敌人 HP/攻防等属性倍率，缺省 1 */
  enemyStatsMultiplier?: number;
  /** 经验倍率，缺省 1 */
  expMultiplier?: number;
  /** 金币倍率，缺省 1 */
  goldMultiplier?: number;
}

/** 可选品牌/主题配置：让新游戏通过内容数据定制标题与主题色，无需改框架 UI 代码 */
export interface RpgBrandingConfig {
  /** 标题画面小标题（英文/假名 kicker） */
  kicker?: string;
  /** 游戏主标题；缺省使用内容包 name */
  title?: string;
  /** 标题画面副标题 */
  subtitle?: string;
  /** 标题画面简介段落 */
  tagline?: string[];
  /** 浏览器/窗口默认标题；缺省使用 title */
  windowTitle?: string;
  /** 主题主色（CSS --gold） */
  accentColor?: string;
  /** 主题高亮色（CSS --gold-bright） */
  accentBright?: string;
}

export interface RpgRules {
  maxParty: number;
  /** 后备队伍上限，缺省 0（不启用编组） */
  maxReserve?: number;
  maxLevel: number;
  saveVersion: number;
  expCurve: ExpCurve;
  mainQuestId?: string;
  display: RpgDisplayConfig;
  joinRules?: Record<string, PartyJoinRule>;
  time?: TimeOfDayConfig;
  weather?: WeatherRules;
  skillTree?: SkillTreeRules;
  ending?: RpgEndingConfig;
  /** 二周目缩放；仅在 new_game_plus 旗帜生效时应用 */
  newGamePlus?: NewGamePlusRules;
  /** 可选难度表 */
  difficulties?: Record<string, DifficultyDef>;
  /** 默认难度 id；缺省 normal 或第一个 */
  defaultDifficultyId?: string;
  /** 默认语言 id；缺省第一个 locale 或 zh-CN */
  defaultLocaleId?: string;
  /** 可选品牌/主题配置，UI 快照会透传给 React 覆盖层 */
  branding?: RpgBrandingConfig;
}

export interface RpgInitialConfig {
  party: { characterId: string; level: number }[];
  inventory: { itemId: string; count: number }[];
  gold: number;
  mapId: string;
  spawn: string;
  quests: string[];
  flags?: Record<string, boolean>;
  intro?: string;
}

/** 伙伴主动技能：场景中使用，按游戏天数冷却 */
export interface CompanionFieldSkillDef {
  id: string;
  name: string;
  description: string;
  type: 'heal';
  /** 回复全队最大 HP 比例 0-1 */
  healRatio: number;
  /** 冷却天数 */
  cooldownDays: number;
}

/** 伙伴参战数据；拥有该字段的同行伙伴会作为自动行动单位加入战斗 */
export interface CompanionBattleDef {
  stats: Stats;
  /** 战斗技能 id；缺省只使用普通攻击 */
  skills?: string[];
}

/** 伙伴/宠物：按解锁条件加入，提供全队属性光环 */
export interface CompanionDef {
  id: string;
  name: string;
  description: string;
  /** UI 图标资源名 */
  icon: string;
  /** 解锁条件：旗帜 / 任务完成 / 持有物品；可组合 */
  unlockFlag?: string;
  unlockQuestId?: string;
  unlockItemId?: string;
  /** 未解锁时展示给玩家的提示 */
  unlockHint?: string;
  /** 同行时提供的全队属性加成 */
  stats?: Partial<Stats>;
  /** 战斗头像；缺省使用 hero 立绘 */
  portrait?: string;
  /** 参战数据；缺省伙伴只提供光环，不进入战斗 */
  battle?: CompanionBattleDef;
  /** 喂食偏好的物品 id */
  favoriteItemId?: string;
  /** 场景主动技能 */
  fieldSkill?: CompanionFieldSkillDef;
}

export interface CompanionState {
  /** 当前同行伙伴；未解锁时会被运行时忽略 */
  activeId?: string;
  /** 好感值：companionId -> 0-100 */
  affection?: Record<string, number>;
  /** 主动技能最近使用天数：companionId -> day */
  lastUsed?: Record<string, number>;
}

export interface CompanionView {
  id: string;
  name: string;
  description: string;
  icon: string;
  unlocked: boolean;
  active: boolean;
  stats?: Partial<Stats>;
  unlockHint: string;
  affection: number;
  maxAffection: number;
  favoriteItemId?: string;
  fieldSkill?: CompanionFieldSkillDef;
  /** 主动技能剩余冷却天数；0 表示可用 */
  fieldCooldown: number;
}

/** 新 RPG 项目只需要提供这一份内容包 */
export interface RpgContentPack {
  id: string;
  name: string;
  characters: Record<string, CharacterDef>;
  skills: Record<string, SkillDef>;
  items: Record<string, ItemDef>;
  enemies: Record<string, EnemyDef>;
  encounters: Record<string, EncounterDef>;
  quests: Record<string, QuestDef>;
  dialogues: Record<string, DialogueDef>;
  shops: Record<string, ShopDef>;
  maps: Record<string, MapMeta>;
  achievements: AchievementDef[];
  /** 可选合成配方 */
  recipes?: Record<string, CraftingRecipeDef>;
  /** 装备升级/强化：消耗源装备与材料得到结果装备 */
  enhancements?: Record<string, EnhancementDef>;
  /** 机关/符文解谜 */
  puzzles?: Record<string, PuzzleDef>;
  /** 可选状态效果表；技能/道具通过 statusId 引用 */
  statusEffects?: Record<string, StatusEffectDef>;
  /** 按角色 id 索引的天赋树 */
  skillTrees?: Record<string, SkillTreeDef>;
  /** 可选剧情演出：视频、地图动画/镜头与状态切换 */
  cutscenes?: Record<string, CutsceneDef>;
  /** 可选小游戏定义：由可插拔小游戏插件运行 */
  miniGames?: Record<string, MiniGameDef>;
  /** 可选伙伴/宠物 */
  companions?: Record<string, CompanionDef>;
  /** 可选装备套装：按已装备件数提供累计属性加成 */
  itemSets?: Record<string, EquipmentSetDef>;
  /** 可选语言表；默认语言由 rules.defaultLocaleId 指定 */
  locales?: RpgLocaleDef[];
  initial: RpgInitialConfig;
  rules: RpgRules;
}

/* ------------------------------------------------------------------ */
/* UI 快照                                                             */
/* ------------------------------------------------------------------ */

export type UiMode =
  | 'title'
  | 'explore'
  | 'dialogue'
  | 'cutscene'
  | 'minigame'
  | 'custom'
  | 'menu'
  | 'battle'
  | 'shop'
  | 'gameover'
  | 'ending';

export type MenuTab =
  | 'map'
  | 'manual'
  | 'inventory'
  | 'skills'
  | 'skillTree'
  | 'equipment'
  | 'party'
  | 'crafting'
  | 'enhancement'
  | 'status'
  | 'quests'
  | 'achievements'
  | 'bestiary'
  | 'companions'
  | 'save'
  | 'settings';

export interface PartyMemberView {
  id: string;
  name: string;
  title: string;
  level: number;
  exp: number;
  expToNext: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  stats: Stats;
  equipment: EquipmentSet;
  row: PartyRow;
  skillTree?: SkillTreeState;
  skills: SkillDef[];
  portrait: string;
  sprite: string;
  alive: boolean;
  /** 场景中持续的状态 */
  statuses: BattleStatusView[];
  /** 当前装备触发的套装加成 */
  setBonuses?: EquipmentSetBonusView[];
}

export interface InventoryEntryView {
  item: ItemDef;
  count: number;
  equippedCount: number;
}

export interface QuickSlotView {
  item: ItemDef;
  count: number;
}

export interface AffinityView {
  memberId: string;
  name: string;
  value: number;
  level: number;
  label: string;
  /** 下一级所需羁绊值；已满级时缺省 */
  nextThreshold?: number;
}

export interface QuestView {
  id: string;
  title: string;
  summary: string;
  kind: 'main' | 'side';
  status: 'active' | 'completed';
  stage: number;
  totalStages: number;
  objective: string;
  requirement?: {
    label: string;
    current: number;
    target: number;
  };
  rewards?: QuestRewardDef;
  /** 当前阶段地图目标 */
  marker?: QuestStageMarkerDef & { mapName?: string };
}

export interface WorldMapNodeView {
  mapId: string;
  name: string;
  region: string;
  x: number;
  y: number;
  icon?: string;
  hidden?: boolean;
  visited: boolean;
  current: boolean;
  completion: number;
  fastTravel?: {
    name: string;
    unlocked: boolean;
    requiresFlag?: string;
  };
}

export interface WorldMapRegionView {
  id: string;
  name: string;
  completion: number;
  visitedCount: number;
  totalCount: number;
}

export interface WorldMapView {
  regions: WorldMapRegionView[];
  nodes: WorldMapNodeView[];
  currentMapId: string;
  visitedCount: number;
  totalCount: number;
  completion: number;
  unlockedFastTravelCount: number;
  totalFastTravelCount: number;
}

export interface QuestTrackerView {
  id: string;
  title: string;
  kind: 'main' | 'side';
  objective: string;
  stage: number;
  totalStages: number;
  marker?: {
    mapId: string;
    mapName: string;
    x: number;
    y: number;
    label?: string;
  };
}

export interface AchievementView {
  id: string;
  title: string;
  description: string;
  hidden: boolean;
  unlocked: boolean;
  unlockedAt: number;
  met: boolean;
  points?: number;
  icon?: string;
  category?: string;
}

export interface BestiaryView {
  enemyId: string;
  name: string;
  sprite: string;
  seen: number;
  defeated: number;
  discovered: boolean;
}

export interface DialogueView {
  speaker: string;
  portrait: string | null;
  text: string;
  choices: string[];
  nodeId: string;
}

export type BattlePhase = 'command' | 'victory' | 'defeat' | 'fled';

export interface BattlePartyView {
  id: string;
  name: string;
  portrait: string;
  row: PartyRow;
  /** 伙伴/召唤物；不参与玩家指令选择 */
  guest?: boolean;
  /** 伙伴 UI 图标 */
  icon?: string;
  level: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  alive: boolean;
  defending: boolean;
  poison: boolean;
  statuses: BattleStatusView[];
  skills: SkillDef[];
  /** 技能冷却剩余回合 */
  cooldowns?: Record<string, number>;
}

export interface BattleEnemyView {
  instanceId: string;
  enemyId: string;
  name: string;
  sprite: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  weakness?: Element;
  statuses: BattleStatusView[];
  /** 当前战术阶段名 */
  phase?: string;
}

export type BattleLogTone = 'info' | 'damage' | 'heal' | 'system' | 'reward';

export interface BattleLogEntry {
  id: number;
  text: string;
  tone: BattleLogTone;
}

export interface BattleRewardView {
  exp: number;
  gold: number;
  items: { itemId: string; name: string; count: number; icon: string }[];
  levelUps: { name: string; level: number }[];
}

export interface BattleView {
  phase: BattlePhase;
  round: number;
  actorId: string | null;
  actorName: string | null;
  enemies: BattleEnemyView[];
  party: BattlePartyView[];
  log: BattleLogEntry[];
  background: 'plains' | 'forest' | 'cave';
  canFlee: boolean;
  boss: boolean;
  rewards: BattleRewardView | null;
  /** 天气等环境修正 */
  modifiers?: BattleModifiers;
}

export interface ShopItemView {
  item: ItemDef;
  price: number;
  owned: number;
  /** 剩余库存；缺省表示无限 */
  stock?: number;
}

export interface ShopCurrencyView {
  itemId: string;
  name: string;
  icon: string;
  owned: number;
}

export interface ShopView {
  id: string;
  name: string;
  buy: ShopItemView[];
  sell: ShopItemView[];
  gold: number;
  /** 特殊货币；缺省表示金币商店 */
  currency?: ShopCurrencyView | null;
}

export interface NotificationView {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'warning';
}

export interface EndingView {
  title: string;
  paragraphs: string[];
  stats: {
    playtime: number;
    leaderLevel: number;
    gold: number;
    questsCompleted: number;
  };
}

export type AudioGroup = 'master' | 'bgm' | 'sfx' | 'voice';

export interface InputBindingConflict {
  key: string;
  actions: string[];
}

export interface InputBindingView {
  actions: Record<string, string[]>;
  conflicts: InputBindingConflict[];
}

export interface SettingsView {
  textSpeed: TextSpeed;
  battleSpeed: BattleSpeed;
  muted: boolean;
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  voiceVolume: number;
  uiScale: UiScale;
  reducedMotion: boolean;
  highContrast: boolean;
  difficultyId: string;
  localeId: string;
}

export interface UiState {
  ready: boolean;
  mode: UiMode;
  /** 内容包品牌/主题配置（标题、窗口标题与主题色） */
  branding?: RpgBrandingConfig;
  party: PartyMemberView[];
  reserve: PartyMemberView[];
  gold: number;
  inventory: InventoryEntryView[];
  /** 场景探索快捷栏；自动取可在场景外使用的消耗品 */
  quickSlots?: QuickSlotView[];
  skillTrees?: Record<string, SkillTreeDef>;
  crafting: CraftingRecipeView[];
  enhancements?: EnhancementView[];
  quests: QuestView[];
  /** 当前追踪任务（首个进行中主线，否则首个进行中支线） */
  trackedQuest?: QuestTrackerView | null;
  /** 世界地图与区域探索度视图 */
  worldMap?: WorldMapView;
  affinities?: AffinityView[];
  achievements: AchievementView[];
  bestiary: BestiaryView[];
  /** 伙伴列表（含未解锁提示） */
  companions?: CompanionView[];
  activeCompanionId?: string;
  /** 可选难度列表 */
  difficulties?: DifficultyView[];
  /** 可选语言列表 */
  locales?: LocaleView[];
  locationName: string;
  mapId?: string;
  mapWidth?: number;
  mapHeight?: number;
  playerTile?: { x: number; y: number };
  clock: GameClockView;
  /** 当前天气视图；未启用天气时为 null/缺省 */
  weather?: WeatherView | null;
  playtime: number;
  dialogue: DialogueView | null;
  /** 当前播放的剧情演出；未播放时缺省/为 null */
  cutscene?: CutsceneView | null;
  /** 当前打开的小游戏；未打开时缺省/为 null */
  minigame?: MiniGameView | null;
  /** 当前打开的自定义界面（由 openCustomScreen 效果触发，UI 层按 id 渲染） */
  customScreen?: CustomScreenView | null;
  battle: BattleView | null;
  /** 自动战斗开关；由桥接层维护 */
  autoBattle?: boolean;
  /** 调试：遇敌是否被关闭 */
  debugEncountersDisabled?: boolean;
  shop: ShopView | null;
  saveSlots: SaveSummary[];
  settings: SettingsView;
  notification: NotificationView | null;
  ending: EndingView | null;
  hasSaves: boolean;
  menuTab: MenuTab;
  /** 由桥接层补充；会话引擎本身不依赖输入模块 */
  bindings?: InputBindingView;
}

/* ------------------------------------------------------------------ */
/* 战斗指令与事件                                                      */
/* ------------------------------------------------------------------ */

export type BattleAction =
  | { type: 'attack'; targetIndex: number }
  | { type: 'skill'; skillId: string; targetIndex?: number }
  | { type: 'item'; itemId: string; targetIndex?: number }
  | { type: 'defend' }
  | { type: 'flee' };

export type BattleEvent =
  | {
      type: 'attack';
      actorId: string;
      targetId: string;
      amount: number;
      crit: boolean;
      missed: boolean;
      element: Element;
    }
  | { type: 'heal'; actorId: string; targetId: string; amount: number; revived: boolean }
  | { type: 'status'; actorId: string; targetId: string; status: string }
  | { type: 'defeat'; targetId: string }
  | { type: 'escape'; success: boolean }
  | { type: 'levelup'; memberId: string; level: number }
  | { type: 'status-damage'; targetId: string; amount: number; status: string }
  | { type: 'message'; text: string };

/** Phaser 场景需要感知的流程事件 */
export type GameEvent =
  | { type: 'enter-world'; mapId: string; spawn?: string }
  | { type: 'battle-start'; encounterId: string; background: string; boss: boolean }
  | { type: 'battle-end'; outcome: 'victory' | 'fled' }
  | { type: 'title' };

export type GameEventListener = (event: GameEvent) => void;
export type BattleEventListener = (event: BattleEvent) => void;

/* ------------------------------------------------------------------ */
/* 世界交互                                                            */
/* ------------------------------------------------------------------ */

export type InteractionTarget =
  | { kind: 'npc'; objectId: string; name: string; dialogueId: string }
  | { kind: 'chest'; objectId: string; itemId: string; count: number }
  | { kind: 'sign'; objectId: string; text: string }
  | { kind: 'savepoint'; objectId: string }
  | { kind: 'spring'; objectId: string }
  | { kind: 'minigame'; objectId: string; minigameId: string; name?: string }
  | {
      kind: 'gather';
      objectId: string;
      name?: string;
      itemId: string;
      count: number;
      respawnMinutes?: number;
      requiresFlag?: string;
      requiresWeather?: string[];
    }
  | {
      kind: 'breakable';
      objectId: string;
      name?: string;
      itemId: string;
      count: number;
      respawnMinutes?: number;
      requiresFlag?: string;
      requiresWeather?: string[];
    }
  | { kind: 'waystone'; objectId: string; name?: string; requiresFlag?: string }
  | {
      kind: 'secret';
      objectId: string;
      name?: string;
      text?: string;
      flag?: string;
      itemId?: string;
      count?: number;
      requiresFlag?: string;
      requiresWeather?: string[];
    }
  | {
      kind: 'areaTrigger';
      objectId: string;
      once?: boolean;
      requiresFlag?: string;
      requiresWeather?: string[];
      flag?: string;
      cutsceneId?: string;
      encounterId?: string;
      text?: string;
    };

/** React UI 依赖的唯一控制器契约；由 @sylvie/game 的 RpgBridge 实现 */
export interface GameController {
  getState(): UiState;
  subscribe(listener: () => void): () => void;

  newGame(): void;
  /** 继承当前进度开始二周目 */
  newGamePlus(): void;
  continueGame(slot?: number): Promise<boolean>;
  loadGame(slot: number): Promise<boolean>;
  saveGame(slot: number): Promise<boolean>;
  deleteSave(slot: number): Promise<void>;
  refreshSaves(): Promise<void>;
  returnToTitle(): void;

  advanceDialogue(): void;
  chooseDialogue(choiceIndex: number): void;

  /** 推进当前剧情演出的下一步（视频结束 / 计时结束 / 文本确认） */
  advanceCutscene(): void;
  /** 跳过当前可跳过的剧情演出 */
  skipCutscene(): void;
  /** 执行剧情演出中的宿主场景命令；未实现时 UI 直接跳过命令步骤 */
  runCutsceneCommand?(
    command: string,
    args?: Record<string, unknown>,
  ): Promise<void> | void;

  /** 结束当前小游戏并结算结果（物品/金币/旗帜） */
  finishMiniGame(result: MiniGameResult): void;
  /** 关闭当前自定义界面并返回探索 */
  closeCustomScreen(): void;

  openMenu(tab?: MenuTab): void;
  closeMenu(): void;
  /** 快速旅行到已激活传送点的地图 */
  fastTravel(mapId: string): void;
  useFieldItem(itemId: string, memberId: string): void;
  /** 使用快捷道具，自动选择需要回复/复活的队友 */
  useQuickItem(itemId: string): void;
  equipItem(memberId: string, slot: EquipmentSlot, itemId: string | null): void;
  unlockSkillNode(memberId: string, nodeId: string): void;
  respecSkillTree(memberId: string): void;
  craftItem(recipeId: string): void;
  enhanceItem(enhancementId: string): void;
  swapPartyMember(activeId: string, reserveId: string): void;
  setPartyLeader(memberId: string): void;
  setPartyRow(memberId: string, row: PartyRow): void;
  setActiveCompanion(companionId: string): void;
  feedCompanion(companionId: string): void;
  useCompanionSkill(): void;
  setInputBinding(action: string, keys: string[]): void;
  resetInputBindings(): void;

  battleAction(action: BattleAction): void;
  battleFinish(): void;
  /** 切换自动战斗；开启后由桥接层按固定间隔自动选择指令 */
  toggleAutoBattle(): void;

  shopBuy(itemId: string, count?: number): void;
  shopSell(itemId: string, count?: number): void;
  closeShop(): void;

  setTextSpeed(speed: TextSpeed): void;
  setBattleSpeed(speed: BattleSpeed): void;
  setUiScale(scale: UiScale): void;
  setReducedMotion(enabled: boolean): void;
  setHighContrast(enabled: boolean): void;
  setDifficulty(difficultyId: string): void;
  setLocale(localeId: string): void;
  setMuted(muted: boolean): void;
  setAudioVolume(group: AudioGroup, value: number): void;

  /** 浏览器/桌面端首次用户交互时解锁 WebAudio */
  unlockAudio(): void;

  // ---------------- 调试面板 ----------------
  debugGiveItem(itemId: string, count?: number): void;
  debugSetGold(amount: number): void;
  debugSetLevel(memberId: string, level: number): void;
  debugSetFlag(flag: string, value?: boolean): void;
  debugHealParty(): void;
  debugToggleEncounters(): void;
  debugEnterMap(mapId: string, spawn: string): void;
  debugStartBattle(encounterId: string): void;
  debugStartDialogue(dialogueId: string): void;
  debugStartCutscene(cutsceneId: string): void;
  debugStartMiniGame(miniGameId: string): void;
  debugOpenShop(shopId: string): void;
  debugTriggerEnding(): void;
}
