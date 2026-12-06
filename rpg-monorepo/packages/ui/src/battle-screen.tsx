import { useEffect, useRef, useState } from 'react';

import type {
  BattleAction,
  BattlePartyView,
  GameController,
  ItemDef,
  SkillDef,
  UiState,
} from '@sylvie/types';

import {
  Bar,
  Button,
  ELEMENT_LABEL,
  EmptyHint,
  Icon,
  Portrait,
} from './ui-kit';

type Pending =
  | { kind: 'attack' }
  | { kind: 'skill'; skill: SkillDef }
  | { kind: 'item'; item: ItemDef };

type Submenu = 'root' | 'skills' | 'items' | 'target';

function needsEnemyTarget(pending: Pending | null): boolean {
  if (!pending) {
    return false;
  }
  if (pending.kind === 'attack') {
    return true;
  }
  if (pending.kind === 'skill') {
    return pending.skill.target === 'enemy';
  }
  return pending.item.damage !== undefined && !pending.item.damageAll;
}

function needsAllyTarget(pending: Pending | null): boolean {
  if (!pending) {
    return false;
  }
  if (pending.kind === 'skill') {
    return pending.skill.target === 'ally';
  }
  if (pending.kind === 'item') {
    return pending.item.damage === undefined;
  }
  return false;
}

function allowsDeadAlly(pending: Pending | null): boolean {
  if (pending?.kind === 'item') {
    return (pending.item.reviveRatio ?? 0) > 0;
  }
  if (pending?.kind === 'skill') {
    return pending.skill.kind === 'revive';
  }
  return false;
}

function onlyDeadAlly(pending: Pending | null): boolean {
  if (pending?.kind === 'item') {
    const hasHeal =
      pending.item.healHp !== undefined ||
      pending.item.healMp !== undefined ||
      pending.item.curePoison === true;
    return (pending.item.reviveRatio ?? 0) > 0 && !hasHeal;
  }
  return false;
}

