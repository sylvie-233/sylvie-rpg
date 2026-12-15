'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import type { CutsceneDef } from '@sylvie/types';

import { achievementHref } from '@/lib/editor-links';
import type { EditorLinks } from '@/lib/editor-links';
import type {
  CutsceneReferences,
  ReferenceOption,
} from '@/lib/cutscene-model';
import {
  collectTriggerSimInputs,
  createEmptyTriggerSimState,
  createSatisfiedTriggerSimState,
  describeTriggerSignal,
  simulateCutsceneTriggers,
  triggerSimStatusLabel,
  updateTriggerSimAchievement,
  updateTriggerSimFlag,
  updateTriggerSimMap,
} from '@/lib/trigger-sim';
import type { CutsceneTriggerSimState } from '@/lib/trigger-sim';

interface TriggerSimulatorProps {
  def: CutsceneDef;
  references: CutsceneReferences;
  links: EditorLinks;
}

function statusDescription(
  result: ReturnType<typeof simulateCutsceneTriggers>,
): string {
  switch (result.status) {
    case 'no-triggers':
      return '当前演出没有自动触发器。';
    case 'manual-only':
      return '仅配置了手动触发器，不会自动入队。';
    case 'triggered':
      return result.once
        ? '变化事件已命中非手动触发器；若尚未播放过将自动触发。'
        : '变化事件已命中；once=false 可重复触发。';
    case 'skipped-played':
      return '变化事件已命中，但该演出已播放过且 once=true，会被跳过。';
    case 'not-triggered':
    default:
      return '当前模拟状态没有触发任何自动触发器。';
  }
}

