'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';

import type { MapMeta } from '@sylvie/types';

import { objectLayer, serializeMap } from '@/lib/map-utils';
import type {
  EditorTool,
  MapEditorReferences,
  MapFile,
  TiledMap,
  TilesetMeta,
} from '@/lib/types';
import { useEditor } from '@/lib/use-editor';

import { Inspector } from './Inspector';
import { LayersPanel } from './LayersPanel';
import { MapCanvas } from './MapCanvas';
import { MapIssuesPanel } from './MapIssuesPanel';
import { MapReferenceDatalists } from './MapReferenceDatalists';
import { NewMapDialog, SaveAsDialog } from './MapDialogs';
import { StatusBar } from './StatusBar';
import { TilePalette } from './TilePalette';
import { Toolbar } from './Toolbar';

interface EditorAppProps {
  initialMaps: MapFile[];
  initialMetaList: MapMeta[];
  tilesetMeta: TilesetMeta;
  initialReferences: MapEditorReferences;
  tilesetImageUrl: string;
}

interface SaveResponse {
  ok: boolean;
  fileName?: string;
  map?: TiledMap;
  meta?: MapMeta;
  error?: string;
}

const TOOL_KEYS: Record<string, EditorTool> = {
  b: 'brush',
  e: 'eraser',
  r: 'rect',
  g: 'fill',
  i: 'picker',
  c: 'collision',
  v: 'select',
  o: 'object',
};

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

function sanitizeFileName(name: string): string {
  const withoutExtension = name.replace(/\.json$/i, '').trim();
  const safe = withoutExtension.replace(/[^A-Za-z0-9_-]/g, '_');
  return `${safe || 'imported'}.json`;
}

export function EditorApp({
  initialMaps,
  initialMetaList,
  tilesetMeta,
  initialReferences,
  tilesetImageUrl,
}: EditorAppProps) {
  const editor = useEditor(
    initialMaps,
    initialMetaList,
    tilesetMeta,
    initialReferences,
  );
  const [saving, setSaving] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const queryHandled = useRef(false);

  // 支持从对话编辑器跳转：?map=village&object=npc_guard
  useEffect(() => {
    if (queryHandled.current) {
      return;
    }
    queryHandled.current = true;
    const params = new URLSearchParams(window.location.search);
    const mapId = params.get('map');
    const objectName = params.get('object');
    if (!mapId) {
      return;
    }
    const fileName = mapId.endsWith('.json') ? mapId : `${mapId}.json`;
    const file = editor.maps.find((entry) => entry.fileName === fileName);
    if (!file) {
      editor.notify(`未找到地图：${mapId}`);
      return;
    }
    const object = objectName
      ? objectLayer(file.map)?.objects.find((entry) => entry.name === objectName)
      : null;
    editor.loadFile(file);
    if (object) {
      editor.selectObject(object.id);
    }
  }, [editor]);

  const saveToRepo = useCallback(
    async (targetFileName: string): Promise<boolean> => {
      setSaving(true);
      try {
        const id = targetFileName.replace(/\.json$/i, '');
        const meta: MapMeta = {
          ...editor.mapMeta,
          id,
          width: editor.map.width,
          height: editor.map.height,
        };
        const response = await fetch('/api/maps', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: targetFileName,
            map: editor.map,
            meta,
          }),
        });
        const data = (await response.json()) as SaveResponse;
        if (
          !response.ok ||
          !data.ok ||
          !data.fileName ||
          !data.map ||
          !data.meta
        ) {
          throw new Error(data.error || `保存失败（HTTP ${response.status}）`);
        }
        editor.markSaved(data.fileName, data.map, data.meta);
        return true;
      } catch (error) {
        editor.notify(error instanceof Error ? error.message : '保存失败');
        return false;
      } finally {
        setSaving(false);
      }
    },
    [editor],
  );

  const importFile = useCallback(
    async (file: File): Promise<void> => {
      try {
        const text = await file.text();
        editor.importMap(text, sanitizeFileName(file.name));
      } catch (error) {
        editor.notify(error instanceof Error ? error.message : '读取文件失败');
      }
    },
    [editor],
  );

  useEffect(() => {
    document.title = `${editor.dirty ? '● ' : ''}${editor.fileName} · 月影地图编辑器`;
  }, [editor.dirty, editor.fileName]);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent): void => {
      if (!editor.dirty) {
        return;
      }
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [editor.dirty]);

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (isEditableTarget(event.target)) {
        return;
      }
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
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
      if (modifier && key === 's') {
        event.preventDefault();
        if (event.shiftKey) {
          setSaveAsOpen(true);
        } else {
          void saveToRepo(editor.fileName);
        }
        return;
      }
      if (modifier && key === 'o') {
        event.preventDefault();
        fileInputRef.current?.click();
        return;
      }
      if (modifier && key === 'n') {
        event.preventDefault();
        setNewOpen(true);
        return;
      }
      if (modifier && key === 'd') {
        if (editor.selectedObjectId !== null) {
          event.preventDefault();
          editor.duplicateSelectedObject();
        }
        return;
      }
      if (modifier) {
        return;
      }
      const tool = TOOL_KEYS[key];
      if (tool) {
        event.preventDefault();
        editor.setTool(tool);
        return;
      }
      if (key === 'delete' || key === 'backspace') {
        if (editor.selectedObjectId !== null) {
          event.preventDefault();
          editor.deleteSelectedObject();
        }
        return;
      }
      if (key === 'escape') {
        editor.selectObject(null);
      }
    };
    window.addEventListener('keydown', handler);
    return () => {
      window.removeEventListener('keydown', handler);
    };
  }, [editor, saveToRepo]);

  const download = (): void => {
    const blob = new Blob([serializeMap(editor.map)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = editor.fileName;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    editor.notify(`已导出 ${editor.fileName}`);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    const file = event.dataTransfer.files[0];
    if (file) {
      void importFile(file);
    }
  };

  return (
    <div
      className="map-editor-app"
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
    >
      <Toolbar
        editor={editor}
        saving={saving}
        onNew={() => setNewOpen(true)}
        onImport={() => fileInputRef.current?.click()}
        onSave={() => void saveToRepo(editor.fileName)}
        onSaveAs={() => setSaveAsOpen(true)}
        onDownload={download}
      />
      <main className="editor-body">
        <TilePalette editor={editor} tilesetImageUrl={tilesetImageUrl} />
        <div className="canvas-column">
          <MapCanvas editor={editor} tilesetImageUrl={tilesetImageUrl} />
        </div>
        <aside className="editor-panel right-panel">
          <LayersPanel editor={editor} />
          <MapIssuesPanel editor={editor} />
          <Inspector editor={editor} />
        </aside>
      </main>
      <StatusBar editor={editor} />
      <MapReferenceDatalists references={editor.references} />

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

      {newOpen ? (
        <NewMapDialog
          tilesetMeta={tilesetMeta}
          onCancel={() => setNewOpen(false)}
          onCreate={(input) => {
            editor.createNewMap(input);
            setNewOpen(false);
          }}
        />
      ) : null}
      {saveAsOpen ? (
        <SaveAsDialog
          defaultName={editor.fileName}
          existingNames={editor.maps.map((file) => file.fileName)}
          onCancel={() => setSaveAsOpen(false)}
          onSave={(name) => {
            setSaveAsOpen(false);
            void saveToRepo(name);
          }}
        />
      ) : null}
    </div>
  );
}
