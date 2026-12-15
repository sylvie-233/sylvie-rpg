'use client';

import { useState } from 'react';

import type { TilesetMeta } from '@/lib/types';

const FILE_NAME_PATTERN = /^[A-Za-z0-9_-]+$/;

function normalizeFileName(value: string): string {
  return value.trim().replace(/\.json$/i, '');
}

export interface NewMapInput {
  fileName: string;
  width: number;
  height: number;
  baseTileIndex: number;
  name: string;
}

export function NewMapDialog({
  tilesetMeta,
  mapsPath = 'contents/<game>/game/assets/maps',
  onCancel,
  onCreate,
}: {
  tilesetMeta: TilesetMeta;
  mapsPath?: string;
  onCancel: () => void;
  onCreate: (input: NewMapInput) => void;
}) {
  const [fileName, setFileName] = useState('new-map');
  const [name, setName] = useState('新地图');
  const [width, setWidth] = useState('30');
  const [height, setHeight] = useState('20');
  const [baseTileIndex, setBaseTileIndex] = useState('0');
  const normalized = normalizeFileName(fileName);
  const valid = FILE_NAME_PATTERN.test(normalized);

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onCancel}>
      <div
        className="editor-modal"
        role="dialog"
        aria-modal="true"
        aria-label="新建地图"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-heading">
          <h2>新建地图</h2>
          <button type="button" className="modal-close" onClick={onCancel}>
            ×
          </button>
        </div>
        <div className="modal-body">
          <label className="field">
            <span>文件名</span>
            <div className="input-affix">
              <input
                className="editor-input"
                value={fileName}
                onChange={(event) => setFileName(event.target.value)}
                autoFocus
              />
              <em>.json</em>
            </div>
            {!valid ? <small className="error-text">仅允许字母、数字、下划线和短横线</small> : null}
          </label>
          <label className="field">
            <span>地图名称</span>
            <input
              className="editor-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <div className="field-row">
            <label className="field">
              <span>宽度（格）</span>
              <input
                className="editor-input"
                type="number"
                min={4}
                max={500}
                value={width}
                onChange={(event) => setWidth(event.target.value)}
              />
            </label>
            <label className="field">
              <span>高度（格）</span>
              <input
                className="editor-input"
                type="number"
                min={4}
                max={500}
                value={height}
                onChange={(event) => setHeight(event.target.value)}
              />
            </label>
          </div>
          <label className="field">
            <span>地面基础图块</span>
            <select
              className="editor-input"
              value={baseTileIndex}
              onChange={(event) => setBaseTileIndex(event.target.value)}
            >
              {tilesetMeta.tiles.map((tile) => (
                <option key={tile.index} value={tile.index}>
                  #{tile.index} {tile.name}
                  {tile.solid ? '（阻挡）' : ''}
                </option>
              ))}
            </select>
          </label>
          <p className="panel-hint">
            创建后是未保存状态；保存才会写入 <code>{mapsPath}</code>。
          </p>
        </div>
        <div className="modal-actions">
          <button type="button" className="header-button" onClick={onCancel}>
            取消
          </button>
          <button
            type="button"
            className="header-button primary"
            disabled={!valid}
            onClick={() =>
              onCreate({
                fileName: `${normalized}.json`,
                width: Number(width) || 30,
                height: Number(height) || 20,
                baseTileIndex: Number(baseTileIndex) || 0,
                name,
              })
            }
          >
            创建
          </button>
        </div>
      </div>
    </div>
  );
}

export function SaveAsDialog({
  defaultName,
  existingNames,
  onCancel,
  onSave,
}: {
  defaultName: string;
  existingNames: string[];
  onCancel: () => void;
  onSave: (fileName: string) => void;
}) {
  const [value, setValue] = useState(normalizeFileName(defaultName));
  const normalized = normalizeFileName(value);
  const valid = FILE_NAME_PATTERN.test(normalized);
  const target = `${normalized}.json`;
  const exists = existingNames.includes(target);

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onCancel}>
      <div
        className="editor-modal small"
        role="dialog"
        aria-modal="true"
        aria-label="另存为"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-heading">
          <h2>另存为</h2>
          <button type="button" className="modal-close" onClick={onCancel}>
            ×
          </button>
        </div>
        <div className="modal-body">
          <label className="field">
            <span>新文件名</span>
            <div className="input-affix">
              <input
                className="editor-input"
                value={value}
                onChange={(event) => setValue(event.target.value)}
                autoFocus
              />
              <em>.json</em>
            </div>
            {!valid ? <small className="error-text">仅允许字母、数字、下划线和短横线</small> : null}
            {exists ? <small className="warning-text">同名地图已存在，保存会覆盖。</small> : null}
          </label>
          <p className="panel-hint">
            保存后地图 ID 会变为 <code>{normalized || '—'}</code>，并同步写入内容包地图列表。
          </p>
        </div>
        <div className="modal-actions">
          <button type="button" className="header-button" onClick={onCancel}>
            取消
          </button>
          <button
            type="button"
            className="header-button primary"
            disabled={!valid}
            onClick={() => {
              if (exists && !window.confirm(`${target} 已存在，确定覆盖？`)) {
                return;
              }
              onSave(target);
            }}
          >
            保存
          </button>
        </div>
      </div>
    </div>
  );
}
