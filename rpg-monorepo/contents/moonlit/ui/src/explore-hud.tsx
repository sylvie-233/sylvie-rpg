import { useEffect } from 'react';

import type { GameController, UiState } from '@sylvie/types';

import { Minimap, QuickBar } from '@sylvie/rpg-react-hud';

import { Bar, Button, formatPlaytime, Icon, Portrait, useTranslate } from './ui-kit';
import { minimapUrl } from './assets';

export function ExploreHud({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const t = useTranslate();
  const leader = state.party[0];
  const trackedQuest = state.trackedQuest ?? null;
  const questMarker =
    trackedQuest?.marker && trackedQuest.marker.mapId === state.mapId
      ? trackedQuest.marker
      : null;
  const activeCompanion = state.companions?.find((companion) => companion.active);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      const index = Number.parseInt(event.key, 10) - 1;
      if (!Number.isInteger(index) || index < 0) {
        return;
      }
      const slot = state.quickSlots?.[index];
      if (!slot) {
        return;
      }
      event.preventDefault();
      controller.useQuickItem(slot.item.id);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.quickSlots, controller]);

  return (
    <div className="rpg-hud">
      <div className="rpg-hud-top">
        <div className="rpg-hud-location">
          <Icon name="moon-crystal" size={22} />
          <div>
            <strong>{state.locationName || t('旅途中')}</strong>
            {leader ? (
              <span>
                {leader.name} · Lv.{leader.level}
              </span>
            ) : null}
          </div>
        </div>
        <div className="rpg-hud-resources">
          <span className="rpg-hud-gold">
            <Icon name="silver-coin" size={20} />
            {state.gold} G
          </span>
          {activeCompanion ? (
            <span
              className="rpg-hud-companion"
              title={activeCompanion.description}
            >
              <Icon name={activeCompanion.icon} size={18} />
              {activeCompanion.name}
            </span>
          ) : null}
          <span className="rpg-hud-time" title={t('游戏时间')}>
            {t('第 {day} 天 {hour}:{minute}', {
              day: state.clock.day,
              hour: String(state.clock.hour).padStart(2, '0'),
              minute: String(state.clock.minute).padStart(2, '0'),
            })}
          </span>
          {state.weather ? (
            <span
              className="rpg-hud-weather"
              title={state.weather.description ?? state.weather.name}
            >
              <Icon name={state.weather.icon} size={18} />
              {state.weather.name}
            </span>
          ) : null}
          <span className="rpg-hud-playtime" title={t('游玩时间')}>
            {formatPlaytime(state.playtime)}
          </span>
          <Button
            variant="ghost"
            className="rpg-hud-menu"
            onClick={() => controller.openMenu('inventory')}
          >
            {t('菜单')} <kbd>Esc</kbd>
          </Button>
        </div>
      </div>

      {state.mapId && state.mapWidth && state.mapHeight && state.playerTile ? (
        <div className="rpg-hud-minimap">
          <Minimap
            src={minimapUrl(state.mapId)}
            mapWidth={state.mapWidth}
            mapHeight={state.mapHeight}
            player={state.playerTile}
            width={180}
            markers={
              questMarker
                ? [
                    {
                      id: 'tracked-quest',
                      x: questMarker.x,
                      y: questMarker.y,
                      label: questMarker.label ?? trackedQuest?.title ?? '任务目标',
                      kind: 'quest',
                    },
                  ]
                : []
            }
            alt={t('{location} 小地图', { location: state.locationName })}
          />
        </div>
      ) : null}

      {leader ? (
        <div className="rpg-hud-party">
          {state.party.map((member) => (
            <div className="rpg-hud-party-entry" key={member.id}>
              <div className="rpg-hud-party-row">
                <Portrait name={member.portrait} size={24} />
                <span className="rpg-hud-party-name">{member.name}</span>
                <Bar value={member.hp} max={member.maxHp} tone="hp" compact />
                <Bar value={member.mp} max={member.maxMp} tone="mp" compact />
              </div>
              {member.statuses.length > 0 ? (
                <div className="rpg-hud-statuses">
                  {member.statuses.map((status) => (
                    <span
                      key={status.id}
                      className="rpg-hud-status"
                      title={t('{name}（剩余 {count}）', {
                        name: status.name,
                        count: status.remaining,
                      })}
                    >
                      <Icon name={status.icon} size={13} />
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {state.quickSlots && state.quickSlots.length > 0 ? (
        <QuickBar
          className="rpg-hud-quickbar"
          slots={state.quickSlots}
          onUse={(itemId) => controller.useQuickItem(itemId)}
        />
      ) : null}

      {trackedQuest ? (
        <div className="rpg-quest-tracker">
          <div className="rpg-quest-tracker-head">
            <Icon name="quest" size={20} />
            <span>
              {t(trackedQuest.kind === 'main' ? '主线 · {title}' : '支线 · {title}', {
                title: trackedQuest.title,
              })}
            </span>
          </div>
          <p>{trackedQuest.objective}</p>
          {trackedQuest.marker ? (
            <p className="rpg-quest-tracker-marker">
              {t('目标地点：{map}', { map: trackedQuest.marker.mapName })}
              {trackedQuest.marker.label ? ` · ${trackedQuest.marker.label}` : ''}
              {questMarker ? ` (${questMarker.x}, ${questMarker.y})` : ''}
            </p>
          ) : null}
          {state.quests.find((quest) => quest.id === trackedQuest.id)?.requirement ? (
            <div className="rpg-quest-progress">
              {(() => {
                const requirement = state.quests.find(
                  (quest) => quest.id === trackedQuest.id,
                )?.requirement;
                if (!requirement) return null;
                return (
                  <>
                    <span>
                      {requirement.label} {requirement.current}/
                      {requirement.target}
                    </span>
                    <Bar
                      value={requirement.current}
                      max={requirement.target}
                      tone="quest"
                      compact
                    />
                  </>
                );
              })()}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="rpg-hud-hint">
        <span>
          <kbd>WASD</kbd> / <kbd>{t('方向键')}</kbd> {t('移动')}
        </span>
        <span>
          <kbd>{t('空格')}</kbd> {t('交互')}
        </span>
      </div>
    </div>
  );
}
