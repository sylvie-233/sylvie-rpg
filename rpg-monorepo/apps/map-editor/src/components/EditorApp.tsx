'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';

import type { MapMeta } from '@sylvie/types';

import {
  combineVersions,
  getObjectString,
  objectLayer,
  serializeMap,
  splitVersions,
} from '@/lib/map-utils';
import type {
  DialogueDef,
  EditorTool,
  EditorVersions,
  MapEditorReferences,
  MapFile,
  TiledMap,
  TiledObject,
  TilesetMeta,
} from '@/lib/types';
import { useEditor } from '@/lib/use-editor';

import { Inspector } from './Inspector';
import { LayersPanel } from './LayersPanel';
import { MapCanvas } from './MapCanvas';
import { MapGraphDialog } from './MapGraphDialog';
import type { MapGraphOpenRequest } from './MapGraphDialog';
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
  initialVersions: EditorVersions;
  initialDialogues?: Record<string, DialogueDef>;
  tilesetImageUrl: string;
  mapsPathLabel?: string;
}

function fileId(fileName: string): string {
  return fileName.replace(/\.json$/i, '');
}

interface SaveResponse {
  ok: boolean;
  fileName?: string;
  map?: TiledMap;
  meta?: MapMeta;
  version?: string;
  mapVersion?: string;
  metaVersion?: string;
  error?: string;
  code?: string;
  issues?: unknown[];
}

