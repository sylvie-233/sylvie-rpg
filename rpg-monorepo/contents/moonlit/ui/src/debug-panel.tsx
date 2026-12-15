import { useState } from 'react';

import type { GameController, UiState } from '@sylvie/types';

import { Button, Icon } from './ui-kit';

/** 开发调试面板：F2 开关，直接改存档状态、跳图、开战与关闭遇敌 */
export function DebugPanel({
  state,
  controller,
  onClose,
}: {
  state: UiState;
  controller: GameController;
  onClose: () => void;
}) {
  const [itemId, setItemId] = useState('potion');
  const [itemCount, setItemCount] = useState(1);
  const [gold, setGold] = useState(state.gold);
  const [memberId, setMemberId] = useState(state.party[0]?.id ?? 'hero');
  const [level, setLevel] = useState(state.party[0]?.level ?? 1);
  const [flag, setFlag] = useState('');
  const [flagValue, setFlagValue] = useState(true);
  const [mapId, setMapId] = useState(state.mapId ?? 'village');
  const [spawn, setSpawn] = useState('start');
  const [encounterId, setEncounterId] = useState('plains_slimes');
  const [miniGameId, setMiniGameId] = useState('lake_fishing');

  return (
    <aside className="rpg-debug-panel" aria-label="调试面板">
      <header>
        <span>
          <Icon name="buff" size={18} /> 调试面板
        </span>
        <Button variant="ghost" onClick={onClose}>
          F2 关闭
        </Button>
      </header>

      <section>
        <h4>快捷</h4>
        <div className="rpg-debug-row">
          <Button variant="ghost" onClick={() => controller.debugHealParty()}>
            全队回满
          </Button>
          <Button
            variant={state.debugEncountersDisabled ? 'primary' : 'ghost'}
            onClick={() => controller.debugToggleEncounters()}
          >
            {state.debugEncountersDisabled ? '遇敌：关闭' : '遇敌：开启'}
          </Button>
        </div>
        <div className="rpg-debug-row">
          <label>
            金币
            <input
              type="number"
              min={0}
              value={gold}
              onChange={(event) => setGold(Number(event.target.value) || 0)}
            />
          </label>
          <Button variant="ghost" onClick={() => controller.debugSetGold(gold)}>
            设置
          </Button>
        </div>
      </section>

      <section>
        <h4>物品</h4>
        <div className="rpg-debug-row">
          <label>
            物品 ID
            <input
              value={itemId}
              onChange={(event) => setItemId(event.target.value)}
              placeholder="potion"
            />
          </label>
          <label className="rpg-debug-narrow">
            数量
            <input
              type="number"
              min={1}
              value={itemCount}
              onChange={(event) => setItemCount(Number(event.target.value) || 1)}
            />
          </label>
          <Button variant="ghost" onClick={() => controller.debugGiveItem(itemId, itemCount)}>
            给予
          </Button>
        </div>
      </section>

      <section>
        <h4>队伍</h4>
        <div className="rpg-debug-row">
          <label>
            成员
            <select
              value={memberId}
              onChange={(event) => {
                const next = event.target.value;
                setMemberId(next);
                const member = state.party.find((entry) => entry.id === next);
                if (member) {
                  setLevel(member.level);
                }
              }}
            >
              {[...state.party, ...state.reserve].map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </select>
          </label>
          <label className="rpg-debug-narrow">
            等级
            <input
              type="number"
              min={1}
              value={level}
              onChange={(event) => setLevel(Number(event.target.value) || 1)}
            />
          </label>
          <Button variant="ghost" onClick={() => controller.debugSetLevel(memberId, level)}>
            设置
          </Button>
        </div>
      </section>

      <section>
        <h4>旗帜</h4>
        <div className="rpg-debug-row">
          <label>
            名称
            <input
              value={flag}
              onChange={(event) => setFlag(event.target.value)}
              placeholder="flag_name"
            />
          </label>
          <label className="rpg-debug-check">
            <input
              type="checkbox"
              checked={flagValue}
              onChange={(event) => setFlagValue(event.target.checked)}
            />
            值
          </label>
          <Button variant="ghost" onClick={() => controller.debugSetFlag(flag, flagValue)}>
            设置
          </Button>
        </div>
      </section>

      <section>
        <h4>传送与战斗</h4>
        <div className="rpg-debug-row">
          <label>
            地图
            <input
              value={mapId}
              onChange={(event) => setMapId(event.target.value)}
            />
          </label>
          <label>
            出生点
            <input
              value={spawn}
              onChange={(event) => setSpawn(event.target.value)}
            />
          </label>
          <Button variant="ghost" onClick={() => controller.debugEnterMap(mapId, spawn)}>
            传送
          </Button>
        </div>
        <div className="rpg-debug-row">
          <label>
            遭遇 ID
            <input
              value={encounterId}
              onChange={(event) => setEncounterId(event.target.value)}
            />
          </label>
          <Button variant="ghost" onClick={() => controller.debugStartBattle(encounterId)}>
            开战
          </Button>
        </div>
        <div className="rpg-debug-row">
          <label>
            小游戏 ID
            <input
              value={miniGameId}
              onChange={(event) => setMiniGameId(event.target.value)}
            />
          </label>
          <Button variant="ghost" onClick={() => controller.debugStartMiniGame(miniGameId)}>
            开始小游戏
          </Button>
        </div>
      </section>
    </aside>
  );
}
