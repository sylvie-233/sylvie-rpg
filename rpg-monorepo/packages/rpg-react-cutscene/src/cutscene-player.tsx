'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';

import {
  cutsceneStepSummary,
  stepAutoAdvanceMs,
  stepWaitsForInput,
} from '@sylvie/rpg-cutscene';
import type { CutsceneStepDef, CutsceneView } from '@sylvie/types';

import {
  canAdvanceOnConfirm,
  normalizeCutsceneVolume,
  resolveCutsceneMedia,
  stepProgressLabel,
} from './player-utils';

type VideoStepDef = Extract<CutsceneStepDef, { type: 'video' }>;
type ImageStepDef = Extract<CutsceneStepDef, { type: 'image' }>;
type TextStepDef = Extract<CutsceneStepDef, { type: 'text' }>;
type WaitStepDef = Extract<CutsceneStepDef, { type: 'wait' }>;
type FadeStepDef = Extract<CutsceneStepDef, { type: 'fade' }>;
type FlashStepDef = Extract<CutsceneStepDef, { type: 'flash' }>;
type CommandStepDef = Extract<CutsceneStepDef, { type: 'command' }>;
type ResolveAsset = (kind: 'video' | 'image', src: string) => string;

const DEFAULT_SKIP_LABEL = '跳过';
const DEFAULT_CONTINUE_HINT = '点击或按 Enter / Space 继续';
const DEFAULT_VIDEO_FALLBACK_MS = 800;
const DEFAULT_FADE_MS = 500;
const DEFAULT_FLASH_MS = 250;

export interface CutscenePlayerProps {
  view: CutsceneView;
  onAdvance(): void;
  onSkip(): void;
  onCommand?(command: string, args?: Record<string, unknown>): Promise<void> | void;
  resolveAsset?: ResolveAsset;
  muted?: boolean;
  volume?: number;
  skipLabel?: string;
  continueHint?: string;
}

/** 判断键盘事件目标是否是可交互控件（避免在跳过按钮上按 Enter/Space 时误推进） */
function isInteractiveTarget(target: EventTarget | null): boolean {
  if (typeof Element === 'undefined' || !(target instanceof Element)) {
    return false;
  }
  return (
    target.closest('button, a, input, select, textarea, [role="button"]') !== null
  );
}

/** 确认推进按键：Enter 或 Space（兼容旧版 key 名称） */
function isConfirmKey(key: string): boolean {
  return key === 'Enter' || key === ' ' || key === 'Space' || key === 'Spacebar';
}

/**
 * 可复用剧情演出播放器。
 *
 * 全屏透明根节点阻挡底层输入；视频、图片、文本、等待、淡入淡出、闪光与宿主命令
 * 按步骤类型渲染。透明步骤（wait / command）下允许 Phaser 地图透出。
 */
