'use client';

import { useMemo, useState } from 'react';

import type { QuestDef } from '@sylvie/types';

import {
  QUEST_TIMELINE_ACTION_LABELS,
  QUEST_TIMELINE_SOURCE_LABELS,
} from '@/lib/quest-timeline';
import type {
  QuestDependencyEdge,
  QuestDependencyKind,
  QuestTimelineEvent,
  QuestTimelineReport,
  QuestTimelineSourceType,
} from '@/lib/quest-timeline';

interface QuestTimelinePanelProps {
  quests: Record<string, QuestDef>;
  selectedQuestId: string;
  timeline: QuestTimelineReport;
  onSelectQuest: (questId: string) => void;
}

const VIEW_LABELS: Record<'relations' | 'timeline', string> = {
  relations: '任务关系',
  timeline: '剧情时间线',
};

const DEPENDENCY_KIND_LABELS: Record<QuestDependencyKind, string> = {
  'same-event': '同事件',
  'dialogue-flow': '对话顺序',
  condition: '对话条件',
  'completed-flag': '完成旗帜',
};

const SOURCE_LINK_LABELS: Partial<Record<QuestTimelineSourceType, string>> = {
  dialogue: '在对话编辑器中打开 ↗',
  cutscene: '在演出编辑器中打开 ↗',
  achievement: '在成就编辑器中打开 ↗',
  encounter: '在数据表中查看敌人 ↗',
};

function eventActionClass(action: QuestTimelineEvent['action']): string {
  if (action === 'start' || action === 'advance' || action === 'complete') {
    return action;
  }
  if (action === 'initial') {
    return 'initial';
  }
  if (action === 'main') {
    return 'main';
  }
  return 'condition';
}