export function BattleScreen({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const view = state.battle;
  const [pending, setPending] = useState<Pending | null>(null);
  const [submenu, setSubmenu] = useState<Submenu>('root');
  const logRef = useRef<HTMLDivElement | null>(null);

  const actor = view && view.actorId ? view.party.find((member) => member.id === view.actorId) : null;
  const actorId = view?.actorId ?? null;
  const round = view?.round ?? 0;
  const phase = view?.phase ?? 'command';

  useEffect(() => {
    setPending(null);
    setSubmenu('root');
  }, [actorId, round, phase]);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [view?.log.length]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.repeat) {
        return;
      }
      if (pending) {
        setPending(null);
        setSubmenu('root');
      } else if (submenu !== 'root') {
        setSubmenu('root');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pending, submenu]);

  if (!view) {
    return null;
  }

  const reset = (): void => {
    setPending(null);
    setSubmenu('root');
  };

  const dispatch = (action: BattleAction): void => {
    controller.battleAction(action);
    reset();
  };

  const chooseSkill = (skill: SkillDef): void => {
    if (skill.target === 'all-enemies' || skill.target === 'all-allies' || skill.target === 'self') {
      dispatch({ type: 'skill', skillId: skill.id });
      return;
    }
    setPending({ kind: 'skill', skill });
    setSubmenu('target');
  };

  const chooseItem = (item: ItemDef): void => {
    if (item.damage !== undefined && item.damageAll) {
      dispatch({ type: 'item', itemId: item.id });
      return;
    }
    setPending({ kind: 'item', item });
    setSubmenu('target');
  };

  const fightTarget = (index: number): void => {
    if (!pending) {
      return;
    }
    if (pending.kind === 'attack') {
      dispatch({ type: 'attack', targetIndex: index });
      return;
    }
    if (pending.kind === 'skill') {
      dispatch({ type: 'skill', skillId: pending.skill.id, targetIndex: index });
      return;
    }
    dispatch({ type: 'item', itemId: pending.item.id, targetIndex: index });
  };

  const usableItems = state.inventory.filter(
    (entry) => entry.item.usableInBattle && entry.count > entry.equippedCount,
  );

  return (
    <div className="rpg-battle-layer">
      <div className="rpg-battle-top">
        <div className="rpg-battle-log" ref={logRef}>
          {view.log.map((entry) => (
            <p key={entry.id} className={`rpg-log-${entry.tone}`}>
              {entry.text}
            </p>
          ))}
        </div>

        <div className="rpg-battle-enemies">
          <header>
            <span>敌方</span>
            {view.boss ? <span className="rpg-tag is-main">BOSS</span> : null}
            <span className="rpg-muted">第 {view.round} 回合</span>
          </header>
          {view.enemies.map((enemy) => (
            <div className={`rpg-enemy-card ${enemy.alive ? '' : 'is-dead'}`} key={enemy.instanceId}>
              <div className="rpg-enemy-card-head">
                <strong>{enemy.name}</strong>
                {enemy.weakness ? (
                  <span className="rpg-tag is-element">
                    弱点 {ELEMENT_LABEL[enemy.weakness]}
                  </span>
                ) : null}
              </div>
              <Bar value={enemy.hp} max={enemy.maxHp} tone="hp" compact />
            </div>
          ))}
        </div>
      </div>

      {phase === 'command' ? (
        <div className="rpg-battle-bottom">
          <div className="rpg-battle-party">
            {view.party.map((member) => (
              <PartyCard
                key={member.id}
                member={member}
                active={member.id === actorId}
              />
            ))}
          </div>

          <div className="rpg-battle-command">
            <header className="rpg-battle-command-head">
              <span className="rpg-battle-actor">
                {actor ? `${actor.name} 的回合` : '等待行动…'}
              </span>
              {view.canFlee ? null : <span className="rpg-tag is-main">无法逃跑</span>}
            </header>

            {submenu === 'root' ? (
              <div className="rpg-command-grid">
                <Button
                  variant="primary"
                  disabled={!actor}
                  onClick={() => {
                    setPending({ kind: 'attack' });
                    setSubmenu('target');
                  }}
                >
                  攻击
                </Button>
                <Button disabled={!actor} onClick={() => setSubmenu('skills')}>
                  技能
                </Button>
                <Button disabled={!actor} onClick={() => setSubmenu('items')}>
                  道具
                </Button>
                <Button disabled={!actor} onClick={() => dispatch({ type: 'defend' })}>
                  防御
                </Button>
                {view.canFlee ? (
                  <Button variant="ghost" disabled={!actor} onClick={() => dispatch({ type: 'flee' })}>
                    逃跑
                  </Button>
                ) : null}
              </div>
            ) : null}

            {submenu === 'skills' ? (
              <div className="rpg-command-list">
                <header>
                  <strong>选择技能</strong>
                  <Button variant="ghost" onClick={() => setSubmenu('root')}>
                    返回
                  </Button>
                </header>
                {actor && actor.skills.length > 0 ? (
                  actor.skills.map((skill) => (
                    <button
                      type="button"
                      key={skill.id}
                      className={`rpg-command-skill ${actor.mp < skill.mpCost ? 'is-disabled' : ''}`}
                      disabled={actor.mp < skill.mpCost}
                      onClick={() => chooseSkill(skill)}
                    >
                      <Icon name={skill.icon} size={30} />
                      <span>
                        <strong>{skill.name}</strong>
                        <small>{skill.description}</small>
                      </span>
                      <span className="rpg-tag">MP {skill.mpCost}</span>
                    </button>
                  ))
                ) : (
                  <EmptyHint>还没有学会技能。</EmptyHint>
                )}
              </div>
            ) : null}

            {submenu === 'items' ? (
              <div className="rpg-command-list">
                <header>
                  <strong>选择道具</strong>
                  <Button variant="ghost" onClick={() => setSubmenu('root')}>
                    返回
                  </Button>
                </header>
                {usableItems.length > 0 ? (
                  usableItems.map((entry) => (
                    <button
                      type="button"
                      key={entry.item.id}
                      className="rpg-command-skill"
                      onClick={() => chooseItem(entry.item)}
                    >
                      <Icon name={entry.item.icon} size={30} />
                      <span>
                        <strong>{entry.item.name}</strong>
                        <small>{entry.item.description}</small>
                      </span>
                      <span className="rpg-tag">×{entry.count}</span>
                    </button>
                  ))
                ) : (
                  <EmptyHint>没有可用的战斗道具。</EmptyHint>
                )}
              </div>
            ) : null}

            {submenu === 'target' && pending ? (
              <div className="rpg-command-list">
                <header>
                  <strong>
                    {needsEnemyTarget(pending)
                      ? '选择敌人'
                      : needsAllyTarget(pending)
                        ? '选择队友'
                        : '选择目标'}
                  </strong>
                  <Button variant="ghost" onClick={reset}>
                    返回
                  </Button>
                </header>
                {needsEnemyTarget(pending) ? (
                  <div className="rpg-target-list">
                    {view.enemies.map((enemy, index) =>
                      enemy.alive ? (
                        <button
                          type="button"
                          key={enemy.instanceId}
                          className="rpg-target-row"
                          onClick={() => fightTarget(index)}
                        >
                          <strong>{enemy.name}</strong>
                          <span>
                            HP {enemy.hp}/{enemy.maxHp}
                          </span>
                        </button>
                      ) : null,
                    )}
                  </div>
                ) : null}
                {needsAllyTarget(pending) ? (
                  <div className="rpg-target-list">
                    {view.party.map((member, index) => {
                      if (onlyDeadAlly(pending) && member.alive) {
                        return null;
                      }
                      if (!allowsDeadAlly(pending) && !member.alive) {
                        return null;
                      }
                      return (
                        <button
                          type="button"
                          key={member.id}
                          className="rpg-target-row"
                          onClick={() => fightTarget(index)}
                        >
                          <Portrait name={member.portrait} size={28} />
                          <strong>{member.name}</strong>
                          <span>
                            HP {member.hp}/{member.maxHp}
                            {!member.alive ? ' · 倒下' : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}
                {!needsEnemyTarget(pending) && !needsAllyTarget(pending) ? (
                  <EmptyHint>没有可以选择的目标。</EmptyHint>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {phase === 'victory' ? (
        <div className="rpg-battle-result">
          <div className="rpg-result-card">
            <p className="rpg-menu-kicker">VICTORY</p>
            <h2>战斗胜利</h2>
            {view.rewards ? (
              <>
                <div className="rpg-result-rewards">
                  <span>
                    <Icon name="quest" size={22} /> EXP +{view.rewards.exp}
                  </span>
                  <span>
                    <Icon name="silver-coin" size={22} /> {view.rewards.gold} G
                  </span>
                </div>
                {view.rewards.items.length > 0 ? (
                  <div className="rpg-result-items">
                    {view.rewards.items.map((item) => (
                      <span key={item.itemId}>
                        <Icon name={item.icon} size={24} />
                        {item.name} ×{item.count}
                      </span>
                    ))}
                  </div>
                ) : null}
                {view.rewards.levelUps.length > 0 ? (
                  <div className="rpg-result-levels">
                    {view.rewards.levelUps.map((entry) => (
                      <span key={`${entry.name}-${entry.level}`}>
                        {entry.name} 升到了 Lv.{entry.level}！
                      </span>
                    ))}
                  </div>
                ) : null}
              </>
            ) : null}
            <Button variant="primary" onClick={() => controller.battleFinish()}>
              继续冒险
            </Button>
          </div>
        </div>
      ) : null}

      {phase === 'fled' ? (
        <div className="rpg-battle-result">
          <div className="rpg-result-card">
            <p className="rpg-menu-kicker">ESCAPE</p>
            <h2>成功逃离战斗</h2>
            <p className="rpg-muted">队伍平安地退回了安全的地方。</p>
            <Button variant="primary" onClick={() => controller.battleFinish()}>
              继续冒险
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function PartyCard({ member, active }: { member: BattlePartyView; active: boolean }) {
  return (
    <article className={`rpg-battle-party-card ${active ? 'is-active' : ''} ${member.alive ? '' : 'is-dead'}`}>
      <Portrait name={member.portrait} size={44} />
      <div className="rpg-battle-party-main">
        <header>
          <strong>{member.name}</strong>
          <span className="rpg-muted">Lv.{member.level}</span>
          {member.defending ? <span className="rpg-tag">防御</span> : null}
          {member.poison ? <span className="rpg-tag is-poison">中毒</span> : null}
        </header>
        <Bar value={member.hp} max={member.maxHp} tone="hp" compact />
        <Bar value={member.mp} max={member.maxMp} tone="mp" compact />
      </div>
    </article>
  );
}