export function CutscenePlayer({
  view,
  onAdvance,
  onSkip,
  onCommand,
  resolveAsset,
  muted = false,
  volume = 1,
  skipLabel = DEFAULT_SKIP_LABEL,
  continueHint = DEFAULT_CONTINUE_HINT,
}: CutscenePlayerProps) {
  const step = view.step;
  const stepKey = `${view.id}:${view.stepIndex}`;

  const stepKeyRef = useRef(stepKey);
  stepKeyRef.current = stepKey;

  const onAdvanceRef = useRef(onAdvance);
  const onSkipRef = useRef(onSkip);
  useEffect(() => {
    onAdvanceRef.current = onAdvance;
    onSkipRef.current = onSkip;
  }, [onAdvance, onSkip]);

  // 记录最近一次已推进的 view.id + stepIndex，防止同一玩法步骤被重复推进
  const advancedKeyRef = useRef<string | null>(null);

  const advanceStep = useCallback((key: string) => {
    // 忽略来自旧步骤 / 卸载后残留事件的推进，并防同一 key 重入
    if (stepKeyRef.current !== key || advancedKeyRef.current === key) {
      return;
    }
    advancedKeyRef.current = key;
    onAdvanceRef.current();
  }, []);

  const advanceCurrent = useCallback(() => {
    advanceStep(stepKey);
  }, [advanceStep, stepKey]);

  // 演出整体与单步都允许跳过时才可跳过（rpg-cutscene 会写入 view.skippable）
  const canSkip = view.skippable && step.skippable !== false;
  const confirmable = canAdvanceOnConfirm(step);
  const waitsForInput = stepWaitsForInput(step);
  const showContinueHint = confirmable && waitsForInput;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.repeat) {
        return;
      }
      if (event.key === 'Escape') {
        if (canSkip) {
          event.preventDefault();
          onSkipRef.current();
        }
        return;
      }
      if (isConfirmKey(event.key)) {
        if (!confirmable || isInteractiveTarget(event.target)) {
          return;
        }
        event.preventDefault();
        advanceCurrent();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [advanceCurrent, canSkip, confirmable]);

  const handleRootClick = (): void => {
    if (canAdvanceOnConfirm(step)) {
      advanceCurrent();
    }
  };

  const renderStep = () => {
    switch (step.type) {
      case 'video':
        return (
          <CutsceneVideo
            key={stepKey}
            step={step}
            onAdvance={advanceCurrent}
            resolveAsset={resolveAsset}
            muted={muted}
            volume={volume}
          />
        );
      case 'image':
        return (
          <CutsceneImage
            key={`${stepKey}:${step.src}`}
            step={step}
            onAdvance={advanceCurrent}
            resolveAsset={resolveAsset}
          />
        );
      case 'text':
        return <CutsceneText key={stepKey} step={step} onAdvance={advanceCurrent} />;
      case 'wait':
        return <CutsceneWait key={stepKey} step={step} onAdvance={advanceCurrent} />;
      case 'fade':
        return <CutsceneFade key={stepKey} step={step} onAdvance={advanceCurrent} />;
      case 'flash':
        return <CutsceneFlash key={stepKey} step={step} onAdvance={advanceCurrent} />;
      case 'command':
        return (
          <CutsceneCommand
            key={stepKey}
            step={step}
            stepKey={stepKey}
            onAdvance={advanceCurrent}
            onCommand={onCommand}
          />
        );
    }
  };

  const rootClassName = [
    'rpg-cutscene',
    `rpg-cutscene--${step.type}`,
    confirmable ? 'rpg-cutscene--confirmable' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const ariaLabel = view.title || step.label || cutsceneStepSummary(step) || '剧情演出';

  return (
    <div
      className={rootClassName}
      data-testid="rpg-cutscene"
      data-cutscene-id={view.id}
      data-step-type={step.type}
      data-step-index={view.stepIndex}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      onClick={handleRootClick}
    >
      {renderStep()}
      <div className="rpg-cutscene__hud">
        <span className="rpg-cutscene__progress" data-testid="cutscene-progress">
          {stepProgressLabel(view)}
        </span>
        {canSkip ? (
          <button
            type="button"
            className="rpg-cutscene__skip"
            data-testid="cutscene-skip"
            onClick={(event) => {
              event.stopPropagation();
              onSkipRef.current();
            }}
            onKeyDown={(event) => {
              if (isConfirmKey(event.key)) {
                // 阻止冒泡到全局监听，避免在跳过按钮上按确认键时误推进步骤
                event.stopPropagation();
              }
            }}
          >
            {skipLabel}
          </button>
        ) : null}
      </div>
      {showContinueHint ? (
        <div
          className="rpg-cutscene__hint"
          data-testid="cutscene-continue-hint"
          aria-hidden="true"
        >
          {continueHint}
        </div>
      ) : null}
      <span className="rpg-cutscene__sr" aria-live="polite">
        {cutsceneStepSummary(step)}
      </span>
    </div>
  );
}

