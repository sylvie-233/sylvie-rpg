import { useMemo, useState } from 'react';

import { useTranslate } from '@sylvie/rpg-react';
import type { WorldMapNodeView, WorldMapView } from '@sylvie/types';

export interface WorldMapProps {
  view: WorldMapView;
  onFastTravel?: (mapId: string) => void;
  className?: string;
}

function positionPercent(
  node: WorldMapNodeView,
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
): { left: number; top: number } {
  const spanX = bounds.maxX - bounds.minX;
  const spanY = bounds.maxY - bounds.minY;
  const ratioX = spanX <= 0 ? 0.5 : (node.x - bounds.minX) / spanX;
  const ratioY = spanY <= 0 ? 0.5 : (node.y - bounds.minY) / spanY;
  return {
    left: Math.round((8 + ratioX * 84) * 10) / 10,
    top: Math.round((10 + ratioY * 80) * 10) / 10,
  };
}

/**
 * 通用世界地图：节点/区域探索度、当前地点与快速旅行。
 * 只依赖 UiState.worldMap 视图与 onFastTravel 回调，不绑定具体游戏或渲染框架。
 */
export function WorldMap({ view, onFastTravel, className }: WorldMapProps) {
  const t = useTranslate();
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string>(view.currentMapId);

  const visibleNodes = useMemo(
    () =>
      view.nodes.filter(
        (node) => !node.hidden && (regionFilter === 'all' || node.region === regionFilter),
      ),
    [regionFilter, view.nodes],
  );
  const selected =
    view.nodes.find((node) => node.mapId === selectedId) ??
    view.nodes.find((node) => node.mapId === view.currentMapId) ??
    view.nodes[0] ??
    null;
  const bounds = useMemo(() => {
    if (visibleNodes.length === 0) {
      return { minX: 0, maxX: 1, minY: 0, maxY: 1 };
    }
    return {
      minX: Math.min(...visibleNodes.map((node) => node.x)),
      maxX: Math.max(...visibleNodes.map((node) => node.x)),
      minY: Math.min(...visibleNodes.map((node) => node.y)),
      maxY: Math.max(...visibleNodes.map((node) => node.y)),
    };
  }, [visibleNodes]);

  const canTravel = Boolean(
    selected &&
      selected.fastTravel?.unlocked &&
      !selected.current &&
      onFastTravel,
  );

  return (
    <div className={`rpg-world-map${className ? ` ${className}` : ''}`}>
      <header className="rpg-world-map-head">
        <div>
          <h3>{t('世界地图')}</h3>
          <span>
            {t('已探索 {visited} / {total} 张地图 · {completion}%', {
              visited: view.visitedCount,
              total: view.totalCount,
              completion: view.completion,
            })}
            {view.totalFastTravelCount > 0
              ? ` · ${t('传送点 {unlocked} / {total}', {
                  unlocked: view.unlockedFastTravelCount,
                  total: view.totalFastTravelCount,
                })}`
              : ''}
          </span>
        </div>
        <label className="rpg-world-map-filter">
          <span>{t('区域')}</span>
          <select
            value={regionFilter}
            onChange={(event) => setRegionFilter(event.target.value)}
          >
            <option value="all">{t('全部区域')}</option>
            {view.regions.map((region) => (
              <option key={region.id} value={region.id}>
                {region.name}（{region.completion}%）
              </option>
            ))}
          </select>
        </label>
      </header>

      <div className="rpg-world-map-body">
        <div className="rpg-world-map-canvas" role="group" aria-label={t('世界地图节点')}>
          {visibleNodes.map((node) => {
            const pos = positionPercent(node, bounds);
            const classes = [
              'rpg-world-node',
              node.visited ? 'is-visited' : 'is-unvisited',
              node.current ? 'is-current' : '',
              selected?.mapId === node.mapId ? 'is-selected' : '',
              node.fastTravel?.unlocked ? 'has-waystone' : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <button
                type="button"
                key={node.mapId}
                className={classes}
                style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
                onClick={() => setSelectedId(node.mapId)}
                title={`${node.name} · ${node.region}`}
              >
                <span className="rpg-world-node-dot" aria-hidden="true" />
                <span className="rpg-world-node-name">{node.name}</span>
                {node.current ? (
                  <span className="rpg-world-node-tag">{t('当前')}</span>
                ) : node.fastTravel?.unlocked ? (
                  <span className="rpg-world-node-tag">{t('可传送')}</span>
                ) : null}
              </button>
            );
          })}
          {visibleNodes.length === 0 ? (
            <p className="rpg-world-map-empty">{t('该区域暂无地图。')}</p>
          ) : null}
        </div>

        <aside className="rpg-world-map-detail">
          {selected ? (
            <>
              <span className="rpg-world-detail-region">{selected.region}</span>
              <h4>{selected.name}</h4>
              <p>
                {selected.visited ? t('已探索') : t('尚未到访')}
                {selected.current ? ` · ${t('当前所在')}` : ''}
              </p>
              {selected.fastTravel ? (
                <p className="rpg-world-fast-travel-info">
                  {t('传送点：{name}', { name: selected.fastTravel.name })}
                  <br />
                  {selected.fastTravel.unlocked
                    ? t('已激活')
                    : t('需在本地激活传送石')}
                </p>
              ) : (
                <p className="rpg-world-fast-travel-info">
                  {t('该地点没有设置传送点。')}
                </p>
              )}
              <button
                type="button"
                className="rpg-world-travel-button"
                disabled={!canTravel}
                onClick={() => {
                  if (selected && onFastTravel) onFastTravel(selected.mapId);
                }}
              >
                {selected.current
                  ? t('当前所在')
                  : selected.fastTravel && !selected.fastTravel.unlocked
                    ? t('传送点未激活')
                    : t('快速旅行')}
              </button>
            </>
          ) : (
            <p>{t('选择地图节点查看详情。')}</p>
          )}
        </aside>
      </div>

      <div className="rpg-world-regions">
        {view.regions.map((region) => (
          <button
            type="button"
            key={region.id}
            className={`rpg-world-region${regionFilter === region.id ? ' is-active' : ''}`}
            onClick={() =>
              setRegionFilter((current) => (current === region.id ? 'all' : region.id))
            }
          >
            <span>
              <strong>{region.name}</strong>
              <small>
                {region.visitedCount}/{region.totalCount}
              </small>
            </span>
            <span className="rpg-world-region-bar">
              <span style={{ width: `${region.completion}%` }} />
            </span>
            <em>{region.completion}%</em>
          </button>
        ))}
      </div>
    </div>
  );
}
