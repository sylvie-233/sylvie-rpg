'use client';

import { useMemo, useState } from 'react';

import type {
  MapGraphEdge,
  MapGraphIssue,
  MapGraphNode,
} from '@/lib/map-analysis';
import type { EditorApi } from '@/lib/use-editor';

export interface MapGraphOpenRequest {
  /** 优先按对象 ID 选中（通常为 transition） */
  objectId?: number;
  /** 在目标地图中按对象名选中（通常为 transition） */
  objectName?: string;
  /** 打开目标地图后，尝试选中指回该来源地图的返回传送对象 */
  returnFromMapId?: string;
}

interface MapGraphDialogProps {
  editor: EditorApi;
  onClose: () => void;
  onOpenMap: (mapId: string, request?: MapGraphOpenRequest) => boolean;
}

function currentMapIdOf(editor: EditorApi): string {
  return editor.fileName.replace(/\.json$/i, '');
}

function edgeMatches(edge: MapGraphEdge, keyword: string): boolean {
  if (!keyword) {
    return true;
  }
  const haystack = [
    edge.sourceLabel,
    edge.targetMapId,
    edge.targetMapName ?? '',
    edge.targetSpawnId,
    edge.requiresFlag ?? '',
    edge.objectName ?? '',
    edge.dialogueId ?? '',
    edge.nodeId ?? '',
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(keyword);
}

function edgeCoords(edge: MapGraphEdge): string | null {
  if (
    edge.tileX === undefined ||
    edge.tileY === undefined ||
    edge.widthTiles === undefined ||
    edge.heightTiles === undefined
  ) {
    return null;
  }
  const size =
    edge.widthTiles === 1 && edge.heightTiles === 1
      ? '1×1'
      : `${edge.widthTiles}×${edge.heightTiles}`;
  return `(${edge.tileX}, ${edge.tileY}) ${size}`;
}

function EdgeStatusBadges({ edge }: { edge: MapGraphEdge }) {
  const coords = edgeCoords(edge);
  return (
    <>
      {coords ? <span className="map-graph-meta-chip">{coords}</span> : null}
      {edge.requiresFlag ? (
        <span
          className={`map-graph-meta-chip${edge.flagKnown === false ? ' warning' : ''}`}
          title={edge.flagKnown === false ? '该旗帜未在内容包中出现' : undefined}
        >
          需旗帜 {edge.requiresFlag}
          {edge.flagKnown === false ? '（未声明）' : ''}
        </span>
      ) : null}
      {edge.duplicate ? (
        <span className="map-graph-meta-chip warning">重复连接</span>
      ) : null}
      {!edge.valid ? (
        <span className="map-graph-meta-chip danger">
          {edge.issues[0] ?? '断链'}
        </span>
      ) : null}
      {edge.external ? (
        <span className="map-graph-meta-chip">外部对话入边</span>
      ) : null}
      {edge.dialogueSpeaker ? (
        <span className="map-graph-meta-chip">说话人 {edge.dialogueSpeaker}</span>
      ) : null}
    </>
  );
}

export function MapGraphDialog({
  editor,
  onClose,
  onOpenMap,
}: MapGraphDialogProps) {
  const [query, setQuery] = useState('');
  const graph = editor.mapGraph;
  const currentMapId = currentMapIdOf(editor);
  const keyword = query.trim().toLowerCase();

  const visibleNodes = useMemo(() => {
    if (!keyword) {
      return graph.nodes;
    }
    return graph.nodes.filter((node) => {
      if (
        node.name.toLowerCase().includes(keyword) ||
        node.mapId.toLowerCase().includes(keyword)
      ) {
        return true;
      }
      return [...node.outgoing, ...node.incoming].some((edge) =>
        edgeMatches(edge, keyword),
      );
    });
  }, [graph.nodes, keyword]);

  const openIssue = (issue: MapGraphIssue): void => {
    if (!issue.mapId) {
      return;
    }
    const edge = issue.edgeId
      ? graph.edges.find((entry) => entry.id === issue.edgeId)
      : undefined;
    onOpenMap(issue.mapId, {
      objectId: edge?.kind === 'transition' ? edge.objectId : undefined,
      objectName:
        edge?.kind === 'transition' ? edge.objectName : undefined,
    });
  };

  const renderOutgoingEdge = (node: MapGraphNode, edge: MapGraphEdge) => (
    <div
      key={`out-${edge.id}`}
      className={`map-graph-edge${edge.valid ? '' : ' invalid'}`}
    >
      <div className="map-graph-edge-main">
        <span className="map-graph-kind">
          {edge.kind === 'transition' ? '传送对象' : '对话 warp'}
        </span>
        <strong className="map-graph-source-label">{edge.sourceLabel}</strong>
        <span className="map-graph-arrow">→</span>
        {edge.targetMapExists ? (
          <button
            type="button"
            className="map-graph-target link-button"
            title="打开目标地图并尽量选中返回传送对象"
            onClick={() =>
              onOpenMap(edge.targetMapId, { returnFromMapId: node.mapId })
            }
          >
            {edge.targetMapName ?? edge.targetMapId}
            <small> · {edge.targetMapId}</small>
          </button>
        ) : (
          <span className="map-graph-target missing">
            {edge.targetMapId
              ? `缺失地图 ${edge.targetMapId}`
              : '未设置目标地图'}
          </span>
        )}
        <span
          className={`map-graph-spawn${edge.targetSpawnExists ? '' : ' missing'}`}
        >
          {edge.targetSpawnId || '未设置出生点'}
        </span>
        {edge.kind === 'transition' &&
        node.mapId === currentMapId &&
        edge.objectId !== undefined ? (
          <button
            type="button"
            className="mini-button map-graph-locate"
            title="在当前地图选中该传送对象"
            onClick={() => editor.selectObject(edge.objectId ?? null)}
          >
            定位
          </button>
        ) : null}
      </div>
      <div className="map-graph-edge-meta">
        <EdgeStatusBadges edge={edge} />
      </div>
    </div>
  );

  const renderIncomingEdge = (node: MapGraphNode, edge: MapGraphEdge) => {
    const sourceMapName = edge.sourceMapId
      ? (graph.nodes.find((entry) => entry.mapId === edge.sourceMapId)?.name ??
        edge.sourceMapId)
      : '';
    return (
      <div
        key={`in-${edge.id}`}
        className={`map-graph-edge${edge.valid ? '' : ' invalid'}`}
      >
        <div className="map-graph-edge-main">
          <span className="map-graph-kind">
            {edge.kind === 'transition' ? '传送对象' : '对话 warp'}
          </span>
          {edge.kind === 'transition' && edge.sourceMapId ? (
            <button
              type="button"
              className="map-graph-source-link link-button"
              title="打开来源地图并选中该传送对象"
              onClick={() =>
                onOpenMap(edge.sourceMapId ?? '', {
                  objectId: edge.objectId,
                  objectName: edge.objectName,
                })
              }
            >
              {sourceMapName} · {edge.sourceLabel}
            </button>
          ) : edge.sourceMapIds.length > 0 ? (
            <span className="map-graph-source-maps">
              {edge.sourceMapIds.map((sourceMapId) => {
                const sourceNode = graph.nodes.find(
                  (entry) => entry.mapId === sourceMapId,
                );
                return (
                  <button
                    key={sourceMapId}
                    type="button"
                    className="map-graph-source-link link-button"
                    title="打开来源地图"
                    onClick={() => onOpenMap(sourceMapId)}
                  >
                    {sourceNode?.name ?? sourceMapId}
                  </button>
                );
              })}
              <span className="map-graph-source-label">{edge.sourceLabel}</span>
            </span>
          ) : (
            <span className="map-graph-external">
              外部对话
              <span className="map-graph-source-label">{edge.sourceLabel}</span>
            </span>
          )}
          <span className="map-graph-arrow">→</span>
          <span
            className={`map-graph-target current${edge.valid ? '' : ' missing'}`}
          >
            {node.name} · {edge.targetSpawnId || '未设置出生点'}
          </span>
        </div>
        <div className="map-graph-edge-meta">
          <EdgeStatusBadges edge={edge} />
        </div>
      </div>
    );
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div
        className="editor-modal map-graph-modal"
        role="dialog"
        aria-modal="true"
        aria-label="地图连接"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-heading">
          <div>
            <h2>地图连接</h2>
            <span className="map-graph-subtitle">
              汇总传送对象与对话 warp 的跨地图连接；当前地图的未保存修改会实时反映
            </span>
          </div>
          <button type="button" className="modal-close" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="map-graph-stats">
          <span className="map-graph-stat">
            <strong>{graph.stats.mapCount}</strong> 张地图
          </span>
          <span className="map-graph-stat">
            <strong>{graph.stats.transitionEdgeCount}</strong> 条传送
          </span>
          <span className="map-graph-stat">
            <strong>{graph.stats.dialogueWarpCount}</strong> 条对话 warp
          </span>
          <span className="map-graph-stat">
            <strong>{graph.stats.externalDialogueWarpCount}</strong> 条外部入边
          </span>
          <span
            className={`map-graph-stat${graph.stats.brokenEdgeCount > 0 ? ' danger' : ''}`}
          >
            <strong>{graph.stats.brokenEdgeCount}</strong> 条断链
          </span>
          <span
            className={`map-graph-stat${graph.stats.orphanMapCount > 0 ? ' warning' : ''}`}
          >
            <strong>{graph.stats.orphanMapCount}</strong> 张孤儿地图
          </span>
          <span
            className={`map-graph-stat${graph.stats.duplicateGroupCount > 0 ? ' warning' : ''}`}
          >
            <strong>{graph.stats.duplicateGroupCount}</strong> 组重复连接
          </span>
          <span className="map-graph-stat muted">初始地图 {graph.initialMapId}</span>
        </div>

        <div className="map-graph-toolbar">
          <input
            className="editor-input"
            placeholder="搜索地图、对象、目标、旗帜、对话…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoFocus
          />
          <span className="muted">
            点击地图名 / 目标地图 / 来源地图可跳转；有未保存修改时会先确认。
          </span>
        </div>

        {graph.issues.length > 0 ? (
          <div className="map-graph-issues">
            {graph.issues.map((issue, index) => {
              const content = (
                <>
                  <span
                    className={`map-graph-issue-dot ${issue.severity}`}
                  />
                  <span>{issue.message}</span>
                </>
              );
              return issue.mapId ? (
                <button
                  key={`issue-${index}`}
                  type="button"
                  className={`map-graph-issue-row ${issue.severity}`}
                  title="打开问题来源地图"
                  onClick={() => openIssue(issue)}
                >
                  {content}
                </button>
              ) : (
                <div
                  key={`issue-${index}`}
                  className={`map-graph-issue-row ${issue.severity}`}
                >
                  {content}
                </div>
              );
            })}
          </div>
        ) : null}

        <div className="modal-body map-graph-body">
          {visibleNodes.length === 0 ? (
            <p className="panel-hint">没有匹配的地图或连接。</p>
          ) : (
            visibleNodes.map((node) => (
              <section
                key={node.mapId}
                className={`map-graph-card${node.mapId === currentMapId ? ' current' : ''}${
                  node.orphan ? ' orphan' : ''
                }`}
              >
                <header className="map-graph-card-head">
                  <button
                    type="button"
                    className="map-graph-map-title"
                    title="打开该地图"
                    onClick={() => onOpenMap(node.mapId)}
                  >
                    {node.name} <small>· {node.mapId}</small>
                  </button>
                  <div className="map-graph-map-meta">
                    {node.mapId === currentMapId ? (
                      <span className="badge">当前</span>
                    ) : null}
                    {node.initial ? <span className="badge">初始地图</span> : null}
                    {node.orphan ? (
                      <span className="badge danger">孤立</span>
                    ) : null}
                    <span className="muted">
                      出 {node.outgoing.length} · 入 {node.incoming.length}
                    </span>
                    <span className="muted">
                      {node.spawnNames.length} 个出生点
                    </span>
                  </div>
                </header>

                <div className="map-graph-columns">
                  <div className="map-graph-column">
                    <div className="section-heading small">
                      <h3>出边</h3>
                      <span className="muted">{node.outgoing.length}</span>
                    </div>
                    {node.outgoing.length === 0 ? (
                      <p className="panel-hint">没有通往其它地图的出边。</p>
                    ) : (
                      <div className="map-graph-edge-list">
                        {node.outgoing.map((edge) =>
                          renderOutgoingEdge(node, edge),
                        )}
                      </div>
                    )}
                  </div>
                  <div className="map-graph-column">
                    <div className="section-heading small">
                      <h3>入边</h3>
                      <span className="muted">{node.incoming.length}</span>
                    </div>
                    {node.incoming.length === 0 ? (
                      <p className="panel-hint">没有进入该地图的入边。</p>
                    ) : (
                      <div className="map-graph-edge-list">
                        {node.incoming.map((edge) =>
                          renderIncomingEdge(node, edge),
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            ))
          )}
        </div>

        <div className="modal-actions">
          <span className="map-graph-footer-hint">
            孤儿地图：无入边且无出边的非初始地图；重复连接：同一来源到同一目标地图 / 出生点存在多条连接。
          </span>
          <button type="button" className="header-button" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
