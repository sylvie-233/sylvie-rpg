import type { QuestDef } from '@sylvie/types';

import {
  achievementHref,
  cutsceneHref,
  dialogueHref,
} from '@/lib/editor-links';
import type {
  FlowReferenceIssue,
  QuestFlowDiagnostic,
  QuestFlowLinks,
  QuestLinkKind,
} from '@/lib/quest-flow';

interface QuestFlowPanelProps {
  quest: QuestDef;
  links: QuestFlowLinks | undefined;
  flowDiagnostics: QuestFlowDiagnostic[];
  localFlowIssues: FlowReferenceIssue[];
  onSimulateTrigger: (
    eventType: 'startQuest' | 'advanceQuest' | 'completeQuest',
    source: string,
  ) => void;
}

const KIND_LABELS: Record<QuestLinkKind, string> = {
  start: '开始',
  advance: '推进',
  complete: '完成',
  condition: '条件',
  unlock: '伙伴',
  initial: '初始',
  main: '主任务',
};

const DIAGNOSTIC_LABELS: Record<'error' | 'warning' | 'info', string> = {
  error: '错误',
  warning: '警告',
  info: '提示',
};

function eventTypeOf(
  kind: QuestLinkKind,
): 'startQuest' | 'advanceQuest' | 'completeQuest' | undefined {
  if (kind === 'start') {
    return 'startQuest';
  }
  if (kind === 'advance') {
    return 'advanceQuest';
  }
  if (kind === 'complete') {
    return 'completeQuest';
  }
  return undefined;
}

