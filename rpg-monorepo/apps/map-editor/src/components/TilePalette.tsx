'use client';

import { useMemo, useState } from 'react';

import { clipboardTileCount, OBJECT_TYPES, TOOL_DEFS } from '@/lib/map-utils';
import type { EditorApi } from '@/lib/use-editor';

type TileFilter = 'all' | 'solid' | 'walkable';

function ClipboardThumbnail({
  editor,
  tilesetImageUrl,
  rows,
}: {
  editor: EditorApi;
  tilesetImageUrl: string;
  rows: number;
}) {
  const clipboard = editor.clipboard;
  if (!clipboard) {
    return null;
  }
  const meta = editor.tilesetMeta;
  const firstgid = editor.map.tilesets[0]?.firstgid ?? 1;
  const previewWidth = Math.min(clipboard.width, 8);
  const previewHeight = Math.min(clipboard.height, 8);
  const cells: { gid: number; key: string }[] = [];
  for (let y = 0; y < previewHeight; y += 1) {
    for (let x = 0; x < previewWidth; x += 1) {
      cells.push({
        gid: clipboard.data[y * clipboard.width + x] ?? 0,
        key: `${x}-${y}`,
      });
    }
  }
  return (
    <div
      className="clipboard-thumb"
      style={{
        gridTemplateColumns: `repeat(${previewWidth}, 10px)`,
        gridTemplateRows: `repeat(${previewHeight}, 10px)`,
      }}
      title={`剪贴板 ${clipboard.width} × ${clipboard.height}`}
    >
      {cells.map(({ gid, key }) => {
        if (gid <= 0) {
          return <span key={key} className="clipboard-thumb-empty" />;
        }
        const tileIndex = Math.max(0, gid - firstgid);
        const column = tileIndex % meta.columns;
        const row = Math.floor(tileIndex / meta.columns);
        const positionX =
          meta.columns > 1 ? (column / (meta.columns - 1)) * 100 : 0;
        const positionY = rows > 1 ? (row / (rows - 1)) * 100 : 0;
        return (
          <span
            key={key}
            className="clipboard-thumb-tile"
            style={{
              backgroundImage: `url("${tilesetImageUrl}")`,
              backgroundSize: `${meta.columns * 100}% ${rows * 100}%`,
              backgroundPosition: `${positionX}% ${positionY}%`,
            }}
          />
        );
      })}
    </div>
  );
}

interface TilePaletteProps {
  editor: EditorApi;
  tilesetImageUrl: string;
}

