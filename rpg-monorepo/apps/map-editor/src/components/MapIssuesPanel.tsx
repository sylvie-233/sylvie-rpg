'use client';

import { objectTypeDef } from '@/lib/map-utils';
import type { EditorApi } from '@/lib/use-editor';

interface UnreachableRow {
  key: string;
  objectId: number;
  typeLabel: string;
  name: string;
  detail: string;
}

export function MapIssuesPanel({ editor }: { editor: EditorApi }) {
  const errors = editor.issues.filter((issue) => issue.severity === 'error').length;
  const warnings = editor.issues.length - errors;
  const reachability = editor.reachability;

  const unreachableRows: UnreachableRow[] = [
    ...reachability.unreachableSpawns.map((spawn) => ({
      key: `spawn-${spawn.objectId}`,
      objectId: spawn.objectId,
      typeLabel: '出生点',
      name: spawn.name,
      detail:
        spawn.reason === 'out-of-bounds'
          ? `位于地图外 (${spawn.tileX}, ${spawn.tileY})`
          : `位于不可通行格 (${spawn.tileX}, ${spawn.tileY})`,
    })),
    ...reachability.unreachableInteractions.map((object) => ({
      key: `interaction-${object.objectId}`,
      objectId: object.objectId,
      typeLabel: objectTypeDef(object.type).label,
      name: object.name,
      detail: `目标格及上下左右均不可达 (${object.tileX}, ${object.tileY})${
        object.dynamic ? ' · 动态对象' : ''
      }`,
    })),
    ...reachability.unreachableTransitions.map((object) => ({
      key: `transition-${object.objectId}`,
      objectId: object.objectId,
      typeLabel: '传送区域',
      name: object.name,
      detail: `区域 ${object.widthTiles}×${object.heightTiles} 内没有可达格 (${object.tileX}, ${object.tileY})`,
    })),
  ];
  const reachabilityOk =
    unreachableRows.length === 0 &&
    !reachability.noSpawn &&
    !reachability.noWalkableCells;

  return (
    <section className="panel-section map-issues-section">
      <div className="section-heading">
        <h2>内容检查</h2>
        <span className={errors > 0 ? 'badge danger' : 'badge ok'}>
          {errors > 0 ? `${errors} 错误` : '无错误'}
        </span>
      </div>
      <div className="map-issue-list">
        {editor.issues.length === 0 ? (
          <p className="panel-hint">当前地图的对象引用、出生点与可达性检查通过。</p>
        ) : (
          editor.issues.map((issue, index) => (
            <button
              key={`${issue.objectId ?? 'map'}-${index}`}
              type="button"
              className={`map-issue-row ${issue.severity}`}
              onClick={() => {
                if (issue.objectId !== undefined) {
                  editor.selectObject(issue.objectId);
                }
              }}
            >
              <span className="map-issue-dot" />
              <span>
                {issue.objectName ? <strong>{issue.objectName}</strong> : null}
                {issue.objectName ? '：' : null}
                {issue.message}
              </span>
            </button>
          ))
        )}
      </div>
      <p className="panel-hint">
        检查 NPC 对话/贴图/动画/图集帧/日程、宝箱物品、传送目标地图/出生点、旗帜、对象层名与贴图引用。
        保存后仍建议运行
        <code>pnpm validate:content</code>。
      </p>
      {warnings > 0 ? (
        <p className="panel-hint warning">{warnings} 个警告，不阻塞保存。</p>
      ) : null}

      <div className="reachability-summary">
        <div className="section-heading small">
          <h3>可达性检查</h3>
          <span className={reachabilityOk ? 'badge ok' : 'badge danger'}>
            {reachability.noSpawn
              ? '无出生点'
              : `${reachability.reachableCount} / ${reachability.walkableCount} 格`}
          </span>
        </div>
        <div className="reachability-stats">
          <span>出生点 {reachability.spawns.length}</span>
          <span>可交互 {reachability.interactions.length}</span>
          <span>传送 {reachability.transitions.length}</span>
          <span className={unreachableRows.length > 0 ? 'danger-text' : ''}>
            不可达 {unreachableRows.length}
          </span>
        </div>
        {reachability.noWalkableCells ? (
          <p className="panel-hint warning">
            地图没有可行走格：碰撞层或阻挡 NPC 覆盖了全部区域。
          </p>
        ) : null}
        {reachability.dynamicObjectIds.length > 0 ? (
          <p className="panel-hint">
            {reachability.dynamicObjectIds.length} 个动态 NPC（hideFlag / 日程）按初始可见且阻挡计算。
          </p>
        ) : null}
        {unreachableRows.length > 0 ? (
          <div className="reachability-list">
            {unreachableRows.map((row) => (
              <button
                key={row.key}
                type="button"
                className="reachability-row"
                title="选中该对象"
                onClick={() => editor.selectObject(row.objectId)}
              >
                <span className="reachability-type">{row.typeLabel}</span>
                <span className="reachability-name">{row.name}</span>
                <span className="reachability-detail">{row.detail}</span>
              </button>
            ))}
          </div>
        ) : reachability.noSpawn ? (
          <p className="panel-hint">
            放置至少一个出生点（spawn）后才能分析可达区域。
          </p>
        ) : reachability.noWalkableCells ? null : (
          <p className="panel-hint">
            所有出生点、可交互对象与传送区域均可从出生点到达。
          </p>
        )}
        <p className="panel-hint">
          从所有出生点按四方向 BFS：碰撞层非 0 格与阻挡 NPC 不可通行；交互对象目标格或四邻格可达即可；
          传送区域需至少一格可达。可达性仅产生警告，不阻塞保存。
        </p>
      </div>
    </section>
  );
}
