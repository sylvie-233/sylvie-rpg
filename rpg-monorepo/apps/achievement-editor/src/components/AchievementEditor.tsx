'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import type { AchievementCondition, AchievementDef, EnemyDef } from '@sylvie/types';

import {
  achievementsByEnemy,
  CONDITION_TYPES,
  conditionDepth,
  countLeaves,
  createAchievement,
  createCondition,
  describeCondition,
  normalizeAchievements,
  reorderAchievements,
  QUEST_STATUSES,
  MAX_CONDITION_DEPTH,
  validateAchievements,
} from '@/lib/achievement-model';
import type { AchievementReferences, ConditionType } from '@/lib/achievement-model';
import { enemyHref, itemHref, questHref } from '@/lib/editor-links';

interface AchievementEditorProps {
  initialAchievements: AchievementDef[];
  initialSelectedId?: string;
  references: AchievementReferences;
  enemies: EnemyDef[];
}

const STAT_LABELS: Record<keyof EnemyDef['stats'], string> = {
  maxHp: 'HP',
  maxMp: 'MP',
  attack: '攻击',
  defense: '防御',
  magic: '魔力',
  spirit: '魔防',
  speed: '速度',
  luck: '幸运',
};

const ELEMENT_LABELS: Record<string, string> = {
  physical: '物理',
  fire: '火',
  ice: '冰',
  thunder: '雷',
  holy: '光',
  dark: '暗',
};

interface ConditionEditorProps {
  condition: AchievementCondition;
  references: AchievementReferences;
  depth: number;
  removable: boolean;
  onChange: (condition: AchievementCondition) => void;
  onRemove: () => void;
}

