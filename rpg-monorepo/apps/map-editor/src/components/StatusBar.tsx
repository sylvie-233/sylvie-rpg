'use client';

import type { EditorApi } from '@/lib/use-editor';

interface StatusBarProps {
  editor: EditorApi;
}

export function StatusBar({ editor }: StatusBarProps) {
  return (
    <footer className="editor-status">
      <div className="status-group">
        <span>
          光标{' '}
          {editor.cursor ? `${editor.cursor.x}, ${editor.cursor.y}` : '—'}
        </span>
        <span>图层 {editor.activeLayer}</span>
        <span>
          图块 {editor.selectedTileMeta?.name ?? '—'}
          {editor.selectedTileMeta?.solid ? ' · 阻挡' : ''}
        </span>
        <span>
          地图 {editor.map.width} × {editor.map.height}
        </span>
        <span>缩放 {Math.round(editor.view.zoom * 100)}%</span>
      </div>
      <div className={`status-message${editor.message ? ' active' : ''}`}>
        {editor.message || 'B/E/R/G/I/C/V/O 切换工具 · Ctrl+S 保存 · 空格拖动'}
      </div>
    </footer>
  );
}