export function TilePalette({ editor, tilesetImageUrl }: TilePaletteProps) {
  const [filter, setFilter] = useState<TileFilter>('all');
  const [tileQuery, setTileQuery] = useState('');
  const meta = editor.tilesetMeta;
  const rows = Math.max(1, Math.ceil(meta.tileCount / meta.columns));

  const tiles = useMemo(
    () => {
      const keyword = tileQuery.trim().toLowerCase();
      return meta.tiles.filter((tile) => {
        if (filter === 'solid' && !tile.solid) {
          return false;
        }
        if (filter === 'walkable' && tile.solid) {
          return false;
        }
        return !keyword || tile.name.toLowerCase().includes(keyword);
      });
    },
    [filter, meta.tiles, tileQuery],
  );

  return (
    <aside className="editor-panel left-panel">
      <section className="panel-section">
        <div className="section-heading">
          <h2>工具</h2>
          <span className="muted">快捷键</span>
        </div>
        <div className="tool-grid">
          {TOOL_DEFS.map((tool) => (
            <button
              key={tool.id}
              type="button"
              className={`tool-button${editor.tool === tool.id ? ' active' : ''}`}
              title={`${tool.hint}（${tool.shortcut}）`}
              onClick={() => editor.setTool(tool.id)}
            >
              <span>{tool.label}</span>
              <kbd>{tool.shortcut}</kbd>
            </button>
          ))}
        </div>
        <div className="filter-row brush-size-row">
          <span className="muted">笔刷</span>
          {([1, 2, 3] as const).map((size) => (
            <button
              key={size}
              type="button"
              className={`filter-chip${editor.brushSize === size ? ' active' : ''}`}
              title={`${size}×${size} 格笔刷`}
              onClick={() => editor.setBrushSize(size)}
            >
              {size}×{size}
            </button>
          ))}
        </div>
      </section>

      <section className="panel-section palette-section">
        <div className="section-heading">
          <h2>图块</h2>
          <span className="muted">{meta.tileCount} 个</span>
        </div>
        <div className="filter-row">
          {(
            [
              ['all', '全部'],
              ['walkable', '可通行'],
              ['solid', '阻挡'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`filter-chip${filter === value ? ' active' : ''}`}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          className="editor-input tile-search-input"
          placeholder="搜索图块名称…"
          value={tileQuery}
          onChange={(event) => setTileQuery(event.target.value)}
        />
        <div className="tile-palette-grid">
          {tiles.map((tile) => {
            const column = tile.index % meta.columns;
            const row = Math.floor(tile.index / meta.columns);
            const selected = editor.selectedTile === tile.index;
            // background-size 撑满整张图后，百分比定位需要按“图块间隔数”换算
            const positionX =
              meta.columns > 1 ? (column / (meta.columns - 1)) * 100 : 0;
            const positionY = rows > 1 ? (row / (rows - 1)) * 100 : 0;
            return (
              <button
                key={tile.index}
                type="button"
                className={`tile-swatch${selected ? ' selected' : ''}${
                  tile.solid ? ' solid-tile' : ''
                }`}
                title={`${tile.name} · #${tile.index} · ${
                  tile.solid ? '阻挡' : '可通行'
                }`}
                style={{
                  backgroundImage: `url("${tilesetImageUrl}")`,
                  backgroundSize: `${meta.columns * 100}% ${rows * 100}%`,
                  backgroundPosition: `${positionX}% ${positionY}%`,
                }}
                onClick={() => {
                  editor.setSelectedTile(tile.index);
                  editor.setTool('brush');
                }}
              />
            );
          })}
        </div>
        <div className="selected-tile-info">
          {editor.selectedTileMeta ? (
            <>
              <span className="tile-index">#{editor.selectedTileMeta.index}</span>
              <strong>{editor.selectedTileMeta.name}</strong>
              <span
                className={
                  editor.selectedTileMeta.solid ? 'badge danger' : 'badge ok'
                }
              >
                {editor.selectedTileMeta.solid ? '阻挡' : '可通行'}
              </span>
            </>
          ) : (
            <span className="muted">未选择图块</span>
          )}
        </div>
        {editor.tileSelection || editor.clipboard || editor.pasteMode ? (
          <div className="clipboard-panel">
            <div className="section-heading small">
              <h3>选区与剪贴板</h3>
              {editor.pasteMode ? <span className="badge ok">粘贴模式</span> : null}
            </div>
            {editor.tileSelection ? (
              <div className="clipboard-summary">
                <span>
                  选区 {editor.tileSelection.width} × {editor.tileSelection.height}
                </span>
                <div className="clipboard-actions">
                  <button
                    type="button"
                    className="mini-button"
                    onClick={() => editor.copySelection()}
                  >
                    复制
                  </button>
                  <button
                    type="button"
                    className="mini-button"
                    onClick={() => editor.cutSelection()}
                  >
                    剪切
                  </button>
                  <button
                    type="button"
                    className="mini-button"
                    onClick={() => editor.clearSelectedTiles()}
                  >
                    清除
                  </button>
                </div>
              </div>
            ) : null}
            {editor.clipboard ? (
              <div className="clipboard-summary">
                <div className="clipboard-meta">
                  <ClipboardThumbnail
                    editor={editor}
                    tilesetImageUrl={tilesetImageUrl}
                    rows={rows}
                  />
                  <span>
                    剪贴板 {editor.clipboard.width} × {editor.clipboard.height} ·{' '}
                    {clipboardTileCount(editor.clipboard)} 图块
                  </span>
                </div>
                <div className="clipboard-actions">
                  <button
                    type="button"
                    className="mini-button"
                    onClick={() => editor.enterPasteMode()}
                  >
                    粘贴 (Ctrl+V)
                  </button>
                  {editor.pasteMode ? (
                    <button
                      type="button"
                      className="mini-button"
                      onClick={() => editor.exitPasteMode()}
                    >
                      取消
                    </button>
                  ) : null}
                </div>
              </div>
            ) : (
              <p className="panel-hint">用选区工具（M）选择区域后按 Ctrl+C 复制。</p>
            )}
          </div>
        ) : null}
      </section>

      <section className="panel-section">
        <div className="section-heading">
          <h2>对象类型</h2>
          <span className="muted">{editor.objectTypeDef.label}</span>
        </div>
        <select
          className="editor-select"
          value={editor.objectType}
          onChange={(event) => {
            editor.setObjectType(event.target.value);
            editor.setTool('object');
          }}
        >
          {OBJECT_TYPES.map((type) => (
            <option key={type.type} value={type.type}>
              {type.label}（{type.type}）
            </option>
          ))}
        </select>
        <p className="panel-hint">
          选择“对象”工具后点击画布放置；用“选择”工具拖动对象。
        </p>
      </section>
    </aside>
  );
}
