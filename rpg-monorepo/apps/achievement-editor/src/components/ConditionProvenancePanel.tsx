'use client';

import { useMemo } from 'react';

import {
  PROVENANCE_KIND_LABELS,
  cutscenesForAchievement,
} from '@/lib/achievement-provenance';
import type {
  AchievementProvenanceData,
  ConditionProvenanceAnalysis,
  ConditionProvenanceLeaf,
  ProvenanceKind,
  ProvenanceSource,
} from '@/lib/achievement-provenance';
import { describeCondition } from '@/lib/achievement-model';
import type { AchievementReferences } from '@/lib/achievement-model';
import { cutsceneHref, questHref } from '@/lib/editor-links';

interface ConditionProvenancePanelProps {
  achievementId: string;
  references: AchievementReferences;
  provenance: AchievementProvenanceData;
  analysis: ConditionProvenanceAnalysis;
}

const SOURCE_LINK_LABELS: Partial<Record<ProvenanceKind, string>> = {
  dialogue: '打开对话编辑器',
  cutscene: '打开演出编辑器',
  quest: '打开任务编辑器',
  map: '打开地图编辑器',
  shop: '打开数据表 · 商店',
  recipe: '打开数据表 · 配方',
  enemy: '打开数据表 · 敌人',
  item: '打开数据表 · 物品',
  achievement: '打开成就编辑器',
};

function sourceTitle(leaf: ConditionProvenanceLeaf): string {
  switch (leaf.kind) {
    case 'flag':
      return 'setFlag 生产者';
    case 'item':
      return '获取来源';
    case 'kill':
      return '出现遭遇';
    case 'quest':
      return '启动 / 初始来源';
    default:
      return '静态来源';
  }
}

function consumerTitle(leaf: ConditionProvenanceLeaf): string {
  switch (leaf.kind) {
    case 'flag':
      return '消费位置';
    case 'item':
      return '需求 / 使用位置';
    case 'quest':
      return '关联 / 条件引用';
    case 'kill':
      return '关联 / 击杀要求';
    default:
      return '需求位置';
  }
}

function statusLabel(leaf: ConditionProvenanceLeaf): string {
  switch (leaf.status) {
    case 'ok':
      return `来源 ${leaf.sources.length} 处`;
    case 'missing':
      return '无静态来源';
    case 'dynamic':
      return '运行时键';
    default:
      return '待填写';
  }
}

function SourceRow({ source }: { source: ProvenanceSource }) {
  const kindLabel = PROVENANCE_KIND_LABELS[source.kind] ?? '其他';
  const linkLabel = SOURCE_LINK_LABELS[source.kind] ?? '打开编辑器';
  return (
    <li className="provenance-source">
      <span className={`provenance-kind is-${source.kind}`}>{kindLabel}</span>
      <span className="provenance-source-main">
        <strong>{source.label}</strong>
        {source.detail ? <small>{source.detail}</small> : null}
      </span>
      {source.href ? (
        <a
          className="editor-link provenance-source-link"
          href={source.href}
          target="_blank"
          rel="noreferrer"
        >
          {linkLabel} ↗
        </a>
      ) : null}
    </li>
  );
}

function SourceList({
  sources,
  emptyText,
}: {
  sources: ProvenanceSource[];
  emptyText: string;
}) {
  if (sources.length === 0) {
    return <p className="provenance-empty-inline">{emptyText}</p>;
  }
  return (
    <ul className="provenance-source-list">
      {sources.map((source, index) => (
        <SourceRow key={`${source.kind}-${source.label}-${source.detail ?? ''}-${index}`} source={source} />
      ))}
    </ul>
  );
}

function ConsumerDetails({
  title,
  sources,
  emptyText,
}: {
  title: string;
  sources: ProvenanceSource[];
  emptyText: string;
}) {
  return (
    <details className="provenance-consumers">
      <summary>
        {title} {sources.length} 处
      </summary>
      <SourceList sources={sources} emptyText={emptyText} />
    </details>
  );
}

