'use client';

import { useState } from 'react';

import {
  isObjectLayer,
  isTileLayer,
  objectLayer,
  objectTypeDef,
} from '@/lib/map-utils';
import type { EditorApi } from '@/lib/use-editor';

interface LayersPanelProps {
  editor: EditorApi;
}

export function LayersPanel({ editor }: LayersPanelProps) {
  const [objectQuery, setObjectQuery] = useState('');
  const objectGroup = objectLayer(editor.map);
  const layers = editor.map.layers.filter(
    (layer) =>
      isTileLayer(layer) ||
      (isObjectLayer(layer) && layer.name === objectGroup?.name),
  );

  return (
    <section className="panel-section layers-section">
      <div className="section-heading">
        <h2>图层</h2>
        <button
          type="button"
          className="mini-button"
          onClick={() => editor.addTileLayer()}
        >
          + 图层
        </button>
      </div>
      <div className="layer-list">
        {layers.map((layer) => {
          const visible = layer.visible !== false;
          const locked = Boolean(layer.locked);
          const active = editor.activeLayer === layer.name;
          const count = isObjectLayer(layer)
            ? layer.objects.length
            : isTileLayer(layer)
              ? layer.data.filter((gid) => gid > 0).length
              : 0;
          return (
            <div
              key={layer.id}
              className={`layer-row${active ? ' active' : ''}${
                locked ? ' locked' : ''
              }`}
              onClick={() => editor.setActiveLayer(layer.name)}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  editor.setActiveLayer(layer.name);
                }
              }}
            >
              <button
                type="button"
                className={`layer-icon${visible ? ' on' : ''}`}
                title={visible ? '隐藏图层' : '显示图层'}
                onClick={(event) => {
                  event.stopPropagation();
                  editor.toggleLayerVisible(layer.name);
                }}
              >
                {visible ? '◉' : '○'}
              </button>
              <button
                type="button"
                className={`layer-icon${locked ? ' on' : ''}`}
                title={locked ? '解锁图层' : '锁定图层'}
                onClick={(event) => {
                  event.stopPropagation();
                  editor.toggleLayerLocked(layer.name);
                }}
              >
                {locked ? '🔒' : '🔓'}
              </button>
              <div className="layer-name">
                <span>{layer.name}</span>
                <small>
                  {isObjectLayer(layer) ? '对象' : '图块'} · {count}
                  {layer.name === 'collision' ? ' · 碰撞' : ''}
                </small>
              </div>
              <div className="layer-order">
                <button
                  type="button"
                  className="layer-order-button"
                  title="上移图层"
                  disabled={layers.findIndex((entry) => entry.name === layer.name) === 0}
                  onClick={(event) => {
                    event.stopPropagation();
                    editor.moveLayer(layer.name, -1);
                  }}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="layer-order-button"
                  title="下移图层"
                  disabled={
                    layers.findIndex((entry) => entry.name === layer.name) === layers.length - 1
                  }
                  onClick={(event) => {
                    event.stopPropagation();
                    editor.moveLayer(layer.name, 1);
                  }}
                >
                  ↓
                </button>
              </div>
              {!['ground', 'decor', 'collision', 'objects'].includes(layer.name) &&
              isTileLayer(layer) ? (
                <button
                  type="button"
                  className="layer-remove"
                  title="删除图层"
                  onClick={(event) => {
                    event.stopPropagation();
                    editor.removeLayer(layer.name);
                  }}
                >
                  ×
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="layer-quick-actions">
        <button
          type="button"
          className={`filter-chip${editor.showGrid ? ' active' : ''}`}
          onClick={() => editor.setShowGrid(!editor.showGrid)}
        >
          网格
        </button>
        <button
          type="button"
          className={`filter-chip${editor.showCollision ? ' active' : ''}`}
          onClick={() => editor.setShowCollision(!editor.showCollision)}
        >
          碰撞
        </button>
        <button
          type="button"
          className={`filter-chip${editor.showObjects ? ' active' : ''}`}
          onClick={() => editor.setShowObjects(!editor.showObjects)}
        >
          对象
        </button>
      </div>

      {objectGroup ? (
        <div className="object-list-block">
          <div className="section-heading">
            <h3>对象</h3>
            <span className="muted">{objectGroup.objects.length}</span>
          </div>
          <input
            className="editor-input object-filter-input"
            placeholder="筛选对象名 / 类型…"
            value={objectQuery}
            onChange={(event) => setObjectQuery(event.target.value)}
          />
          <div className="object-list">
            {objectGroup.objects.length === 0 ? (
              <p className="panel-hint">还没有对象。用对象工具在画布上点击放置。</p>
            ) : objectGroup.objects.filter((object) => {
                const keyword = objectQuery.trim().toLowerCase();
                if (!keyword) {
                  return true;
                }
                const def = objectTypeDef(object.type);
                return (
                  (object.name ?? '').toLowerCase().includes(keyword) ||
                  def.label.toLowerCase().includes(keyword) ||
                  object.type.toLowerCase().includes(keyword)
                );
              }).length === 0 ? (
              <p className="panel-hint">没有匹配的对象。</p>
            ) : (
              objectGroup.objects.filter((object) => {
                const keyword = objectQuery.trim().toLowerCase();
                if (!keyword) {
                  return true;
                }
                const def = objectTypeDef(object.type);
                return (
                  (object.name ?? '').toLowerCase().includes(keyword) ||
                  def.label.toLowerCase().includes(keyword) ||
                  object.type.toLowerCase().includes(keyword)
                );
              }).map((object) => {
                const def = objectTypeDef(object.type);
                return (
                  <button
                    key={object.id}
                    type="button"
                    className={`object-row${
                      editor.selectedObjectId === object.id ? ' active' : ''
                    }`}
                    onClick={() => {
                      editor.setActiveLayer(objectGroup.name);
                      editor.selectObject(object.id);
                    }}
                  >
                    <span
                      className="object-dot"
                      style={{ backgroundColor: def.color }}
                    />
                    <span className="object-name">{object.name || '(未命名)'}</span>
                    <span className="object-type">{def.label}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
