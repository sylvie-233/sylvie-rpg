import type {
  AchievementView,
  BattleView,
  BestiaryView,
  CraftingRecipeView,
  CustomScreenView,
  CutsceneView,
  DialogueView,
  EnhancementView,
  EndingView,
  GameState,
  MenuTab,
  MiniGameView,
  NotificationView,
  PartyMemberState,
  PartyMemberView,
  QuestView,
  RpgContentPack,
  SaveSummary,
  Settings,
  ShopView,
  Stats,
  UiMode,
  UiState,
} from '@sylvie/types';
import {
  bestiaryProgress,
  buildAchievementViews as buildAchievementViewsFrom,
  buildAffinityViews,
  expToNext,
} from '@sylvie/rpg-progression';
import {
  activeCompanionDef,
  buildCompanionViews,
  companionAffection,
  companionStatBonuses,
} from '@sylvie/rpg-companion';
import { clockView, createGameTime, weatherView } from '@sylvie/rpg-world';
import { createTranslator, translateDeep } from '@sylvie/rpg-i18n';
import type { NormalizedTimeOfDayConfig } from '@sylvie/rpg-world';
import { statusViews } from '@sylvie/rpg-status';
import {
  buildQuickSlots,
  checkCrafting,
  checkEnhancement,
  recipeUnlockHint,
  resolveShopStock,
  shopBuyPrice,
  shopEntries,
  shopSellPrice,
  equipmentSetBonusViews,
  shopStockKey,
  shopStockOf,
} from '@sylvie/rpg-items';
import type { DialogueRunner } from '@sylvie/rpg-narrative';

import { countItem, freeCount, inventoryEntries } from './adapters/inventory';
import { buildWorldMapView, pickTrackedQuest } from './world-map';
import { getLearnedSkills, memberStats } from './adapters/stats';

export interface SnapshotInput {
  content: RpgContentPack;
  state: GameState | null;
  mode: UiMode;
  timeConfig: NormalizedTimeOfDayConfig;
  settings: Settings;
  notification: NotificationView | null;
  ending: EndingView | null;
  menuTab: MenuTab;
  ready: boolean;
  saveSlots: SaveSummary[];
  hasSaves: boolean;
  shopId: string | null;
  dialogue: DialogueRunner;
  cutscene?: CutsceneView | null;
  miniGame?: MiniGameView | null;
  customScreen?: CustomScreenView | null;
  battleView: BattleView | null;
}