function CutsceneVideo({
  step,
  onAdvance,
  resolveAsset,
  muted,
  volume,
}: {
  step: VideoStepDef;
  onAdvance: () => void;
  resolveAsset?: ResolveAsset;
  muted: boolean;
  volume: number;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const src = resolveCutsceneMedia(step.src, 'video', resolveAsset);
  const poster = step.poster
    ? resolveCutsceneMedia(step.poster, 'image', resolveAsset)
    : '';
  const effectiveVolume = normalizeCutsceneVolume(step.volume, volume);
  const isMuted = muted || step.muted === true;

  useEffect(() => {
    const element = videoRef.current;
    if (!element) {
      return undefined;
    }
    let cancelled = false;
    element.volume = effectiveVolume;
    element.muted = isMuted;

    const startPlayback = async (): Promise<void> => {
      try {
        await element.play();
      } catch {
        if (cancelled) {
          return;
        }
        // 自动播放策略可能拒绝有声播放：降级为静音后重试
        element.muted = true;
        try {
          await element.play();
        } catch {
          // 仍被拒绝时保留当前帧，等待媒体错误事件或播放结束兜底
        }
      }
    };
    void startPlayback();

    return () => {
      cancelled = true;
    };
  }, [effectiveVolume, isMuted, src]);

  useEffect(
    () => () => {
      if (fallbackTimerRef.current !== null) {
        window.clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
    },
    [],
  );

  const handleError = (): void => {
    const message = src ? `视频加载失败：${src}` : '视频资源为空，无法播放';
    setError(message);
    console.warn(`[rpg-react-cutscene] ${message}`);
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
    }
    const delay =
      typeof step.fallbackDuration === 'number' &&
      Number.isFinite(step.fallbackDuration)
        ? Math.max(0, step.fallbackDuration)
        : DEFAULT_VIDEO_FALLBACK_MS;
    fallbackTimerRef.current = window.setTimeout(() => {
      fallbackTimerRef.current = null;
      onAdvance();
    }, delay);
  };

  return (
    <div className="rpg-cutscene__video-layer">
      <video
        ref={videoRef}
        className="rpg-cutscene__video"
        data-testid="cutscene-video"
        src={src}
        poster={poster || undefined}
        autoPlay
        playsInline
        preload="auto"
        muted={isMuted}
        loop={step.loop ?? false}
        onEnded={onAdvance}
        onError={handleError}
      />
      {error ? (
        <div
          className="rpg-cutscene__fallback rpg-cutscene__fallback--video"
          data-testid="cutscene-video-error"
          role="alert"
        >
          <p className="rpg-cutscene__fallback-title">剧情视频加载失败</p>
          <p className="rpg-cutscene__fallback-detail">{error}</p>
        </div>
      ) : null}
    </div>
  );
}

function CutsceneImage({
  step,
  onAdvance,
  resolveAsset,
}: {
  step: ImageStepDef;
  onAdvance: () => void;
  resolveAsset?: ResolveAsset;
}) {
  const src = resolveCutsceneMedia(step.src, 'image', resolveAsset);
  const [failed, setFailed] = useState(false);
  const autoMs = stepAutoAdvanceMs(step);

  useEffect(() => {
    if (autoMs === null) {
      return undefined;
    }
    const timer = window.setTimeout(onAdvance, Math.max(0, autoMs));
    return () => window.clearTimeout(timer);
  }, [autoMs, onAdvance]);

  const fit = step.fit === 'contain' ? 'contain' : 'cover';

  return (
    <div className={`rpg-cutscene__image-layer rpg-cutscene__image-layer--${fit}`}>
      {failed ? (
        <div
          className="rpg-cutscene__fallback rpg-cutscene__fallback--image"
          data-testid="cutscene-image-error"
          role="alert"
        >
          <p className="rpg-cutscene__fallback-title">图片加载失败</p>
          {src ? <p className="rpg-cutscene__fallback-detail">{src}</p> : null}
        </div>
      ) : (
        <img
          className="rpg-cutscene__image"
          data-testid="cutscene-image"
          data-fit={fit}
          src={src}
          alt={step.caption ?? '剧情图片'}
          draggable={false}
          style={{ objectFit: fit }}
          onError={() => setFailed(true)}
        />
      )}
      {step.caption ? (
        <div className="rpg-cutscene__caption" data-testid="cutscene-caption">
          {step.caption}
        </div>
      ) : null}
    </div>
  );
}

function CutsceneText({
  step,
  onAdvance,
}: {
  step: TextStepDef;
  onAdvance: () => void;
}) {
  const autoMs = stepAutoAdvanceMs(step);

  useEffect(() => {
    if (autoMs === null) {
      return undefined;
    }
    const timer = window.setTimeout(onAdvance, Math.max(0, autoMs));
    return () => window.clearTimeout(timer);
  }, [autoMs, onAdvance]);

  return (
    <div className="rpg-cutscene__text-layer">
      <div className="rpg-cutscene__text-card" data-testid="cutscene-text-card">
        {step.speaker ? (
          <div className="rpg-cutscene__speaker" data-testid="cutscene-speaker">
            {step.speaker}
          </div>
        ) : null}
        <p className="rpg-cutscene__text" data-testid="cutscene-text">
          {step.text}
        </p>
      </div>
    </div>
  );
}

function CutsceneWait({
  step,
  onAdvance,
}: {
  step: WaitStepDef;
  onAdvance: () => void;
}) {
  const delay = stepAutoAdvanceMs(step) ?? Math.max(0, step.duration);

  useEffect(() => {
    const timer = window.setTimeout(onAdvance, Math.max(0, delay));
    return () => window.clearTimeout(timer);
  }, [delay, onAdvance]);

  return <div className="rpg-cutscene__wait" data-testid="cutscene-wait" aria-hidden="true" />;
}

function CutsceneFade({
  step,
  onAdvance,
}: {
  step: FadeStepDef;
  onAdvance: () => void;
}) {
  const duration = Math.max(0, stepAutoAdvanceMs(step) ?? DEFAULT_FADE_MS);
  const direction = step.direction === 'in' ? 'in' : 'out';
  const color = step.color ?? '#000';

  useEffect(() => {
    const timer = window.setTimeout(onAdvance, duration);
    return () => window.clearTimeout(timer);
  }, [duration, onAdvance]);

  return (
    <div
      className={`rpg-cutscene__fade rpg-cutscene__fade--${direction}`}
      data-testid="cutscene-fade"
      data-direction={direction}
      style={{
        backgroundColor: color,
        animationDuration: `${duration}ms`,
      }}
      aria-hidden="true"
    />
  );
}

function CutsceneFlash({
  step,
  onAdvance,
}: {
  step: FlashStepDef;
  onAdvance: () => void;
}) {
  const duration = Math.max(0, stepAutoAdvanceMs(step) ?? DEFAULT_FLASH_MS);
  const color = step.color ?? '#fff';
  const rawIntensity =
    typeof step.intensity === 'number' && Number.isFinite(step.intensity)
      ? step.intensity
      : 1;
  const intensity = Math.min(1, Math.max(0, rawIntensity));

  useEffect(() => {
    const timer = window.setTimeout(onAdvance, duration);
    return () => window.clearTimeout(timer);
  }, [duration, onAdvance]);

  const style = {
    backgroundColor: color,
    animationDuration: `${duration}ms`,
    '--rpg-cutscene-flash-intensity': String(intensity),
  } as CSSProperties;

  return (
    <div
      className="rpg-cutscene__flash"
      data-testid="cutscene-flash"
      style={style}
      aria-hidden="true"
    />
  );
}

function CutsceneCommand({
  step,
  stepKey,
  onAdvance,
  onCommand,
}: {
  step: CommandStepDef;
  stepKey: string;
  onAdvance: () => void;
  onCommand?: CutscenePlayerProps['onCommand'];
}) {
  const { command, args, wait } = step;
  const [running, setRunning] = useState(false);
  const onCommandRef = useRef(onCommand);
  useEffect(() => {
    onCommandRef.current = onCommand;
  }, [onCommand]);

  // 同一 key 只真正调用一次命令，兼容 React 严格模式下的 effect 重放
  const commandRef = useRef<{ key: string; promise: Promise<void> } | null>(null);

  useEffect(() => {
    let cancelled = false;

    const startCommand = (): Promise<void> => {
      const cached = commandRef.current;
      if (cached && cached.key === stepKey) {
        return cached.promise;
      }
      const handler = onCommandRef.current;
      if (!handler) {
        return Promise.resolve();
      }
      let result: Promise<void> | void;
      try {
        result = handler(command, args);
      } catch (error) {
        result = Promise.reject(error);
      }
      const promise = Promise.resolve(result).catch((error: unknown) => {
        console.warn(`[rpg-react-cutscene] 剧情命令执行失败：${command}`, error);
      });
      commandRef.current = { key: stepKey, promise };
      return promise;
    };

    // 不等待命令完成：发出后立即推进
    if (wait === false) {
      if (onCommandRef.current) {
        void startCommand();
      }
      onAdvance();
      return undefined;
    }

    // 宿主未实现命令：直接推进
    if (!onCommandRef.current) {
      onAdvance();
      return undefined;
    }

    setRunning(true);
    void startCommand().then(() => {
      if (cancelled) {
        return;
      }
      setRunning(false);
      onAdvance();
    });

    return () => {
      cancelled = true;
    };
  }, [args, command, onAdvance, stepKey, wait]);

  const loadingLabel = step.label || cutsceneStepSummary(step) || '执行剧情命令…';

  return (
    <div className="rpg-cutscene__command-layer">
      {running ? (
        <div
          className="rpg-cutscene__command-status"
          data-testid="cutscene-command-status"
          role="status"
        >
          <span className="rpg-cutscene__spinner" aria-hidden="true" />
          <span>{loadingLabel}</span>
        </div>
      ) : null}
    </div>
  );
}
