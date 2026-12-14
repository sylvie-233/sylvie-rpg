'use client';

import { useMemo, useState } from 'react';

import { searchDialogueNodes } from '@/lib/dialogue-model';
import type { DialogueEditorApi } from '@/lib/use-dialogue-editor';

export function DialogueList({ editor }: { editor: DialogueEditorApi }) {
  const [query, setQuery] = useState('');
  const [nodeQuery, setNodeQuery] = useState('');

  const entries = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return Object.entries(editor.dialogues)
      .filter(([id, dialogue]) => {
        if (!keyword) {
          return true;
        }
        return (
          id.toLowerCase().includes(keyword) ||
          (dialogue.speaker ?? '').toLowerCase().includes(keyword)
        );
      })
      .sort(([left], [right]) => left.localeCompare(right));
  }, [editor.dialogues, query]);

  const nodeMatches = useMemo(
    () => searchDialogueNodes(editor.dialogues, nodeQuery),
    [editor.dialogues, nodeQuery],
  );
  const allTags = useMemo(() => {
    const tags = new Set<string>();
    for (const dialogue of Object.values(editor.dialogues)) {
      for (const node of Object.values(dialogue.nodes)) {
        for (const tag of node.tags ?? []) {
          tags.add(tag);
        }
      }
    }
    return [...tags].sort((left, right) => left.localeCompare(right));
  }, [editor.dialogues]);

  const activeDialogue = editor.activeDialogue;
  const activeIssues = editor.issues.filter(
    (issue) => issue.dialogueId === editor.activeId,
  );
  const errorCount = editor.issues.filter((issue) => issue.severity === 'error').length;

  return (
    <aside className="editor-panel left-panel">
      <section className="panel-section dialogue-section">
        <div className="section-heading">
          <h2>对话</h2>
          <span className="muted">{Object.keys(editor.dialogues).length}</span>
        </div>
        <div className="dialogue-actions">
          <button type="button" className="mini-button" onClick={() => editor.addDialogue()}>
            + 新建
          </button>
          <button
            type="button"
            className="mini-button"
            onClick={() => editor.duplicateDialogue()}
          >
            复制
          </button>
          <button
            type="button"
            className="mini-button danger"
            onClick={() => {
              if (window.confirm(`确定删除对话「${editor.activeId}」？`)) {
                editor.removeDialogue();
              }
            }}
          >
            删除
          </button>
        </div>
        <input
          className="editor-input search-input"
          placeholder="搜索对话 ID / 说话人…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="dialogue-list">
          {entries.map(([id, dialogue]) => {
            const issueCount = editor.issues.filter(
              (issue) => issue.dialogueId === id && issue.severity === 'error',
            ).length;
            return (
              <button
                key={id}
                type="button"
                className={`dialogue-row${editor.activeId === id ? ' active' : ''}`}
                onClick={() => editor.selectDialogue(id)}
              >
                <span className="dialogue-row-main">
                  <strong>{id}</strong>
                  <small>
                    {dialogue.speaker || '旁白'} · {Object.keys(dialogue.nodes).length} 节点
                  </small>
                </span>
                {issueCount > 0 ? <span className="count error">{issueCount}</span> : null}
              </button>
            );
          })}
          {entries.length === 0 ? <p className="panel-hint">没有匹配的对话。</p> : null}
        </div>
      </section>

      <section className="panel-section node-search-section">
        <div className="section-heading">
          <h2>节点搜索</h2>
          <span className="muted">{nodeMatches.length}</span>
        </div>
        <input
          className="editor-input search-input"
          placeholder="搜索台词 / 选项 / 标签 / 备注…"
          value={nodeQuery}
          onChange={(event) => setNodeQuery(event.target.value)}
        />
        {allTags.length > 0 ? (
          <div className="node-tag-filter">
            {allTags.slice(0, 16).map((tag) => (
              <button
                key={tag}
                type="button"
                className={`node-tag-chip${nodeQuery === `#${tag}` ? ' active' : ''}`}
                onClick={() => setNodeQuery(`#${tag}`)}
              >
                #{tag}
              </button>
            ))}
          </div>
        ) : null}
        {nodeQuery.trim() ? (
          nodeMatches.length === 0 ? (
            <p className="panel-hint">没有匹配的节点。</p>
          ) : (
            <div className="node-match-list">
              {nodeMatches.slice(0, 50).map((match, index) => (
                <button
                  key={`${match.dialogueId}-${match.nodeId}-${match.field}-${index}`}
                  type="button"
                  className="node-match-row"
                  onClick={() => {
                    editor.selectDialogue(match.dialogueId);
                    editor.selectNode(match.nodeId);
                  }}
                >
                  <span className="node-match-head">
                    <strong>{match.nodeId}</strong>
                    <small>{match.dialogueId}</small>
                    <em>
                      {match.field === 'text'
                        ? '台词'
                        : match.field === 'choice'
                          ? '选项'
                          : match.field === 'tag'
                            ? '标签'
                            : match.field === 'speaker'
                              ? '说话人'
                              : '备注'}
                    </em>
                  </span>
                  <span className="node-match-snippet">{match.snippet}</span>
                </button>
              ))}
              {nodeMatches.length > 50 ? (
                <p className="panel-hint">仅显示前 50 条，共 {nodeMatches.length} 条。</p>
              ) : null}
            </div>
          )
        ) : null}
      </section>

      <section className="panel-section issues-section">
        <div className="section-heading">
          <h2>检查</h2>
          <span className={errorCount > 0 ? 'badge danger' : 'badge ok'}>
            {errorCount > 0 ? `${errorCount} 错误` : '无错误'}
          </span>
        </div>
        <div className="issue-list">
          {activeIssues.length === 0 ? (
            <p className="panel-hint">
              {activeDialogue ? '当前对话没有发现问题。' : '选择一个对话开始检查。'}
            </p>
          ) : (
            activeIssues.map((issue, index) => (
              <button
                key={`${issue.dialogueId}-${issue.nodeId ?? 'dialog'}-${index}`}
                type="button"
                className={`issue-row ${issue.severity}`}
                onClick={() => {
                  editor.selectDialogue(issue.dialogueId);
                  editor.selectNode(issue.nodeId ?? null);
                }}
              >
                <span className="issue-dot" />
                <span>
                  {issue.nodeId ? <strong>{issue.nodeId}</strong> : null}
                  {issue.nodeId ? '：' : null}
                  {issue.message}
                </span>
              </button>
            ))
          )}
        </div>
        <p className="panel-hint">
          校验覆盖入口、悬空连线、不可达节点、空选项与无效跳转；跨内容引用由游戏内容校验补充。
        </p>
      </section>
    </aside>
  );
}