export function TriggerSimulator({
  def,
  references,
  links,
}: TriggerSimulatorProps) {
  const [simState, setSimState] = useState<CutsceneTriggerSimState>(
    createEmptyTriggerSimState,
  );
  const [assumePlayed, setAssumePlayed] = useState(false);
  const identityRef = useRef(def.id.trim() || '__unnamed__');

  useEffect(() => {
    const identity = def.id.trim() || '__unnamed__';
    if (identityRef.current !== identity) {
      identityRef.current = identity;
      setSimState(createEmptyTriggerSimState());
      setAssumePlayed(false);
    }
  }, [def.id]);

  const inputs = useMemo(() => collectTriggerSimInputs(def), [def]);
  const result = useMemo(
    () =>
      simulateCutsceneTriggers(def, simState, {
        alreadyPlayed: assumePlayed,
      }),
    [def, simState, assumePlayed],
  );

  const mapOptions = useMemo<ReferenceOption[]>(() => {
    const options = [...references.maps];
    for (const mapId of inputs.maps) {
      if (!options.some((option) => option.id === mapId)) {
        options.push({ id: mapId, name: `${mapId}（不存在）` });
      }
    }
    return options;
  }, [inputs.maps, references.maps]);

  const hasAutoInputs =
    inputs.flags.length > 0 ||
    inputs.achievements.length > 0 ||
    inputs.maps.length > 0;
  const hasTriggers = result.triggers.length > 0;
  const selectedMapValue =
    simState.mapId && mapOptions.some((option) => option.id === simState.mapId)
      ? simState.mapId
      : '';

  return (
    <section className="editor-card trigger-sim-card">
      <div className="editor-card-head">
        <h2>触发器试算</h2>
        <span className={`trigger-sim-status is-${result.status}`}>
          {triggerSimStatusLabel(result)}
        </span>
      </div>
      <p className="editor-hint">
        语义与 <code>@sylvie/rpg-cutscene</code> 的{' '}
        <code>diffCutsceneSignals</code> / <code>matchCutsceneTrigger</code>{' '}
        及 <code>collectTriggeredCutscenes</code> 一致：显式设置的旗帜（含显式
        false）、已解锁成就与所在地图会作为相对无基线初始状态的变化事件；once /
        playedCutscenes 判定同运行时。试算不会修改演出数据或存档。
      </p>

      <div className="trigger-sim-actions">
        <button
          type="button"
          className="editor-button"
          onClick={() => setSimState(createSatisfiedTriggerSimState(def))}
        >
          全部满足
        </button>
        <button
          type="button"
          className="editor-button"
          onClick={() => {
            setSimState(createEmptyTriggerSimState());
            setAssumePlayed(false);
          }}
        >
          重置
        </button>
        <label className="editor-check trigger-sim-played">
          <input
            type="checkbox"
            checked={assumePlayed}
            onChange={(event) => setAssumePlayed(event.target.checked)}
          />
          假设已播放过（playedCutscenes）
        </label>
      </div>

      {hasAutoInputs ? (
        <div className="trigger-sim-inputs">
          {inputs.flags.length > 0 ? (
            <div className="trigger-sim-group">
              <strong>旗帜</strong>
              <div className="trigger-sim-list">
                {inputs.flags.map((input) => {
                  const hasOwn = Object.hasOwn(simState.flags, input.id);
                  const value = hasOwn ? Boolean(simState.flags[input.id]) : false;
                  const explicitFalse = hasOwn && !value;
                  const expectedLabel = input.expectedValues
                    .map((expected) => (expected ? 'true' : 'false'))
                    .join(' / ');
                  return (
                    <div className="trigger-sim-flag-row" key={input.id}>
                      <label className="sim-check">
                        <input
                          type="checkbox"
                          checked={value}
                          onChange={(event) =>
                            setSimState((current) =>
                              updateTriggerSimFlag(
                                current,
                                input.id,
                                event.target.checked,
                              ),
                            )
                          }
                        />
                        <span>
                          <code>{input.id}</code>
                        </span>
                      </label>
                      <small className="editor-hint">
                        期望 {expectedLabel} ·{' '}
                        {!hasOwn
                          ? '未设置（默认 false）'
                          : value
                            ? '已设为 true'
                            : '已显式设为 false'}
                      </small>
                      {input.expectedValues.includes(false) && !explicitFalse ? (
                        <button
                          type="button"
                          className="trigger-sim-mini"
                          onClick={() =>
                            setSimState((current) =>
                              updateTriggerSimFlag(current, input.id, false),
                            )
                          }
                        >
                          显式 false
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              <p className="editor-hint">
                重置后旗帜为未设置；勾选再取消或点击「显式 false」会记录一次 false 变化信号。
              </p>
            </div>
          ) : null}

          {inputs.achievements.length > 0 ? (
            <div className="trigger-sim-group">
              <strong>成就解锁</strong>
              <div className="trigger-sim-list">
                {inputs.achievements.map((achievementId) => {
                  const info = references.achievements.find(
                    (achievement) => achievement.id === achievementId,
                  );
                  const unlocked = Boolean(simState.achievements[achievementId]);
                  return (
                    <div className="trigger-sim-check-row" key={achievementId}>
                      <label className="sim-check">
                        <input
                          type="checkbox"
                          checked={unlocked}
                          onChange={(event) =>
                            setSimState((current) =>
                              updateTriggerSimAchievement(
                                current,
                                achievementId,
                                event.target.checked,
                              ),
                            )
                          }
                        />
                        <span>
                          {info?.name ?? achievementId}
                          {info ? (
                            <small>（{achievementId}）</small>
                          ) : (
                            <small>（不存在）</small>
                          )}
                        </span>
                      </label>
                      <a
                        className="editor-link"
                        href={achievementHref(links, achievementId)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        成就编辑器
                      </a>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {inputs.maps.length > 0 ? (
            <div className="trigger-sim-group">
              <strong>地图 / 进入事件</strong>
              <label className="trigger-sim-map-row">
                当前所在地图
                <select
                  className="editor-input"
                  value={selectedMapValue}
                  onChange={(event) =>
                    setSimState((current) =>
                      updateTriggerSimMap(current, event.target.value || null),
                    )
                  }
                >
                  <option value="">未进入地图</option>
                  {mapOptions.map((map) => (
                    <option key={map.id} value={map.id}>
                      {map.name}（{map.id}）
                    </option>
                  ))}
                </select>
              </label>
              {inputs.maps.length > 1 ? (
                <p className="editor-hint">
                  同一快照只能位于一张地图；「全部满足」会选择第一个 enter-map
                  触发器对应的地图。
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <p className="editor-empty-inline">
          {hasTriggers
            ? '当前只有手动触发器，没有可模拟的自动触发条件。'
            : '当前演出没有触发器，添加旗帜 / 成就 / 进入地图触发器后可在此试算。'}
        </p>
      )}

      {inputs.manualCount > 0 && hasAutoInputs ? (
        <p className="editor-hint">
          另有 {inputs.manualCount} 个手动触发器，不参与自动试算。
        </p>
      ) : null}

      <div className={`trigger-sim-result is-${result.status}`}>
        <div className="trigger-sim-result-head">
          <strong>{triggerSimStatusLabel(result)}</strong>
          <span>{statusDescription(result)}</span>
        </div>
        <div className="trigger-sim-signals">
          <small>变化事件（diffCutsceneSignals）</small>
          {result.signals.length > 0 ? (
            <ul>
              {result.signals.map((signal, index) => (
                <li key={`${index}-${describeTriggerSignal(signal)}`}>
                  {describeTriggerSignal(signal)}
                </li>
              ))}
            </ul>
          ) : (
            <span>无变化事件</span>
          )}
        </div>
        {result.onceNote ? (
          <p className="editor-hint">{result.onceNote}</p>
        ) : null}
      </div>

      {hasTriggers ? (
        <div className="trigger-sim-triggers">
          <strong>触发器命中明细</strong>
          <div className="trigger-sim-trigger-list">
            {result.triggers.map((item) => (
              <div
                className={`trigger-sim-trigger${
                  item.signalMatched
                    ? ' is-matched'
                    : item.stateMet
                      ? ' is-state'
                      : ''
                }`}
                key={item.index}
              >
                <div className="trigger-sim-trigger-head">
                  <strong>
                    #{item.index + 1} {item.label}
                  </strong>
                  <span className="trigger-sim-badges">
                    {item.trigger.type === 'manual' ? (
                      <span className="sim-badge is-manual">手动</span>
                    ) : (
                      <>
                        <span
                          className={`sim-badge${
                            item.stateMet ? ' is-met' : ''
                          }`}
                        >
                          {item.stateMet ? '状态满足' : '状态未满足'}
                        </span>
                        <span
                          className={`sim-badge${
                            item.signalMatched ? ' is-hit' : ''
                          }`}
                        >
                          {item.signalMatched ? '变化命中' : '变化未命中'}
                        </span>
                      </>
                    )}
                  </span>
                </div>
                <small className="editor-hint">{item.detail}</small>
                {item.matchedSignals.length > 0 ? (
                  <small className="trigger-sim-matched">
                    命中信号：
                    {item.matchedSignals.map(describeTriggerSignal).join('；')}
                  </small>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
