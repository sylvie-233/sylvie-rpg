'use client';

import type { GameEffect } from '@sylvie/types';

import { cutsceneHref, itemHref, miniGameHref, questHref } from '@/lib/editor-links';

import type { DialogueReferences } from '@/lib/dialogue-model';

interface EffectsEditorProps {
  effects: GameEffect[] | undefined;
  references: DialogueReferences;
  onChange: (effects: GameEffect[]) => void;
}

const EFFECT_LABELS = {
  giveItem: '获得物品',
  takeItem: '失去物品',
  giveGold: '获得金币',
  takeGold: '失去金币',
  healParty: '回复队伍',
  joinParty: '角色入队',
  startQuest: '开始任务',
  advanceQuest: '推进任务',
  completeQuest: '完成任务',
  setFlag: '设置旗帜',
  startBattle: '开始战斗',
  openShop: '打开商店',
  rest: '旅店休息',
  warp: '传送',
  ending: '进入结局',
  affinity: '羁绊变化',
  puzzleSwitch: '机关开关',
  playCutscene: '播放剧情演出',
  startMiniGame: '开启小游戏',
  openCustomScreen: '打开自定义界面',
  notify: '提示文本',
} as const;

type EffectType = keyof typeof EFFECT_LABELS;

function defaultEffect(type: EffectType): GameEffect {
  switch (type) {
    case 'giveItem':
      return { type, itemId: '', count: 1 };
    case 'takeItem':
      return { type, itemId: '', count: 1 };
    case 'giveGold':
      return { type, amount: 10 };
    case 'takeGold':
      return { type, amount: 10 };
    case 'healParty':
      return { type };
    case 'joinParty':
      return { type, memberId: '' };
    case 'startQuest':
    case 'advanceQuest':
    case 'completeQuest':
      return { type, questId: '' };
    case 'setFlag':
      return { type, flag: '', value: true };
    case 'startBattle':
      return { type, encounterId: '' };
    case 'openShop':
      return { type, shopId: '' };
    case 'rest':
      return { type, cost: 20 };
    case 'warp':
      return { type, mapId: '', spawn: '' };
    case 'ending':
      return { type };
    case 'affinity':
      return { type, memberId: '', amount: 10 };
    case 'puzzleSwitch':
      return { type, puzzleId: '', switchId: '' };
    case 'playCutscene':
      return { type, cutsceneId: '' };
    case 'startMiniGame':
      return { type, miniGameId: '' };
    case 'openCustomScreen':
      return { type, screenId: '' };
    case 'notify':
      return { type, text: '' };
  }
}

function textField(
  label: string,
  value: string,
  list: string | undefined,
  onChange: (value: string) => void,
  placeholder?: string,
  href?: string,
) {
  return (
    <label className="effect-field">
      <span>{label}</span>
      <input
        className="editor-input"
        list={list}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {href ? (
        <a className="ref-link" href={href} target="_blank" rel="noreferrer">
          查看 ↗
        </a>
      ) : null}
    </label>
  );
}

function numberField(
  label: string,
  value: number,
  onChange: (value: number) => void,
  min = 0,
) {
  return (
    <label className="effect-field small">
      <span>{label}</span>
      <input
        className="editor-input number"
        type="number"
        min={min}
        value={value}
        onChange={(event) => onChange(Number(event.target.value) || 0)}
      />
    </label>
  );
}

