'use client';

import { useEffect, useRef, useState } from 'react';

import type { DialogueNodeDef } from '@sylvie/types';

import { conditionSummary, parseTags } from '@/lib/dialogue-model';
import type { DialogueEditorApi } from '@/lib/use-dialogue-editor';

import { ConditionEditor } from './ConditionEditor';
import { EffectsEditor } from './EffectsEditor';

function TargetSelect({
  value,
  nodeIds,
  onChange,
  placeholder = '结束对话',
}: {
  value: string | undefined;
  nodeIds: string[];
  onChange: (value: string | undefined) => void;
  placeholder?: string;
}) {
  return (
    <select
      className="editor-input"
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value || undefined)}
    >
      <option value="">{placeholder}</option>
      {nodeIds.map((nodeId) => (
        <option key={nodeId} value={nodeId}>
          {nodeId}
        </option>
      ))}
    </select>
  );
}

function NodeBranchEditor({
  editor,
  node,
  nodeId,
  nodeIds,
}: {
  editor: DialogueEditorApi;
  node: DialogueNodeDef;
  nodeId: string;
  nodeIds: string[];
}) {
  const hasChoices = Boolean(node.choices && node.choices.length > 0);
  const setNext = (value: string | undefined): void => {
    editor.updateNode(nodeId, (draft) => {
      if (value) {
        draft.next = value;
      } else {
        delete draft.next;
      }
    });
  };
  const setFallback = (value: string | undefined): void => {
    editor.updateNode(nodeId, (draft) => {
      if (value) {
        draft.fallback = value;
      } else {
        delete draft.fallback;
      }
    });
  };

  return (
    <div className="inspector-block">
      <div className="section-heading small">
        <h3>分支</h3>
        <span className="muted">{hasChoices ? '选项模式' : '线性模式'}</span>
      </div>
      <label className="field">
        <span>{hasChoices ? '全部选项不可用时（兜底）' : '下一节点'}</span>
        <TargetSelect value={node.next} nodeIds={nodeIds} onChange={setNext} />
      </label>
      {hasChoices ? (
        <p className="panel-hint">
          有可见选项时优先展示选项；当所有选项条件都不满足或没有可见选项时，沿此 next 继续（未设置则结束对话）。
        </p>
      ) : null}
      {node.condition ? (
        <label className="field">
          <span>条件不满足时</span>
          <TargetSelect
            value={node.fallback}
            nodeIds={nodeIds}
            onChange={setFallback}
            placeholder="结束对话"
          />
        </label>
      ) : null}

      <div className="section-heading small">
        <h3>选项</h3>
        <button type="button" className="mini-button" onClick={() => editor.addChoice(nodeId)}>
          + 选项
        </button>
      </div>
      {!hasChoices ? (
        <p className="panel-hint">
          没有选项时，显示完文本后沿“下一节点”继续。添加选项可做 Yarn 式分支。
        </p>
      ) : (
        <div className="choice-editor-list">
          {(node.choices ?? []).map((choice, index) => (
            <div className="choice-editor" key={`${nodeId}-choice-${index}`}>
              <div className="choice-editor-head">
                <strong>选项 {index + 1}</strong>
                <span className="choice-actions">
                  <button
                    type="button"
                    className="row-icon"
                    title="上移"
                    disabled={index === 0}
                    onClick={() => editor.moveChoice(nodeId, index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="row-icon"
                    title="下移"
                    disabled={index === (node.choices?.length ?? 0) - 1}
                    onClick={() => editor.moveChoice(nodeId, index, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="row-remove"
                    title="删除选项"
                    onClick={() => editor.removeChoice(nodeId, index)}
                  >
                    ×
                  </button>
                </span>
              </div>
              <label className="field">
                <span>选项文本</span>
                <input
                  className="editor-input"
                  value={choice.label}
                  onChange={(event) =>
                    editor.updateChoice(
                      nodeId,
                      index,
                      { label: event.target.value },
                      {
                        historyKey: `choice-label:${editor.activeId}:${nodeId}:${index}`,
                      },
                    )
                  }
                />
              </label>
              <label className="field">
                <span>跳转节点</span>
                <TargetSelect
                  value={choice.next}
                  nodeIds={nodeIds}
                  onChange={(value) =>
                    editor.updateChoice(nodeId, index, { next: value })
                  }
                  placeholder="结束对话"
                />
              </label>
              <div className="subsection-label">显示条件</div>
              <ConditionEditor
                condition={choice.condition}
                references={editor.references}
                onChange={(condition) => editor.setChoiceCondition(nodeId, index, condition)}
              />
              <div className="subsection-label">选择效果</div>
              <EffectsEditor
                effects={choice.effects}
                references={editor.references}
                onChange={(effects) => editor.setChoiceEffects(nodeId, index, effects)}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function NodeInspector({ editor }: { editor: DialogueEditorApi }) {
  const nodeId = editor.selectedNodeId;
  const node = editor.selectedNode;
  const nodeTags = node?.tags;
  const [nodeIdDraft, setNodeIdDraft] = useState(nodeId ?? '');
  const [tagsDraft, setTagsDraft] = useState('');
  const tagsFocusedRef = useRef(false);
  const lastNodeIdRef = useRef<string | null>(nodeId);

  useEffect(() => {
    setNodeIdDraft(nodeId ?? '');
  }, [nodeId]);

  useEffect(() => {
    const formatTags = (): string =>
      (nodeTags ?? []).map((tag) => `#${tag}`).join(' ');
    if (lastNodeIdRef.current !== nodeId) {
      lastNodeIdRef.current = nodeId;
      tagsFocusedRef.current = false;
      setTagsDraft(formatTags());
      return;
    }
    // 输入过程中保留草稿；仅在未聚焦（如撤销/外部更新）时同步节点标签
    if (!tagsFocusedRef.current) {
      setTagsDraft(formatTags());
    }
  }, [nodeId, nodeTags]);

  if (!node || !nodeId) {
    return (
      <div className="inspector-empty">
        <h2>未选择节点</h2>
        <p className="panel-hint">
          点击画布节点或左侧问题条目开始编辑。拖动节点右侧端口可以连接跳转。
        </p>
      </div>
    );
  }

  const nodeIds = Object.keys(editor.activeDialogue?.nodes ?? {});
  const issues = editor.issuesByNode.get(nodeId) ?? [];
  const speaker = node.speaker ?? '';
  const portrait = node.portrait === null ? '' : node.portrait ?? '';

  const commitTags = (raw: string): void => {
    const tags = parseTags(raw);
    setTagsDraft(tags.map((tag) => `#${tag}`).join(' '));
    editor.updateNode(
      nodeId,
      (draft) => {
        const current = draft.tags ?? [];
        const unchanged =
          current.length === tags.length &&
          current.every((tag, index) => tag === tags[index]);
        if (unchanged) {
          return false;
        }
        if (tags.length > 0) {
          draft.tags = tags;
        } else {
          delete draft.tags;
        }
      },
      { historyKey: `tags:${editor.activeId}:${nodeId}` },
    );
  };

  const commitNodeId = (): void => {
    if (nodeIdDraft && nodeIdDraft !== nodeId) {
      editor.renameNode(nodeId, nodeIdDraft);
    } else {
      setNodeIdDraft(nodeId);
    }
  };

  return (
    <div className="node-inspector">
      <div className="inspector-title">
        <div>
          <span className="eyebrow">节点</span>
          <h2>{nodeId}</h2>
        </div>
        <span className="badge">{editor.activeDialogue?.entry === nodeId ? '入口' : '普通'}</span>
      </div>

      {issues.length > 0 ? (
        <div className="node-issues">
          {issues.map((issue, index) => (
            <div key={index} className={`node-issue ${issue.severity}`}>
              {issue.message}
            </div>
          ))}
        </div>
      ) : null}

      <div className="node-tools">
        <button
          type="button"
          className="mini-button"
          disabled={editor.activeDialogue?.entry === nodeId}
          onClick={() => editor.setEntry(nodeId)}
        >
          设为入口
        </button>
        <button
          type="button"
          className="mini-button"
          onClick={() => editor.duplicateNode(nodeId)}
        >
          复制节点
        </button>
        <button
          type="button"
          className="mini-button danger"
          onClick={() => {
            if (window.confirm(`确定删除节点「${nodeId}」？`)) {
              editor.removeNode(nodeId);
            }
          }}
        >
          删除
        </button>
      </div>

      <div className="field-list">
        <label className="field">
          <span>节点 ID</span>
          <div className="inline-action">
            <input
              className="editor-input"
              value={nodeIdDraft}
              onChange={(event) => setNodeIdDraft(event.target.value)}
              onBlur={commitNodeId}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
                  commitNodeId();
                }
              }}
            />
            <button type="button" className="mini-button" onClick={commitNodeId}>
              改名
            </button>
          </div>
        </label>
        <p className="panel-hint">改名会自动更新所有指向该节点的连线与入口。</p>

        <label className="field">
          <span>说话人覆盖</span>
          <input
            className="editor-input"
            list="ref-speakers"
            placeholder={`继承：${editor.activeDialogue?.speaker || '旁白'}`}
            value={speaker}
            onChange={(event) =>
              editor.updateNode(
                nodeId,
                (draft) => {
                  draft.speaker = event.target.value || undefined;
                },
                { historyKey: `speaker:${editor.activeId}:${nodeId}` },
              )
            }
          />
        </label>
        <label className="field">
          <span>立绘覆盖</span>
          <div className="inline-action">
            <input
              className="editor-input"
              list="ref-portraits"
              placeholder={
                node.portrait === null
                  ? '当前：不显示立绘'
                  : `继承：${editor.activeDialogue?.portrait || '无立绘'}`
              }
              value={portrait}
              onChange={(event) =>
                editor.updateNode(
                  nodeId,
                  (draft) => {
                    draft.portrait = event.target.value || undefined;
                  },
                  { historyKey: `portrait:${editor.activeId}:${nodeId}` },
                )
              }
            />
            <button
              type="button"
              className="mini-button"
              title="覆盖为不显示立绘"
              onClick={() =>
                editor.updateNode(nodeId, (draft) => {
                  draft.portrait = null;
                })
              }
            >
              隐藏
            </button>
            <button
              type="button"
              className="mini-button"
              title="删除覆盖，继承对话立绘"
              onClick={() =>
                editor.updateNode(nodeId, (draft) => {
                  delete draft.portrait;
                })
              }
            >
              继承
            </button>
          </div>
        </label>
        <label className="field">
          <span>台词</span>
          <textarea
            className="editor-input textarea"
            rows={6}
            value={node.text}
            onChange={(event) =>
              editor.updateNode(
                nodeId,
                (draft) => {
                  draft.text = event.target.value;
                },
                { historyKey: `text:${editor.activeId}:${nodeId}` },
              )
            }
          />
        </label>
        <label className="field">
          <span>节点标签</span>
          <input
            className="editor-input"
            placeholder="#start #shop（空格或逗号分隔）"
            value={tagsDraft}
            onFocus={() => {
              tagsFocusedRef.current = true;
            }}
            onBlur={(event) => {
              tagsFocusedRef.current = false;
              commitTags(event.target.value);
            }}
            onChange={(event) => setTagsDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
                event.preventDefault();
                commitTags(event.currentTarget.value);
              }
            }}
          />
        </label>
        <label className="field">
          <span>节点备注</span>
          <textarea
            className="editor-input textarea"
            rows={2}
            placeholder="仅编辑器可见，不参与运行时"
            value={node.note ?? ''}
            onChange={(event) =>
              editor.updateNode(
                nodeId,
                (draft) => {
                  const value = event.target.value;
                  if (value.trim()) {
                    draft.note = value;
                  } else {
                    delete draft.note;
                  }
                },
                { historyKey: `note:${editor.activeId}:${nodeId}` },
              )
            }
          />
        </label>
      </div>

      <div className="inspector-block">
        <div className="section-heading small">
          <h3>显示条件</h3>
          <span className="muted">{node.condition ? '条件节点' : '无条件'}</span>
        </div>
        <ConditionEditor
          condition={node.condition}
          references={editor.references}
          onChange={(condition) => editor.setNodeCondition(nodeId, condition)}
        />
        {node.condition ? (
          <p className="panel-hint">
            条件成立显示此节点，不成立跳转到 fallback；当前摘要：{conditionSummary(node.condition)}
          </p>
        ) : null}
      </div>

      <div className="inspector-block">
        <div className="section-heading small">
          <h3>离开效果</h3>
          <span className="muted">{node.effects?.length ?? 0}</span>
        </div>
        <EffectsEditor
          effects={node.effects}
          references={editor.references}
          onChange={(effects) => editor.setNodeEffects(nodeId, effects)}
        />
      </div>

      <NodeBranchEditor editor={editor} node={node} nodeId={nodeId} nodeIds={nodeIds} />
    </div>
  );
}