/** 从会话状态构建不可变 UI 快照；不修改会话状态 */
export function buildUiSnapshot(input: SnapshotInput): UiState {
  const { content, state } = input;
  const companionContext = {
    hasFlag: (flag: string) => Boolean(state?.flags[flag]),
    isQuestCompleted: (questId: string) =>
      state?.quests[questId]?.status === 'completed',
    countItem: (itemId: string) => (state ? countItem(state, itemId) : 0),
  };
  const activeCompanion = state
    ? activeCompanionDef(content.companions, state.companions, companionContext)
    : undefined;
  const difficultyId =
    input.settings.difficultyId ||
    content.rules.defaultDifficultyId ||
    (content.rules.difficulties?.normal
      ? 'normal'
      : (Object.keys(content.rules.difficulties ?? {})[0] ?? ''));
  const companionAura = companionStatBonuses(
    activeCompanion,
    activeCompanion
      ? companionAffection(state?.companions, activeCompanion.id)
      : 0,
  );
  const locales = content.locales ?? [];
  const defaultLocaleId =
    content.rules.defaultLocaleId ?? locales[0]?.id ?? 'zh-CN';
  const localeId = input.settings.localeId || defaultLocaleId;
  const branding = content.rules.branding;
  const questViews = state ? buildQuestViews(content, state) : [];
  const snapshot: UiState = {
    ready: input.ready,
    mode: input.mode,
    branding: {
      ...branding,
      title: branding?.title ?? content.name,
    },
    party: state ? buildPartyViews(content, state, state.party, companionAura) : [],
    reserve: state ? buildPartyViews(content, state, state.reserve, companionAura) : [],
    gold: state?.gold ?? 0,
    inventory: state ? inventoryEntries(state, content) : [],
    quickSlots: state
      ? buildQuickSlots(inventoryEntries(state, content), 4).map((entry) => ({
          item: entry.item,
          count: entry.count,
        }))
      : [],
    skillTrees: content.skillTrees,
    crafting: state ? buildCraftingViews(content, state) : [],
    enhancements: state ? buildEnhancementViews(content, state) : [],
    quests: questViews,
    trackedQuest: pickTrackedQuest(questViews),
    worldMap: state ? buildWorldMapView(content, state) : undefined,
    affinities: state
      ? buildAffinityViews(
          [...state.party, ...state.reserve],
          state.affinity,
          (memberId) => content.characters[memberId]?.name ?? memberId,
        )
      : [],
    achievements: state ? buildAchievementViews(content, state) : [],
    bestiary: state ? buildBestiaryViews(content, state) : [],
    companions: state
      ? buildCompanionViews(
          content.companions,
          state.companions,
          companionContext,
          state.time.day,
        )
      : [],
    activeCompanionId: activeCompanion?.id,
    difficulties: Object.values(content.rules.difficulties ?? {}).map((difficulty) => ({
      id: difficulty.id,
      name: difficulty.name,
      ...(difficulty.description ? { description: difficulty.description } : {}),
    })),
    locales: locales.map((locale) => ({
      id: locale.id,
      name: locale.name,
      ...(locale.fontFamily ? { fontFamily: locale.fontFamily } : {}),
    })),
    locationName: state ? (content.maps[state.currentMap]?.name ?? state.currentMap) : '',
    mapId: state?.currentMap,
    mapWidth: state ? content.maps[state.currentMap]?.width : undefined,
    mapHeight: state ? content.maps[state.currentMap]?.height : undefined,
    playerTile: state ? { x: state.playerX, y: state.playerY } : undefined,
    clock: clockView(state?.time ?? createGameTime(input.timeConfig), input.timeConfig),
    weather: state ? weatherView(state.weather, content.rules.weather) : null,
    playtime: state?.playtime ?? 0,
    dialogue: buildDialogueView(input.dialogue, input.mode),
    cutscene: input.cutscene ?? null,
    minigame: input.miniGame ?? null,
    customScreen: input.customScreen ?? null,
    battle: input.battleView,
    shop: state ? buildShopView(content, state, input.mode, input.shopId) : null,
    saveSlots: input.saveSlots,
    settings: { ...input.settings, difficultyId, localeId },
    notification: input.notification,
    ending: input.ending,
    hasSaves: input.hasSaves,
    menuTab: input.menuTab,
  };

  if (localeId === defaultLocaleId || !locales.some((locale) => locale.id === localeId)) {
    return snapshot;
  }
  const translator = createTranslator({
    locale: localeId,
    fallbackLocale: defaultLocaleId,
    messages: Object.fromEntries(
      locales.map((locale) => [locale.id, locale.messages ?? {}]),
    ),
  });
  return translateDeep(snapshot, translator);
}

function buildAchievementViews(
  content: RpgContentPack,
  state: GameState,
): AchievementView[] {
  const context = {
    flags: state.flags,
    kills: state.kills,
    countItem: (itemId: string) => countItem(state, itemId),
    quests: state.quests,
    custom: state.custom ?? {},
  };
  return buildAchievementViewsFrom(content.achievements, state.achievements, context).map(
    (view) => ({
      id: view.def.id,
      title: view.def.title,
      description: view.def.description,
      hidden: Boolean(view.def.hidden),
      unlocked: view.unlocked,
      unlockedAt: view.unlockedAt,
      met: view.met,
      ...(view.def.points !== undefined ? { points: view.def.points } : {}),
      ...(view.def.icon ? { icon: view.def.icon } : {}),
      ...(view.def.category ? { category: view.def.category } : {}),
    }),
  );
}

function buildBestiaryViews(content: RpgContentPack, state: GameState): BestiaryView[] {
  return Object.entries(content.enemies).map(([enemyId, def]) => {
    const progress = bestiaryProgress(state.bestiary, enemyId);
    return {
      enemyId,
      name: def.name,
      sprite: def.sprite,
      seen: progress.seen,
      defeated: progress.defeated,
      discovered: progress.discovered,
    };
  });
}

