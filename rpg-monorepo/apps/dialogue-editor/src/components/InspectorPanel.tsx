'use client';

import { useEffect } from 'react';

import type { DialogueEditorApi } from '@/lib/use-dialogue-editor';

import { DialogueSettings } from './DialogueSettings';
import { NodeInspector } from './NodeInspector';
import { PreviewPanel } from './PreviewPanel';

export type InspectorTab = 'node' | 'dialogue' | 'preview';

interface InspectorPanelProps {
  editor: DialogueEditorApi;
  tab: InspectorTab;
  onTab: (tab: InspectorTab) => void;
}

export function InspectorPanel({ editor, tab, onTab }: InspectorPanelProps) {
  useEffect(() => {
    if (editor.selectedNodeId) {
      onTab('node');
    }
  }, [editor.selectedNodeId, onTab]);

  return (
    <aside className="editor-panel right-panel">
      <div className="inspector-tabs">
        <button
          type="button"
          className={tab === 'node' ? 'active' : ''}
          onClick={() => onTab('node')}
        >
          节点
        </button>
        <button
          type="button"
          className={tab === 'dialogue' ? 'active' : ''}
          onClick={() => onTab('dialogue')}
        >
          对话
        </button>
        <button
          type="button"
          className={tab === 'preview' ? 'active' : ''}
          onClick={() => onTab('preview')}
        >
          预览
        </button>
      </div>
      <div className="inspector-scroll">
        {tab === 'node' ? <NodeInspector editor={editor} /> : null}
        {tab === 'dialogue' ? <DialogueSettings editor={editor} /> : null}
        {tab === 'preview' ? <PreviewPanel editor={editor} /> : null}
      </div>
    </aside>
  );
}
