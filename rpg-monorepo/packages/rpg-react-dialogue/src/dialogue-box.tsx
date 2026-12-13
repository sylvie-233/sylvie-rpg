import { useEffect, useMemo, useState } from 'react';

import type { DialogueView, TextSpeed } from '@sylvie/types';

import { Icon, Portrait, useTranslate } from '@sylvie/rpg-react';

const TEXT_SPEED_MS: Record<TextSpeed, number> = {
  slow: 30,
  normal: 17,
  fast: 7,
};

export interface DialogueBoxProps {
  dialogue: DialogueView;
  textSpeed: TextSpeed;
  onAdvance: () => void;
  onChoose: (index: number) => void;
}

/** 通用对话框：打字机、立绘、选项、空格/回车/数字键操作 */
export function DialogueBox({
  dialogue,
  textSpeed,
  onAdvance,
  onChoose,
}: DialogueBoxProps) {
  const t = useTranslate();
  const speed = TEXT_SPEED_MS[textSpeed];
  const [count, setCount] = useState(0);

  useEffect(() => {
    setCount(0);
    if (!dialogue.text) {
      return undefined;
    }
    const timer = setInterval(() => {
      setCount((current) => {
        if (current >= dialogue.text.length) {
          clearInterval(timer);
          return current;
        }
        return current + 1;
      });
    }, speed);
    return () => clearInterval(timer);
  }, [dialogue.nodeId, dialogue.text, speed]);

  const complete = count >= dialogue.text.length;
  const choices = useMemo(() => dialogue.choices, [dialogue.choices]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.repeat) {
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (!complete) {
          setCount(dialogue.text.length);
          return;
        }
        if (choices.length === 0) {
          onAdvance();
        }
        return;
      }
      if (complete && choices.length > 0 && /^[1-9]$/.test(event.key)) {
        const index = Number(event.key) - 1;
        if (index < choices.length) {
          event.preventDefault();
          onChoose(index);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [choices.length, complete, dialogue.text.length, onAdvance, onChoose]);

  const advance = (): void => {
    if (!complete) {
      setCount(dialogue.text.length);
      return;
    }
    if (choices.length === 0) {
      onAdvance();
    }
  };

  return (
    <div className="rpg-dialogue-layer">
      <div className="rpg-dialogue" onClick={advance} role="presentation">
        <div className="rpg-dialogue-portrait">
          {dialogue.portrait ? (
            <Portrait name={dialogue.portrait} size={104} />
          ) : (
            <div className="rpg-dialogue-emblem">
              <Icon name="moon-crystal" size={54} />
            </div>
          )}
        </div>
        <div className="rpg-dialogue-main">
          <header className="rpg-dialogue-speaker">
            <span>{dialogue.speaker || '……'}</span>
            <span className="rpg-dialogue-hint">{t('空格 / 点击继续')}</span>
          </header>
          <p className="rpg-dialogue-text" aria-live="polite">
            {dialogue.text.slice(0, count)}
            {!complete ? <span className="rpg-caret" /> : null}
          </p>
          {complete && choices.length > 0 ? (
            <div className="rpg-dialogue-choices" onClick={(event) => event.stopPropagation()}>
              {choices.map((choice, index) => (
                <button
                  type="button"
                  key={choice}
                  className="rpg-choice"
                  onClick={() => onChoose(index)}
                >
                  <span>{index + 1}</span>
                  {choice}
                </button>
              ))}
            </div>
          ) : null}
          {complete && choices.length === 0 ? (
            <span className="rpg-dialogue-next" aria-hidden="true">
              ▼
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
