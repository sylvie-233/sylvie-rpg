'use client';

import { useState } from 'react';

import type { DialogueEditorApi } from '@/lib/use-dialogue-editor';

export function PreviewPanel({ editor }: { editor: DialogueEditorApi }) {
  const [customFlag, setCustomFlag] = useState('');
  const preview = editor.preview;
  const dialogue = editor.activeDialogue;
  const node = preview?.node ?? null;
  const speaker = node?.speaker ?? dialogue?.speaker ?? '旁白';
  const portrait =
    node?.portrait === undefined ? dialogue?.portrait ?? null : node.portrait;
  const hiddenChoices = node
    ? (node.choices?.length ?? 0) - editor.previewChoices.length
    : 0;
  const totalNodes = dialogue ? Object.keys(dialogue.nodes).length : 0;
  const coveredNodes = preview?.visited.length ?? 0;

  if (!editor.previewActive || !preview) {
    return (
      <div className="preview-panel">
        <div className="inspector-title">
          <div>
            <span className="eyebrow">预览</span>
            <h2>对话运行器</h2>
          </div>
        </div>
        <p className="panel-hint">
          从入口节点开始，按真实条件路由、选项过滤与效果执行逐步运行当前对话。可以在下方模拟旗帜、物品、任务与金币。
        </p>
        <button
          type="button"
          className="header-button primary wide-button"
          onClick={() => editor.startPreview()}
        >
          开始预览
        </button>
      </div>
    );
  }

  return (
    <div className="preview-panel">
      <div className="inspector-title">
        <div>
          <span className="eyebrow">预览</span>
          <h2>{preview.nodeId ?? '对话结束'}</h2>
        </div>
        <div className="preview-actions">
          <span className="preview-coverage" title="本次预览访问过的节点比例">
            覆盖 {coveredNodes}/{totalNodes}
          </span>
          <button
            type="button"
            className="mini-button"
            onClick={() => editor.startPreview()}
          >
            重新开始
          </button>
          <button type="button" className="mini-button" onClick={() => editor.stopPreview()}>
            停止
          </button>
        </div>
      </div>

      <div className="preview-stage">
        <div className="preview-speaker">
          {portrait ? <span className="preview-portrait">{portrait}</span> : null}
          <strong>{speaker}</strong>
        </div>
        {preview.ended ? (
          <div className="preview-ended">
            <strong>对话结束</strong>
            <span>{preview.stopped ?? '已到达没有后续的节点。'}</span>
          </div>
        ) : (
          <p className="preview-text">{node?.text}</p>
        )}
        {preview.ended ? (
          <button
            type="button"
            className="header-button primary wide-button"
            onClick={() => editor.startPreview()}
          >
            从入口重新开始
          </button>
        ) : editor.previewChoices.length > 0 ? (
          <div className="preview-choices">
            {editor.previewChoices.map((choice, index) => (
              <button
                key={`${choice.label}-${index}`}
                type="button"
                className="preview-choice"
                onClick={() => editor.choosePreview(index)}
              >
                <span>{index + 1}.</span> {choice.label || '（空选项）'}
              </button>
            ))}
            {hiddenChoices > 0 ? (
              <span className="panel-hint">
                有 {hiddenChoices} 个选项因条件不满足而隐藏。
              </span>
            ) : null}
          </div>
        ) : (
          <button
            type="button"
            className="header-button primary wide-button"
            onClick={() => editor.advancePreview()}
          >
            继续
          </button>
        )}
        {hiddenChoices > 0 && editor.previewChoices.length === 0 ? (
          <span className="panel-hint">选项全部被条件隐藏，可继续。</span>
        ) : null}
      </div>

      {preview.visited.length > 0 ? (
        <div className="preview-visited">
          <span className="subsection-label">已访问</span>
          <div className="preview-visited-list">
            {preview.visited.map((nodeId) => (
              <button
                key={nodeId}
                type="button"
                className={`preview-visited-node${
                  nodeId === preview.nodeId ? ' is-current' : ''
                }`}
                onClick={() => editor.selectNode(nodeId)}
              >
                {nodeId}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {preview.logs.length > 0 ? (
        <div className="preview-logs">
          {preview.logs.slice(-6).map((log, index) => (
            <div key={`${log}-${index}`}>{log}</div>
          ))}
        </div>
      ) : null}

      <div className="inspector-block preview-state">
        <div className="section-heading small">
          <h3>模拟状态</h3>
          <span className="muted">修改后从头运行</span>
        </div>

        <div className="preview-state-grid">
          <label className="field">
            <span>金币</span>
            <input
              className="editor-input number"
              type="number"
              min={0}
              value={editor.previewResources.gold}
              onChange={(event) =>
                editor.updatePreviewResources((previous) => ({
                  ...previous,
                  gold: Math.max(0, Number(event.target.value) || 0),
                }))
              }
            />
          </label>
        </div>

        <div className="subsection-label">旗帜</div>
        <div className="preview-flag-list">
          {editor.activeReferences.flags.map((flag) => (
            <label className="preview-check" key={flag}>
              <input
                type="checkbox"
                checked={Boolean(editor.previewResources.flags[flag])}
                onChange={(event) =>
                  editor.updatePreviewResources((previous) => ({
                    ...previous,
                    flags: { ...previous.flags, [flag]: event.target.checked },
                  }))
                }
              />
              <span>{flag}</span>
            </label>
          ))}
          {editor.activeReferences.flags.length === 0 ? (
            <span className="muted">当前对话没有引用旗帜。</span>
          ) : null}
        </div>
        <div className="inline-action">
          <input
            className="editor-input"
            placeholder="添加模拟旗帜"
            value={customFlag}
            onChange={(event) => setCustomFlag(event.target.value)}
          />
          <button
            type="button"
            className="mini-button"
            onClick={() => {
              const flag = customFlag.trim();
              if (!flag) {
                return;
              }
              editor.updatePreviewResources((previous) => ({
                ...previous,
                flags: { ...previous.flags, [flag]: true },
              }));
              setCustomFlag('');
            }}
          >
            添加
          </button>
        </div>

        <div className="subsection-label">物品</div>
        <div className="preview-number-list">
          {editor.activeReferences.items.map((itemId) => (
            <label key={itemId} className="preview-number-row">
              <span>{itemId}</span>
              <input
                className="editor-input number"
                type="number"
                min={0}
                value={editor.previewResources.items[itemId] ?? 0}
                onChange={(event) =>
                  editor.updatePreviewResources((previous) => ({
                    ...previous,
                    items: {
                      ...previous.items,
                      [itemId]: Math.max(0, Number(event.target.value) || 0),
                    },
                  }))
                }
              />
            </label>
          ))}
          {editor.activeReferences.items.length === 0 ? (
            <span className="muted">当前对话没有引用物品。</span>
          ) : null}
        </div>

        <div className="subsection-label">任务</div>
        <div className="preview-quest-list">
          {editor.activeReferences.quests.map((questId) => {
            const quest = editor.previewResources.quests[questId];
            return (
              <div className="preview-quest-row" key={questId}>
                <span>{questId}</span>
                <select
                  className="editor-input"
                  value={quest?.status ?? ''}
                  onChange={(event) =>
                    editor.updatePreviewResources((previous) => {
                      const quests = { ...previous.quests };
                      if (event.target.value) {
                        quests[questId] = {
                          status: event.target.value as 'active' | 'completed',
                          stage: previous.quests[questId]?.stage ?? 0,
                        };
                      } else {
                        delete quests[questId];
                      }
                      return { ...previous, quests };
                    })
                  }
                >
                  <option value="">未接取</option>
                  <option value="active">进行中</option>
                  <option value="completed">已完成</option>
                </select>
                <input
                  className="editor-input number"
                  type="number"
                  min={0}
                  value={quest?.stage ?? 0}
                  onChange={(event) =>
                    editor.updatePreviewResources((previous) => ({
                      ...previous,
                      quests: {
                        ...previous.quests,
                        [questId]: {
                          status: previous.quests[questId]?.status ?? 'active',
                          stage: Math.max(0, Number(event.target.value) || 0),
                        },
                      },
                    }))
                  }
                />
              </div>
            );
          })}
          {editor.activeReferences.quests.length === 0 ? (
            <span className="muted">当前对话没有引用任务。</span>
          ) : null}
        </div>

        <div className="subsection-label">击杀数</div>
        <div className="preview-number-list">
          {editor.activeReferences.kills.map((enemyId) => (
            <label key={enemyId} className="preview-number-row">
              <span>{enemyId}</span>
              <input
                className="editor-input number"
                type="number"
                min={0}
                value={editor.previewResources.kills[enemyId] ?? 0}
                onChange={(event) =>
                  editor.updatePreviewResources((previous) => ({
                    ...previous,
                    kills: {
                      ...previous.kills,
                      [enemyId]: Math.max(0, Number(event.target.value) || 0),
                    },
                  }))
                }
              />
            </label>
          ))}
          {editor.activeReferences.kills.length === 0 ? (
            <span className="muted">当前对话没有引用击杀条件。</span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
