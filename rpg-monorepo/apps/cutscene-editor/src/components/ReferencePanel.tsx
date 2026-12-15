'use client';

import { useMemo } from 'react';

import type { CutsceneDef } from '@sylvie/types';

import type { EditorLinks } from '@/lib/editor-links';
import type { CutsceneReferences } from '@/lib/cutscene-model';
import {
  summarizeCutsceneEffects,
} from '@/lib/reference-index';
import type {
  CutsceneUsage,
  CutsceneUsageIndex,
  FlagSource,
  TriggerProvenance,
} from '@/lib/reference-index';

interface ReferencePanelProps {
  entry: CutsceneDef;
  provenance: readonly TriggerProvenance[];
  references: CutsceneReferences;
  usages: CutsceneUsageIndex;
  knownCutsceneIds: readonly string[];
  links: EditorLinks;
}

const PROVENANCE_STATUS_LABELS: Record<TriggerProvenance['status'], string> = {
  ok: '正常',
  warning: '警告',
  error: '错误',
  manual: '手动',
};

const MAX_UNRESOLVED_DISPLAY = 8;

function sourceEditorLabel(source: FlagSource): string {
  switch (source.editor) {
    case 'dialogue':
      return '对话编辑器';
    case 'cutscene':
      return '演出编辑器';
    case 'map':
      return '地图编辑器';
    case 'quest':
      return '任务编辑器';
    default:
      return '打开';
  }
}

function usageLinkLabel(usage: CutsceneUsage): string {
  return usage.editor === 'cutscene' ? '来源演出' : '对话编辑器';
}