export function EffectsEditor({ effects, references, onChange }: EffectsEditorProps) {
  const list = effects ?? [];
  const update = (index: number, patch: Record<string, unknown>): void => {
    const next = list.map((effect, itemIndex) =>
      itemIndex === index ? ({ ...effect, ...patch } as GameEffect) : effect,
    );
    onChange(next);
  };
  const remove = (index: number): void => {
    onChange(list.filter((_, itemIndex) => itemIndex !== index));
  };

  return (
    <div className="effects-editor">
      {list.map((effect, index) => (
        <div className="effect-row" key={`${index}-${effect.type}`}>
          <div className="effect-row-head">
            <select
              className="editor-input"
              value={effect.type}
              onChange={(event) => {
                const next = list.map((item, itemIndex) =>
                  itemIndex === index
                    ? defaultEffect(event.target.value as EffectType)
                    : item,
                );
                onChange(next);
              }}
            >
              {(Object.keys(EFFECT_LABELS) as EffectType[]).map((type) => (
                <option key={type} value={type}>
                  {EFFECT_LABELS[type]}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="row-remove"
              title="移除效果"
              onClick={() => remove(index)}
            >
              ×
            </button>
          </div>
          <div className="effect-fields">
            {effect.type === 'giveItem' || effect.type === 'takeItem' ? (
              <>
                {textField(
                  '物品',
                  effect.itemId,
                  'ref-items',
                  (value) => update(index, { itemId: value }),
                  'itemId',
                  effect.itemId ? itemHref(effect.itemId) : undefined,
                )}
                {numberField('数量', effect.count, (value) => update(index, { count: value }), 1)}
              </>
            ) : null}
            {effect.type === 'giveGold' || effect.type === 'takeGold' ? (
              numberField('金额', effect.amount, (value) => update(index, { amount: value }), 0)
            ) : null}
            {effect.type === 'joinParty'
              ? textField(
                  '角色',
                  effect.memberId,
                  'ref-members',
                  (value) => update(index, { memberId: value }),
                  'memberId',
                )
              : null}
            {effect.type === 'startQuest' ||
            effect.type === 'advanceQuest' ||
            effect.type === 'completeQuest'
              ? textField(
                  '任务',
                  effect.questId,
                  'ref-quests',
                  (value) => update(index, { questId: value }),
                  'questId',
                  effect.questId ? questHref(effect.questId) : undefined,
                )
              : null}
            {effect.type === 'setFlag' ? (
              <>
                {textField(
                  '旗帜',
                  effect.flag,
                  'ref-flags',
                  (value) => update(index, { flag: value }),
                  'flag_name',
                )}
                <label className="effect-check">
                  <input
                    type="checkbox"
                    checked={effect.value ?? true}
                    onChange={(event) => update(index, { value: event.target.checked })}
                  />
                  <span>值</span>
                </label>
              </>
            ) : null}
            {effect.type === 'startBattle'
              ? textField(
                  '遭遇',
                  effect.encounterId,
                  'ref-encounters',
                  (value) => update(index, { encounterId: value }),
                  'encounterId',
                )
              : null}
            {effect.type === 'openShop'
              ? textField(
                  '商店',
                  effect.shopId,
                  'ref-shops',
                  (value) => update(index, { shopId: value }),
                  'shopId',
                )
              : null}
            {effect.type === 'rest'
              ? numberField('费用', effect.cost, (value) => update(index, { cost: value }), 0)
              : null}
            {effect.type === 'warp' ? (
              <>
                {textField(
                  '地图',
                  effect.mapId,
                  'ref-maps',
                  (value) => update(index, { mapId: value }),
                  'mapId',
                )}
                {textField(
                  '出生点',
                  effect.spawn,
                  undefined,
                  (value) => update(index, { spawn: value }),
                  'spawn',
                )}
              </>
            ) : null}
            {effect.type === 'affinity' ? (
              <>
                {textField(
                  '角色',
                  effect.memberId,
                  'ref-members',
                  (value) => update(index, { memberId: value }),
                  'memberId',
                )}
                {numberField(
                  '变化',
                  effect.amount,
                  (value) => update(index, { amount: value }),
                  -999,
                )}
              </>
            ) : null}
            {effect.type === 'puzzleSwitch' ? (
              <>
                {textField(
                  '谜题',
                  effect.puzzleId,
                  'ref-puzzles',
                  (value) => update(index, { puzzleId: value }),
                  'puzzleId',
                )}
                {textField(
                  '开关',
                  effect.switchId,
                  undefined,
                  (value) => update(index, { switchId: value }),
                  'switchId',
                )}
              </>
            ) : null}
            {effect.type === 'playCutscene'
              ? textField(
                  '剧情演出',
                  effect.cutsceneId,
                  'ref-cutscenes',
                  (value) => update(index, { cutsceneId: value }),
                  'cutsceneId',
                  effect.cutsceneId ? cutsceneHref(effect.cutsceneId) : undefined,
                )
              : null}
            {effect.type === 'startMiniGame'
              ? textField(
                  '小游戏',
                  effect.miniGameId,
                  'ref-minigames',
                  (value) => update(index, { miniGameId: value }),
                  'miniGameId',
                  effect.miniGameId ? miniGameHref(effect.miniGameId) : undefined,
                )
              : null}
            {effect.type === 'openCustomScreen'
              ? textField(
                  '界面 ID',
                  effect.screenId,
                  undefined,
                  (value) => update(index, { screenId: value }),
                  'my_custom_screen',
                )
              : null}
            {effect.type === 'notify' ? (
              <label className="effect-field full">
                <span>文本</span>
                <textarea
                  className="editor-input"
                  rows={2}
                  value={effect.text}
                  onChange={(event) => update(index, { text: event.target.value })}
                />
              </label>
            ) : null}
            {effect.type === 'healParty' || effect.type === 'ending' ? (
              <span className="effect-no-fields">无需额外参数</span>
            ) : null}
          </div>
        </div>
      ))}
      <select
        className="editor-input effect-add"
        value=""
        onChange={(event) => {
          if (event.target.value) {
            onChange([...list, defaultEffect(event.target.value as EffectType)]);
          }
        }}
      >
        <option value="">+ 添加效果</option>
        {(Object.keys(EFFECT_LABELS) as EffectType[]).map((type) => (
          <option key={type} value={type}>
            {EFFECT_LABELS[type]}
          </option>
        ))}
      </select>
      <div className="reference-hint">
        物品 {references.items.length} · 任务 {references.quests.length} · 商店{' '}
        {references.shops.length} · 角色 {references.members.length} · 谜题{' '}
        {references.puzzles.length}
      </div>
    </div>
  );
}
