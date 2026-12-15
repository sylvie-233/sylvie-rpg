'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';

import type { DialogueReferenceSets } from '@sylvie/rpg-content-tools';
import type { DialogueDef } from '@sylvie/types';

import type {
  DialogueReferences,
  DialogueUsage,
  PreviewDefinitions,
} from '@/lib/dialogue-model';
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
  initialVersion: string;
  initialReferences: DialogueReferences;
  contentSets: DialogueReferenceSets;
  previewDefinitions: PreviewDefinitions;
  usages: Record<string, DialogueUsage[]>;
  projectName?: string;
}

interface SaveResponse {
  ok: boolean;
  dialogues?: Record<string, DialogueDef>;
  version?: string;
  error?: string;
  conflict?: boolean;
  currentVersion?: string;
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
  initialVersion,
  initialReferences,
  contentSets,
  previewDefinitions,
  usages,
  projectName,
}: EditorAppProps) {
  const editor = useDialogueEditor(
    initialDialogues,
    initialReferences,
    contentSets,
    usages,
    previewDefinitions,
  );
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(initialVersion);
  const [rightTab, setRightTab] = useState<InspectorTab>('node');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const queryHandled = useRef(false);
  const versionRef = useRef(initialVersion);
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const savingRef = useRef(false);

  // 支持从地图编辑器跳转：?dialogue=intro&node=start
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
    if (savingRef.current) {
      return false;
    }
    const current = editorRef.current;
    const snapshot = current.dialoguesForSave;
    const saveRevision = current.getRevision();
    const baseVersion = versionRef.current;
    savingRef.current = true;
    setSaving(true);
    try {
      const response = await fetch('/api/dialogues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dialogues: snapshot, baseVersion }),
      });
      let data: SaveResponse;
      try {
        data = (await response.json()) as SaveResponse;
      } catch {
        data = { ok: false, error: `保存失败（HTTP ${response.status}）` };
      }
      if (response.status === 409 || data.conflict) {
        const message = data.error || '对话文件已被其它编辑器或标签页修改。';
        if (
          window.confirm(
            `${message}\n\n是否重新加载最新内容？未保存的修改将丢失。`,
          )
        ) {
          window.location.reload();
        } else {
          editorRef.current.notify('保存冲突：请刷新页面后再保存');
        }
        return false;
      }
      if (!response.ok || !data.ok || !data.dialogues || !data.version) {
        throw new Error(data.error || `保存失败（HTTP ${response.status}）`);
      }
      versionRef.current = data.version;
      setVersion(data.version);
      const latest = editorRef.current;
      if (latest.getRevision() === saveRevision) {
        latest.markSaved(data.dialogues);
      } else {
        latest.notify('已保存，但保存期间有新编辑，当前修改已保留');
      }
      return true;
    } catch (error) {
      editorRef.current.notify(error instanceof Error ? error.message : '保存失败');
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, []);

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
    document.title = `${editor.dirty ? '● ' : ''}${projectName ? `${projectName} ` : ''}对话编辑器`;
  }, [editor.dirty, projectName]);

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
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      // 保存与预览快捷键在输入框聚焦时也必须生效
      if (modifier && key === 's') {
        event.preventDefault();
        void save();
        return;
      }
      if (modifier && event.key === 'Enter') {
        event.preventDefault();
        setRightTab('preview');
        editorRef.current.startPreview();
        return;
      }
      if (isEditableTarget(event.target)) {
        return;
      }
      const current = editorRef.current;
      if (modifier && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          current.redo();
        } else {
          current.undo();
        }
        return;
      }
      if (modifier && key === 'y') {
        event.preventDefault();
        current.redo();
        return;
      }
      if (modifier) {
        return;
      }
      if (
        (key === 'delete' || key === 'backspace') &&
        current.selectedNodeId
      ) {
        const nodeId = current.selectedNodeId;
        event.preventDefault();
        if (window.confirm(`确定删除节点「${nodeId}」？`)) {
          current.removeNode(nodeId);
        }
        return;
      }
      if (key === 'escape') {
        current.selectNode(null);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [save]);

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
        {...(projectName ? { projectName } : {})}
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
      <StatusBar editor={editor} version={version} />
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
