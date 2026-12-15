'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import type { MiniGameDef } from '@sylvie/types';

import {
  computeFishingProbabilities,
  createEmptyFishRow,
  createNewMiniGameDef,
  dedupeMiniGameIssues,
  difficultyStars,
  FISHING_KIND,
  fishingSellPrice,
  isKebabCaseId,
  isRecord,
  itemKindLabel,
  miniGameKindLabel,
  miniGameMatchesSearch,
  minigameListFromMap,
  minigameMapFromList,
  nextAvailableId,
  readFishingConfigForm,
  safeNormalizeMinigameMap,
  toKebabCase,
  validateMiniGames,
  writeFishingConfigForm,
} from '@/lib/minigame-model';
import type {
  FishingConfigForm,
  FishingFishFormRow,
  FishingFishPreview,
  MiniGameIssue,
  MinigameItemInfo,
} from '@/lib/minigame-model';

interface MinigameEditorProps {
  initialMinigames: Record<string, MiniGameDef>;
  initialVersion: string;
  initialIssues?: MiniGameIssue[];
  initialSelectedId?: string;
  items: MinigameItemInfo[];
  flags: string[];
  project: { id: string; name: string; title?: string };
}

interface SaveResponse {
  ok?: boolean;
  conflict?: boolean;
  issues?: string[];
  warnings?: string[];
  version?: string;
  currentVersion?: string;
  minigames?: Record<string, MiniGameDef>;
}

function emptyToUndefined(value: string): number | undefined {
  if (value.trim() === '') {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function numberFromInput(value: string): number {
  if (value.trim() === '') {
    return 0;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function buildJsonDrafts(list: readonly MiniGameDef[]): Record<string, string> {
  const drafts: Record<string, string> = {};
  for (const def of list) {
    if (def.kind !== FISHING_KIND) {
      drafts[def.id] = JSON.stringify(def.config ?? {}, null, 2);
    }
  }
  return drafts;
}

function parseSaveResponse(value: unknown): SaveResponse {
  if (!isRecord(value)) {
    return {};
  }
  const result: SaveResponse = {};
  if (typeof value.ok === 'boolean') {
    result.ok = value.ok;
  }
  if (value.conflict === true) {
    result.conflict = true;
  }
  if (Array.isArray(value.issues)) {
    result.issues = value.issues.filter(
      (entry): entry is string => typeof entry === 'string',
    );
  }
  if (Array.isArray(value.warnings)) {
    result.warnings = value.warnings.filter(
      (entry): entry is string => typeof entry === 'string',
    );
  }
  if (typeof value.version === 'string') {
    result.version = value.version;
  }
  if (typeof value.currentVersion === 'string') {
    result.currentVersion = value.currentVersion;
  }
  if (isRecord(value.minigames)) {
    const parsed = safeNormalizeMinigameMap(value.minigames);
    result.minigames = parsed.minigames;
  }
  return result;
}

function responseIssuesToIssues(result: SaveResponse): MiniGameIssue[] {
  const issues: MiniGameIssue[] = [];
  for (const message of result.issues ?? []) {
    issues.push({ severity: 'error', message });
  }
  for (const message of result.warnings ?? []) {
    issues.push({ severity: 'warning', message });
  }
  return issues;
}

function formatVersion(version: string): string {
  if (version === 'missing') {
    return '尚未写入文件';
  }
  return `${version.slice(0, 8)}…`;
}

interface FishRowEditorProps {
  row: FishingFishFormRow;
  index: number;
  total: number;
  items: readonly MinigameItemInfo[];
  itemLookup: Record<string, MinigameItemInfo>;
  onChange: (index: number, patch: Partial<FishingFishFormRow>) => void;
  onRemove: (index: number) => void;
  onMove: (index: number, direction: -1 | 1) => void;
}

function FishRowEditor({
  row,
  index,
  total,
  items,
  itemLookup,
  onChange,
  onRemove,
  onMove,
}: FishRowEditorProps) {
  const itemId = row.itemId.trim();
  const resolved = itemId ? itemLookup[itemId] : undefined;
  const knownSelectValue = resolved ? itemId : '';
  return (
    <div className="fish-row">
      <div className="fish-row-head">
        <span className="fish-row-index">#{index + 1}</span>
        <strong className="fish-row-title">
          {resolved ? resolved.name : itemId || '未选择鱼类'}
        </strong>
        <div className="fish-row-tools">
          <button
            type="button"
            className="editor-mini-button"
            disabled={index === 0}
            onClick={() => onMove(index, -1)}
            title="上移"
          >
            ↑
          </button>
          <button
            type="button"
            className="editor-mini-button"
            disabled={index === total - 1}
            onClick={() => onMove(index, 1)}
            title="下移"
          >
            ↓
          </button>
          <button
            type="button"
            className="editor-mini-button is-danger"
            onClick={() => onRemove(index)}
          >
            删除
          </button>
        </div>
      </div>
      <div className="fish-row-grid">
        <div className="fish-field is-wide">
          <span className="fish-field-label">鱼类物品</span>
          <select
            className="editor-input"
            value={knownSelectValue}
            onChange={(event) => onChange(index, { itemId: event.target.value })}
          >
            <option value="">选择内容包物品…</option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}（{item.id}）· {itemKindLabel(item.kind)} · {item.price} 金
              </option>
            ))}
          </select>
          <input
            className="editor-input"
            value={row.itemId}
            onChange={(event) => onChange(index, { itemId: event.target.value })}
            placeholder="或手动输入物品 ID（如 lake_minnow）"
          />
          {itemId ? (
            resolved ? (
              <span className="fish-item-info">
                <span className="fish-item-name">{resolved.name}</span>
                <span>{itemKindLabel(resolved.kind)}</span>
                <span>基础售价 {resolved.price} 金</span>
                <span>默认收购价 {fishingSellPrice(resolved.price)} 金</span>
                {resolved.kind !== 'fish' ? (
                  <span className="fish-warning">非 fish 类型</span>
                ) : null}
                {resolved.sellable === false ? (
                  <span className="fish-warning">不可出售</span>
                ) : null}
                {resolved.price <= 0 ? (
                  <span className="fish-warning">售价为 0</span>
                ) : null}
              </span>
            ) : (
              <span className="fish-item-info is-missing">
                未在内容包中找到物品「{itemId}」
              </span>
            )
          ) : (
            <span className="editor-hint">请从上方选择物品，或手动输入任意物品 ID。</span>
          )}
        </div>
        <label>
          权重
          <input
            type="number"
            className="editor-input"
            min={0.1}
            step={0.1}
            value={row.weight}
            onChange={(event) =>
              onChange(index, { weight: numberFromInput(event.target.value) })
            }
          />
          <small className="editor-hint">大于 0，越大越常见</small>
        </label>
        <label>
          难度（1-5）
          <div className="fish-difficulty">
            <input
              type="number"
              className="editor-input"
              min={1}
              max={5}
              step={1}
              value={row.difficulty}
              onChange={(event) =>
                onChange(index, {
                  difficulty: numberFromInput(event.target.value),
                })
              }
            />
            <span className="fish-stars" title={`难度 ${row.difficulty}`}>
              {difficultyStars(row.difficulty)}
            </span>
          </div>
        </label>
        <label>
          最小尺寸
          <input
            type="number"
            className="editor-input"
            min={1}
            step={1}
            value={row.minSize}
            onChange={(event) =>
              onChange(index, { minSize: numberFromInput(event.target.value) })
            }
          />
        </label>
        <label>
          最大尺寸
          <input
            type="number"
            className="editor-input"
            min={1}
            step={1}
            value={row.maxSize}
            onChange={(event) =>
              onChange(index, { maxSize: numberFromInput(event.target.value) })
            }
          />
        </label>
        <label className="fish-field is-wide">
          需要旗帜（可选）
          <input
            className="editor-input"
            list="minigame-flag-options"
            value={row.requiresFlag ?? ''}
            onChange={(event) =>
              onChange(index, { requiresFlag: event.target.value })
            }
            placeholder="留空表示无需解锁；填写后仅在对应旗帜为 true 时出现"
          />
        </label>
      </div>
    </div>
  );
}

