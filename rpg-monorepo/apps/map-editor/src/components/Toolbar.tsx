'use client';

import type { MapFile } from '@/lib/types';
import type { EditorApi } from '@/lib/use-editor';

const DIALOGUE_EDITOR_URL =
  process.env.NEXT_PUBLIC_DIALOGUE_EDITOR_URL ?? 'http://localhost:5176';
const DATA_EDITOR_URL =
  process.env.NEXT_PUBLIC_DATA_EDITOR_URL ?? 'http://localhost:5179';

interface ToolbarProps {
  editor: EditorApi;
  saving: boolean;
  onNew: () => void;
  onOpenFile: (file: MapFile) => boolean;
  onOpenGraph: () => void;
  onImport: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onDownload: () => void;
}

export function Toolbar({
  editor,
  saving,
  onNew,
  onOpenFile,
  onOpenGraph,
  onImport,
  onSave,
  onSaveAs,
  onDownload,
}: ToolbarProps) {
  const currentMapExists = editor.maps.some(
    (file) => file.fileName === editor.fileName,
  );
  const errors = editor.issues.filter((issue) => issue.severity === 'error').length;

  return (
    <header className="editor-header">
      <div className="brand">
        <div className="brand-mark">月</div>
        <div>
          <strong>月影地图编辑器</strong>
          <span>
            {editor.fileName}
            {editor.dirty ? <i className="dirty-dot" title="有未保存修改" /> : null}
          </span>
        </div>
      </div>

      <div className="header-metrics">
        <span>{editor.issues.length} 条检查</span>
        <span className={errors > 0 ? 'danger-text' : ''}>
          {errors > 0 ? `${errors} 错误` : '无错误'}
        </span>
        {editor.mapGraph.stats.brokenEdgeCount > 0 ? (
          <span className="danger-text">
            连接断链 {editor.mapGraph.stats.brokenEdgeCount}
          </span>
        ) : null}
      </div>

      <div className="header-actions">
        <button type="button" className="header-button" onClick={onNew}>
          新建
        </button>
        <button type="button" className="header-button" onClick={onImport}>
          导入 JSON
        </button>
        <label className="builtin-open">
          <span>打开</span>
          <select
            value={currentMapExists ? editor.fileName : ''}
            onChange={(event) => {
              const file = editor.maps.find(
                (entry) => entry.fileName === event.target.value,
              );
              if (file && !onOpenFile(file)) {
                event.target.value = currentMapExists ? editor.fileName : '';
              }
            }}
          >
            {!currentMapExists ? <option value="">当前导入文件</option> : null}
            {editor.maps.map((file) => {
              const id = file.fileName.replace(/\.json$/i, '');
              const meta = editor.metaList.find((entry) => entry.id === id);
              return (
                <option key={file.fileName} value={file.fileName}>
                  {meta?.name ?? id} · {file.fileName}
                </option>
              );
            })}
          </select>
        </label>
        <button
          type="button"
          className="header-button"
          onClick={onOpenGraph}
          title="查看跨地图传送与对话 warp 连接图谱"
        >
          地图连接
          {editor.mapGraph.stats.brokenEdgeCount > 0 ? (
            <span className="header-badge danger">
              {editor.mapGraph.stats.brokenEdgeCount}
            </span>
          ) : editor.mapGraph.stats.orphanMapCount > 0 ||
            editor.mapGraph.stats.duplicateGroupCount > 0 ? (
            <span className="header-badge warning">
              {editor.mapGraph.stats.orphanMapCount +
                editor.mapGraph.stats.duplicateGroupCount}
            </span>
          ) : null}
        </button>
        <span className="header-separator" />
        <button
          type="button"
          className="header-button primary"
          onClick={onSave}
          disabled={saving}
        >
          {saving ? '保存中…' : '保存'}
        </button>
        <button type="button" className="header-button" onClick={onSaveAs}>
          另存为
        </button>
        <button type="button" className="header-button" onClick={onDownload}>
          下载
        </button>
        <a
          className="header-button external-link"
          href={DIALOGUE_EDITOR_URL}
          target="_blank"
          rel="noreferrer"
          title="打开对话编辑器"
        >
          对话编辑器 ↗
        </a>
        <a
          className="header-button external-link"
          href={DATA_EDITOR_URL}
          target="_blank"
          rel="noreferrer"
          title="打开数据表编辑器"
        >
          数据表 ↗
        </a>
      </div>

      <div className="header-right">
        <button
          type="button"
          className="icon-button"
          title="撤销 Ctrl+Z"
          onClick={() => editor.undo()}
          disabled={!editor.canUndo}
        >
          ↶
        </button>
        <button
          type="button"
          className="icon-button"
          title="重做 Ctrl+Shift+Z / Ctrl+Y"
          onClick={() => editor.redo()}
          disabled={!editor.canRedo}
        >
          ↷
        </button>
        <span className="header-separator" />
        <button
          type="button"
          className="icon-button"
          title="缩小"
          onClick={() => editor.zoomBy(1 / 1.2)}
        >
          −
        </button>
        <span className="zoom-label">{Math.round(editor.view.zoom * 100)}%</span>
        <button
          type="button"
          className="icon-button"
          title="放大"
          onClick={() => editor.zoomBy(1.2)}
        >
          +
        </button>
        <button
          type="button"
          className="header-button"
          title="适应窗口"
          onClick={() => editor.fitView()}
        >
          适应
        </button>
      </div>
    </header>
  );
}
