'use client';

import type { EditorApi } from '@/lib/use-editor';

interface ToolbarProps {
  editor: EditorApi;
  saving: boolean;
  onNew: () => void;
  onImport: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onDownload: () => void;
}

export function Toolbar({
  editor,
  saving,
  onNew,
  onImport,
  onSave,
  onSaveAs,
  onDownload,
}: ToolbarProps) {
  const currentMapExists = editor.maps.some(
    (file) => file.fileName === editor.fileName,
  );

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
              if (file) {
                editor.loadFile(file);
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