function SourceList({ sources }: { sources: readonly FlagSource[] }) {
  if (sources.length === 0) {
    return null;
  }
  return (
    <ul className="ref-source-list">
      {sources.map((source, index) => (
        <li
          className="ref-source-row"
          key={`${source.kind}-${source.path ?? source.label}-${index}`}
        >
          <span className="ref-kind">{source.kindLabel}</span>
          <span className="ref-main">
            <strong>{source.label}</strong>
            <small>
              {source.detail ? `${source.detail} · ` : ''}
              写入 {source.value ? 'true' : 'false'}
            </small>
          </span>
          {source.href ? (
            <a
              className="editor-link"
              href={source.href}
              target="_blank"
              rel="noreferrer"
            >
              {sourceEditorLabel(source)}
            </a>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function ReferencePanel({
  entry,
  provenance,
  references,
  usages,
  knownCutsceneIds,
  links,
}: ReferencePanelProps) {
  const currentId = entry.id.trim();
  const currentUsages = useMemo(
    () => (currentId ? usages[currentId] ?? [] : []),
    [currentId, usages],
  );
  const unresolved = useMemo(() => {
    const known = new Set(
      knownCutsceneIds.map((id) => id.trim()).filter(Boolean),
    );
    const list: { targetId: string; usage: CutsceneUsage }[] = [];
    for (const [targetId, items] of Object.entries(usages)) {
      if (known.has(targetId)) {
        continue;
      }
      for (const usage of items) {
        list.push({ targetId, usage });
      }
    }
    return list;
  }, [knownCutsceneIds, usages]);
  const effectSummary = useMemo(
    () => summarizeCutsceneEffects(entry, { references, links }),
    [entry, references, links],
  );

  return (
    <section className="editor-card reference-card">
      <div className="editor-card-head">
        <h2>引用与触发</h2>
        <small className="editor-hint reference-counts">
          {currentUsages.length} 处 playCutscene · {provenance.length} 个触发器 ·{' '}
          {effectSummary.entries.length} 项效果引用
        </small>
      </div>

      <div className="ref-section">
        <h3>
          被 playCutscene 引用
          <span className="ref-section-count">{currentUsages.length}</span>
        </h3>
        <p className="editor-hint">
          来自页面加载时的最新 dialogues.json / 其它演出 / 遭遇胜利效果；跨编辑器修改后请刷新页面同步。
        </p>
        {currentUsages.length === 0 ? (
          <p className="editor-empty-inline">
            暂无内容通过 <code>playCutscene</code> 引用该演出；可通过下方自动触发器或调试钩子手动播放。
          </p>
        ) : (
          <ul className="ref-list">
            {currentUsages.map((usage, index) => (
              <li
                className="ref-row"
                key={`${usage.path}-${usage.kind}-${index}`}
              >
                <span className="ref-kind">{usage.kindLabel}</span>
                <span className="ref-main">
                  <strong>{usage.label}</strong>
                  {usage.detail ? <small>{usage.detail}</small> : null}
                  {usage.choiceIndex !== undefined ? (
                    <small>
                      选项索引 {usage.choiceIndex}（第 {usage.choiceIndex + 1} 项）
                    </small>
                  ) : null}
                </span>
                {usage.href ? (
                  <a
                    className="editor-link"
                    href={usage.href}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {usageLinkLabel(usage)}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {unresolved.length > 0 ? (
          <div className="ref-warning" role="alert">
            <strong>
              悬空 playCutscene 引用（{unresolved.length}）
            </strong>
            <ul>
              {unresolved
                .slice(0, MAX_UNRESOLVED_DISPLAY)
                .map(({ targetId, usage }, index) => (
                  <li key={`${targetId}-${usage.path}-${index}`}>
                    <code>{targetId}</code> ← {usage.label}
                    {usage.href ? (
                      <a
                        className="editor-link"
                        href={usage.href}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {usageLinkLabel(usage)}
                      </a>
                    ) : null}
                  </li>
                ))}
            </ul>
            {unresolved.length > MAX_UNRESOLVED_DISPLAY ? (
              <small>
                …以及另外 {unresolved.length - MAX_UNRESOLVED_DISPLAY} 处
              </small>
            ) : null}
            <small>
              这些引用指向不存在或已改名的演出 ID；请在对话/来源演出中更新，或恢复对应演出 ID。
            </small>
          </div>
        ) : null}
      </div>

      <div className="ref-section">
        <h3>
          触发条件来源
          <span className="ref-section-count">{provenance.length}</span>
        </h3>
        {provenance.length === 0 ? (
          <p className="editor-empty-inline">
            未配置触发器；仅能通过 <code>playCutscene</code> / 调试钩子手动播放。
          </p>
        ) : (
          <div className="provenance-list">
            {provenance.map((item) => (
              <div
                className={`provenance-row is-${item.status}`}
                key={item.index}
              >
                <div className="provenance-head">
                  <span className="provenance-index">#{item.index + 1}</span>
                  <strong>{item.label}</strong>
                  <span className={`provenance-badge is-${item.status}`}>
                    {PROVENANCE_STATUS_LABELS[item.status]}
                  </span>
                </div>
                {item.issues.length > 0 ? (
                  <ul className="provenance-issues">
                    {item.issues.map((issue, issueIndex) => (
                      <li
                        key={`${issue.severity}-${issue.message}-${issueIndex}`}
                        className={`is-${issue.severity}`}
                      >
                        {issue.severity === 'error' ? '错误' : '警告'}：
                        {issue.message}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <small className="provenance-summary">{item.summary}</small>
                )}

                {item.sources.length > 0 ? (
                  <SourceList sources={item.sources} />
                ) : null}

                {item.achievement?.exists ? (
                  <div className="provenance-detail">
                    <div className="provenance-detail-line">
                      <span>
                        成就「{item.achievement.title ?? item.achievement.id}」（
                        {item.achievement.id}）
                      </span>
                      {item.achievement.href ? (
                        <a
                          className="editor-link"
                          href={item.achievement.href}
                          target="_blank"
                          rel="noreferrer"
                        >
                          成就编辑器
                        </a>
                      ) : null}
                    </div>
                    <small>
                      解锁条件：{item.achievement.conditionSummary ?? '未知'}
                    </small>
                    {item.achievement.dependencyFlags.length > 0 ? (
                      <div className="provenance-dependencies">
                        {item.achievement.dependencyFlags.map((dependency) => (
                          <div
                            className="provenance-dependency"
                            key={dependency.flag}
                          >
                            <small>
                              条件旗帜 <code>{dependency.flag}</code>：
                              {dependency.sources.length > 0
                                ? `${dependency.sources.length} 处设置来源`
                                : '未找到设置来源'}
                            </small>
                            <SourceList sources={dependency.sources} />
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {item.map?.exists ? (
                  <div className="provenance-detail-line">
                    <span>
                      地图「{item.map.name ?? item.map.id}」（{item.map.id}）
                    </span>
                    {item.map.href ? (
                      <a
                        className="editor-link"
                        href={item.map.href}
                        target="_blank"
                        rel="noreferrer"
                      >
                        地图编辑器
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="ref-section">
        <h3>
          步骤效果引用摘要
          <span className="ref-section-count">
            {effectSummary.entries.length}
          </span>
        </h3>
        <p className="editor-hint">
          共 {effectSummary.totalEffects} 个步骤效果，分布在{' '}
          {effectSummary.stepsWithEffects} 个步骤；物品 / 任务 / 地图 / 演出 /
          商店可跳转对应编辑器。
        </p>
        {effectSummary.entries.length === 0 ? (
          <p className="editor-empty-inline">
            {effectSummary.totalEffects > 0
              ? '步骤 effects 未引用物品、任务、旗帜等可追踪内容。'
              : '步骤 effects 为空；可在步骤卡片中配置 setFlag / giveItem 等效果。'}
          </p>
        ) : (
          <ul className="ref-list">
            {effectSummary.entries.map((item) => (
              <li
                className="ref-row"
                key={`${item.kind}:${item.id}`}
              >
                <span className={`ref-kind is-${item.kind}`}>
                  {item.kindLabel}
                </span>
                <span className="ref-main">
                  <strong>{item.label}</strong>
                  <small>
                    {item.detail ? `${item.detail} · ` : ''}第{' '}
                    {item.stepIndexes.map((index) => index + 1).join('、')} 步
                  </small>
                </span>
                {item.href ? (
                  <a
                    className="editor-link"
                    href={item.href}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {item.editor === 'quest'
                      ? '任务编辑器'
                      : item.editor === 'map'
                        ? '地图编辑器'
                        : item.editor === 'cutscene'
                          ? '演出编辑器'
                          : '数据表编辑器'}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {effectSummary.otherEffects.length > 0 ? (
          <p className="editor-hint">
            其它效果：
            {effectSummary.otherEffects
              .map(
                (effect) =>
                  `${effect.label} ×${effect.count}（第 ${effect.stepIndexes
                    .map((index) => index + 1)
                    .join('、')} 步）`,
              )
              .join('；')}
          </p>
        ) : null}
      </div>
    </section>
  );
}