const TOOL_KEYS: Record<string, EditorTool> = {
  b: 'brush',
  e: 'eraser',
  r: 'rect',
  g: 'fill',
  i: 'picker',
  c: 'collision',
  m: 'tile-select',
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
  initialVersions,
  initialDialogues,
  tilesetImageUrl,
  mapsPathLabel = 'contents/<game>/game/assets/maps',
}: EditorAppProps) {
  const editor = useEditor(
    initialMaps,
    initialMetaList,
    tilesetMeta,
    initialReferences,
    initialDialogues,
  );
  const [, setVersions] = useState<EditorVersions>(initialVersions);
  const versionsRef = useRef<EditorVersions>(initialVersions);
  const [saving, setSaving] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [graphOpen, setGraphOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const queryHandled = useRef(false);

  const rememberSavedVersion = useCallback(
    (savedFileName: string, mapVersion: string, metaVersion: string) => {
      setVersions((previous) => {
        const next: EditorVersions = {
          metaVersion,
          mapFiles: {
            ...previous.mapFiles,
            [savedFileName]: mapVersion,
          },
        };
        versionsRef.current = next;
        return next;
      });
    },
    [],
  );

  const confirmDiscard = useCallback((): boolean => {
    if (!editor.dirty) {
      return true;
    }
    return window.confirm('当前地图有未保存的修改，确定放弃这些修改吗？');
  }, [editor.dirty]);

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
    if (!confirmDiscard()) {
      return;
    }
    const object = objectName
      ? objectLayer(file.map)?.objects.find((entry) => entry.name === objectName)
      : null;
    editor.loadFile(file);
    if (object) {
      editor.selectObject(object.id);
    }
  }, [confirmDiscard, editor]);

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
        const baseMapVersion =
          versionsRef.current.mapFiles[targetFileName] ?? 'missing';
        const baseVersion = combineVersions(
          baseMapVersion,
          versionsRef.current.metaVersion,
        );
        const response = await fetch('/api/maps', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: targetFileName,
            map: editor.map,
            meta,
            baseVersion,
          }),
        });
        const data = (await response.json()) as SaveResponse;
        if (response.status === 409 || data.code === 'VERSION_CONFLICT') {
          const message =
            data.error || '内容文件已被其它编辑器或标签页修改，请刷新后重试';
          editor.notify(message);
          if (
            typeof window !== 'undefined' &&
            window.confirm(`${message}\n\n是否刷新页面以加载最新内容？`)
          ) {
            window.location.reload();
          }
          return false;
        }
        if (
          !response.ok ||
          !data.ok ||
          !data.fileName ||
          !data.map ||
          !data.meta
        ) {
          throw new Error(data.error || `保存失败（HTTP ${response.status}）`);
        }
        if (data.mapVersion && data.metaVersion) {
          rememberSavedVersion(data.fileName, data.mapVersion, data.metaVersion);
        } else if (data.version) {
          const parsed = splitVersions(data.version);
          if (parsed) {
            rememberSavedVersion(data.fileName, parsed.mapVersion, parsed.metaVersion);
          }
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
    [editor, rememberSavedVersion],
  );

  const importFile = useCallback(
    async (file: File): Promise<void> => {
      if (!confirmDiscard()) {
        return;
      }
      try {
        const text = await file.text();
        editor.importMap(text, sanitizeFileName(file.name));
      } catch (error) {
        editor.notify(error instanceof Error ? error.message : '读取文件失败');
      }
    },
    [confirmDiscard, editor],
  );

  const openFile = useCallback(
    (file: MapFile): boolean => {
      if (!confirmDiscard()) {
        return false;
      }
      editor.loadFile(file);
      return true;
    },
    [confirmDiscard, editor],
  );

  const findGraphTarget = useCallback(
    (mapToInspect: TiledMap, request?: MapGraphOpenRequest): TiledObject | null => {
      if (!request) {
        return null;
      }
      const objects = objectLayer(mapToInspect)?.objects ?? [];
      if (request.objectId !== undefined) {
        const byId = objects.find((object) => object.id === request.objectId);
        if (byId) {
          return byId;
        }
      }
      if (request.objectName !== undefined) {
        return objects.find((object) => object.name === request.objectName) ?? null;
      }
      if (request.returnFromMapId) {
        const sourceSpawns = new Set(
          editor.mapGraph.nodes.find(
            (node) => node.mapId === request.returnFromMapId,
          )?.spawnNames ?? [],
        );
        const candidates = objects.filter(
          (object) =>
            object.type === 'transition' &&
            getObjectString(object, 'targetMap') === request.returnFromMapId,
        );
        return (
          candidates.find((object) =>
            sourceSpawns.has(getObjectString(object, 'targetSpawn')),
          ) ??
          candidates[0] ??
          null
        );
      }
      return null;
    },
    [editor.mapGraph],
  );

  const openGraphMap = useCallback(
    (mapId: string, request?: MapGraphOpenRequest): boolean => {
      const currentId = fileId(editor.fileName);
      if (mapId === currentId) {
        const target = findGraphTarget(editor.map, request);
        if (target) {
          editor.selectObject(target.id);
          editor.notify(`已选中 ${target.name || '(未命名)'}`);
        }
        setGraphOpen(false);
        return true;
      }
      const file = editor.maps.find((entry) => fileId(entry.fileName) === mapId);
      if (!file) {
        editor.notify(`未找到地图：${mapId}`);
        return false;
      }
      if (!confirmDiscard()) {
        return false;
      }
      editor.loadFile(file);
      const target = findGraphTarget(file.map, request);
      if (target) {
        editor.selectObject(target.id);
        editor.notify(
          `已打开 ${file.fileName} 并选中 ${target.name || '(未命名)'}`,
        );
      }
      setGraphOpen(false);
      return true;
    },
    [confirmDiscard, editor, findGraphTarget],
  );

  const requestNew = useCallback(() => {
    if (!confirmDiscard()) {
      return;
    }
    setNewOpen(true);
  }, [confirmDiscard]);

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
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      // 地图连接弹窗打开时只响应 Esc 关闭，避免快捷键穿透到画布
      if (graphOpen) {
        if (key === 'escape') {
          event.preventDefault();
          setGraphOpen(false);
        }
        return;
      }
      // 工具内保存：即使焦点在输入框中也拦截并保存
      if (modifier && key === 's') {
        event.preventDefault();
        if (event.shiftKey) {
          setSaveAsOpen(true);
        } else {
          void saveToRepo(editor.fileName);
        }
        return;
      }
      if (isEditableTarget(event.target)) {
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
      if (modifier && key === 'o') {
        event.preventDefault();
        fileInputRef.current?.click();
        return;
      }
      if (modifier && key === 'n') {
        event.preventDefault();
        requestNew();
        return;
      }
      if (modifier && key === 'd') {
        if (editor.selectedObjectId !== null) {
          event.preventDefault();
          editor.duplicateSelectedObject();
        }
        return;
      }
      if (modifier && key === 'c') {
        if (editor.copySelection()) {
          event.preventDefault();
        }
        return;
      }
      if (modifier && key === 'x') {
        if (editor.cutSelection()) {
          event.preventDefault();
        }
        return;
      }
      if (modifier && key === 'v') {
        if (editor.enterPasteMode()) {
          event.preventDefault();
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
        if (editor.tool === 'tile-select' && editor.tileSelection) {
          event.preventDefault();
          editor.clearSelectedTiles();
          return;
        }
        if (editor.selectedObjectId !== null) {
          event.preventDefault();
          editor.deleteSelectedObject();
          return;
        }
        if (editor.tileSelection) {
          event.preventDefault();
          editor.clearSelectedTiles();
        }
        return;
      }
      if (key === 'escape') {
        if (editor.pasteMode) {
          editor.exitPasteMode();
          return;
        }
        if (editor.tileSelection) {
          editor.clearTileSelection();
          return;
        }
        editor.selectObject(null);
      }
    };
    window.addEventListener('keydown', handler);
    return () => {
      window.removeEventListener('keydown', handler);
    };
  }, [editor, graphOpen, requestNew, saveToRepo]);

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
        onNew={requestNew}
        onOpenFile={openFile}
        onOpenGraph={() => setGraphOpen(true)}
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
          mapsPath={mapsPathLabel}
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
      {graphOpen ? (
        <MapGraphDialog
          editor={editor}
          onClose={() => setGraphOpen(false)}
          onOpenMap={openGraphMap}
        />
      ) : null}
    </div>
  );
}