function buildPartyViews(
  content: RpgContentPack,
  state: GameState,
  members: PartyMemberState[],
  aura: Partial<Stats>[] = [],
): PartyMemberView[] {
  void state;
  return members.map((member) => {
    const character = content.characters[member.id];
    const stats = memberStats(content, member, aura);
    return {
      id: member.id,
      name: character?.name ?? member.id,
      title: character?.title ?? '',
      level: member.level,
      exp: member.exp,
      expToNext: expToNext(member.level, content.rules.expCurve),
      hp: Math.max(0, Math.min(member.hp, stats.maxHp)),
      maxHp: stats.maxHp,
      mp: Math.max(0, Math.min(member.mp, stats.maxMp)),
      maxMp: stats.maxMp,
      stats,
      equipment: { ...member.equipment },
      row: member.row === 'back' ? 'back' : 'front',
      skillTree: member.skillTree
        ? {
            points: member.skillTree.points,
            ranks: { ...member.skillTree.ranks },
          }
        : undefined,
      skills: getLearnedSkills(content, member),
      portrait: character?.portrait ?? 'hero',
      sprite: character?.sprite ?? 'hero',
      alive: member.hp > 0,
      statuses: statusViews(member.statuses ?? [], content.statusEffects ?? {}),
      setBonuses: equipmentSetBonusViews(member.equipment, content.itemSets),
    };
  });
}

function buildQuestViews(content: RpgContentPack, state: GameState): QuestView[] {
  const views: QuestView[] = [];
  for (const [questId, progress] of Object.entries(state.quests)) {
    const def = content.quests[questId];
    if (!def) {
      continue;
    }
    const stageIndex = Math.min(Math.max(0, progress.stage), def.stages.length - 1);
    const stage = def.stages[stageIndex];
    let requirement: QuestView['requirement'];
    if (stage?.requirement) {
      const req = stage.requirement;
      let current = 0;
      if (req.type === 'flag') {
        current = state.flags[req.flag] ? 1 : 0;
      } else if (req.type === 'item') {
        current = countItem(state, req.itemId);
      } else {
        current = state.kills[req.enemyId] ?? 0;
      }
      requirement = {
        label: req.label,
        current,
        target: req.type === 'flag' ? 1 : req.count,
      };
    }
    views.push({
      id: def.id,
      title: def.title,
      summary: def.summary,
      kind: def.kind,
      status: progress.status,
      stage: progress.stage,
      totalStages: def.stages.length,
      objective: progress.status === 'completed' ? '已完成' : (stage?.objective ?? ''),
      requirement,
      rewards: def.rewards,
      ...(progress.status !== 'completed' && stage?.marker
        ? {
            marker: {
              ...stage.marker,
              mapName: content.maps[stage.marker.mapId]?.name ?? stage.marker.mapId,
            },
          }
        : {}),
    });
  }
  return views.sort((a, b) => {
    if (a.kind !== b.kind) {
      return a.kind === 'main' ? -1 : 1;
    }
    if (a.status !== b.status) {
      return a.status === 'active' ? -1 : 1;
    }
    return a.title.localeCompare(b.title, 'zh-CN');
  });
}

function buildDialogueView(
  dialogue: DialogueRunner,
  mode: UiMode,
): DialogueView | null {
  const current = dialogue.current;
  if (mode !== 'dialogue' || !current) {
    return null;
  }
  const { def, node, nodeId } = current;
  const choices = dialogue.choices();
  return {
    speaker: node.speaker ?? def.speaker ?? '',
    portrait: node.portrait !== undefined ? node.portrait : (def.portrait ?? null),
    text: node.text,
    choices: choices.map((choice) => choice.label),
    nodeId,
  };
}