interface FishingPreviewPanelProps {
  previews: readonly FishingFishPreview[];
  itemLookup: Record<string, MinigameItemInfo>;
}

function FishingPreviewPanel({ previews, itemLookup }: FishingPreviewPanelProps) {
  const totalWeight = previews.reduce(
    (sum, preview) => sum + (preview.weight > 0 ? preview.weight : 0),
    0,
  );
  return (
    <div className="editor-card preview-card">
      <div className="editor-card-head">
        <h2>概率与收购价预览</h2>
        <span className="editor-muted">总有效权重 {totalWeight}</span>
      </div>
      <p className="editor-hint">
        默认收购价按物品基础售价的 50% 向下取整（最低 1 金）；概率按「权重 / 总权重」计算，暂不区分
        requiresFlag —— 带旗帜的鱼未解锁时，运行时的实际分母会变化。
      </p>
      {previews.length === 0 ? (
        <p className="editor-empty-inline">
          暂无鱼类，请先在「钓鱼配置」中添加鱼类。
        </p>
      ) : (
        <div className="preview-list">
          {previews.map((preview) => {
            const item = preview.itemId ? itemLookup[preview.itemId] : undefined;
            const percent = (preview.probability * 100).toFixed(1);
            return (
              <div className="preview-row" key={preview.index}>
                <div className="preview-main">
                  <strong>{item ? item.name : preview.itemId || '未选择物品'}</strong>
                  <small>
                    {preview.itemId || '缺少 itemId'} · 权重 {preview.weight} · 概率{' '}
                    {percent}%
                  </small>
                </div>
                <div className="preview-meta">
                  <span>难度 {difficultyStars(preview.difficulty)}</span>
                  <span>
                    尺寸 {preview.minSize}–{preview.maxSize}
                  </span>
                  {item ? (
                    <span>
                      基础售价 {item.price} 金 → 默认收购价{' '}
                      {fishingSellPrice(item.price)} 金
                    </span>
                  ) : (
                    <span className="fish-warning">物品未找到</span>
                  )}
                  {item && item.kind !== 'fish' ? (
                    <span className="fish-warning">非 fish 类型</span>
                  ) : null}
                  {preview.requiresFlag ? (
                    <span>需要旗帜 {preview.requiresFlag}</span>
                  ) : null}
                  <span>
                    收线：命中 {preview.reelParams.requiredHits} 次 / 容错{' '}
                    {preview.reelParams.maxMisses} 次 / 判定区{' '}
                    {(preview.reelParams.zoneWidth * 100).toFixed(1)}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function MinigameEditor({
  initialMinigames,
  initialVersion,
  initialIssues,
  initialSelectedId,
  items,
  flags,
  project,
}: MinigameEditorProps) {
  const initialList = useMemo(
    () => minigameListFromMap(initialMinigames),
    [initialMinigames],
  );
  const [minigames, setMinigames] = useState<MiniGameDef[]>(() => initialList);
  const [selectedId, setSelectedId] = useState(() => {
    if (initialSelectedId && initialMinigames[initialSelectedId]) {
      return initialSelectedId;
    }
    return initialList[0]?.id ?? '';
  });
  const [search, setSearch] = useState('');
  const [jsonDrafts, setJsonDrafts] = useState<Record<string, string>>(() =>
    buildJsonDrafts(initialList),
  );
  const [jsonErrors, setJsonErrors] = useState<Record<string, string>>({});
  const [serverIssues, setServerIssues] = useState<MiniGameIssue[]>(
    () => initialIssues ?? [],
  );
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [baseVersion, setBaseVersion] = useState(initialVersion);
  const [savedSnapshot, setSavedSnapshot] = useState(() =>
    JSON.stringify(minigameMapFromList(initialList)),
  );
  const [conflictVersion, setConflictVersion] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newId, setNewId] = useState('');
  const [newName, setNewName] = useState('');
  const [newKindMode, setNewKindMode] = useState<'fishing' | 'custom'>('fishing');
  const [newCustomKind, setNewCustomKind] = useState('');
  const [newError, setNewError] = useState('');
  const revisionRef = useRef(0);

  const entry = useMemo(
    () =>
      minigames.find((def) => def.id === selectedId) ?? minigames[0],
    [minigames, selectedId],
  );

  const itemLookup = useMemo(() => {
    const map: Record<string, MinigameItemInfo> = {};
    for (const item of items) {
      map[item.id] = item;
    }
    return map;
  }, [items]);

  const visibleList = useMemo(
    () => minigames.filter((def) => miniGameMatchesSearch(def, search)),
    [minigames, search],
  );

  const currentMap = useMemo(() => minigameMapFromList(minigames), [minigames]);
  const currentSnapshot = useMemo(() => JSON.stringify(currentMap), [currentMap]);
  const dirty = currentSnapshot !== savedSnapshot;

  const localIssues = useMemo(
    () => validateMiniGames(currentMap, { items: itemLookup }),
    [currentMap, itemLookup],
  );
  const jsonIssueList = useMemo<MiniGameIssue[]>(
    () =>
      Object.entries(jsonErrors)
        .filter(([, message]) => Boolean(message))
        .map(([id, message]) => ({
          severity: 'error',
          message,
          path: `miniGames.${id}.config`,
          minigameId: id,
        })),
    [jsonErrors],
  );
  const displayIssues = useMemo(
    () => dedupeMiniGameIssues([...serverIssues, ...localIssues, ...jsonIssueList]),
    [serverIssues, localIssues, jsonIssueList],
  );
  const errorCount = displayIssues.filter(
    (issue) => issue.severity === 'error',
  ).length;
  const warningCount = displayIssues.length - errorCount;
  const localErrorCount =
    localIssues.filter((issue) => issue.severity === 'error').length +
    jsonIssueList.length;

  const kindMode: 'fishing' | 'custom' =
    entry?.kind === FISHING_KIND ? 'fishing' : 'custom';
  const fishingForm =
    entry && kindMode === 'fishing'
      ? readFishingConfigForm(entry.config)
      : null;
  const fishingPreviews = useMemo(
    () =>
      entry && entry.kind === FISHING_KIND
        ? computeFishingProbabilities(entry.config)
        : [],
    [entry],
  );

  const customJsonDraft =
    entry && kindMode === 'custom'
      ? (jsonDrafts[entry.id] ?? JSON.stringify(entry.config ?? {}, null, 2))
      : '';
  const customJsonError = entry ? (jsonErrors[entry.id] ?? '') : '';

  const costItemId = entry?.cost?.itemId?.trim() ?? '';
  const costItem = costItemId ? itemLookup[costItemId] : undefined;

  useEffect(() => {
    if (!dirty) {
      return;
    }
    const handler = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  function markEdited(): void {
    revisionRef.current += 1;
    setServerIssues([]);
    setNotice('');
  }

  function mutateList(updater: (list: MiniGameDef[]) => MiniGameDef[]): void {
    markEdited();
    setMinigames((prev) => updater(prev));
  }

  function updateDef(
    id: string,
    updater: (def: MiniGameDef) => MiniGameDef,
  ): void {
    mutateList((list) =>
      list.map((def) => (def.id === id ? updater(def) : def)),
    );
  }

  function setEntryName(value: string): void {
    if (!entry) return;
    updateDef(entry.id, (def) => ({ ...def, name: value }));
  }

  function setDescription(value: string): void {
    if (!entry) return;
    updateDef(entry.id, (def) => {
      if (value) {
        return { ...def, description: value };
      }
      const next = { ...def };
      delete next.description;
      return next;
    });
  }

  function setEntryKind(value: string): void {
    if (!entry) return;
    updateDef(entry.id, (def) => ({ ...def, kind: value }));
  }

  function setRequiresFlag(value: string): void {
    if (!entry) return;
    updateDef(entry.id, (def) => {
      if (value.trim()) {
        return { ...def, requiresFlag: value };
      }
      const next = { ...def };
      delete next.requiresFlag;
      return next;
    });
  }

  function toggleCost(enabled: boolean): void {
    if (!entry) return;
    if (enabled) {
      updateDef(entry.id, (def) => ({
        ...def,
        cost: def.cost ?? { gold: 10 },
      }));
      return;
    }
    updateDef(entry.id, (def) => {
      const next = { ...def };
      delete next.cost;
      return next;
    });
  }

  function updateCost(patch: {
    gold?: number;
    itemId?: string;
    count?: number;
  }): void {
    if (!entry) return;
    updateDef(entry.id, (def) => {
      const nextCost = {
        ...(def.cost ?? {}),
      } as NonNullable<MiniGameDef['cost']>;
      if ('gold' in patch) {
        if (patch.gold === undefined) {
          delete nextCost.gold;
        } else {
          nextCost.gold = patch.gold;
        }
      }
      if ('itemId' in patch) {
        if (patch.itemId === undefined || patch.itemId === '') {
          delete nextCost.itemId;
        } else {
          nextCost.itemId = patch.itemId;
        }
      }
      if ('count' in patch) {
        if (patch.count === undefined) {
          delete nextCost.count;
        } else {
          nextCost.count = patch.count;
        }
      }
      return { ...def, cost: nextCost };
    });
  }

  function handleKindModeChange(nextMode: 'fishing' | 'custom'): void {
    if (!entry) return;
    if (nextMode === 'fishing') {
      if (entry.kind === FISHING_KIND) {
        return;
      }
      const nextConfig = writeFishingConfigForm(
        readFishingConfigForm(isRecord(entry.config) ? entry.config : {}),
      );
      setJsonErrors((prev) => {
        if (!(entry.id in prev)) {
          return prev;
        }
        const next = { ...prev };
        delete next[entry.id];
        return next;
      });
      updateDef(entry.id, (def) => ({
        ...def,
        kind: FISHING_KIND,
        config: nextConfig,
      }));
      return;
    }
    if (entry.kind !== FISHING_KIND) {
      setJsonDrafts((prev) =>
        entry.id in prev
          ? prev
          : {
              ...prev,
              [entry.id]: JSON.stringify(entry.config ?? {}, null, 2),
            },
      );
      return;
    }
    setJsonDrafts((prev) => ({
      ...prev,
      [entry.id]: JSON.stringify(entry.config ?? {}, null, 2),
    }));
    setJsonErrors((prev) => {
      if (!(entry.id in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[entry.id];
      return next;
    });
    updateDef(entry.id, (def) => ({ ...def, kind: '' }));
  }

  function handleJsonChange(id: string, text: string): void {
    setJsonDrafts((prev) => ({ ...prev, [id]: text }));
    markEdited();
    try {
      const parsed: unknown = JSON.parse(text);
      if (!isRecord(parsed)) {
        setJsonErrors((prev) => ({
          ...prev,
          [id]: 'config 必须是 JSON 对象（不能是数组或基础类型）',
        }));
        return;
      }
      setJsonErrors((prev) => {
        if (!(id in prev)) {
          return prev;
        }
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setMinigames((prev) =>
        prev.map((def) => (def.id === id ? { ...def, config: parsed } : def)),
      );
    } catch (error) {
      setJsonErrors((prev) => ({
        ...prev,
        [id]: `config JSON 解析失败：${
          error instanceof Error ? error.message : '未知错误'
        }`,
      }));
    }
  }

  function updateFishingForm(
    updater: (form: FishingConfigForm) => FishingConfigForm,
  ): void {
    if (!entry) return;
    const current = readFishingConfigForm(entry.config);
    const next = updater(current);
    updateDef(entry.id, (def) => ({
      ...def,
      config: writeFishingConfigForm(next),
    }));
  }

  function updateFishingScalar(
    key: 'maxCasts' | 'waitMinMs' | 'waitMaxMs' | 'biteWindowMs' | 'reelDurationMs',
    value: number,
  ): void {
    updateFishingForm((form) => ({ ...form, [key]: value }));
  }

  function updateFish(
    index: number,
    patch: Partial<FishingFishFormRow>,
  ): void {
    updateFishingForm((form) => ({
      ...form,
      fish: form.fish.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row,
      ),
    }));
  }

  function addFish(): void {
    updateFishingForm((form) => ({
      ...form,
      fish: [...form.fish, createEmptyFishRow()],
    }));
  }

  function removeFish(index: number): void {
    updateFishingForm((form) => ({
      ...form,
      fish: form.fish.filter((_, rowIndex) => rowIndex !== index),
    }));
  }

  function moveFish(index: number, direction: -1 | 1): void {
    updateFishingForm((form) => {
      const target = index + direction;
      if (target < 0 || target >= form.fish.length) {
        return form;
      }
      const fish = [...form.fish];
      const [moved] = fish.splice(index, 1);
      if (!moved) {
        return form;
      }
      fish.splice(target, 0, moved);
      return { ...form, fish };
    });
  }

  function openNewModal(): void {
    setNewId(nextAvailableId(minigames, 'new-minigame'));
    setNewName('');
    setNewKindMode('fishing');
    setNewCustomKind('');
    setNewError('');
    setNewOpen(true);
  }

  function confirmCreate(): void {
    const id = newId.trim();
    if (!isKebabCaseId(id)) {
      setNewError('ID 必须为 kebab-case（小写字母、数字与短横线，且以字母开头）');
      return;
    }
    if (minigames.some((def) => def.id === id)) {
      setNewError(`已存在 ID 为「${id}」的小游戏`);
      return;
    }
    const name = newName.trim();
    if (!name) {
      setNewError('请填写小游戏名称');
      return;
    }
    const kind =
      newKindMode === 'fishing' ? FISHING_KIND : newCustomKind.trim();
    if (!kind) {
      setNewError('请填写自定义类型 kind');
      return;
    }
    const created = createNewMiniGameDef(id, name, kind);
    setMinigames((prev) => [...prev, created]);
    if (kind !== FISHING_KIND) {
      setJsonDrafts((prev) => ({
        ...prev,
        [id]: JSON.stringify(created.config ?? {}, null, 2),
      }));
    }
    setSelectedId(id);
    setNewOpen(false);
    markEdited();
  }

  function duplicateEntry(): void {
    if (!entry) return;
    const nextId = nextAvailableId(
      minigames,
      `${toKebabCase(entry.id)}-copy`,
    );
    const cloned = JSON.parse(JSON.stringify(entry)) as MiniGameDef;
    const duplicated: MiniGameDef = {
      ...cloned,
      id: nextId,
      name: `${entry.name || entry.id} 副本`,
    };
    const index = minigames.findIndex((def) => def.id === entry.id);
    const next = [...minigames];
    next.splice(index + 1, 0, duplicated);
    setMinigames(next);
    if (duplicated.kind !== FISHING_KIND) {
      setJsonDrafts((prev) => ({
        ...prev,
        [nextId]: JSON.stringify(duplicated.config ?? {}, null, 2),
      }));
    }
    setSelectedId(nextId);
    markEdited();
  }

  function deleteEntry(): void {
    if (!entry) return;
    if (
      !window.confirm(
        `确定删除小游戏「${entry.name || entry.id}」吗？删除会在保存后生效。`,
      )
    ) {
      return;
    }
    const index = minigames.findIndex((def) => def.id === entry.id);
    const next = minigames.filter((def) => def.id !== entry.id);
    setMinigames(next);
    setJsonDrafts((prev) => {
      const copy = { ...prev };
      delete copy[entry.id];
      return copy;
    });
    setJsonErrors((prev) => {
      const copy = { ...prev };
      delete copy[entry.id];
      return copy;
    });
    const nextEntry = next[index] ?? next[index - 1] ?? next[0];
    setSelectedId(nextEntry?.id ?? '');
    markEdited();
  }

  function reloadPage(): void {
    if (!dirty || window.confirm('有未保存更改，确定重新加载吗？')) {
      window.location.reload();
    }
  }

  async function save(): Promise<void> {
    if (saving) {
      return;
    }
    setSaving(true);
    setNotice('');
    const mapAtStart = currentMap;
    const startedRevision = revisionRef.current;
    try {
      const response = await fetch('/api/minigames', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ minigames: mapAtStart, baseVersion }),
      });
      const parsed = parseSaveResponse(await response.json().catch(() => null));
      if (response.ok && parsed.ok) {
        const savedVersion =
          typeof parsed.version === 'string' ? parsed.version : baseVersion;
        const responseMap = parsed.minigames ?? mapAtStart;
        const warningTotal = parsed.warnings?.length ?? 0;
        setBaseVersion(savedVersion);
        setConflictVersion(null);
        setServerIssues([]);
        if (revisionRef.current === startedRevision) {
          const responseList = minigameListFromMap(responseMap);
          setMinigames(responseList);
          setJsonDrafts(buildJsonDrafts(responseList));
          setJsonErrors({});
          setSavedSnapshot(JSON.stringify(responseMap));
          setNotice(
            `已保存 minigames.json（版本 ${formatVersion(savedVersion)}）${
              warningTotal > 0 ? `，含 ${warningTotal} 条警告` : ''
            }`,
          );
        } else {
          setSavedSnapshot(JSON.stringify(responseMap));
          setNotice(
            `已保存；保存期间的新编辑尚未保存（基准版本更新为 ${formatVersion(
              savedVersion,
            )}）`,
          );
        }
        return;
      }
      if (response.status === 409 || parsed.conflict) {
        setConflictVersion(parsed.currentVersion ?? '');
        const conflictMessages =
          parsed.issues && parsed.issues.length > 0
            ? parsed.issues
            : ['内容文件已被其它编辑器或标签页修改，请刷新后重试'];
        setServerIssues(
          conflictMessages.map((message) => ({
            severity: 'error' as const,
            message,
          })),
        );
        return;
      }
      const issues = responseIssuesToIssues(parsed);
      setServerIssues(
        issues.length > 0
          ? issues
          : [{ severity: 'error', message: '保存失败，请稍后重试' }],
      );
    } catch (error) {
      setServerIssues([
        {
          severity: 'error',
          message: error instanceof Error ? error.message : '保存失败',
        },
      ]);
    } finally {
      setSaving(false);
    }
  }

  const saveDisabled = saving || localErrorCount > 0 || conflictVersion !== null;
  const saveTitle = conflictVersion !== null
    ? '文件已被其它编辑器或标签页修改，请先重新加载'
    : localErrorCount > 0
      ? '请先修复校验错误'
      : '保存到 minigames.json';

  return (
    <div className="editor-shell">
      <header className="editor-top">
        <div>
          <p className="editor-kicker">SYLVIE · MINIGAME EDITOR</p>
          <h1>小游戏编辑器</h1>
          <p className="editor-muted">
            当前项目：{project.title ?? project.name}（{project.id}） · 数据文件：
            contents/{project.id}/content/src/data/minigames.json
          </p>
          <p className="editor-muted">
            共 {minigames.length} 个小游戏 · 当前版本 {formatVersion(baseVersion)}
          </p>
        </div>
        <div className="editor-actions">
          {dirty ? (
            <span className="editor-dirty">有未保存更改</span>
          ) : (
            <span className="editor-saved">已与磁盘同步</span>
          )}
          <button
            type="button"
            className="editor-button"
            onClick={openNewModal}
          >
            新建小游戏
          </button>
          <button type="button" className="editor-button" onClick={reloadPage}>
            重新加载
          </button>
          <button
            type="button"
            className="editor-button is-primary"
            disabled={saveDisabled}
            title={saveTitle}
            onClick={() => {
              void save();
            }}
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </header>

      {conflictVersion !== null ? (
        <div className="editor-conflict" role="alert">
          <strong>版本冲突</strong>
          内容文件已被其它编辑器或标签页修改，请重新加载最新数据后再编辑。
          {conflictVersion ? (
            <code>{conflictVersion.slice(0, 12)}…</code>
          ) : null}
          <button
            type="button"
            className="editor-button is-primary"
            onClick={() => window.location.reload()}
          >
            重新加载
          </button>
        </div>
      ) : null}

      {notice ? <div className="editor-notice">{notice}</div> : null}

      <section className="editor-card validation-panel">
        <div className="editor-card-head">
          <h2>校验结果</h2>
          <span className="editor-muted">
            错误 {errorCount} · 警告 {warningCount}
          </span>
        </div>
        {displayIssues.length === 0 ? (
          <p className="editor-hint">当前数据未发现问题。</p>
        ) : (
          <ul className="issue-list">
            {displayIssues.map((issue, index) => (
              <li
                key={`${issue.severity}|${issue.path ?? ''}|${issue.message}|${index}`}
                className={`issue-item is-${issue.severity}`}
              >
                <span className="issue-severity">
                  {issue.severity === 'error' ? '错误' : '警告'}
                </span>
                {issue.path ? (
                  <code className="issue-path">{issue.path}</code>
                ) : null}
                <span>{issue.message}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="editor-body">
        <aside className="editor-list">
          <div className="editor-list-search">
            <input
              className="editor-input"
              placeholder="搜索 ID / 名称 / 类型"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <div className="editor-list-actions">
              <button
                type="button"
                className="editor-button is-primary"
                onClick={openNewModal}
              >
                新建
              </button>
              <button
                type="button"
                className="editor-button"
                disabled={!entry}
                onClick={duplicateEntry}
              >
                复制
              </button>
            </div>
            <div className="editor-list-tools">
              <span>共 {minigames.length} 个</span>
              <span>显示 {visibleList.length} 个</span>
            </div>
          </div>
          {visibleList.map((def) => (
            <button
              key={def.id}
              type="button"
              className={`editor-list-item${
                entry?.id === def.id ? ' is-active' : ''
              }`}
              onClick={() => setSelectedId(def.id)}
            >
              <span className="editor-kind">{miniGameKindLabel(def.kind)}</span>
              <span className="minigame-list-main">
                <strong>{def.name || '未命名'}</strong>
                <small>{def.id}</small>
              </span>
            </button>
          ))}
          {visibleList.length === 0 ? (
            <p className="editor-empty">
              {minigames.length === 0
                ? '还没有小游戏，点击「新建」开始。'
                : '没有匹配的小游戏'}
            </p>
          ) : null}
        </aside>

        <section className="editor-panel">
          {!entry ? (
            <div className="editor-card editor-empty">
              选择或新建一个小游戏
            </div>
          ) : (
            <>
              <div className="editor-card">
                <div className="editor-card-head">
                  <h2>基础信息 · {entry.name || '未命名'}</h2>
                  <div className="editor-card-head-tools">
                    <button
                      type="button"
                      className="editor-button"
                      onClick={duplicateEntry}
                    >
                      复制
                    </button>
                    <button
                      type="button"
                      className="editor-button is-danger"
                      onClick={deleteEntry}
                    >
                      删除
                    </button>
                  </div>
                </div>
                <div className="editor-row">
                  <label>
                    ID（只读）
                    <input
                      className="editor-input"
                      value={entry.id}
                      readOnly
                    />
                  </label>
                  <label>
                    名称
                    <input
                      className="editor-input"
                      value={entry.name}
                      onChange={(event) => setEntryName(event.target.value)}
                      placeholder="小游戏显示名称"
                    />
                  </label>
                </div>
                <p className="editor-hint">
                  ID 创建后不可修改，以免破坏地图对象、对话效果（startMiniGame）等引用。
                </p>
                <div className="editor-row">
                  <label>
                    类型（kind）
                    <select
                      className="editor-input"
                      value={kindMode}
                      onChange={(event) =>
                        handleKindModeChange(
                          event.target.value === 'fishing'
                            ? 'fishing'
                            : 'custom',
                        )
                      }
                    >
                      <option value="fishing">钓鱼（fishing）</option>
                      <option value="custom">自定义 / 其它类型</option>
                    </select>
                  </label>
                  <label>
                    进入所需旗帜（可选）
                    <input
                      className="editor-input"
                      list="minigame-flag-options"
                      value={entry.requiresFlag ?? ''}
                      onChange={(event) => setRequiresFlag(event.target.value)}
                      placeholder="例如 star_echo_cleared"
                    />
                  </label>
                </div>
                {kindMode === 'custom' ? (
                  <div className="editor-row">
                    <label>
                      类型标识（kind）
                      <input
                        className="editor-input"
                        value={entry.kind}
                        onChange={(event) => setEntryKind(event.target.value)}
                        placeholder="例如 rhythm / mining"
                      />
                    </label>
                    <div className="editor-field">
                      <p className="editor-hint">
                        自定义类型使用下方 JSON 文本框维护 config；服务端仅校验通用字段，具体行为由运行时插件决定。
                      </p>
                    </div>
                  </div>
                ) : null}
                <label className="editor-field is-wide">
                  描述（可选）
                  <textarea
                    className="editor-input"
                    rows={3}
                    value={entry.description ?? ''}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="展示给小游戏的说明文本"
                  />
                </label>
                {kindMode === 'fishing' ? (
                  <p className="editor-hint">
                    钓鱼配置由 @sylvie/rpg-minigame-fishing 插件驱动，保存前会执行插件校验。
                  </p>
                ) : null}

                <label className="editor-check">
                  <input
                    type="checkbox"
                    checked={entry.cost !== undefined}
                    onChange={(event) => toggleCost(event.target.checked)}
                  />
                  启用进入消耗（金币 / 物品）
                </label>
                {entry.cost !== undefined ? (
                  <>
                    <div className="editor-row is-triple">
                      <label>
                        消耗金币（可选，非负）
                        <input
                          type="number"
                          className="editor-input"
                          min={0}
                          step={1}
                          value={entry.cost.gold ?? ''}
                          onChange={(event) =>
                            updateCost({
                              gold: emptyToUndefined(event.target.value),
                            })
                          }
                          placeholder="留空表示不消耗金币"
                        />
                      </label>
                      <label>
                        消耗物品（可选）
                        <input
                          className="editor-input"
                          value={entry.cost.itemId ?? ''}
                          onChange={(event) =>
                            updateCost({ itemId: event.target.value })
                          }
                          placeholder="物品 ID，留空表示不消耗"
                        />
                        {costItemId ? (
                          costItem ? (
                            <small className="editor-hint">
                              已解析：{costItem.name}（
                              {itemKindLabel(costItem.kind)}）
                            </small>
                          ) : (
                            <small className="editor-error-text">
                              未找到物品「{costItemId}」
                            </small>
                          )
                        ) : null}
                      </label>
                      <label>
                        消耗数量（可选，正整数）
                        <input
                          type="number"
                          className="editor-input"
                          min={1}
                          step={1}
                          value={entry.cost.count ?? ''}
                          onChange={(event) =>
                            updateCost({
                              count: emptyToUndefined(event.target.value),
                            })
                          }
                          placeholder="仅在设置消耗物品时生效"
                        />
                      </label>
                    </div>
                    <p className="editor-hint">
                      金币填 0 表示免费；物品与数量需同时配置；保存时会校验物品是否存在。
                    </p>
                  </>
                ) : null}
              </div>

              {kindMode === 'fishing' && fishingForm ? (
                <div className="editor-card">
                  <div className="editor-card-head">
                    <h2>钓鱼配置</h2>
                    <div className="editor-card-head-tools">
                      <button
                        type="button"
                        className="editor-button"
                        onClick={addFish}
                      >
                        添加鱼类
                      </button>
                    </div>
                  </div>
                  <div className="minigame-config-grid">
                    <label>
                      每局抛竿次数（maxCasts）
                      <input
                        type="number"
                        className="editor-input"
                        min={1}
                        max={10}
                        step={1}
                        value={fishingForm.maxCasts}
                        onChange={(event) =>
                          updateFishingScalar(
                            'maxCasts',
                            numberFromInput(event.target.value),
                          )
                        }
                      />
                      <small className="editor-hint">1–10 的整数，默认 3</small>
                    </label>
                    <label>
                      最短等待（waitMinMs）
                      <input
                        type="number"
                        className="editor-input"
                        min={100}
                        step={50}
                        value={fishingForm.waitMinMs}
                        onChange={(event) =>
                          updateFishingScalar(
                            'waitMinMs',
                            numberFromInput(event.target.value),
                          )
                        }
                      />
                      <small className="editor-hint">≥100 毫秒，默认 700</small>
                    </label>
                    <label>
                      最长等待（waitMaxMs）
                      <input
                        type="number"
                        className="editor-input"
                        min={100}
                        step={50}
                        value={fishingForm.waitMaxMs}
                        onChange={(event) =>
                          updateFishingScalar(
                            'waitMaxMs',
                            numberFromInput(event.target.value),
                          )
                        }
                      />
                      <small className="editor-hint">
                        ≥ 最短等待，默认 1800
                      </small>
                    </label>
                    <label>
                      咬钩窗口（biteWindowMs）
                      <input
                        type="number"
                        className="editor-input"
                        min={200}
                        step={50}
                        value={fishingForm.biteWindowMs}
                        onChange={(event) =>
                          updateFishingScalar(
                            'biteWindowMs',
                            numberFromInput(event.target.value),
                          )
                        }
                      />
                      <small className="editor-hint">
                        ≥200 毫秒，默认 1200
                      </small>
                    </label>
                    <label>
                      收线时限（reelDurationMs）
                      <input
                        type="number"
                        className="editor-input"
                        min={1000}
                        step={500}
                        value={fishingForm.reelDurationMs}
                        onChange={(event) =>
                          updateFishingScalar(
                            'reelDurationMs',
                            numberFromInput(event.target.value),
                          )
                        }
                      />
                      <small className="editor-hint">
                        ≥1000 毫秒，默认 10000
                      </small>
                    </label>
                  </div>

                  <div className="fish-list-head">
                    <h3>
                      鱼类列表
                      <span className="editor-tab-count">
                        {fishingForm.fish.length}
                      </span>
                    </h3>
                    <p className="editor-hint">
                      权重越大越容易上钩；难度 1-5 影响收线命中次数、容错次数、判定区宽度与指针速度。
                    </p>
                  </div>
                  {fishingForm.fish.length === 0 ? (
                    <p className="editor-empty-inline">
                      还没有鱼类，点击右上角「添加鱼类」。
                    </p>
                  ) : (
                    <div className="fish-list">
                      {fishingForm.fish.map((row, index) => (
                        <FishRowEditor
                          key={index}
                          row={row}
                          index={index}
                          total={fishingForm.fish.length}
                          items={items}
                          itemLookup={itemLookup}
                          onChange={updateFish}
                          onRemove={removeFish}
                          onMove={moveFish}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ) : null}

              {kindMode === 'fishing' ? (
                <FishingPreviewPanel
                  previews={fishingPreviews}
                  itemLookup={itemLookup}
                />
              ) : (
                <div className="editor-card">
                  <div className="editor-card-head">
                    <h2>自定义配置（config JSON）</h2>
                    <span className="editor-muted">
                      kind: {entry.kind || '未设置'}
                    </span>
                  </div>
                  <p className="editor-hint">
                    config 必须是 JSON 对象，保存时按原样写入 minigames.json；当前类型无内置表单，可直接编辑下方文本。
                  </p>
                  <textarea
                    className="editor-input code-input"
                    rows={12}
                    spellCheck={false}
                    value={customJsonDraft}
                    onChange={(event) =>
                      handleJsonChange(entry.id, event.target.value)
                    }
                  />
                  {customJsonError ? (
                    <p className="editor-error-text">{customJsonError}</p>
                  ) : (
                    <p className="editor-hint">
                      JSON 格式有效，将写入 config。
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <datalist id="minigame-flag-options">
        {flags.map((flag) => (
          <option key={flag} value={flag} />
        ))}
      </datalist>

      {newOpen ? (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setNewOpen(false);
            }
          }}
        >
          <form
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-minigame-title"
            onSubmit={(event) => {
              event.preventDefault();
              confirmCreate();
            }}
          >
            <div className="editor-card-head">
              <h2 id="new-minigame-title">新建小游戏</h2>
              <button
                type="button"
                className="editor-icon-button"
                onClick={() => setNewOpen(false)}
                aria-label="关闭"
              >
                ×
              </button>
            </div>
            <label>
              ID（kebab-case）
              <input
                className="editor-input"
                value={newId}
                onChange={(event) => setNewId(event.target.value)}
                placeholder="lake-fishing"
                autoFocus
              />
              <small className="editor-hint">
                小写字母、数字与短横线，且以字母开头；创建后不可修改。
              </small>
            </label>
            <label>
              名称
              <input
                className="editor-input"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                placeholder="例如：星落湖垂钓"
              />
            </label>
            <label>
              类型
              <select
                className="editor-input"
                value={newKindMode}
                onChange={(event) =>
                  setNewKindMode(
                    event.target.value === 'fishing' ? 'fishing' : 'custom',
                  )
                }
              >
                <option value="fishing">钓鱼（fishing）</option>
                <option value="custom">自定义 / 其它类型</option>
              </select>
            </label>
            {newKindMode === 'custom' ? (
              <label>
                类型标识（kind）
                <input
                  className="editor-input"
                  value={newCustomKind}
                  onChange={(event) => setNewCustomKind(event.target.value)}
                  placeholder="例如 rhythm / mining"
                />
              </label>
            ) : null}
            {newError ? <p className="editor-error-text">{newError}</p> : null}
            <div className="modal-actions">
              <button
                type="button"
                className="editor-button"
                onClick={() => setNewOpen(false)}
              >
                取消
              </button>
              <button type="submit" className="editor-button is-primary">
                创建
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
