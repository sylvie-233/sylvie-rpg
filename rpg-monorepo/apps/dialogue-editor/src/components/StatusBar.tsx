'use client';

import { dialogueStats } from '@/lib/dialogue-model';
import type { DialogueEditorApi } from '@/lib/use-dialogue-editor';

export function StatusBar({
  editor,
  version,
}: {
  editor: DialogueEditorApi;
  version?: string;
}) {
  const dialogueCount = Object.keys(editor.dialogues).length;
  const stats = editor.activeDialogue ? dialogueStats(editor.activeDialogue) : null;

  return (
    <footer className="editor-status">
      <div className="status-group">
        <span>对话 {dialogueCount}</span>
        {version ? (
          <span title={`文件版本 ${version}`}>版本 {version.slice(0, 8)}</span>
        ) : null}
        <span>节点 {stats?.nodes ?? 0}</span>
        {stats ? (
          <>
            <span>分支 {stats.branches}</span>
            <span>结局 {stats.endings}</span>
            <span>字数 {stats.characters}</span>
            <span>标签 {stats.tags}</span>
            {stats.unreachable > 0 ? (
              <span className="status-warning">不可达 {stats.unreachable}</span>
            ) : null}
          </>
        ) : null}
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