export function ConditionProvenancePanel({
  achievementId,
  references,
  provenance,
  analysis,
}: ConditionProvenancePanelProps) {
  const triggeredCutscenes = useMemo(
    () => cutscenesForAchievement(provenance, achievementId.trim()),
    [achievementId, provenance],
  );

  return (
    <section className="editor-card provenance-card">
      <div className="editor-card-head">
        <h2>条件来源</h2>
        <span className="provenance-summary">
          {analysis.leaves.length} 个叶子 · {analysis.resolvedCount} 个有静态来源
          {analysis.missingCount > 0 ? ` · ${analysis.missingCount} 个待补充` : ''}
          {analysis.dynamicCount > 0 ? ` · ${analysis.dynamicCount} 个运行时键` : ''}
        </span>
      </div>
      <p className="editor-hint">
        来源基于磁盘最新 JSON 与内容包静态推导，仅作提示、不会阻止保存；旗帜、物品或自定义键也可能由运行时代码动态写入或发放。
      </p>

      {analysis.leaves.length === 0 ? (
        <p className="provenance-empty">
          当前条件树还没有叶子条件，添加条件后会显示其来源。
        </p>
      ) : (
        <div className="provenance-leaves">
          {analysis.leaves.map((leaf, index) => {
            const showSources =
              leaf.status !== 'empty' &&
              leaf.kind !== 'custom' &&
              leaf.kind !== 'unknown';
            const showConsumers =
              leaf.status !== 'empty' &&
              (leaf.kind === 'flag' ||
                leaf.kind === 'item' ||
                leaf.kind === 'quest' ||
                leaf.kind === 'kill');
            const producerTitle = sourceTitle(leaf);
            const requirementTitle = consumerTitle(leaf);
            return (
              <article
                key={`${leaf.path}-${index}`}
                className={`provenance-leaf${leaf.status === 'missing' ? ' is-missing' : ''}${
                  leaf.status === 'dynamic' ? ' is-dynamic' : ''
                }`}
              >
                <div className="provenance-leaf-head">
                  <span className="provenance-leaf-path">路径 {leaf.path}</span>
                  <strong>{describeCondition(leaf.condition, references)}</strong>
                  <span className={`provenance-status is-${leaf.status}`}>
                    {statusLabel(leaf)}
                  </span>
                </div>

                {leaf.kind === 'quest' && leaf.definitionExists === true ? (
                  <div className="provenance-definition">
                    <span className="provenance-kind is-quest">任务定义</span>
                    <span>已在任务数据中定义</span>
                    {leaf.targetId ? (
                      <a
                        className="editor-link"
                        href={questHref(leaf.targetId)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        打开任务编辑器 ↗
                      </a>
                    ) : null}
                  </div>
                ) : null}

                {leaf.warning ? (
                  <p className="provenance-warning" role="status">
                    <span>提示</span>
                    {leaf.warning}
                  </p>
                ) : null}

                {leaf.note ? <p className="provenance-note">{leaf.note}</p> : null}

                {showSources ? (
                  <div className="provenance-section">
                    <strong className="provenance-section-title">
                      {producerTitle}（{leaf.sources.length}）
                    </strong>
                    <SourceList
                      sources={leaf.sources}
                      emptyText={`暂未找到${producerTitle}`}
                    />
                  </div>
                ) : null}

                {showConsumers ? (
                  <ConsumerDetails
                    title={requirementTitle}
                    sources={leaf.consumers}
                    emptyText={`暂无${requirementTitle}`}
                  />
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      <div className="provenance-cutscenes">
        <h3>解锁触发的剧情演出</h3>
        {achievementId.trim() === '' ? (
          <p className="provenance-empty">
            填写成就 ID 后可查看以该成就为触发器的剧情演出。
          </p>
        ) : triggeredCutscenes.length === 0 ? (
          <p className="provenance-empty">
            没有以该成就（{achievementId}）为触发器的剧情演出。
          </p>
        ) : (
          <ul className="provenance-source-list">
            {triggeredCutscenes.map((cutscene) => (
              <li className="provenance-source" key={cutscene.id}>
                <span className="provenance-kind is-cutscene">演出</span>
                <span className="provenance-source-main">
                  <strong>{cutscene.title || cutscene.id}</strong>
                  <small>
                    {cutscene.id}
                    {cutscene.description ? ` · ${cutscene.description}` : ''}
                  </small>
                </span>
                <a
                  className="editor-link provenance-source-link"
                  href={cutsceneHref(cutscene.id)}
                  target="_blank"
                  rel="noreferrer"
                >
                  打开演出编辑器 ↗
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
