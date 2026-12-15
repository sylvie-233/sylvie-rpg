'use client';

import type { DialogueEditorApi } from '@/lib/use-dialogue-editor';

const MAP_EDITOR_URL =
  process.env.NEXT_PUBLIC_MAP_EDITOR_URL ?? 'http://localhost:5175';

interface ToolbarProps {
  editor: DialogueEditorApi;
  saving: boolean;
  projectName?: string;
  onSave: () => void;
  onImport: () => void;
  onDownload: () => void;
  onPreview: () => void;
}

export function Toolbar({
  editor,
  saving,
  projectName,
  onSave,
  onImport,
  onDownload,
  onPreview,
}: ToolbarProps) {
  const nodeCount = editor.activeDialogue
    ? Object.keys(editor.activeDialogue.nodes).length
    : 0;
  const errorCount = editor.issues.filter((issue) => issue.severity === 'error').length;

  return (
    <header className="editor-header">
      <div className="brand">
        <div className="brand-mark">语</div>
        <div>
          <strong>对话编辑器</strong>
          <span>
            {projectName ? `${projectName} · ` : ''}
            {editor.activeId || '未选择对话'}
            {editor.dirty ? <i className="dirty-dot" title="有未保存修改" /> : null}
          </span>
        </div>
      </div>

      <div className="header-metrics">
        <span>{nodeCount} 节点</span>
        <span className={errorCount > 0 ? 'danger-text' : ''}>
          {errorCount > 0 ? `${errorCount} 错误` : '无错误'}
        </span>
      </div>

      <div className="header-actions">
        <button
          type="button"
          className="header-button primary"
          onClick={onSave}
          disabled={saving}
        >
          {saving ? '保存中…' : '保存'}
        </button>
        <button type="button" className="header-button" onClick={onImport}>
          导入 JSON
        </button>
        <button type="button" className="header-button" onClick={onDownload}>
          下载
        </button>
        <a
          className="header-button external-link"
          href={MAP_EDITOR_URL}
          target="_blank"
          rel="noreferrer"
          title="打开地图编辑器"
        >
          地图编辑器 ↗
        </a>
        <span className="header-separator" />
        <button
          type="button"
          className="icon-button"
          title="撤销 Ctrl+Z"
          disabled={!editor.canUndo}
          onClick={() => editor.undo()}
        >
          ↶
        </button>
        <button
          type="button"
          className="icon-button"
          title="重做 Ctrl+Shift+Z / Ctrl+Y"
          disabled={!editor.canRedo}
          onClick={() => editor.redo()}
        >
          ↷
        </button>
      </div>

      <div className="header-right">
        <button
          type="button"
          className="header-button preview-button"
          onClick={onPreview}
          title="从入口节点开始预览（Ctrl+Enter）"
        >
          ▶ 预览运行
        </button>
      </div>
    </header>
  );
}
