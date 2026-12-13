import { useEffect, useState } from 'react';

import type {
  BattleAction,
  BattleView,
  InventoryEntryView,
  ItemDef,
  SkillDef,
} from '@sylvie/types';

import { Button, EmptyHint, Icon, Portrait, useTranslate } from '@sylvie/rpg-react';

type Pending =
  | { kind: 'attack' }
  | { kind: 'skill'; skill: SkillDef }
  | { kind: 'item'; item: ItemDef };

type Submenu = 'root' | 'skills' | 'items' | 'target';

export interface BattleCommandPanelProps {
  battle: BattleView;
  inventory: InventoryEntryView[];
  onAction: (action: BattleAction) => void;
  auto?: boolean;
  onToggleAuto?: () => void;
}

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

/** 通用回合制指令面板：攻击/技能/道具/防御/逃跑、子菜单与目标选择 */
export function BattleCommandPanel({
  battle,
  inventory,
  onAction,
  auto = false,
  onToggleAuto,
}: BattleCommandPanelProps) {
  const t = useTranslate();
  const [pending, setPending] = useState<Pending | null>(null);
  const [submenu, setSubmenu] = useState<Submenu>('root');
  const actor = battle.actorId
    ? battle.party.find((member) => member.id === battle.actorId)
    : null;

  useEffect(() => {
    setPending(null);
    setSubmenu('root');
  }, [battle.actorId, battle.round, battle.phase]);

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

  const reset = (): void => {
    setPending(null);
    setSubmenu('root');
  };

  const dispatch = (action: BattleAction): void => {
    onAction(action);
    reset();
  };

  const chooseSkill = (skill: SkillDef): void => {
    if (
      skill.target === 'all-enemies' ||
      skill.target === 'all-allies' ||
      skill.target === 'self'
    ) {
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

  const usableItems = inventory.filter(
    (entry) => entry.item.usableInBattle && entry.count > entry.equippedCount,
  );

  return (
    <div className="rpg-battle-command">
      <header className="rpg-battle-command-head">
        <div className="rpg-battle-actor-block">
          <span className="rpg-battle-actor">
            {actor ? t('{name} 的回合', { name: actor.name }) : t('等待行动…')}
          </span>
          {actor ? (
            <span className="rpg-battle-actor-vitals">
              HP {actor.hp}/{actor.maxHp} · MP {actor.mp}/{actor.maxMp}
            </span>
          ) : null}
        </div>
        <div className="rpg-battle-head-actions">
          {onToggleAuto ? (
            <Button
              variant={auto ? 'primary' : 'ghost'}
              className="rpg-battle-auto"
              onClick={onToggleAuto}
            >
              {auto ? t('自动中') : t('自动')}
            </Button>
          ) : null}
          {battle.canFlee ? null : <span className="rpg-tag is-main">{t('无法逃跑')}</span>}
        </div>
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
            {t('攻击')}
          </Button>
          <Button disabled={!actor} onClick={() => setSubmenu('skills')}>
            {t('技能')}
          </Button>
          <Button disabled={!actor} onClick={() => setSubmenu('items')}>
            {t('道具')}
          </Button>
          <Button disabled={!actor} onClick={() => dispatch({ type: 'defend' })}>
            {t('防御')}
          </Button>
          {battle.canFlee ? (
            <Button variant="ghost" disabled={!actor} onClick={() => dispatch({ type: 'flee' })}>
              {t('逃跑')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {submenu === 'skills' ? (
        <div className="rpg-command-list">
          <header>
            <strong>{t('选择技能')}</strong>
            {actor ? (
              <span className="rpg-command-mp">
                MP {actor.mp}/{actor.maxMp}
              </span>
            ) : null}
            <Button variant="ghost" onClick={() => setSubmenu('root')}>
              {t('返回')}
            </Button>
          </header>
          {actor && actor.skills.length > 0 ? (
            actor.skills.map((skill) => {
              const cooldown = actor.cooldowns?.[skill.id] ?? 0;
              const disabled = actor.mp < skill.mpCost || cooldown > 0;
              return (
                <button
                  type="button"
                  key={skill.id}
                  className={`rpg-command-skill ${disabled ? 'is-disabled' : ''}`}
                  disabled={disabled}
                  onClick={() => chooseSkill(skill)}
                >
                  <Icon name={skill.icon} size={30} />
                  <span>
                    <strong>{skill.name}</strong>
                    <small>{skill.description}</small>
                  </span>
                  <span className="rpg-tag">
                    {cooldown > 0 ? t('冷却 {count}', { count: cooldown }) : `MP ${skill.mpCost}`}
                  </span>
                </button>
              );
            })
          ) : (
            <EmptyHint>{t('还没有学会技能。')}</EmptyHint>
          )}
        </div>
      ) : null}

      {submenu === 'items' ? (
        <div className="rpg-command-list">
          <header>
            <strong>{t('选择道具')}</strong>
            <Button variant="ghost" onClick={() => setSubmenu('root')}>
              {t('返回')}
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
            <EmptyHint>{t('没有可用的战斗道具。')}</EmptyHint>
          )}
        </div>
      ) : null}

      {submenu === 'target' && pending ? (
        <div className="rpg-command-list">
          <header>
            <strong>
              {needsEnemyTarget(pending)
                ? t('选择敌人')
                : needsAllyTarget(pending)
                  ? t('选择队友')
                  : t('选择目标')}
            </strong>
            <Button variant="ghost" onClick={reset}>
              {t('返回')}
            </Button>
          </header>
          {needsEnemyTarget(pending) ? (
            <div className="rpg-target-list">
              {battle.enemies.map((enemy, index) =>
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
              {battle.party.map((member, index) => {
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
                    {member.guest ? (
                      <Icon name={member.icon ?? 'moon-crystal'} size={28} />
                    ) : (
                      <Portrait name={member.portrait} size={28} />
                    )}
                    <strong>{member.name}</strong>
                    {member.guest ? <span className="rpg-tag">{t('战斗伙伴')}</span> : null}
                    <span>
                      HP {member.hp}/{member.maxHp}
                      <br />
                      MP {member.mp}/{member.maxMp}
                      {!member.alive ? ` · ${t('倒下')}` : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
          {!needsEnemyTarget(pending) && !needsAllyTarget(pending) ? (
            <EmptyHint>{t('没有可以选择的目标。')}</EmptyHint>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