export function QuestFlowPanel({
  quest,
  links,
  flowDiagnostics,
  localFlowIssues,
  onSimulateTrigger,
}: QuestFlowPanelProps) {
  const dialogues = links?.dialogues ?? [];
  const achievements = links?.achievements ?? [];
  const encounters = links?.encounters ?? [];
  const cutscenes = links?.cutscenes ?? [];
  const companions = links?.companions ?? [];
  const initial = links?.initial ?? [];
  const total =
    dialogues.length +
    achievements.length +
    encounters.length +
    cutscenes.length +
    companions.length +
    initial.length;

  const selectedDiagnostics: QuestFlowDiagnostic[] = [];
  const seen = new Set<string>();
  const addDiagnostic = (diagnostic: QuestFlowDiagnostic): void => {
    if (seen.has(diagnostic.message)) {
      return;
    }
    seen.add(diagnostic.message);
    selectedDiagnostics.push(diagnostic);
  };
  for (const diagnostic of flowDiagnostics) {
    if (diagnostic.questId === quest.id) {
      addDiagnostic(diagnostic);
    }
  }
  for (const issue of localFlowIssues) {
    if (issue.questId === quest.id) {
      addDiagnostic({ severity: issue.severity, questId: quest.id, message: issue.message });
    }
  }

  return (
    <section className="editor-card">
      <div className="editor-card-head">
        <h2>引用与流程</h2>
        <span className="editor-muted">
          {dialogues.length} 处对话 · {encounters.length} 处遭遇 · {cutscenes.length} 处演出 ·{' '}
          {achievements.length} 个成就 · {companions.length} 个伙伴 · {initial.length} 项初始配置
        </span>
      </div>

      {selectedDiagnostics.length > 0 ? (
        <div className="quest-flow-warnings">
          <strong>当前任务流程检查</strong>
          <ul>
            {selectedDiagnostics.map((diagnostic) => (
              <li key={`${diagnostic.severity}-${diagnostic.message}`} className={`is-${diagnostic.severity}`}>
                <span>{DIAGNOSTIC_LABELS[diagnostic.severity]}</span>
                {diagnostic.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {total === 0 ? (
        <p className="editor-muted">
          当前任务还没有被任何对话、成就、遭遇、演出、伙伴或初始配置开始、推进、完成或作为条件引用。
        </p>
      ) : (
        <div className="quest-flow-groups">
          {dialogues.length > 0 ? (
            <div className="quest-flow-group">
              <h3>对话（{dialogues.length}）</h3>
              <div className="quest-flow-list">
                {dialogues.map((link, index) => {
                  const eventType = eventTypeOf(link.kind);
                  return (
                    <div
                      className="quest-flow-row"
                      key={`${link.dialogueId}-${link.nodeId}-${link.kind}-${index}`}
                    >
                      <span className={`quest-link-kind ${link.kind}`}>
                        {KIND_LABELS[link.kind] ?? link.kind}
                      </span>
                      <span className="quest-flow-main">
                        <strong>{link.dialogueId}</strong>
                        <small>
                          {link.nodeId} · {link.detail}
                        </small>
                      </span>
                      {eventType ? (
                        <button
                          type="button"
                          className="editor-button quest-flow-trigger"
                          onClick={() =>
                            onSimulateTrigger(eventType, `对话 ${link.dialogueId}/${link.nodeId}`)
                          }
                        >
                          沙盒触发
                        </button>
                      ) : null}
                      <a
                        className="editor-link"
                        href={dialogueHref(link.dialogueId, link.nodeId)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        在对话编辑器中打开 ↗
                      </a>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {encounters.length > 0 ? (
            <div className="quest-flow-group">
              <h3>遭遇（{encounters.length}）</h3>
              <div className="quest-flow-list">
                {encounters.map((link, index) => {
                  const eventType = eventTypeOf(link.kind);
                  return (
                    <div
                      className="quest-flow-row"
                      key={`${link.encounterId}-${link.kind}-${index}`}
                    >
                      <span className={`quest-link-kind ${link.kind}`}>
                        {KIND_LABELS[link.kind] ?? link.kind}
                      </span>
                      <span className="quest-flow-main">
                        <strong>
                          {link.encounterId}
                          {link.boss ? ' · BOSS' : ''}
                        </strong>
                        <small>{link.detail}</small>
                      </span>
                      {eventType ? (
                        <button
                          type="button"
                          className="editor-button quest-flow-trigger"
                          onClick={() =>
                            onSimulateTrigger(eventType, `遭遇 ${link.encounterId}`)
                          }
                        >
                          沙盒触发
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {cutscenes.length > 0 ? (
            <div className="quest-flow-group">
              <h3>剧情演出（{cutscenes.length}）</h3>
              <div className="quest-flow-list">
                {cutscenes.map((link, index) => {
                  const eventType = eventTypeOf(link.kind);
                  return (
                    <div
                      className="quest-flow-row"
                      key={`${link.cutsceneId}-${link.stepIndex}-${link.kind}-${index}`}
                    >
                      <span className={`quest-link-kind ${link.kind}`}>
                        {KIND_LABELS[link.kind] ?? link.kind}
                      </span>
                      <span className="quest-flow-main">
                        <strong>{link.cutsceneId}</strong>
                        <small>{link.detail}</small>
                      </span>
                      {eventType ? (
                        <button
                          type="button"
                          className="editor-button quest-flow-trigger"
                          onClick={() =>
                            onSimulateTrigger(
                              eventType,
                              `演出 ${link.cutsceneId} 步骤 ${link.stepIndex + 1}`,
                            )
                          }
                        >
                          沙盒触发
                        </button>
                      ) : null}
                      <a
                        className="editor-link"
                        href={cutsceneHref(link.cutsceneId)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        在演出编辑器中打开 ↗
                      </a>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {achievements.length > 0 ? (
            <div className="quest-flow-group">
              <h3>关联成就（{achievements.length}）</h3>
              <div className="quest-flow-list">
                {achievements.map((achievement) => (
                  <div className="quest-flow-row" key={achievement.id}>
                    <span className="quest-link-kind condition">成就</span>
                    <span className="quest-flow-main">
                      <strong>{achievement.title}</strong>
                      <small>{achievement.id}</small>
                    </span>
                    <a
                      className="editor-link"
                      href={achievementHref(achievement.id)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      在成就编辑器中打开 ↗
                    </a>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {companions.length > 0 ? (
            <div className="quest-flow-group">
              <h3>伙伴解锁（{companions.length}）</h3>
              <div className="quest-flow-list">
                {companions.map((link, index) => (
                  <div
                    className="quest-flow-row"
                    key={`${link.companionId}-${index}`}
                  >
                    <span className="quest-link-kind unlock">
                      {KIND_LABELS.unlock}
                    </span>
                    <span className="quest-flow-main">
                      <strong>{link.name}</strong>
                      <small>
                        {link.companionId} · {link.detail}
                      </small>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {initial.length > 0 ? (
            <div className="quest-flow-group">
              <h3>初始与规则（{initial.length}）</h3>
              <div className="quest-flow-list">
                {initial.map((link, index) => (
                  <div className="quest-flow-row" key={`${link.source}-${index}`}>
                    <span className={`quest-link-kind ${link.kind}`}>
                      {KIND_LABELS[link.kind] ?? link.kind}
                    </span>
                    <span className="quest-flow-main">
                      <strong>{link.source === 'initial' ? 'initial.quests' : 'rules.mainQuestId'}</strong>
                      <small>{link.detail}</small>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {flowDiagnostics.length > 0 ? (
        <details className="quest-flow-diagnostics-all">
          <summary>全部流程检查（{flowDiagnostics.length} 项）</summary>
          <ul>
            {flowDiagnostics.map((diagnostic, index) => (
              <li
                key={`${diagnostic.questId ?? 'global'}-${diagnostic.severity}-${index}`}
                className={`is-${diagnostic.severity}`}
              >
                <span>{DIAGNOSTIC_LABELS[diagnostic.severity]}</span>
                {diagnostic.questId ? `[${diagnostic.questId}] ` : ''}
                {diagnostic.message}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
