'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { validateDialogueReferences } from '@sylvie/rpg-content-tools';
import type { DialogueReferenceSets } from '@sylvie/rpg-content-tools';
import type {
  DialogueChoiceDef,
  DialogueCondition,
  DialogueDef,
  DialogueNodeDef,
  GameEffect,
} from '@sylvie/types';

import {
  advancePreview,
  autoLayout,
  choosePreview,
  cloneDialogues,
  collectReferences,
  createEmptyDialogue,
  createPreviewResources,
  deleteNode as deleteNodeFromDialogue,
  duplicateNode as duplicateNodeInDialogue,
  mergeReferences,
  nextDialogueId,
  nextNodeId,
  normalizeDialogues,
  renameNode as renameNodeInDialogue,
  resolveLayout,
  startPreview,
  validateDialogues,
  visibleChoices,
} from './dialogue-model';
import type {
  DialogueIssue,
  DialogueReferences,
  DialogueUsage,
  NodePosition,
  PreviewResources,
  PreviewResult,
} from './dialogue-model';

const HISTORY_LIMIT = 100;

interface Snapshot {
  dialogues: Record<string, DialogueDef>;
  activeId: string;
  selectedNodeId: string | null;
}

interface InitialState {
  dialogues: Record<string, DialogueDef>;
  activeId: string;
  references: DialogueReferences;
  contentSets: DialogueReferenceSets;
  usages: Record<string, DialogueUsage[]>;
}

function buildInitial(
  dialogues: Record<string, DialogueDef>,
  references: DialogueReferences,
  contentSets: DialogueReferenceSets,
  usages: Record<string, DialogueUsage[]>,
): InitialState {
  const ids = Object.keys(dialogues).sort();
  const activeId = ids.includes('elder') ? 'elder' : (ids[0] ?? '');
  return { dialogues, activeId, references, contentSets, usages };
}

export interface DialogueEditorApi {
  dialogues: Record<string, DialogueDef>;
  dialoguesForSave: Record<string, DialogueDef>;
  activeId: string;
  activeDialogue: DialogueDef | null;
  selectedNodeId: string | null;
  selectedNode: DialogueNodeDef | null;
  graphPositions: Record<string, NodePosition>;
  issues: DialogueIssue[];
  issuesByNode: Map<string, DialogueIssue[]>;
  references: DialogueReferences;
  activeReferences: DialogueReferences;
  usages: Record<string, DialogueUsage[]>;
  activeUsages: DialogueUsage[];
  preview: PreviewResult | null;
  previewActive: boolean;
  previewResources: PreviewResources;
  previewNodeId: string | null;
  previewChoices: DialogueChoiceDef[];
  canUndo: boolean;
  canRedo: boolean;
  dirty: boolean;
  message: string;
  selectDialogue: (id: string) => void;
  selectNode: (id: string | null) => void;
  updateDialogue: (patch: Partial<Pick<DialogueDef, 'speaker' | 'portrait' | 'entry'>>) => void;
  renameDialogue: (id: string) => void;
  setEntry: (nodeId: string) => void;
  updateNode: (nodeId: string, mutator: (node: DialogueNodeDef) => boolean | void) => void;
  renameNode: (nodeId: string, newId: string) => void;
  duplicateNode: (nodeId: string) => void;
  removeNode: (nodeId: string) => void;
  addNode: (position?: NodePosition) => void;
  addChoice: (nodeId: string) => void;
  updateChoice: (nodeId: string, index: number, patch: Partial<DialogueChoiceDef>) => void;
  removeChoice: (nodeId: string, index: number) => void;
  moveChoice: (nodeId: string, index: number, direction: -1 | 1) => void;
  setNodeCondition: (nodeId: string, condition: DialogueCondition | undefined) => void;
  setNodeEffects: (nodeId: string, effects: GameEffect[]) => void;
  setChoiceCondition: (
    nodeId: string,
    index: number,
    condition: DialogueCondition | undefined,
  ) => void;
  setChoiceEffects: (nodeId: string, index: number, effects: GameEffect[]) => void;
  addDialogue: () => void;
  duplicateDialogue: () => void;
  removeDialogue: () => void;
  setGraphPositions: (positions: Record<string, NodePosition>) => void;
  commitGraphPositions: () => void;
  beginNodeDrag: () => void;
  autoArrange: () => Record<string, NodePosition>;
  undo: () => void;
  redo: () => void;
  markSaved: (dialogues: Record<string, DialogueDef>) => void;
  importDialogues: (raw: unknown) => void;
  startPreview: () => void;
  stopPreview: () => void;
  advancePreview: () => void;
  choosePreview: (index: number) => void;
  updatePreviewResources: (updater: (previous: PreviewResources) => PreviewResources) => void;
  notify: (text: string) => void;
}

