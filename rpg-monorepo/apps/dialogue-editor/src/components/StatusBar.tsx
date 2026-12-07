'use client';

import type { DialogueEditorApi } from '@/lib/use-dialogue-editor';

export function StatusBar({ editor }: { editor: DialogueEditorApi }) {
  const dialogueCount = Object.keys(editor.dialogues).length;
  const nodeCount = editor.activeDialogue
    ? Object.keys(editor.activeDialogue.nodes).length
    : 0;

  return (
    <footer className="editor-status">
      <div className="status-group">
        <span>对话 {dialogueCount}</span>
        <span>节点 {nodeCount}</span>
        <span>选中 {editor.selectedNodeId ?? '—'}</span>
        {editor.previewActive ? (
          <span className="preview-status">
            预览中 {editor.previewNodeId ?? '已结束'}
          </span>
        ) : null}
      </div>
      <div className={`status-message${editor.message ? ' active' : ''}`}>
        {editor.message ||
          'Ctrl+S 保存 · Ctrl+Z 撤销 · Ctrl+Enter 预览 · 拖动右侧端口连线'}
      </div>
    </footer>
  );
}
