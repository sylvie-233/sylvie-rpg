'use client';

import { useEffect, useRef, useState } from 'react';

import type { DialogueEditorApi } from '@/lib/use-dialogue-editor';
import {
  createPreviewScenario,
  parsePreviewScenarioList,
  PREVIEW_SCENARIO_STORAGE_KEY,
  serializePreviewScenario,
} from '@/lib/preview-scenario';
import type { PreviewScenario } from '@/lib/preview-scenario';

function fileSafeName(name: string): string {
  return (
    name
      .trim()
      .replace(/[^\w一-龥-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'scenario'
  );
}

function downloadText(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function clampAffinityInput(raw: string): number {
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(999, Math.trunc(value)));
}

export function PreviewPanel({ editor }: { editor: DialogueEditorApi }) {
  const [customFlag, setCustomFlag] = useState('');
  const [scenarios, setScenarios] = useState<PreviewScenario[]>([]);
  const [scenariosLoaded, setScenariosLoaded] = useState(false);
  const [scenarioName, setScenarioName] = useState('');
  const scenarioFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PREVIEW_SCENARIO_STORAGE_KEY);
      if (raw) {
        setScenarios(parsePreviewScenarioList(raw));
      }
    } catch {
      // 忽略损坏的本地存储内容
    }
    setScenariosLoaded(true);
  }, []);

  useEffect(() => {
    if (!scenariosLoaded) {
      return;
    }
    try {
      window.localStorage.setItem(
        PREVIEW_SCENARIO_STORAGE_KEY,
        JSON.stringify(scenarios),
      );
    } catch {
      // 隐私模式或容量不足时忽略持久化失败
    }
  }, [scenarios, scenariosLoaded]);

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
  const allChoicesHidden =
    (node?.choices?.length ?? 0) > 0 && editor.previewChoices.length === 0;

  const memberIds = editor.activeReferences.members;
  const puzzleIds = Array.from(
    new Set([
      ...editor.activeReferences.puzzles,
      ...Object.keys(editor.previewResources.puzzleDefs),
      ...Object.keys(editor.previewResources.puzzles),
    ]),
  ).sort();

  const saveCurrentScenario = (): void => {
    const fallbackName = `情景 ${scenarios.length + 1}`;
    const scenario = createPreviewScenario(scenarioName || fallbackName, editor.previewResources);
    const existed = scenarios.some((entry) => entry.name === scenario.name);
    setScenarios((previous) => {
      const next = existed
        ? previous.map((entry) => (entry.name === scenario.name ? scenario : entry))
        : [...previous, scenario];
      return next.sort((left, right) => left.name.localeCompare(right.name));
    });
    setScenarioName('');
    editor.notify(
      existed
        ? `已覆盖情景「${scenario.name}」`
        : `已保存情景「${scenario.name}」`,
    );
  };

  const loadScenario = (scenario: PreviewScenario): void => {
    editor.applyPreviewScenario(scenario);
    editor.notify(`已加载情景「${scenario.name}」`);
  };

  const deleteScenario = (name: string): void => {
    setScenarios((previous) => previous.filter((entry) => entry.name !== name));
    editor.notify(`已删除情景「${name}」`);
  };

  const exportAllScenarios = (): void => {
    const list =
      scenarios.length > 0
        ? scenarios
        : [createPreviewScenario(scenarioName || '当前状态', editor.previewResources)];
    downloadText(
      'preview-scenarios.json',
      `${JSON.stringify(list, null, 2)}\n`,
    );
    editor.notify(`已导出 ${list.length} 个情景`);
  };

  const importScenarioFile = async (file: File): Promise<void> => {
    try {
      const text = await file.text();
      const imported = parsePreviewScenarioList(text);
      setScenarios((previous) => {
        const byName = new Map(previous.map((entry) => [entry.name, entry]));
        for (const scenario of imported) {
          byName.set(scenario.name, scenario);
        }
        return [...byName.values()].sort((left, right) =>
          left.name.localeCompare(right.name),
        );
      });
      editor.notify(`已导入 ${imported.length} 个情景`);
    } catch (error) {
      editor.notify(error instanceof Error ? error.message : '导入情景失败');
    }
  };

  const togglePuzzleSwitch = (
    puzzleId: string,
    switchId: string,
    checked: boolean,
    knownSwitchIds: string[],
  ): void => {
    editor.updatePreviewResources((previous) => {
      const def = previous.puzzleDefs[puzzleId];
      const current = previous.puzzles[puzzleId] ?? {
        switches: {},
        solved: false,
      };
      const switches = { ...current.switches, [switchId]: checked };
      const ids =
        knownSwitchIds.length > 0
          ? knownSwitchIds
          : Object.keys(switches);
      const solved = ids.length > 0 && ids.every((id) => Boolean(switches[id]));
      const flags = { ...previous.flags };
      if (def?.solvedFlag) {
        if (solved) {
          flags[def.solvedFlag] = true;
        } else {
          delete flags[def.solvedFlag];
        }
      }
      return {
        ...previous,
        flags,
        puzzles: {
          ...previous.puzzles,
          [puzzleId]: { switches, solved },
        },
      };
    });
  };

  const scenarioSection = (
    <div className="inspector-block preview-scenarios">
      <div className="section-heading small">
        <h3>预览情景</h3>
        <span className="muted">{scenarios.length}</span>
      </div>
      <p className="panel-hint">
        保存当前模拟状态为命名情景（持久化到浏览器），可随时加载、删除或导出/导入 JSON。
      </p>
      <div className="inline-action">
        <input
          className="editor-input"
          placeholder="情景名称"
          value={scenarioName}
          onChange={(event) => setScenarioName(event.target.value)}
        />
        <button
          type="button"
          className="mini-button"
          onClick={saveCurrentScenario}
        >
          保存情景
        </button>
      </div>
      <div className="inline-action preview-scenario-tools">
        <button
          type="button"
          className="mini-button"
          onClick={exportAllScenarios}
        >
          导出 JSON
        </button>
        <button
          type="button"
          className="mini-button"
          onClick={() => scenarioFileRef.current?.click()}
        >
          导入 JSON
        </button>
        <input
          ref={scenarioFileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) {
              void importScenarioFile(file);
            }
          }}
        />
      </div>
      {scenarios.length > 0 ? (
        <div className="preview-scenario-list">
          {scenarios.map((scenario) => (
            <div className="preview-scenario-row" key={scenario.name}>
              <span title={scenario.name}>{scenario.name}</span>
              <span className="preview-scenario-actions">
                <button
                  type="button"
                  className="mini-button"
                  onClick={() => loadScenario(scenario)}
                >
                  加载
                </button>
                <button
                  type="button"
                  className="mini-button"
                  onClick={() =>
                    downloadText(
                      `scenario-${fileSafeName(scenario.name)}.json`,
                      serializePreviewScenario(scenario),
                    )
                  }
                >
                  导出
                </button>
                <button
                  type="button"
                  className="row-remove"
                  title="删除情景"
                  onClick={() => deleteScenario(scenario.name)}
                >
                  ×
                </button>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <span className="muted">还没有保存的情景。</span>
      )}
    </div>
  );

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
          从入口或选中节点开始，按真实条件路由、选项过滤与效果执行逐步运行当前对话。可以在下方模拟旗帜、物品、任务、金币、羁绊与机关状态。
        </p>
        <div className="preview-start-actions">
          <button
            type="button"
            className="header-button primary wide-button"
            onClick={() => editor.startPreview()}
          >
            从入口开始预览
          </button>
          <button
            type="button"
            className="header-button wide-button"
            disabled={!editor.selectedNodeId}
            onClick={() => editor.startPreview(editor.selectedNodeId)}
          >
            从选中节点开始预览
            {editor.selectedNodeId ? `（${editor.selectedNodeId}）` : ''}
          </button>
        </div>
        {scenarioSection}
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
            onClick={() => editor.startPreview(preview.startedFrom)}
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
          <span className="preview-start-node">起点 {preview.startedFrom}</span>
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
          <div className="preview-start-actions">
            <button
              type="button"
              className="header-button primary wide-button"
              onClick={() => editor.startPreview()}
            >
              从入口重新开始
            </button>
            <button
              type="button"
              className="header-button wide-button"
              disabled={!editor.selectedNodeId}
              onClick={() => editor.startPreview(editor.selectedNodeId)}
            >
              从选中节点重新开始
            </button>
          </div>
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
                有 {hiddenChoices} 个选项因条件不满足而隐藏；全部不可用时将沿 next 兜底继续或结束。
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
        {!preview.ended && allChoicesHidden ? (
          <span className="panel-hint">
            {node?.next
              ? `全部选项不可用，将沿兜底 next 继续：${node.next}。`
              : '全部选项不可用且未设置 next，继续后将结束对话。'}
          </span>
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
          {preview.logs.slice(-10).map((log, index) => (
            <div key={`${log}-${index}`}>{log}</div>
          ))}
        </div>
      ) : null}

      <div className="inspector-block preview-state">
        <div className="section-heading small">
          <h3>模拟状态</h3>
          <span className="muted">
            {preview.startedFrom === dialogue?.entry
              ? '修改后从入口重跑'
              : '修改后从当前起点重跑'}
          </span>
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
                  gold: Math.max(0, Math.trunc(Number(event.target.value) || 0)),
                }))
              }
            />
          </label>
        </div>

        <div className="subsection-label">羁绊</div>
        <div className="preview-number-list">
          {memberIds.map((memberId) => (
            <label key={memberId} className="preview-number-row">
              <span>{memberId}</span>
              <input
                className="editor-input number"
                type="number"
                min={0}
                max={999}
                value={editor.previewResources.affinity[memberId] ?? 0}
                onChange={(event) => {
                  const value = clampAffinityInput(event.target.value);
                  editor.updatePreviewResources((previous) => ({
                    ...previous,
                    affinity: { ...previous.affinity, [memberId]: value },
                  }));
                }}
              />
            </label>
          ))}
          {memberIds.length === 0 ? (
            <span className="muted">当前对话没有引用角色羁绊。</span>
          ) : null}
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
            const questDef = editor.previewResources.questDefs[questId];
            return (
              <div className="preview-quest-row" key={questId}>
                <span title={questDef?.title}>
                  {questId}
                  {questDef ? `（${questDef.stageCount} 阶段）` : ''}
                </span>
                <select
                  className="editor-input"
                  value={quest?.status ?? ''}
                  onChange={(event) =>
                    editor.updatePreviewResources((previous) => {
                      const quests = { ...previous.quests };
                      const status = event.target.value as
                        | 'active'
                        | 'completed'
                        | '';
                      if (status) {
                        quests[questId] = {
                          status,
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
                  max={questDef?.stageCount}
                  value={quest?.stage ?? 0}
                  onChange={(event) =>
                    editor.updatePreviewResources((previous) => ({
                      ...previous,
                      quests: {
                        ...previous.quests,
                        [questId]: {
                          status: previous.quests[questId]?.status ?? 'active',
                          stage: Math.max(0, Math.trunc(Number(event.target.value) || 0)),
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

        <div className="subsection-label">机关开关</div>
        <div className="preview-puzzle-list">
          {puzzleIds.map((puzzleId) => {
            const def = editor.previewResources.puzzleDefs[puzzleId];
            const state = editor.previewResources.puzzles[puzzleId];
            const referenceSwitches = editor.activeReferences.puzzleSwitches
              .filter((entry) => entry.startsWith(`${puzzleId}:`))
              .map((entry) => entry.slice(puzzleId.length + 1));
            const switchIds = def
              ? def.switches.map((entry) => entry.id)
              : referenceSwitches;
            return (
              <div className="preview-puzzle-row" key={puzzleId}>
                <div className="preview-puzzle-head">
                  <span>
                    {def?.name ?? puzzleId}
                    {state?.solved ? <em className="preview-puzzle-solved">已解开</em> : null}
                  </span>
                  {def?.solvedFlag ? (
                    <small>完成旗帜：{def.solvedFlag}</small>
                  ) : null}
                </div>
                <div className="preview-puzzle-switches">
                  {switchIds.map((switchId) => {
                    const label =
                      def?.switches.find((entry) => entry.id === switchId)?.label ??
                      switchId;
                    return (
                      <label className="preview-check" key={switchId}>
                        <input
                          type="checkbox"
                          checked={Boolean(state?.switches[switchId])}
                          onChange={(event) =>
                            togglePuzzleSwitch(
                              puzzleId,
                              switchId,
                              event.target.checked,
                              switchIds,
                            )
                          }
                        />
                        <span>
                          {label} ({switchId})
                        </span>
                      </label>
                    );
                  })}
                  {switchIds.length === 0 ? (
                    <span className="muted">没有可模拟的开关。</span>
                  ) : null}
                </div>
              </div>
            );
          })}
          {puzzleIds.length === 0 ? (
            <span className="muted">当前对话没有引用机关。</span>
          ) : null}
        </div>
      </div>

      {scenarioSection}
    </div>
  );
}
