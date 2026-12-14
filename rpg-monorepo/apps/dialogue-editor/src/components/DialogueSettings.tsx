'use client';

import { useEffect, useMemo, useState } from 'react';

import { reachableNodes } from '@/lib/dialogue-model';
import type { DialogueEditorApi } from '@/lib/use-dialogue-editor';

const MAP_EDITOR_URL =
  process.env.NEXT_PUBLIC_MAP_EDITOR_URL ?? 'http://localhost:5175';

export function DialogueSettings({ editor }: { editor: DialogueEditorApi }) {
  const dialogue = editor.activeDialogue;
  const [idDraft, setIdDraft] = useState(editor.activeId);
  const [query, setQuery] = useState('');

  useEffect(() => {
    setIdDraft(editor.activeId);
  }, [editor.activeId]);

  const nodeEntries = useMemo(() => {
    if (!dialogue) {
      return [];
    }
    const keyword = query.trim().toLowerCase();
    return Object.keys(dialogue.nodes)
      .filter((nodeId) => !keyword || nodeId.toLowerCase().includes(keyword))
      .sort();
  }, [dialogue, query]);

  if (!dialogue) {
    return <div className="inspector-empty">没有可编辑的对话。</div>;
  }

  const reachable = reachableNodes(dialogue);
  const dialogueIssues = editor.issues.filter(
    (issue) => issue.dialogueId === editor.activeId,
  );
  const errors = dialogueIssues.filter((issue) => issue.severity === 'error').length;
  const warnings = dialogueIssues.length - errors;

  const commitId = (): void => {
    if (idDraft && idDraft !== editor.activeId) {
      editor.renameDialogue(idDraft);
    } else {
      setIdDraft(editor.activeId);
    }
  };

  return (
    <div className="dialogue-settings">
      <div className="inspector-title">
        <div>
          <span className="eyebrow">对话</span>
          <h2>{editor.activeId}</h2>
        </div>
        <span className="badge">{Object.keys(dialogue.nodes).length} 节点</span>
      </div>

      <div className="stat-grid">
        <div>
          <strong>{Object.keys(dialogue.nodes).length}</strong>
          <span>节点总数</span>
        </div>
        <div>
          <strong>{reachable.size}</strong>
          <span>入口可达</span>
        </div>
        <div>
          <strong className={errors > 0 ? 'danger-text' : ''}>{errors}</strong>
          <span>错误</span>
        </div>
        <div>
          <strong className={warnings > 0 ? 'warning-text' : ''}>{warnings}</strong>
          <span>警告</span>
        </div>
      </div>

      <div className="field-list">
        <label className="field">
          <span>对话 ID</span>
          <div className="inline-action">
            <input
              className="editor-input"
              value={idDraft}
              onChange={(event) => setIdDraft(event.target.value)}
              onBlur={commitId}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
                  commitId();
                }
              }}
            />
            <button type="button" className="mini-button" onClick={commitId}>
              改名
            </button>
          </div>
        </label>
        <p className="panel-hint">
          地图 NPC 的 dialogue 属性引用此 ID；改名后请同步地图对象。
        </p>
        <label className="field">
          <span>默认说话人</span>
          <input
            className="editor-input"
            list="ref-speakers"
            value={dialogue.speaker ?? ''}
            onChange={(event) =>
              editor.updateDialogue(
                { speaker: event.target.value },
                { historyKey: `dialogue-speaker:${editor.activeId}` },
              )
            }
          />
        </label>
        <label className="field">
          <span>默认立绘</span>
          <input
            className="editor-input"
            list="ref-portraits"
            value={dialogue.portrait ?? ''}
            onChange={(event) =>
              editor.updateDialogue(
                { portrait: event.target.value || null },
                { historyKey: `dialogue-portrait:${editor.activeId}` },
              )
            }
          />
        </label>
        <label className="field">
          <span>入口节点</span>
          <select
            className="editor-input"
            value={dialogue.entry}
            onChange={(event) => editor.setEntry(event.target.value)}
          >
            {!dialogue.nodes[dialogue.entry] ? (
              <option value={dialogue.entry}>（无效入口）</option>
            ) : null}
            {Object.keys(dialogue.nodes).map((nodeId) => (
              <option key={nodeId} value={nodeId}>
                {nodeId}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="inspector-block">
        <div className="section-heading small">
          <h3>节点导航</h3>
          <span className="muted">{nodeEntries.length}</span>
        </div>
        <input
          className="editor-input search-input"
          placeholder="搜索节点 ID…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="node-nav-list">
          {nodeEntries.map((nodeId) => (
            <button
              key={nodeId}
              type="button"
              className={`node-nav-row${
                editor.selectedNodeId === nodeId ? ' active' : ''
              }`}
              onClick={() => editor.selectNode(nodeId)}
            >
              <span>{nodeId}</span>
              {dialogue.entry === nodeId ? <em>ENTRY</em> : null}
              {!reachable.has(nodeId) ? <em className="orphan">不可达</em> : null}
            </button>
          ))}
        </div>
      </div>

      <div className="inspector-block">
        <div className="section-heading small">
          <h3>地图引用</h3>
          <span className="muted">{editor.activeUsages.length}</span>
        </div>
        {editor.activeUsages.length === 0 ? (
          <p className="panel-hint">
            当前没有地图 NPC 引用此对话。可以在左侧新建对话，或在地图编辑器中绑定。
          </p>
        ) : (
          <div className="usage-list">
            {editor.activeUsages.map((usage) => (
              <a
                key={`${usage.mapId}-${usage.objectName}`}
                className="usage-row"
                href={`${MAP_EDITOR_URL}/?map=${encodeURIComponent(
                  usage.mapId,
                )}&object=${encodeURIComponent(usage.objectName)}`}
                target="_blank"
                rel="noreferrer"
              >
                <span>
                  <strong>{usage.mapName}</strong>
                  <small>
                    {usage.fileName} · {usage.objectName}
                  </small>
                </span>
                <em>地图编辑 ↗</em>
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