export function useDialogueEditor(
  initialDialogues: Record<string, DialogueDef>,
  initialReferences: DialogueReferences,
  contentSets: DialogueReferenceSets,
  initialUsages: Record<string, DialogueUsage[]>,
): DialogueEditorApi {
  const [initial] = useState(() =>
    buildInitial(initialDialogues, initialReferences, contentSets, initialUsages),
  );
  const [dialogues, setDialoguesState] = useState<Record<string, DialogueDef>>(
    initial.dialogues,
  );
  const [activeId, setActiveIdState] = useState(initial.activeId);
  const [selectedNodeId, setSelectedNodeIdState] = useState<string | null>(() => {
    const dialogue = initial.dialogues[initial.activeId];
    return dialogue?.entry ?? null;
  });
  const [graphPositions, setGraphPositionsState] = useState<Record<string, NodePosition>>(
    () => {
      const dialogue = initial.dialogues[initial.activeId];
      return dialogue ? resolveLayout(dialogue) : {};
    },
  );
  const [undoStack, setUndoStack] = useState<Snapshot[]>([]);
  const [redoStack, setRedoStack] = useState<Snapshot[]>([]);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState('');
  const [previewResources, setPreviewResourcesState] = useState<PreviewResources>(
    createPreviewResources,
  );
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewActive, setPreviewActive] = useState(false);

  const dialoguesRef = useRef(dialogues);
  const activeIdRef = useRef(activeId);
  const selectedNodeIdRef = useRef(selectedNodeId);
  const graphPositionsRef = useRef(graphPositions);
  const messageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewActiveRef = useRef(previewActive);

  const syncRefs = useCallback(
    (
      nextDialogues: Record<string, DialogueDef>,
      nextActiveId: string,
      nextSelected: string | null,
    ) => {
      dialoguesRef.current = nextDialogues;
      activeIdRef.current = nextActiveId;
      selectedNodeIdRef.current = nextSelected;
    },
    [],
  );

  const notify = useCallback((text: string) => {
    setMessage(text);
    if (messageTimer.current) {
      clearTimeout(messageTimer.current);
    }
    messageTimer.current = setTimeout(() => setMessage(''), 3500);
  }, []);

  useEffect(
    () => () => {
      if (messageTimer.current) {
        clearTimeout(messageTimer.current);
      }
    },
    [],
  );

  useEffect(() => {
    previewActiveRef.current = previewActive;
  }, [previewActive]);

  const pushHistory = useCallback(() => {
    const snapshot: Snapshot = {
      dialogues: cloneDialogues(dialoguesRef.current),
      activeId: activeIdRef.current,
      selectedNodeId: selectedNodeIdRef.current,
    };
    setUndoStack((stack) => [...stack.slice(-(HISTORY_LIMIT - 1)), snapshot]);
    setRedoStack([]);
  }, []);

  const stopPreviewInternal = useCallback(() => {
    setPreview(null);
    setPreviewActive(false);
    previewActiveRef.current = false;
  }, []);

  const adopt = useCallback(
    (
      nextDialogues: Record<string, DialogueDef>,
      nextActiveId: string,
      nextSelected: string | null,
      recordHistory: boolean,
    ) => {
      if (recordHistory) {
        pushHistory();
      }
      syncRefs(nextDialogues, nextActiveId, nextSelected);
      setDialoguesState(nextDialogues);
      setActiveIdState(nextActiveId);
      setSelectedNodeIdState(nextSelected);
      setDirty(true);
      if (previewActiveRef.current) {
        stopPreviewInternal();
      }
    },
    [pushHistory, stopPreviewInternal, syncRefs],
  );

  const mutateActive = useCallback(
    (mutator: (dialogue: DialogueDef) => boolean, recordHistory = true): boolean => {
      const currentId = activeIdRef.current;
      const next = cloneDialogues(dialoguesRef.current);
      const dialogue = next[currentId];
      if (!dialogue || !mutator(dialogue)) {
        return false;
      }
      adopt(next, currentId, selectedNodeIdRef.current, recordHistory);
      return true;
    },
    [adopt],
  );

  const selectDialogue = useCallback(
    (id: string) => {
      const dialogue = dialoguesRef.current[id];
      if (!dialogue) {
        return;
      }
      const selected = dialogue.entry || null;
      syncRefs(dialoguesRef.current, id, selected);
      setActiveIdState(id);
      setSelectedNodeIdState(selected);
      setGraphPositionsState(resolveLayout(dialogue));
      stopPreviewInternal();
    },
    [stopPreviewInternal, syncRefs],
  );

  const selectNode = useCallback(
    (id: string | null) => {
      selectedNodeIdRef.current = id;
      setSelectedNodeIdState(id);
    },
    [],
  );

  const updateDialogue = useCallback(
    (patch: Partial<Pick<DialogueDef, 'speaker' | 'portrait' | 'entry'>>) => {
      mutateActive((dialogue) => {
        if ('speaker' in patch) {
          dialogue.speaker = patch.speaker;
        }
        if ('portrait' in patch) {
          dialogue.portrait = patch.portrait;
        }
        if ('entry' in patch && patch.entry !== undefined) {
          dialogue.entry = patch.entry;
        }
        return true;
      });
    },
    [mutateActive],
  );

  const renameDialogue = useCallback(
    (requested: string) => {
      const currentId = activeIdRef.current;
      const newId = requested.trim();
      if (!newId || newId === currentId) {
        return;
      }
      if (!/^[A-Za-z0-9_-]+$/.test(newId)) {
        notify('对话 ID 只能包含字母、数字、下划线和短横线');
        return;
      }
      if (dialoguesRef.current[newId]) {
        notify(`对话 ID「${newId}」已存在`);
        return;
      }
      const next = cloneDialogues(dialoguesRef.current);
      const dialogue = next[currentId];
      if (!dialogue) {
        return;
      }
      delete next[currentId];
      dialogue.id = newId;
      next[newId] = dialogue;
      adopt(next, newId, selectedNodeIdRef.current, true);
      const usageCount = initial.usages[currentId]?.length ?? 0;
      notify(
        `对话 ID 已改为 ${newId}${
          usageCount > 0 ? `；${usageCount} 个地图对象仍引用旧 ID` : ''
        }`,
      );
    },
    [adopt, initial.usages, notify],
  );

  const setEntry = useCallback(
    (nodeId: string) => {
      if (!dialoguesRef.current[activeIdRef.current]?.nodes[nodeId]) {
        return;
      }
      mutateActive((dialogue) => {
        dialogue.entry = nodeId;
        return true;
      });
      notify(`入口节点已设为 ${nodeId}`);
    },
    [mutateActive, notify],
  );

  const updateNode = useCallback(
    (nodeId: string, mutator: (node: DialogueNodeDef) => boolean | void) => {
      mutateActive((dialogue) => {
        const node = dialogue.nodes[nodeId];
        if (!node) {
          return false;
        }
        const result = mutator(node);
        return result !== false;
      });
    },
    [mutateActive],
  );

  const renameNode = useCallback(
    (nodeId: string, newId: string) => {
      const dialogue = dialoguesRef.current[activeIdRef.current];
      if (!dialogue) {
        return;
      }
      const result = renameNodeInDialogue(dialogue, nodeId, newId);
      if (result.error) {
        notify(result.error);
        return;
      }
      if (result.nodeId === nodeId) {
        return;
      }
      const next = cloneDialogues(dialoguesRef.current);
      next[activeIdRef.current] = result.dialogue;
      adopt(next, activeIdRef.current, result.nodeId, true);
      setGraphPositionsState((previous) => {
        const positions = { ...previous };
        if (positions[nodeId]) {
          positions[result.nodeId] = positions[nodeId];
          delete positions[nodeId];
        }
        return positions;
      });
    },
    [adopt, notify],
  );

  const duplicateNode = useCallback(
    (nodeId: string) => {
      const dialogue = dialoguesRef.current[activeIdRef.current];
      if (!dialogue) {
        return;
      }
      const result = duplicateNodeInDialogue(dialogue, nodeId);
      if (result.newId === nodeId) {
        return;
      }
      const next = cloneDialogues(dialoguesRef.current);
      next[activeIdRef.current] = result.dialogue;
      adopt(next, activeIdRef.current, result.newId, true);
      setGraphPositionsState((previous) => ({
        ...previous,
        [result.newId]:
          result.dialogue.layout?.[result.newId] ??
          previous[nodeId] ?? { x: 120, y: 120 },
      }));
      notify(`已复制节点 ${result.newId}`);
    },
    [adopt, notify],
  );

  const removeNode = useCallback(
    (nodeId: string) => {
      const dialogue = dialoguesRef.current[activeIdRef.current];
      if (!dialogue?.nodes[nodeId]) {
        return;
      }
      const next = cloneDialogues(dialoguesRef.current);
      next[activeIdRef.current] = deleteNodeFromDialogue(dialogue, nodeId);
      const selected =
        selectedNodeIdRef.current === nodeId
          ? next[activeIdRef.current]?.entry ?? null
          : selectedNodeIdRef.current;
      adopt(next, activeIdRef.current, selected, true);
      setGraphPositionsState((previous) => {
        const positions = { ...previous };
        delete positions[nodeId];
        return positions;
      });
      notify('节点已删除，所有指向它的连线已清除');
    },
    [adopt, notify],
  );

  const addNode = useCallback(
    (position?: NodePosition) => {
      const current = dialoguesRef.current[activeIdRef.current];
      if (!current) {
        return;
      }
      const selected = selectedNodeIdRef.current;
      const desired = position ??
        (selected && graphPositionsRef.current[selected]
          ? {
              x: graphPositionsRef.current[selected].x + 380,
              y: graphPositionsRef.current[selected].y,
            }
          : { x: 120, y: 120 });
      // 避免新节点与同层已有节点重叠
      const basePosition = { ...desired };
      const existingPositions = Object.entries(graphPositionsRef.current).filter(
        ([nodeId]) => nodeId !== selected,
      );
      for (let attempt = 0; attempt < 24; attempt += 1) {
        const collides = existingPositions.some(
          ([, pos]) =>
            Math.abs(pos.x - basePosition.x) < 320 &&
            Math.abs(pos.y - basePosition.y) < 200,
        );
        if (!collides) {
          break;
        }
        basePosition.y += 220;
        if (attempt % 5 === 4) {
          basePosition.x += 380;
          basePosition.y = desired.y;
        }
      }
      let newNodeId = '';
      const next = cloneDialogues(dialoguesRef.current);
      const dialogue = next[activeIdRef.current];
      if (!dialogue) {
        return;
      }
      newNodeId = nextNodeId(dialogue, 'node');
      dialogue.nodes[newNodeId] = { text: '新对话' };
      dialogue.layout = {
        ...(dialogue.layout ?? {}),
        [newNodeId]: basePosition,
      };
      if (selected) {
        const source = dialogue.nodes[selected];
        if (source && (!source.choices || source.choices.length === 0) && !source.next) {
          source.next = newNodeId;
        }
      }
      adopt(next, activeIdRef.current, newNodeId, true);
      setGraphPositionsState((previous) => ({
        ...previous,
        [newNodeId]: basePosition,
      }));
      notify(`已添加节点 ${newNodeId}`);
    },
    [adopt, notify],
  );

  const addChoice = useCallback(
    (nodeId: string) => {
      updateNode(nodeId, (node) => {
        node.choices = [
          ...(node.choices ?? []),
          { label: `选项 ${(node.choices?.length ?? 0) + 1}` },
        ];
      });
    },
    [updateNode],
  );

  const updateChoice = useCallback(
    (nodeId: string, index: number, patch: Partial<DialogueChoiceDef>) => {
      updateNode(nodeId, (node) => {
        const choice = node.choices?.[index];
        if (!choice) {
          return false;
        }
        Object.assign(choice, patch);
      });
    },
    [updateNode],
  );

  const removeChoice = useCallback(
    (nodeId: string, index: number) => {
      updateNode(nodeId, (node) => {
        if (!node.choices?.[index]) {
          return false;
        }
        node.choices.splice(index, 1);
        if (node.choices.length === 0) {
          delete node.choices;
        }
      });
    },
    [updateNode],
  );

  const moveChoice = useCallback(
    (nodeId: string, index: number, direction: -1 | 1) => {
      updateNode(nodeId, (node) => {
        const choices = node.choices;
        const target = index + direction;
        if (!choices || !choices[index] || !choices[target]) {
          return false;
        }
        const [choice] = choices.splice(index, 1);
        if (choice) {
          choices.splice(target, 0, choice);
        }
      });
    },
    [updateNode],
  );

  const setNodeCondition = useCallback(
    (nodeId: string, condition: DialogueCondition | undefined) => {
      updateNode(nodeId, (node) => {
        if (condition) {
          node.condition = condition;
        } else {
          delete node.condition;
        }
      });
    },
    [updateNode],
  );

  const setNodeEffects = useCallback(
    (nodeId: string, effects: GameEffect[]) => {
      updateNode(nodeId, (node) => {
        if (effects.length > 0) {
          node.effects = effects;
        } else {
          delete node.effects;
        }
      });
    },
    [updateNode],
  );

  const setChoiceCondition = useCallback(
    (nodeId: string, index: number, condition: DialogueCondition | undefined) => {
      updateChoice(nodeId, index, condition ? { condition } : { condition: undefined });
    },
    [updateChoice],
  );

  const setChoiceEffects = useCallback(
    (nodeId: string, index: number, effects: GameEffect[]) => {
      updateChoice(nodeId, index, {
        effects: effects.length > 0 ? effects : undefined,
      });
    },
    [updateChoice],
  );

  const addDialogue = useCallback(() => {
    const id = nextDialogueId(dialoguesRef.current);
    const next = cloneDialogues(dialoguesRef.current);
    const dialogue = createEmptyDialogue(id);
    next[id] = dialogue;
    adopt(next, id, dialogue.entry, true);
    setGraphPositionsState(resolveLayout(dialogue));
    notify(`已创建对话 ${id}`);
  }, [adopt, notify]);

  const duplicateDialogue = useCallback(() => {
    const current = dialoguesRef.current[activeIdRef.current];
    if (!current) {
      return;
    }
    const id = nextDialogueId(dialoguesRef.current, `${activeIdRef.current}_copy`);
    const next = cloneDialogues(dialoguesRef.current);
    const copy = structuredClone(current);
    copy.id = id;
    next[id] = copy;
    adopt(next, id, copy.entry, true);
    setGraphPositionsState(resolveLayout(copy));
    notify(`已复制为 ${id}`);
  }, [adopt, notify]);

  const removeDialogue = useCallback(() => {
    const ids = Object.keys(dialoguesRef.current);
    if (ids.length <= 1) {
      notify('至少需要保留一个对话');
      return;
    }
    const currentId = activeIdRef.current;
    const next = cloneDialogues(dialoguesRef.current);
    delete next[currentId];
    const nextId = Object.keys(next).sort()[0] ?? '';
    const dialogue = nextId ? next[nextId] : null;
    adopt(next, nextId, dialogue?.entry ?? null, true);
    setGraphPositionsState(dialogue ? resolveLayout(dialogue) : {});
    notify(`已删除对话 ${currentId}`);
  }, [adopt, notify]);

  const setGraphPositions = useCallback((positions: Record<string, NodePosition>) => {
    graphPositionsRef.current = positions;
    setGraphPositionsState(positions);
  }, []);

  const commitGraphPositions = useCallback(() => {
    const current = dialoguesRef.current[activeIdRef.current];
    if (!current) {
      return;
    }
    const next = cloneDialogues(dialoguesRef.current);
    const dialogue = next[activeIdRef.current];
    if (!dialogue) {
      return;
    }
    dialogue.layout = { ...graphPositionsRef.current };
    syncRefs(next, activeIdRef.current, selectedNodeIdRef.current);
    setDialoguesState(next);
    setDirty(true);
  }, [syncRefs]);

  const beginNodeDrag = useCallback(() => {
    pushHistory();
  }, [pushHistory]);

  const autoArrange = useCallback((): Record<string, NodePosition> => {
    const current = dialoguesRef.current[activeIdRef.current];
    if (!current) {
      return {};
    }
    const positions = autoLayout(current);
    setGraphPositions(positions);
    const next = cloneDialogues(dialoguesRef.current);
    const dialogue = next[activeIdRef.current];
    if (dialogue) {
      dialogue.layout = positions;
      adopt(next, activeIdRef.current, selectedNodeIdRef.current, true);
    }
    notify('已重新自动排列节点');
    return positions;
  }, [adopt, notify, setGraphPositions]);

  const undo = useCallback(() => {
    const snapshot = undoStack[undoStack.length - 1];
    if (!snapshot) {
      return;
    }
    const current: Snapshot = {
      dialogues: cloneDialogues(dialoguesRef.current),
      activeId: activeIdRef.current,
      selectedNodeId: selectedNodeIdRef.current,
    };
    setUndoStack(undoStack.slice(0, -1));
    setRedoStack([...redoStack, current]);
    syncRefs(snapshot.dialogues, snapshot.activeId, snapshot.selectedNodeId);
    setDialoguesState(snapshot.dialogues);
    setActiveIdState(snapshot.activeId);
    setSelectedNodeIdState(snapshot.selectedNodeId);
    const dialogue = snapshot.dialogues[snapshot.activeId];
    setGraphPositionsState(dialogue ? resolveLayout(dialogue) : {});
    setDirty(true);
    stopPreviewInternal();
    notify('已撤销');
  }, [notify, redoStack, stopPreviewInternal, syncRefs, undoStack]);

  const redo = useCallback(() => {
    const snapshot = redoStack[redoStack.length - 1];
    if (!snapshot) {
      return;
    }
    const current: Snapshot = {
      dialogues: cloneDialogues(dialoguesRef.current),
      activeId: activeIdRef.current,
      selectedNodeId: selectedNodeIdRef.current,
    };
    setRedoStack(redoStack.slice(0, -1));
    setUndoStack([...undoStack, current]);
    syncRefs(snapshot.dialogues, snapshot.activeId, snapshot.selectedNodeId);
    setDialoguesState(snapshot.dialogues);
    setActiveIdState(snapshot.activeId);
    setSelectedNodeIdState(snapshot.selectedNodeId);
    const dialogue = snapshot.dialogues[snapshot.activeId];
    setGraphPositionsState(dialogue ? resolveLayout(dialogue) : {});
    setDirty(true);
    stopPreviewInternal();
    notify('已重做');
  }, [notify, redoStack, stopPreviewInternal, syncRefs, undoStack]);

  const markSaved = useCallback(
    (saved: Record<string, DialogueDef>) => {
      const active = saved[activeIdRef.current] ? activeIdRef.current : Object.keys(saved).sort()[0] ?? '';
      const selected =
        selectedNodeIdRef.current &&
        saved[active]?.nodes[selectedNodeIdRef.current]
          ? selectedNodeIdRef.current
          : saved[active]?.entry ?? null;
      syncRefs(saved, active, selected);
      setDialoguesState(saved);
      setActiveIdState(active);
      setSelectedNodeIdState(selected);
      const dialogue = saved[active];
      setGraphPositionsState(dialogue ? resolveLayout(dialogue) : {});
      setDirty(false);
      notify('对话已保存');
    },
    [notify, syncRefs],
  );

  const importDialogues = useCallback(
    (raw: unknown) => {
      try {
        const imported = normalizeDialogues(raw);
        if (Object.keys(imported).length === 0) {
          throw new Error('导入的对话为空');
        }
        pushHistory();
        const ids = Object.keys(imported).sort();
        const first = ids.includes('elder') ? 'elder' : ids[0] ?? '';
        const dialogue = imported[first];
        syncRefs(imported, first, dialogue?.entry ?? null);
        setDialoguesState(imported);
        setActiveIdState(first);
        setSelectedNodeIdState(dialogue?.entry ?? null);
        setGraphPositionsState(dialogue ? resolveLayout(dialogue) : {});
        setDirty(true);
        stopPreviewInternal();
        notify(`已导入 ${ids.length} 个对话`);
      } catch (error) {
        notify(error instanceof Error ? error.message : '导入失败');
      }
    },
    [notify, pushHistory, stopPreviewInternal, syncRefs],
  );

  const activeDialogue = dialogues[activeId] ?? null;
  const selectedNode =
    activeDialogue && selectedNodeId
      ? activeDialogue.nodes[selectedNodeId] ?? null
      : null;

  const issues = useMemo(() => {
    const internal = validateDialogues(dialogues);
    const content = validateDialogueReferences(dialogues, initial.contentSets).map(
      (issue) => ({ ...issue }) as DialogueIssue,
    );
    return [...internal, ...content];
  }, [dialogues, initial.contentSets]);
  const issuesByNode = useMemo(() => {
    const result = new Map<string, DialogueIssue[]>();
    for (const issue of issues) {
      if (!issue.nodeId) {
        continue;
      }
      const bucket = result.get(issue.nodeId) ?? [];
      bucket.push(issue);
      result.set(issue.nodeId, bucket);
    }
    return result;
  }, [issues]);

  const references = useMemo(
    () =>
      mergeReferences(
        collectReferences(dialogues, initial.references.maps),
        initial.references,
      ),
    [dialogues, initial.references],
  );
  const activeReferences = useMemo(
    () =>
      collectReferences(
        activeDialogue ? { [activeId]: activeDialogue } : {},
        initial.references.maps,
      ),
    [activeDialogue, activeId, initial.references.maps],
  );
  const usages = initial.usages;
  const activeUsages = usages[activeId] ?? [];

  const dialoguesForSave = useMemo(() => {
    const result = cloneDialogues(dialogues);
    for (const [id, dialogue] of Object.entries(result)) {
      if (id === activeId) {
        const layout: Record<string, NodePosition> = {};
        const fallback = resolveLayout(dialogue);
        for (const nodeId of Object.keys(dialogue.nodes)) {
          layout[nodeId] = graphPositions[nodeId] ?? fallback[nodeId] ?? { x: 0, y: 0 };
        }
        dialogue.layout = layout;
      } else if (!dialogue.layout) {
        dialogue.layout = autoLayout(dialogue);
      }
    }
    return result;
  }, [activeId, dialogues, graphPositions]);

  const startPreviewAction = useCallback(() => {
    const dialogue = dialoguesRef.current[activeIdRef.current];
    if (!dialogue) {
      return;
    }
    setPreviewActive(true);
    previewActiveRef.current = true;
    setPreview(startPreview(dialogue, previewResources));
  }, [previewResources]);

  const stopPreview = useCallback(() => {
    stopPreviewInternal();
  }, [stopPreviewInternal]);

  const advancePreviewAction = useCallback(() => {
    const dialogue = dialoguesRef.current[activeIdRef.current];
    if (!dialogue) {
      return;
    }
    setPreview((current) => (current ? advancePreview(dialogue, current) : current));
  }, []);

  const choosePreviewAction = useCallback((index: number) => {
    const dialogue = dialoguesRef.current[activeIdRef.current];
    if (!dialogue) {
      return;
    }
    setPreview((current) =>
      current ? choosePreview(dialogue, current, index) : current,
    );
  }, []);

  const updatePreviewResources = useCallback(
    (updater: (previous: PreviewResources) => PreviewResources) => {
      setPreviewResourcesState((previous) => {
        const next = updater(previous);
        if (previewActiveRef.current) {
          const dialogue = dialoguesRef.current[activeIdRef.current];
          if (dialogue) {
            setPreview(startPreview(dialogue, next));
          }
        }
        return next;
      });
    },
    [],
  );

  const previewChoices = preview?.node
    ? visibleChoices(preview.node, preview.state)
    : [];

  return {
    dialogues,
    dialoguesForSave,
    activeId,
    activeDialogue,
    selectedNodeId,
    selectedNode,
    graphPositions,
    issues,
    issuesByNode,
    references,
    activeReferences,
    usages,
    activeUsages,
    preview,
    previewActive,
    previewResources,
    previewNodeId: preview?.nodeId ?? null,
    previewChoices,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    dirty,
    message,
    selectDialogue,
    selectNode,
    updateDialogue,
    renameDialogue,
    setEntry,
    updateNode,
    renameNode,
    duplicateNode,
    removeNode,
    addNode,
    addChoice,
    updateChoice,
    removeChoice,
    moveChoice,
    setNodeCondition,
    setNodeEffects,
    setChoiceCondition,
    setChoiceEffects,
    addDialogue,
    duplicateDialogue,
    removeDialogue,
    setGraphPositions,
    commitGraphPositions,
    beginNodeDrag,
    autoArrange,
    undo,
    redo,
    markSaved,
    importDialogues,
    startPreview: startPreviewAction,
    stopPreview,
    advancePreview: advancePreviewAction,
    choosePreview: choosePreviewAction,
    updatePreviewResources,
    notify,
  };
}