function buildCraftingViews(
  content: RpgContentPack,
  state: GameState,
): CraftingRecipeView[] {
  if (!content.recipes) {
    return [];
  }
  return Object.values(content.recipes)
    .flatMap((recipe) => {
      const output = content.items[recipe.output.itemId];
      if (!output) {
        return [];
      }
      const materials = recipe.materials.flatMap((material) => {
        const item = content.items[material.itemId];
        if (!item) {
          return [];
        }
        const required = Math.max(1, Math.round(material.count));
        const owned = countItem(state, material.itemId);
        return [{ item, required, owned, enough: owned >= required }];
      });
      const unlockHint = recipeUnlockHint(recipe, {
        hasFlag: (flag) => Boolean(state.flags[flag]),
        leaderLevel: state.party[0]?.level ?? 1,
      });
      const locked = unlockHint !== null;
      const check = checkCrafting(recipe, {
        countItem: (itemId) => countItem(state, itemId),
        addItem: () => true,
        removeItem: () => true,
        getGold: () => state.gold,
        spendGold: () => true,
        addGold: () => undefined,
      });
      return [
        {
          id: recipe.id,
          name: recipe.name,
          description: recipe.description,
          output,
          outputCount: Math.max(1, Math.round(recipe.output.count)),
          gold: Math.max(0, recipe.gold ?? 0),
          materials,
          canCraft: check.ok && !locked,
          maxCrafts: locked ? 0 : check.maxCrafts,
          locked,
          unlockHint: unlockHint ?? undefined,
        },
      ];
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
}

function buildEnhancementViews(
  content: RpgContentPack,
  state: GameState,
): EnhancementView[] {
  if (!content.enhancements) {
    return [];
  }
  const context = {
    countItem: (itemId: string) => countItem(state, itemId),
    freeCount: (itemId: string) => freeCount(state, itemId),
    addItem: () => true,
    removeItem: () => true,
    getGold: () => state.gold,
    spendGold: () => true,
    addGold: () => undefined,
  };
  return Object.values(content.enhancements)
    .flatMap((def) => {
      const source = content.items[def.sourceItemId];
      const result = content.items[def.resultItemId];
      if (!source || !result) {
        return [];
      }
      const check = checkEnhancement(def, context);
      const materials = def.materials.flatMap((material) => {
        const item = content.items[material.itemId];
        if (!item) {
          return [];
        }
        const required = Math.max(1, Math.round(material.count));
        const owned = countItem(state, material.itemId);
        return [{ item, required, owned, enough: owned >= required }];
      });
      return [
        {
          id: def.id,
          name: def.name,
          description: def.description,
          source,
          result,
          sourceOwned: check.sourceOwned,
          gold: Math.max(0, def.gold ?? 0),
          materials,
          canEnhance: check.ok,
          maxTimes: check.maxTimes,
        },
      ];
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
}

export function buildEndingView(
  content: RpgContentPack,
  state: GameState | null,
): EndingView {
  const leader = state?.party[0];
  const leaderLevel = leader?.level ?? 1;
  const questsCompleted = state
    ? Object.values(state.quests).filter((quest) => quest.status === 'completed').length
    : 0;
  const ending = content.rules.ending;
  const variant = ending?.variants?.find(
    (entry) =>
      (state?.affinity?.[entry.affinityMemberId] ?? 0) >= entry.minAffinity,
  );
  return {
    title: variant?.title ?? ending?.title ?? `${content.name} · 完`,
    paragraphs: variant?.paragraphs ?? ending?.paragraphs ?? [],
    stats: {
      playtime: state?.playtime ?? 0,
      leaderLevel,
      gold: state?.gold ?? 0,
      questsCompleted,
    },
  };
}

function buildShopView(
  content: RpgContentPack,
  state: GameState,
  mode: UiMode,
  shopId: string | null,
): ShopView | null {
  if (mode !== 'shop' || !shopId) {
    return null;
  }
  const shop = content.shops[shopId];
  if (!shop) {
    return null;
  }
  const stock = resolveShopStock(
    shop,
    state.shopStocks?.[shopStockKey(shop)],
    state.time.day,
  );
  const buy = shopEntries(shop).flatMap((entry) => {
    const item = content.items[entry.itemId];
    if (!item) {
      return [];
    }
    return [
      {
        item,
        price: shopBuyPrice(shop, item, entry),
        owned: countItem(state, item.id),
        stock: shopStockOf(shop, stock, item.id) ?? undefined,
      },
    ];
  });
  const sell = inventoryEntries(state, content)
    .filter((entry) => entry.item.sellable !== false && entry.item.price > 0)
    .map((entry) => ({
      item: entry.item,
      price: shopSellPrice(shop, entry.item),
      owned: freeCount(state, entry.item.id),
    }));
  const currencyItem = shop.currencyItemId
    ? content.items[shop.currencyItemId]
    : undefined;
  return {
    id: shop.id,
    name: shop.name,
    buy,
    sell,
    gold: state.gold,
    currency: currencyItem
      ? {
          itemId: currencyItem.id,
          name: currencyItem.name,
          icon: currencyItem.icon,
          owned: countItem(state, currencyItem.id),
        }
      : null,
  };
}