export function QuestTimelinePanel({
  quests,
  selectedQuestId,
  timeline,
  onSelectQuest,
}: QuestTimelinePanelProps) {
  const [view, setView] = useState<'relations' | 'timeline'>('relations');
  const [scope, setScope] = useState<'selected' | 'all'>('selected');

  const titleOf = (questId: string): string => quests[questId]?.title || questId;

  const incoming = useMemo(
    () => timeline.edges.filter((edge) => edge.to === selectedQuestId),
    [selectedQuestId, timeline.edges],
  );
  const outgoing = useMemo(
    () => timeline.edges.filter((edge) => edge.from === selectedQuestId),
    [selectedQuestId, timeline.edges],
  );
  const selectedEvents = timeline.byQuest[selectedQuestId] ?? [];
  const visibleEvents = scope === 'selected' ? selectedEvents : timeline.events;
  const selectedTitle = titleOf(selectedQuestId);

  const renderQuestButton = (
    questId: string,
    options: { highlight?: boolean; suffix?: string } = {},
  ) => (
    <button
      type="button"
      className={`quest-relation-task${options.highlight ? ' is-current' : ''}`}
      title={`选中任务 ${questId}`}
      onClick={() => onSelectQuest(questId)}
    >
      <span>{titleOf(questId)}</span>
      <small>
        {questId}
        {options.suffix ? ` · ${options.suffix}` : ''}
      </small>
    </button>
  );

  const renderEdgeRow = (edge: QuestDependencyEdge, direction: 'incoming' | 'outgoing') => (
    <div className="quest-relation-edge" key={`${edge.from}->${edge.to}`}>
      <div className="quest-relation-edge-main">
        {direction === 'incoming' ? (
          <>
            {renderQuestButton(edge.from)}
            <span className="quest-relation-arrow" aria-hidden="true">
              →
            </span>
            {renderQuestButton(edge.to, { highlight: true })}
          </>
        ) : (
          <>
            {renderQuestButton(edge.from, { highlight: true })}
            <span className="quest-relation-arrow" aria-hidden="true">
              →
            </span>
            {renderQuestButton(edge.to)}
          </>
        )}
        <span className={`quest-dependency-kind is-${edge.kind}`}>
          {DEPENDENCY_KIND_LABELS[edge.kind]}
        </span>
      </div>
      <ul className="quest-relation-reasons">
        {edge.reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
    </div>
  );

  const summary = timeline.summary;

  return (
    <section className="editor-card quest-timeline-card">
      <div className="editor-card-head">
        <div className="quest-timeline-tabs" role="tablist" aria-label="任务关系与剧情时间线">
          {(['relations', 'timeline'] as const).map((entry) => (
            <button
              key={entry}
              type="button"
              role="tab"
              aria-selected={view === entry}
              className={`quest-timeline-tab${view === entry ? ' is-active' : ''}`}
              onClick={() => setView(entry)}
            >
              {VIEW_LABELS[entry]}
              <small>
                {entry === 'relations'
                  ? `${timeline.edges.length} 条依赖`
                  : `${timeline.events.length} 个事件`}
              </small>
            </button>
          ))}
        </div>
        <span className="editor-muted">
          {selectedTitle}（{selectedQuestId}）
        </span>
      </div>

      {timeline.diagnostics.length > 0 ? (
        <div className="quest-flow-warnings">
          <strong>任务关系检查（启发式推导）</strong>
          <ul>
            {timeline.diagnostics.map((diagnostic, index) => (
              <li
                key={`${diagnostic.message}-${index}`}
                className={`is-${diagnostic.severity}`}
              >
                <span>{diagnostic.severity === 'error' ? '错误' : '警告'}</span>
                {diagnostic.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {view === 'relations' ? (
        <div className="quest-relations-view">
          <p className="editor-muted quest-relation-note">
            依赖关系由内容顺序启发式推导（同事件、同对话流程、quest_completed 旗帜或对话完成条件），仅用于梳理任务先后，不会改变运行时任务状态。点击任务卡片可切换当前选中任务。
          </p>

          {quests[selectedQuestId] ? (
            <div className="quest-relation-columns">
              <div className="quest-relation-column">
                <h3>前置任务（{incoming.length}）</h3>
                {incoming.length > 0 ? (
                  incoming.map((edge) => renderEdgeRow(edge, 'incoming'))
                ) : (
                  <p className="editor-muted">
                    没有推导出前置依赖，可能是依赖起点，或尚未通过同事件、同对话流程、完成旗帜等线索关联。
                  </p>
                )}
              </div>
              <div className="quest-relation-column">
                <h3>后续任务（{outgoing.length}）</h3>
                {outgoing.length > 0 ? (
                  outgoing.map((edge) => renderEdgeRow(edge, 'outgoing'))
                ) : (
                  <p className="editor-muted">没有推导出后续依赖，可能是依赖终点。</p>
                )}
              </div>
            </div>
          ) : (
            <p className="editor-muted">请选择左侧任务查看依赖关系。</p>
          )}

          <div className="quest-relation-summary">
            <div className="quest-relation-summary-item">
              <h4>依赖起点 · 无入边（{summary.noIncoming.length}）</h4>
              {summary.noIncoming.length > 0 ? (
                <div className="quest-relation-chips">
                  {summary.noIncoming.map((questId) => (
                    <button
                      key={questId}
                      type="button"
                      className={`quest-relation-chip${questId === selectedQuestId ? ' is-active' : ''}`}
                      onClick={() => onSelectQuest(questId)}
                    >
                      {titleOf(questId)}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="editor-muted">无</p>
              )}
            </div>
            <div className="quest-relation-summary-item">
              <h4>依赖终点 · 无出边（{summary.noOutgoing.length}）</h4>
              {summary.noOutgoing.length > 0 ? (
                <div className="quest-relation-chips">
                  {summary.noOutgoing.map((questId) => (
                    <button
                      key={questId}
                      type="button"
                      className={`quest-relation-chip${questId === selectedQuestId ? ' is-active' : ''}`}
                      onClick={() => onSelectQuest(questId)}
                    >
                      {titleOf(questId)}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="editor-muted">无</p>
              )}
            </div>
            <div className="quest-relation-summary-item">
              <h4>孤立任务（{summary.isolatedQuests.length}）</h4>
              {summary.isolatedQuests.length > 0 ? (
                <div className="quest-relation-chips">
                  {summary.isolatedQuests.map((questId) => (
                    <button
                      key={questId}
                      type="button"
                      className={`quest-relation-chip${questId === selectedQuestId ? ' is-active' : ''}`}
                      onClick={() => onSelectQuest(questId)}
                    >
                      {titleOf(questId)}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="editor-muted">无</p>
              )}
            </div>
          </div>

          {timeline.edges.length > 0 ? (
            <details className="quest-relation-all">
              <summary>全部依赖边（{timeline.edges.length} 条）</summary>
              <div className="quest-flow-list">
                {timeline.edges.map((edge) => (
                  <div
                    className="quest-flow-row quest-relation-all-row"
                    key={`all-${edge.from}->${edge.to}`}
                  >
                    <button
                      type="button"
                      className="quest-relation-inline-task"
                      onClick={() => onSelectQuest(edge.from)}
                    >
                      {titleOf(edge.from)}
                    </button>
                    <span className="quest-relation-arrow" aria-hidden="true">
                      →
                    </span>
                    <button
                      type="button"
                      className="quest-relation-inline-task"
                      onClick={() => onSelectQuest(edge.to)}
                    >
                      {titleOf(edge.to)}
                    </button>
                    <span className={`quest-dependency-kind is-${edge.kind}`}>
                      {DEPENDENCY_KIND_LABELS[edge.kind]}
                    </span>
                    <span className="quest-relation-all-reason">{edge.reason}</span>
                  </div>
                ))}
              </div>
            </details>
          ) : null}
        </div>
      ) : (
        <div className="quest-timeline-view">
          <div className="quest-timeline-toolbar">
            <div className="editor-filter-row">
              {(
                [
                  ['selected', `当前任务（${selectedEvents.length}）`],
                  ['all', `全部任务（${timeline.events.length}）`],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`editor-filter-chip${scope === value ? ' is-active' : ''}`}
                  onClick={() => setScope(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="editor-muted">
              顺序：初始/规则 → 对话流程 → 遭遇 → 演出步骤 → 成就条件
            </span>
          </div>

          {visibleEvents.length === 0 ? (
            <p className="editor-muted">
              {scope === 'selected'
                ? `任务「${selectedTitle}」还没有时间线事件；可在对话、遭遇或剧情演出中添加 startQuest / advanceQuest / completeQuest 效果。`
                : '当前没有可展示的剧情时间线事件。'}
            </p>
          ) : (
            <ol className="quest-timeline-list">
              {visibleEvents.map((event) => {
                const linkLabel = SOURCE_LINK_LABELS[event.source];
                return (
                  <li className="quest-timeline-event" key={event.id}>
                    <span className="quest-timeline-order">#{event.order + 1}</span>
                    <span className={`quest-timeline-source is-${event.source}`}>
                      {QUEST_TIMELINE_SOURCE_LABELS[event.source]}
                    </span>
                    <span className={`quest-link-kind ${eventActionClass(event.action)}`}>
                      {QUEST_TIMELINE_ACTION_LABELS[event.action]}
                    </span>
                    <span className="quest-flow-main quest-timeline-main">
                      <span className="quest-timeline-location">
                        {scope === 'all' ? (
                          <button
                            type="button"
                            className="quest-relation-inline-task"
                            onClick={() => onSelectQuest(event.questId)}
                          >
                            {event.questTitle}
                          </button>
                        ) : null}
                        <strong>{event.location}</strong>
                      </span>
                      <small>{event.detail}</small>
                    </span>
                    {event.href && linkLabel ? (
                      <a
                        className="editor-link"
                        href={event.href}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {linkLabel}
                      </a>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
