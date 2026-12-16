import { useEffect, useRef, useState } from 'react';

import { BattleCommandPanel } from '@sylvie/rpg-react-battle';
import type { BattlePartyView, GameController, UiState } from '@sylvie/types';

import { Bar, Button, ELEMENT_LABEL, Icon, Portrait, useTranslate } from './ui-kit';

const BATTLE_TUTORIAL_KEY = 'sylvie.tutorial.battle';

/** 本作战斗 HUD：日志、敌方列表、队伍状态、胜利/逃跑结算；指令面板来自通用框架 */
export function BattleScreen({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const t = useTranslate();
  const view = state.battle;
  const logRef = useRef<HTMLDivElement | null>(null);
  const [showTutorial, setShowTutorial] = useState(false);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [view?.log.length]);

  useEffect(() => {
    if (!view) return;
    try {
      if (!window.localStorage.getItem(BATTLE_TUTORIAL_KEY)) {
        setShowTutorial(true);
      }
    } catch {
      setShowTutorial(true);
    }
    // 仅首次进入战斗时检查一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view !== null]);

  const dismissTutorial = (): void => {
    setShowTutorial(false);
    try {
      window.localStorage.setItem(BATTLE_TUTORIAL_KEY, '1');
    } catch {
      // 忽略隐私模式等 localStorage 不可用情况
    }
  };

  if (!view) {
    return null;
  }

  const actorId = view.actorId;
  const latestLog = view.log[view.log.length - 1];

  return (
    <div className="rpg-battle-layer">
      {latestLog && view.phase === 'command' ? (
        <div
          key={latestLog.id}
          className={`rpg-battle-callout rpg-log-${latestLog.tone}`}
          role="status"
          aria-live="polite"
        >
          {latestLog.text}
        </div>
      ) : null}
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
            <span>{t('敌方')}</span>
            {view.boss ? <span className="rpg-tag is-main">BOSS</span> : null}
            <span className="rpg-muted">{t('第 {round} 回合', { round: view.round })}</span>
          </header>
          {state.weather || view.modifiers ? (
            <div className="rpg-battle-environment">
              {state.weather ? (
                <span className="rpg-tag">
                  <Icon name={state.weather.icon} size={14} /> {state.weather.name}
                </span>
              ) : null}
              {Object.entries(view.modifiers?.elementDamage ?? {}).map(([element, value]) =>
                value !== undefined && value !== 1 ? (
                  <span className="rpg-tag" key={element}>
                    {t('{element}伤害', {
                      element: t(ELEMENT_LABEL[element as keyof typeof ELEMENT_LABEL]),
                    })}{' '}
                    {value > 1 ? '+' : ''}
                    {Math.round((value - 1) * 100)}%
                  </span>
                ) : null,
              )}
              {view.modifiers?.accuracyModifier ? (
                <span className="rpg-tag">
                  {t('命中 {value}%', {
                    value: Math.round(view.modifiers.accuracyModifier * 100),
                  })}
                </span>
              ) : null}
            </div>
          ) : null}
          {view.enemies.map((enemy) => (
            <div className={`rpg-enemy-card ${enemy.alive ? '' : 'is-dead'}`} key={enemy.instanceId}>
              <div className="rpg-enemy-card-head">
                <strong>{enemy.name}</strong>
                {enemy.weakness ? (
                  <span className="rpg-tag is-element">
                    {t('弱点 {element}', { element: t(ELEMENT_LABEL[enemy.weakness]) })}
                  </span>
                ) : null}
                {enemy.statuses.map((status) => (
                  <span className="rpg-tag is-status" key={status.id} title={status.name}>
                    {status.name} {status.remaining}
                  </span>
                ))}
              </div>
              <Bar value={enemy.hp} max={enemy.maxHp} tone="hp" compact />
            </div>
          ))}
        </div>
      </div>

      {view.phase === 'command' ? (
        <div className="rpg-battle-bottom">
          <div className="rpg-battle-party">
            {view.party.map((member) => (
              <PartyCard key={member.id} member={member} active={member.id === actorId} />
            ))}
          </div>
          <BattleCommandPanel
            battle={view}
            inventory={state.inventory}
            onAction={(action) => controller.battleAction(action)}
            auto={state.autoBattle}
            onToggleAuto={() => controller.toggleAutoBattle()}
          />
        </div>
      ) : null}

      {showTutorial ? (
        <div className="rpg-battle-tutorial" role="dialog" aria-label={t('战斗教学')}>
          <strong>{t('战斗提示')}</strong>
          <ul>
            <li>{t('每回合选择指令，所有角色行动后按速度排序结算。')}</li>
            <li>{t('利用元素弱点和增益/减益状态可以提高伤害或降低损失。')}</li>
            <li>{t('冷却中的技能无法再次使用；可以随时切换自动战斗。')}</li>
            <li>{t('明雷敌人主动接触可先制，被追击接触则敌方首回合先手。')}</li>
          </ul>
          <Button variant="primary" onClick={dismissTutorial}>
            {t('知道了')}
          </Button>
        </div>
      ) : null}

      {view.phase === 'victory' ? (
        <div className="rpg-battle-result">
          <div className="rpg-result-card">
            <p className="rpg-menu-kicker">VICTORY</p>
            <h2>{t('战斗胜利')}</h2>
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
                        {t('{name} 升到了 Lv.{level}！', {
                          name: entry.name,
                          level: entry.level,
                        })}
                      </span>
                    ))}
                  </div>
                ) : null}
              </>
            ) : null}
            <Button variant="primary" onClick={() => controller.battleFinish()}>
              {t('继续冒险')}
            </Button>
          </div>
        </div>
      ) : null}

      {view.phase === 'fled' ? (
        <div className="rpg-battle-result">
          <div className="rpg-result-card">
            <p className="rpg-menu-kicker">ESCAPE</p>
            <h2>{t('成功逃离战斗')}</h2>
            <p className="rpg-muted">{t('队伍平安地退回了安全的地方。')}</p>
            <Button variant="primary" onClick={() => controller.battleFinish()}>
              {t('继续冒险')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function PartyCard({ member, active }: { member: BattlePartyView; active: boolean }) {
  const t = useTranslate();
  return (
    <article
      className={`rpg-battle-party-card ${active ? 'is-active' : ''} ${member.alive ? '' : 'is-dead'}`}
    >
      {member.guest ? (
        <Icon name={member.icon ?? 'moon-crystal'} size={44} />
      ) : (
        <Portrait name={member.portrait} size={44} />
      )}
      <div className="rpg-battle-party-main">
        <header>
          <strong>{member.name}</strong>
          {member.guest ? (
            <span className="rpg-tag">{t('战斗伙伴')}</span>
          ) : (
            <span className="rpg-muted">Lv.{member.level}</span>
          )}
          {member.row === 'back' ? <span className="rpg-tag">{t('后排')}</span> : null}
          {member.defending ? <span className="rpg-tag">{t('防御')}</span> : null}
          {member.statuses.map((status) => (
            <span
              className={`rpg-tag is-status${status.id === 'poison' ? ' is-poison' : ''}`}
              key={status.id}
              title={status.name}
            >
              {status.name} {status.remaining}
            </span>
          ))}
        </header>
        <Bar value={member.hp} max={member.maxHp} tone="hp" compact />
        <Bar value={member.mp} max={member.maxMp} tone="mp" compact />
        <div className="rpg-battle-party-vitals">
          <span>HP {member.hp}/{member.maxHp}</span>
          <span>MP {member.mp}/{member.maxMp}</span>
        </div>
      </div>
    </article>
  );
}