function ConditionTypeSelect({
  value,
  onChange,
}: {
  value: ConditionType;
  onChange: (type: ConditionType) => void;
}) {
  return (
    <label className="condition-type">
      条件类型
      <select
        className="editor-input"
        value={value}
        onChange={(event) => onChange(event.target.value as ConditionType)}
      >
        {CONDITION_TYPES.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function ConditionEditor({
  condition,
  references,
  depth,
  removable,
  onChange,
  onRemove,
}: ConditionEditorProps) {
  const changeType = (type: ConditionType): void => {
    if ((type === 'all' || type === 'any') && (condition.type === 'all' || condition.type === 'any')) {
      onChange({ type, conditions: condition.conditions });
      return;
    }
    onChange(createCondition(type));
  };

  const typeSelect = <ConditionTypeSelect value={condition.type} onChange={changeType} />;

  if (condition.type === 'all' || condition.type === 'any') {
    const updateChild = (index: number, next: AchievementCondition): void => {
      onChange({
        type: condition.type,
        conditions: condition.conditions.map((child, current) =>
          current === index ? next : child,
        ),
      });
    };
    const removeChild = (index: number): void => {
      onChange({
        type: condition.type,
        conditions: condition.conditions.filter((_, current) => current !== index),
      });
    };
    return (
      <div className="condition-node is-group">
        <div className="condition-head">
          {typeSelect}
          <span className="condition-summary">
            {describeCondition(condition, references)}
          </span>
          <button
            type="button"
            className="editor-button"
            disabled={depth >= MAX_CONDITION_DEPTH}
            onClick={() =>
              onChange({
                type: condition.type,
                conditions: [...condition.conditions, createCondition('flag')],
              })
            }
          >
            添加子条件
          </button>
          {removable ? (
            <button
              type="button"
              className="editor-icon-button is-danger"
              onClick={onRemove}
              aria-label="删除条件"
            >
              ×
            </button>
          ) : null}
        </div>
        <div className="condition-children">
          {condition.conditions.map((child, index) => (
            <ConditionEditor
              key={`${index}-${child.type}`}
              condition={child}
              references={references}
              depth={depth + 1}
              removable
              onChange={(next) => updateChild(index, next)}
              onRemove={() => removeChild(index)}
            />
          ))}
          {condition.conditions.length === 0 ? (
            <p className="condition-empty">至少添加一个子条件。</p>
          ) : null}
        </div>
      </div>
    );
  }

  const fields = (() => {
    if (condition.type === 'flag') {
      return (
        <label className="grow">
          旗帜
          <input
            className="editor-input"
            list="achievement-flag-options"
            value={condition.flag}
            placeholder="例如 met_elder"
            onChange={(event) => onChange({ ...condition, flag: event.target.value })}
          />
        </label>
      );
    }
    if (condition.type === 'kill') {
      return (
        <>
          <label className="grow">
            敌人
            <select
              className="editor-input"
              value={condition.enemyId}
              onChange={(event) => onChange({ ...condition, enemyId: event.target.value })}
            >
              <option value="">（选择敌人）</option>
              {references.enemies.map((enemy) => (
                <option key={enemy.id} value={enemy.id}>
                  {enemy.name}（{enemy.id}）
                </option>
              ))}
            </select>
            {condition.enemyId ? (
              <a className="editor-link" href={enemyHref(condition.enemyId)} target="_blank" rel="noreferrer">
                在数据表中查看 ↗
              </a>
            ) : null}
          </label>
          <label className="narrow">
            数量
            <input
              className="editor-input"
              type="number"
              min={1}
              step={1}
              value={String(condition.count)}
              onChange={(event) =>
                onChange({ ...condition, count: Math.max(1, Number(event.target.value) || 1) })
              }
            />
          </label>
        </>
      );
    }
    if (condition.type === 'item') {
      return (
        <>
          <label className="grow">
            物品
            <select
              className="editor-input"
              value={condition.itemId}
              onChange={(event) => onChange({ ...condition, itemId: event.target.value })}
            >
              <option value="">（选择物品）</option>
              {references.items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}（{item.id}）
                </option>
              ))}
            </select>
            {condition.itemId ? (
              <a className="editor-link" href={itemHref(condition.itemId)} target="_blank" rel="noreferrer">
                在数据表中查看 ↗
              </a>
            ) : null}
          </label>
          <label className="narrow">
            数量
            <input
              className="editor-input"
              type="number"
              min={1}
              step={1}
              value={String(condition.count)}
              onChange={(event) =>
                onChange({ ...condition, count: Math.max(1, Number(event.target.value) || 1) })
              }
            />
          </label>
        </>
      );
    }
    if (condition.type === 'quest') {
      return (
        <>
          <label className="grow">
            任务
            <select
              className="editor-input"
              value={condition.questId}
              onChange={(event) => onChange({ ...condition, questId: event.target.value })}
            >
              <option value="">（选择任务）</option>
              {references.quests.map((quest) => (
                <option key={quest.id} value={quest.id}>
                  {quest.name}（{quest.id}）
                </option>
              ))}
            </select>
            {condition.questId ? (
              <a className="editor-link" href={questHref(condition.questId)} target="_blank" rel="noreferrer">
                在任务编辑器中查看 ↗
              </a>
            ) : null}
          </label>
          <label className="narrow">
            状态
            <select
              className="editor-input"
              value={condition.status ?? 'completed'}
              onChange={(event) =>
                onChange({
                  ...condition,
                  status: event.target.value as 'active' | 'completed',
                })
              }
            >
              {QUEST_STATUSES.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>
          </label>
        </>
      );
    }
    return (
      <label className="grow">
        自定义键
        <input
          className="editor-input"
          value={condition.key}
          placeholder="例如 custom_event_key"
          onChange={(event) => onChange({ ...condition, key: event.target.value })}
        />
      </label>
    );
  })();

  return (
    <div className="condition-node">
      <div className="condition-row">
        {typeSelect}
        {fields}
        {removable ? (
          <button
            type="button"
            className="editor-icon-button is-danger"
            onClick={onRemove}
            aria-label="删除条件"
          >
            ×
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function AchievementEditor({
  initialAchievements,
  initialSelectedId,
  references,
  enemies,
}: AchievementEditorProps) {
  const [achievements, setAchievements] = useState(initialAchievements);
  const [selected, setSelected] = useState(() => {
    const index = initialSelectedId
      ? initialAchievements.findIndex((achievement) => achievement.id === initialSelectedId)
      : -1;
    return index >= 0 ? index : 0;
  });
  const [tab, setTab] = useState<'achievements' | 'bestiary'>('achievements');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [issues, setIssues] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const initialJson = useMemo(() => JSON.stringify(initialAchievements), [initialAchievements]);
  const [savedJson, setSavedJson] = useState(initialJson);

  const entry = achievements[selected];
  const clientIssues = useMemo(
    () => validateAchievements(achievements, references),
    [achievements, references],
  );
  const dirty = useMemo(
    () => JSON.stringify(achievements) !== savedJson,
    [achievements, savedJson],
  );
  const shownIssues = issues.length > 0 ? issues : clientIssues;

  const categories = useMemo(
    () =>
      [
        ...new Set(
          achievements
            .map((achievement) => achievement.category?.trim() ?? '')
            .filter((category) => category.length > 0),
        ),
      ].sort((left, right) => left.localeCompare(right, 'zh-CN')),
    [achievements],
  );

  const visibleAchievements = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return achievements
      .map((achievement, index) => ({ achievement, index }))
      .filter(({ achievement }) => {
        if (categoryFilter !== 'all' && (achievement.category?.trim() || '未分类') !== categoryFilter) {
          return false;
        }
        if (!keyword) {
          return true;
        }
        return (
          achievement.id.toLowerCase().includes(keyword) ||
          achievement.title.toLowerCase().includes(keyword) ||
          achievement.description.toLowerCase().includes(keyword) ||
          (achievement.category ?? '').toLowerCase().includes(keyword)
        );
      });
  }, [achievements, categoryFilter, search]);

  const hiddenCount = achievements.filter((achievement) => achievement.hidden).length;
  const totalPoints = achievements.reduce(
    (sum, achievement) => sum + (achievement.points ?? 0),
    0,
  );

  const visibleEnemies = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return enemies.filter((enemy) => {
      if (!keyword) {
        return true;
      }
      return (
        enemy.id.toLowerCase().includes(keyword) ||
        enemy.name.toLowerCase().includes(keyword) ||
        enemy.description.toLowerCase().includes(keyword)
      );
    });
  }, [enemies, search]);

  const enemyAchievementIndex = useMemo(
    () => achievementsByEnemy(achievements),
    [achievements],
  );

  const updateAchievement = (patch: Partial<AchievementDef>): void => {
    setAchievements((current) =>
      current.map((achievement, index) =>
        index === selected ? { ...achievement, ...patch } : achievement,
      ),
    );
  };

  const updateCondition = (condition: AchievementCondition): void => {
    updateAchievement({ condition });
  };

  const addAchievement = (): void => {
    let id = 'new_achievement';
    let suffix = 2;
    while (achievements.some((achievement) => achievement.id === id)) {
      id = `new_achievement_${suffix}`;
      suffix += 1;
    }
    const next = createAchievement(id);
    setAchievements((current) => [...current, next]);
    setSelected(achievements.length);
    setIssues([]);
    setNotice('');
  };

  const duplicateAchievement = (): void => {
    if (!entry) {
      return;
    }
    let id = `${entry.id}_copy`;
    let suffix = 2;
    while (achievements.some((achievement) => achievement.id === id)) {
      id = `${entry.id}_copy_${suffix}`;
      suffix += 1;
    }
    const copy = { ...structuredClone(entry), id, title: `${entry.title}（副本）` };
    setAchievements((current) => [
      ...current.slice(0, selected + 1),
      copy,
      ...current.slice(selected + 1),
    ]);
    setSelected(selected + 1);
    setIssues([]);
    setNotice('');
  };

  const moveAchievement = (index: number, delta: number): void => {
    const target = index + delta;
    if (target < 0 || target >= achievements.length) {
      return;
    }
    const next = [...achievements];
    [next[index], next[target]] = [next[target]!, next[index]!];
    setAchievements(next);
    setSelected(target);
    setIssues([]);
    setNotice('');
  };

  const deleteAchievement = (): void => {
    if (!entry) {
      return;
    }
    if (!window.confirm(`确定删除成就「${entry.title}」吗？`)) {
      return;
    }
    const next = achievements.filter((_, index) => index !== selected);
    setAchievements(next);
    setSelected(Math.max(0, Math.min(selected, next.length - 1)));
    setIssues([]);
  };

  const switchTab = (next: 'achievements' | 'bestiary'): void => {
    setTab(next);
    setSearch('');
    setCategoryFilter('all');
    setIssues([]);
    setNotice('');
  };

  const save = useCallback(async (): Promise<void> => {
    setSaving(true);
    setNotice('');
    try {
      const normalized = normalizeAchievements(achievements);
      const response = await fetch('/api/achievements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ achievements: normalized }),
      });
      const result = (await response.json()) as { ok: boolean; issues?: string[] };
      if (result.ok) {
        setAchievements(normalized);
        setIssues([]);
        setSavedJson(JSON.stringify(normalized));
        setNotice('已保存到 achievements.json');
      } else {
        setIssues(result.issues ?? ['保存失败']);
      }
    } catch (error) {
      setIssues([error instanceof Error ? error.message : '保存失败']);
    } finally {
      setSaving(false);
    }
  }, [achievements]);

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

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') {
        return;
      }
      event.preventDefault();
      if (!saving && clientIssues.length === 0) {
        void save();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [clientIssues.length, save, saving]);

  const itemName = (itemId: string): string =>
    references.items.find((item) => item.id === itemId)?.name ?? itemId;
  const skillName = (skillId: string): string =>
    references.skills.find((skill) => skill.id === skillId)?.name ?? skillId;

  return (
    <div className="editor-shell">
      <datalist id="achievement-icon-options">
        {(references.icons ?? []).map((icon) => (
          <option key={icon} value={icon} />
        ))}
      </datalist>
      <datalist id="achievement-flag-options">
        {references.flags.map((flag) => (
          <option key={flag} value={flag} />
        ))}
      </datalist>

      <header className="editor-top">
        <div>
          <p className="editor-kicker">COLLECTION EDITOR</p>
          <h1>图鉴 / 成就编辑器</h1>
          <p className="editor-muted">
            直接读写 achievements.json · 条件树 / 引用校验 / 图鉴预览 · 引用可跳转 · Ctrl+S 保存
          </p>
        </div>
        <div className="editor-actions">
          {dirty ? <span className="editor-dirty">未保存更改</span> : null}
          {notice ? <span className="editor-saved">{notice}</span> : null}
          <button
            type="button"
            className="editor-button"
            onClick={() => {
              if (!dirty || window.confirm('有未保存更改，确定刷新页面吗？')) {
                window.location.reload();
              }
            }}
          >
            刷新
          </button>
          {tab === 'achievements' ? (
            <button type="button" className="editor-button" onClick={addAchievement}>
              新建成就
            </button>
          ) : null}
          <button
            type="button"
            className="editor-button is-primary"
            disabled={saving || clientIssues.length > 0}
            onClick={save}
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </header>

      <nav className="editor-tabs">
        <button
          type="button"
          className={`editor-tab${tab === 'achievements' ? ' is-active' : ''}`}
          onClick={() => switchTab('achievements')}
        >
          成就
          <span className="editor-tab-count">{achievements.length}</span>
        </button>
        <button
          type="button"
          className={`editor-tab${tab === 'bestiary' ? ' is-active' : ''}`}
          onClick={() => switchTab('bestiary')}
        >
          图鉴
          <span className="editor-tab-count">{enemies.length}</span>
        </button>
      </nav>

      {shownIssues.length > 0 ? (
        <div className="editor-issues">
          <strong>需要处理（{shownIssues.length}）</strong>
          <ul>
            {shownIssues.slice(0, 12).map((issue, index) => (
              <li key={`${issue}-${index}`}>{issue}</li>
            ))}
            {shownIssues.length > 12 ? <li>…以及另外 {shownIssues.length - 12} 项</li> : null}
          </ul>
        </div>
      ) : null}

      {notice && !dirty ? <div className="editor-notice">{notice}</div> : null}

      {tab === 'achievements' ? (
        <div className="editor-body">
          <aside className="editor-list">
            <div className="editor-list-search">
              <input
                className="editor-input"
                placeholder="搜索成就 ID / 标题 / 描述 / 分类"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <select
                className="editor-input"
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
              >
                <option value="all">全部分类</option>
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
                <option value="未分类">未分类</option>
              </select>
              <small className="editor-hint">
                {visibleAchievements.length} 项 · 隐藏 {hiddenCount} · 总点数 {totalPoints}
              </small>
            </div>
            {visibleAchievements.map(({ achievement, index }) => (
              <button
                key={`${achievement.id}-${index}`}
                type="button"
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', String(index));
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  const from = Number(event.dataTransfer.getData('text/plain'));
                  if (Number.isInteger(from)) {
                    const next = reorderAchievements(achievements, from, index);
                    if (next !== achievements) {
                      setAchievements(next);
                      setSelected(index);
                      setIssues([]);
                      setNotice('');
                    }
                  }
                }}
                className={`editor-list-item${index === selected ? ' is-active' : ''}`}
                onClick={() => {
                  setSelected(index);
                  setIssues([]);
                  setNotice('');
                }}
              >
                <span className={`editor-kind${achievement.hidden ? ' hidden' : ''}`}>
                  {achievement.hidden ? '隐藏' : '成就'}
                </span>
                <span>
                  <strong>{achievement.title || '未命名'}</strong>
                  <small>{describeCondition(achievement.condition, references)}</small>
                </span>
              </button>
            ))}
            {visibleAchievements.length === 0 ? (
              <p className="editor-empty">没有匹配的成就</p>
            ) : null}
          </aside>

          <section className="editor-panel">
            {!entry ? (
              <div className="editor-empty">选择或新建一个成就</div>
            ) : (
              <>
                <div className="editor-card">
                  <div className="editor-card-head">
                    <h2>成就 · {entry.title || '未命名'}</h2>
                    <div className="editor-card-head-tools">
                      <button
                        type="button"
                        className="editor-button"
                        disabled={selected === 0}
                        onClick={() => moveAchievement(selected, -1)}
                      >
                        上移
                      </button>
                      <button
                        type="button"
                        className="editor-button"
                        disabled={selected === achievements.length - 1}
                        onClick={() => moveAchievement(selected, 1)}
                      >
                        下移
                      </button>
                      <button
                        type="button"
                        className="editor-button"
                        onClick={duplicateAchievement}
                      >
                        复制
                      </button>
                      <button
                        type="button"
                        className="editor-button is-danger"
                        onClick={deleteAchievement}
                      >
                        删除
                      </button>
                    </div>
                  </div>
                  <div className="editor-row">
                    <label>
                      成就 ID
                      <input
                        className="editor-input"
                        value={entry.id}
                        onChange={(event) => updateAchievement({ id: event.target.value })}
                      />
                      <small className="editor-hint">
                        修改 ID 会使旧存档中的解锁记录失效
                      </small>
                    </label>
                    <label className="editor-check">
                      <input
                        type="checkbox"
                        checked={entry.hidden === true}
                        onChange={(event) =>
                          updateAchievement({ hidden: event.target.checked || undefined })
                        }
                      />
                      隐藏成就（解锁前不显示标题与描述）
                    </label>
                    <label className="editor-field is-wide">
                      标题
                      <input
                        className="editor-input"
                        value={entry.title}
                        onChange={(event) => updateAchievement({ title: event.target.value })}
                      />
                    </label>
                    <label className="editor-field is-wide">
                      描述
                      <textarea
                        className="editor-input"
                        value={entry.description}
                        onChange={(event) =>
                          updateAchievement({ description: event.target.value })
                        }
                      />
                    </label>
                    <label>
                      成就点数
                      <input
                        className="editor-input"
                        type="number"
                        min={0}
                        step={1}
                        value={entry.points ?? 0}
                        onChange={(event) => {
                          const value = Number(event.target.value);
                          updateAchievement({
                            points: Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0,
                          });
                        }}
                      />
                    </label>
                    <label>
                      分类 / 平台
                      <input
                        className="editor-input"
                        placeholder="如 主线、支线、Steam"
                        value={entry.category ?? ''}
                        onChange={(event) =>
                          updateAchievement({ category: event.target.value || undefined })
                        }
                      />
                    </label>
                    <label>
                      图标资源名
                      <input
                        className="editor-input"
                        list="achievement-icon-options"
                        placeholder="缺省使用通用图标"
                        value={entry.icon ?? ''}
                        onChange={(event) =>
                          updateAchievement({ icon: event.target.value || undefined })
                        }
                      />
                    </label>
                  </div>
                </div>

                <div className="editor-card">
                  <div className="editor-card-head">
                    <h2>解锁条件</h2>
                    <span className="editor-hint">
                      {countLeaves(entry.condition)} 个叶子条件 · 深度{' '}
                      {conditionDepth(entry.condition)} / {MAX_CONDITION_DEPTH}
                    </span>
                  </div>
                  <p className="editor-hint">
                    AND / OR 组可嵌套，最多 {MAX_CONDITION_DEPTH} 层；旗帜与自定义键由内容包或运行时写入。
                  </p>
                  <div className="condition-root">
                    <ConditionEditor
                      condition={entry.condition}
                      references={references}
                      depth={1}
                      removable={false}
                      onChange={updateCondition}
                      onRemove={() => undefined}
                    />
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      ) : (
        <section>
          <div className="bestiary-toolbar">
            <input
              className="editor-input"
              placeholder="搜索图鉴 ID / 名称 / 描述"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <span className="editor-hint">共 {visibleEnemies.length} 条图鉴记录</span>
          </div>
          <div className="bestiary-grid">
            {visibleEnemies.map((enemy) => {
              const related = enemyAchievementIndex.get(enemy.id) ?? [];
              return (
                <article className="bestiary-card" key={enemy.id}>
                  <div className="bestiary-head">
                    <h2>{enemy.name}</h2>
                    <span className="badge">{enemy.id}</span>
                  </div>
                  <p className="bestiary-desc">{enemy.description}</p>
                  <div className="bestiary-meta">
                    <span className="badge">属性 {ELEMENT_LABELS[enemy.element] ?? enemy.element}</span>
                    {enemy.weakness ? (
                      <span className="badge weak">
                        弱点 {ELEMENT_LABELS[enemy.weakness] ?? enemy.weakness}
                      </span>
                    ) : null}
                    {enemy.resist ? (
                      <span className="badge resist">
                        抗性 {ELEMENT_LABELS[enemy.resist] ?? enemy.resist}
                      </span>
                    ) : null}
                    {enemy.boss ? <span className="badge boss">BOSS</span> : null}
                    <span className="badge">EXP {enemy.exp}</span>
                    <span className="badge">金币 {enemy.gold}</span>
                  </div>
                  <div className="bestiary-stats">
                    {(Object.keys(STAT_LABELS) as (keyof EnemyDef['stats'])[]).map((key) => (
                      <span key={key}>
                        {STAT_LABELS[key]} {enemy.stats[key]}
                      </span>
                    ))}
                  </div>
                  <div className="bestiary-section">
                    <strong>行动：</strong>
                    {enemy.actions.length === 0
                      ? '普通攻击'
                      : enemy.actions
                          .map((action) => `${skillName(action.skillId)} ×${action.weight}`)
                          .join('、')}
                  </div>
                  <div className="bestiary-section">
                    <strong>掉落：</strong>
                    {enemy.drops?.length
                      ? enemy.drops
                          .map(
                            (drop) =>
                              `${itemName(drop.itemId)} ${Math.round(drop.chance * 100)}%`,
                          )
                          .join('、')
                      : '无'}
                  </div>
                  <div className="bestiary-section">
                    <strong>相关成就：</strong>
                    {related.length > 0
                      ? related.map((achievement) => achievement.title).join('、')
                      : '无击杀类成就'}
                  </div>
                </article>
              );
            })}
          </div>
          {visibleEnemies.length === 0 ? (
            <p className="editor-empty">没有匹配的图鉴记录</p>
          ) : null}
        </section>
      )}
    </div>
  );
}
