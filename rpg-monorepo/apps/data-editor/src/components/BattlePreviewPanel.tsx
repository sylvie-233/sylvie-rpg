'use client';

import { useState } from 'react';

import type { EnemyDef } from '@sylvie/types';

import {
  PREVIEW_BACKGROUNDS,
  type BattlePreviewResult,
  type PreviewBackground,
  type PreviewEnemySelection,
} from '@/lib/battle-preview-types';
import type { TableEntry, TableKind } from '@/lib/table-model';

interface BattlePreviewPanelProps {
  tables: Record<TableKind, Record<string, TableEntry>>;
}

const OUTCOME_LABELS: Record<string, string> = {
  victory: '胜利',
  defeat: '败北',
  fled: '逃跑',
  command: '未结束',
};

const BACKGROUND_LABELS: Record<PreviewBackground, string> = {
  plains: '平原',
  forest: '森林',
  cave: '洞窟',
};

export function BattlePreviewPanel({ tables }: BattlePreviewPanelProps) {
  const enemies = Object.values(tables.enemies) as EnemyDef[];
  const firstEnemyId = enemies[0]?.id ?? '';
  const [selections, setSelections] = useState<PreviewEnemySelection[]>(
    firstEnemyId ? [{ enemyId: firstEnemyId, count: 1 }] : [],
  );
  const [level, setLevel] = useState(5);
  const [seed, setSeed] = useState(2024);
  const [background, setBackground] = useState<PreviewBackground>('plains');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<BattlePreviewResult | null>(null);

  const updateSelection = (index: number, patch: Partial<PreviewEnemySelection>): void => {
    setSelections((current) =>
      current.map((entry, currentIndex) =>
        currentIndex === index ? { ...entry, ...patch } : entry,
      ),
    );
  };

  const addSelection = (): void => {
    setSelections((current) => [
      ...current,
      { enemyId: firstEnemyId, count: 1 },
    ]);
  };

  const removeSelection = (index: number): void => {
    setSelections((current) => current.filter((_, currentIndex) => currentIndex !== index));
  };

  const run = async (): Promise<void> => {
    setRunning(true);
    setError('');
    try {
      const response = await fetch('/api/battle-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enemies: selections, level, seed, background, tables }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
        result?: BattlePreviewResult;
      };
      if (data.ok && data.result) {
        setResult(data.result);
      } else {
        setResult(null);
        setError(data.error ?? '战斗预览失败');
      }
    } catch (caught) {
      setResult(null);
      setError(caught instanceof Error ? caught.message : '战斗预览失败');
    } finally {
      setRunning(false);
    }
  };

  const totalEnemies = selections.reduce(
    (total, entry) => total + Math.max(0, Math.floor(entry.count)),
    0,
  );

  return (
    <div className="battle-preview">
      <div className="editor-card">
        <div className="editor-card-head">
          <h2>模拟设置</h2>
          <span className="editor-hint">使用当前编辑中的物品 / 技能 / 敌人数值，无需先保存</span>
        </div>
        <div className="battle-selections">
          {selections.map((selection, index) => (
            <div className="battle-selection" key={`${selection.enemyId}-${index}`}>
              <label>
                敌人
                <select
                  className="editor-input"
                  value={selection.enemyId}
                  onChange={(event) =>
                    updateSelection(index, { enemyId: event.target.value })
                  }
                >
                  {enemies.map((enemy) => (
                    <option key={enemy.id} value={enemy.id}>
                      {enemy.name}（{enemy.id}）
                    </option>
                  ))}
                </select>
              </label>
              <label className="is-narrow">
                数量
                <input
                  className="editor-input"
                  type="number"
                  min={1}
                  max={9}
                  step={1}
                  value={selection.count}
                  onChange={(event) =>
                    updateSelection(index, {
                      count: Math.max(1, Number(event.target.value) || 1),
                    })
                  }
                />
              </label>
              <button
                type="button"
                className="editor-icon-button is-danger"
                onClick={() => removeSelection(index)}
                aria-label="移除敌人"
              >
                ×
              </button>
            </div>
          ))}
          <button type="button" className="editor-button" onClick={addSelection}>
            添加敌人
          </button>
        </div>
        <div className="battle-options">
          <label>
            队伍等级
            <input
              className="editor-input"
              type="number"
              min={1}
              max={30}
              step={1}
              value={level}
              onChange={(event) => setLevel(Math.max(1, Number(event.target.value) || 1))}
            />
          </label>
          <label>
            随机种子
            <input
              className="editor-input"
              type="number"
              step={1}
              value={seed}
              onChange={(event) => setSeed(Number(event.target.value) || 0)}
            />
          </label>
          <label>
            背景
            <select
              className="editor-input"
              value={background}
              onChange={(event) => setBackground(event.target.value as PreviewBackground)}
            >
              {PREVIEW_BACKGROUNDS.map((option) => (
                <option key={option} value={option}>
                  {BACKGROUND_LABELS[option]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="editor-button is-primary"
            disabled={running || selections.length === 0}
            onClick={run}
          >
            {running ? '模拟中…' : `开战（${totalEnemies} 名敌人）`}
          </button>
        </div>
        <p className="editor-hint">
          使用自动战斗策略：优先复活 / 治疗，其次选择命中弱点的技能，最后普通攻击。最多支持 9
          名敌人。
        </p>
      </div>

      {error ? (
        <div className="editor-issues">
          <strong>预览失败</strong>
          <ul>
            <li>{error}</li>
          </ul>
        </div>
      ) : null}

      {result ? (
        <>
          <div className="editor-card">
            <div className="editor-card-head">
              <h2>
                战斗结果 ·{' '}
                <span className={`battle-outcome is-${result.outcome}`}>
                  {OUTCOME_LABELS[result.outcome] ?? result.outcome}
                </span>
              </h2>
              <span className="editor-hint">
                {result.rounds} 回合 · {result.steps} 次指令
                {result.finished ? '' : ' · 未在步数上限内结束'}
              </span>
            </div>
            {result.rewards ? (
              <div className="battle-rewards">
                <span>经验 +{result.rewards.exp}</span>
                <span>金币 +{result.rewards.gold}</span>
                {result.rewards.items.map((item) => (
                  <span key={item.itemId}>
                    {item.name} ×{item.count}
                  </span>
                ))}
                {result.rewards.levelUps.map((levelUp) => (
                  <span key={`${levelUp.name}-${levelUp.level}`}>
                    {levelUp.name} 升到 Lv.{levelUp.level}
                  </span>
                ))}
              </div>
            ) : (
              <p className="editor-hint">没有奖励结算（败北 / 逃跑 / 未结束）。</p>
            )}
            <div className="battle-sides">
              <div>
                <h3>队伍</h3>
                {result.party.map((member) => (
                  <div className="battle-unit" key={member.id}>
                    <div className="battle-unit-head">
                      <strong>{member.name}</strong>
                      <span>
                        HP {member.hp}/{member.maxHp} · MP {member.mp}/{member.maxMp}
                      </span>
                    </div>
                    <div className={`battle-bar${member.alive ? '' : ' is-down'}`}>
                      <span
                        style={{
                          width: `${Math.max(0, Math.min(100, (member.hp / Math.max(1, member.maxHp)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div>
                <h3>敌人</h3>
                {result.enemies.map((enemy) => (
                  <div className="battle-unit" key={enemy.instanceId}>
                    <div className="battle-unit-head">
                      <strong>{enemy.name}</strong>
                      <span>
                        HP {enemy.hp}/{enemy.maxHp}
                      </span>
                    </div>
                    <div className={`battle-bar is-enemy${enemy.alive ? '' : ' is-down'}`}>
                      <span
                        style={{
                          width: `${Math.max(0, Math.min(100, (enemy.hp / Math.max(1, enemy.maxHp)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="editor-card">
            <div className="editor-card-head">
              <h2>战斗日志</h2>
              <span className="editor-hint">{result.log.length} 条</span>
            </div>
            <div className="battle-log">
              {result.log.map((entry) => (
                <div className={`battle-log-line is-${entry.tone}`} key={entry.id}>
                  <span>{entry.id}</span>
                  {entry.text}
                </div>
              ))}
            </div>
          </div>
        </>
      ) : (
        <div className="editor-empty">设置敌人与队伍等级后点击「开战」</div>
      )}
    </div>
  );
}
