'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';

import type { DialogueReferenceSets } from '@sylvie/rpg-content-tools';
import type { DialogueDef } from '@sylvie/types';

import type { DialogueReferences, DialogueUsage } from '@/lib/dialogue-model';
import { useDialogueEditor } from '@/lib/use-dialogue-editor';

import { DialogueGraph } from './DialogueGraph';
import { DialogueList } from './DialogueList';
import { InspectorPanel } from './InspectorPanel';
import type { InspectorTab } from './InspectorPanel';
import { ReferenceDatalists } from './ReferenceDatalists';
import { StatusBar } from './StatusBar';
import { Toolbar } from './Toolbar';

interface EditorAppProps {
  initialDialogues: Record<string, DialogueDef>;
  initialReferences: DialogueReferences;
  contentSets: DialogueReferenceSets;
  usages: Record<string, DialogueUsage[]>;
}

interface SaveResponse {
  ok: boolean;
  dialogues?: Record<string, DialogueDef>;
  error?: string;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  );
}

export function EditorApp({
  initialDialogues,
  initialReferences,
  contentSets,
  usages,
}: EditorAppProps) {
  const editor = useDialogueEditor(
    initialDialogues,
    initialReferences,
    contentSets,
    usages,
  );
  const [saving, setSaving] = useState(false);
  const [rightTab, setRightTab] = useState<InspectorTab>('node');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const queryHandled = useRef(false);

  // 支持从地图编辑器跳转：?dialogue=elder&node=first_1
  useEffect(() => {
    if (queryHandled.current) {
      return;
    }
    queryHandled.current = true;
    const params = new URLSearchParams(window.location.search);
    const dialogueId = params.get('dialogue');
    if (!dialogueId) {
      return;
    }
    if (!editor.dialogues[dialogueId]) {
      editor.notify(`未找到对话：${dialogueId}`);
      return;
    }
    editor.selectDialogue(dialogueId);
    const nodeId = params.get('node');
    if (nodeId) {
      editor.selectNode(nodeId);
    }
  }, [editor]);

  const save = useCallback(async (): Promise<boolean> => {
    setSaving(true);
    try {
      const response = await fetch('/api/dialogues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dialogues: editor.dialoguesForSave }),
      });
      const data = (await response.json()) as SaveResponse;
      if (!response.ok || !data.ok || !data.dialogues) {
        throw new Error(data.error || `保存失败（HTTP ${response.status}）`);
      }
      editor.markSaved(data.dialogues);
      return true;
    } catch (error) {
      editor.notify(error instanceof Error ? error.message : '保存失败');
      return false;
    } finally {
      setSaving(false);
    }
  }, [editor]);

  const importFile = useCallback(
    async (file: File): Promise<void> => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as unknown;
        if (editor.dirty && !window.confirm('导入会替换当前所有对话，确定继续？')) {
          return;
        }
        editor.importDialogues(parsed);
      } catch (error) {
        editor.notify(error instanceof Error ? error.message : '导入失败');
      }
    },
    [editor],
  );

  const download = (): void => {
    const blob = new Blob([`${JSON.stringify(editor.dialoguesForSave, null, 2)}\n`], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'dialogues.json';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    editor.notify('已导出 dialogues.json');
  };

  const startPreview = (): void => {
    setRightTab('preview');
    editor.startPreview();
  };

  useEffect(() => {
    document.title = `${editor.dirty ? '● ' : ''}月影对话编辑器`;
  }, [editor.dirty]);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent): void => {
      if (!editor.dirty) {
        return;
      }
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [editor.dirty]);

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (isEditableTarget(event.target)) {
        return;
      }
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (modifier && key === 's') {
        event.preventDefault();
        void save();
        return;
      }
      if (modifier && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          editor.redo();
        } else {
          editor.undo();
        }
        return;
      }
      if (modifier && key === 'y') {
        event.preventDefault();
        editor.redo();
        return;
      }
      if (modifier && event.key === 'Enter') {
        event.preventDefault();
        setRightTab('preview');
        editor.startPreview();
        return;
      }
      if (modifier) {
        return;
      }
      if ((key === 'delete' || key === 'backspace') && editor.selectedNodeId) {
        const nodeId = editor.selectedNodeId;
        event.preventDefault();
        if (window.confirm(`确定删除节点「${nodeId}」？`)) {
          editor.removeNode(nodeId);
        }
        return;
      }
      if (key === 'escape') {
        editor.selectNode(null);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [editor, save]);

  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    const file = event.dataTransfer.files[0];
    if (file) {
      void importFile(file);
    }
  };

  return (
    <div
      className="dialogue-editor-app"
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
    >
      <Toolbar
        editor={editor}
        saving={saving}
        onSave={() => void save()}
        onImport={() => fileInputRef.current?.click()}
        onDownload={download}
        onPreview={startPreview}
      />
      <main className="editor-body">
        <DialogueList editor={editor} />
        <div className="graph-column">
          <DialogueGraph editor={editor} />
        </div>
        <InspectorPanel editor={editor} tab={rightTab} onTab={setRightTab} />
      </main>
      <StatusBar editor={editor} />
      <ReferenceDatalists references={editor.references} />
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) {
            void importFile(file);
          }
        }}
      />
    </div>
  );
}
