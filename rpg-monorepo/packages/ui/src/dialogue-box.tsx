import { useEffect, useMemo, useState } from 'react';

import type { GameController, UiState } from '@sylvie/types';

import { Icon, Portrait } from './ui-kit';

const TEXT_SPEED_MS = {
  slow: 30,
  normal: 17,
  fast: 7,
} as const;

export function DialogueBox({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const view = state.dialogue;
  const speed = TEXT_SPEED_MS[state.settings.textSpeed];
  const [count, setCount] = useState(0);

  useEffect(() => {
    setCount(0);
    if (!view?.text) {
      return undefined;
    }
    const timer = setInterval(() => {
      setCount((current) => {
        if (current >= view.text.length) {
          clearInterval(timer);
          return current;
        }
        return current + 1;
      });
    }, speed);
    return () => clearInterval(timer);
  }, [view?.nodeId, view?.text, speed]);

  const complete = !view || count >= view.text.length;
  const choices = useMemo(() => view?.choices ?? [], [view?.choices]);

  useEffect(() => {
    if (!view) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.repeat) {
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (!complete) {
          setCount(view.text.length);
          return;
        }
        if (choices.length === 0) {
          controller.advanceDialogue();
        }
        return;
      }
      if (complete && choices.length > 0 && /^[1-9]$/.test(event.key)) {
        const index = Number(event.key) - 1;
        if (index < choices.length) {
          event.preventDefault();
          controller.chooseDialogue(index);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [choices.length, complete, controller, view]);

  if (!view) {
    return null;
  }

  const advance = (): void => {
    if (!complete) {
      setCount(view.text.length);
      return;
    }
    if (choices.length === 0) {
      controller.advanceDialogue();
    }
  };

  return (
    <div className="rpg-dialogue-layer">
      <div className="rpg-dialogue" onClick={advance} role="presentation">
        <div className="rpg-dialogue-portrait">
          {view.portrait ? (
            <Portrait name={view.portrait} size={104} />
          ) : (
            <div className="rpg-dialogue-emblem">
              <Icon name="moon-crystal" size={54} />
            </div>
          )}
        </div>
        <div className="rpg-dialogue-main">
          <header className="rpg-dialogue-speaker">
            <span>{view.speaker || '……'}</span>
            <span className="rpg-dialogue-hint">空格 / 点击继续</span>
          </header>
          <p className="rpg-dialogue-text" aria-live="polite">
            {view.text.slice(0, count)}
            {!complete ? <span className="rpg-caret" /> : null}
          </p>
          {complete && choices.length > 0 ? (
            <div className="rpg-dialogue-choices" onClick={(event) => event.stopPropagation()}>
              {choices.map((choice, index) => (
                <button
                  type="button"
                  key={choice}
                  className="rpg-choice"
                  onClick={() => controller.chooseDialogue(index)}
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
