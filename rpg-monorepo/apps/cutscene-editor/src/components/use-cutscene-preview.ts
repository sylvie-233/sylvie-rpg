'use client';

import { useCallback, useRef, useState } from 'react';

import { cutsceneStepSummary } from '@sylvie/rpg-cutscene';
import type { CutsceneDef } from '@sylvie/types';

export type CutscenePreviewStatus = 'playing' | 'finished' | 'skipped';

export interface CutscenePreviewRun {
  runId: number;
  def: CutsceneDef;
  index: number;
  status: CutscenePreviewStatus;
  log: string[];
}

const MAX_LOG_LINES = 80;

function appendLog(log: string[], entry: string): string[] {
  return [...log, entry].slice(-MAX_LOG_LINES);
}

/** 预览时对相机 / 地图命令做短延时模拟，避免编辑器内真实等待过长 */
export function simulateCommandDelay(
  command: string,
  args?: Record<string, unknown>,
): number {
  const rawDuration =
    args && typeof args.duration === 'number' && Number.isFinite(args.duration)
      ? args.duration
      : undefined;
  if (command === 'wait') {
    return Math.min(1200, Math.max(0, rawDuration ?? 500));
  }
  if (command.startsWith('world.')) {
    return command === 'world.refresh' ? 200 : 240;
  }
  if (command.startsWith('camera.')) {
    const fallback = command === 'camera.flash' ? 250 : 300;
    return Math.min(1200, Math.max(0, rawDuration ?? fallback));
  }
  return 80;
}

/** 浏览器内预览状态机：不改动编辑数据、不写盘，仅驱动 CutscenePlayer */
export function useCutscenePreview() {
  const [run, setRun] = useState<CutscenePreviewRun | null>(null);
  const runIdRef = useRef(0);

  const start = useCallback((entry: CutsceneDef): boolean => {
    const steps = Array.isArray(entry.steps) ? entry.steps : [];
    if (steps.length === 0) {
      return false;
    }
    const def = structuredClone(entry);
    def.id = def.id.trim() || 'preview';
    def.steps = def.steps.filter((step) => Boolean(step));
    if (def.steps.length === 0) {
      return false;
    }
    runIdRef.current += 1;
    const runId = runIdRef.current;
    const firstStep = def.steps[0];
    setRun({
      runId,
      def,
      index: 0,
      status: 'playing',
      log: [
        `开始预览：${def.title || def.id}（${def.steps.length} 步）`,
        firstStep
          ? `第 1 步：${firstStep.label || cutsceneStepSummary(firstStep)}`
          : '',
      ].filter(Boolean),
    });
    return true;
  }, []);

  const stop = useCallback((): void => {
    setRun(null);
  }, []);

  const advance = useCallback((): void => {
    setRun((current) => {
      if (!current || current.status !== 'playing') {
        return current;
      }
      const nextIndex = current.index + 1;
      if (nextIndex >= current.def.steps.length) {
        return {
          ...current,
          status: 'finished',
          log: appendLog(current.log, '演出播放完成'),
        };
      }
      const nextStep = current.def.steps[nextIndex];
      const effectCount = nextStep?.effects?.length ?? 0;
      const label = nextStep
        ? `第 ${nextIndex + 1} 步：${nextStep.label || cutsceneStepSummary(nextStep)}${
            effectCount > 0 ? `（进入时应用 ${effectCount} 个效果）` : ''
          }`
        : '';
      return {
        ...current,
        index: nextIndex,
        log: label ? appendLog(current.log, label) : current.log,
      };
    });
  }, []);

  const skip = useCallback((): void => {
    setRun((current) =>
      current && current.status === 'playing'
        ? {
            ...current,
            status: 'skipped',
            log: appendLog(current.log, '已跳过演出'),
          }
        : current,
    );
  }, []);

  const runCommand = useCallback(
    async (
      runId: number,
      command: string,
      args?: Record<string, unknown>,
    ): Promise<void> => {
      const delay = simulateCommandDelay(command, args);
      const simulated =
        command.startsWith('camera.') ||
        command.startsWith('world.') ||
        command === 'wait';
      const argText = args ? ` ${JSON.stringify(args)}` : '';
      const entry = simulated
        ? `模拟命令：${command}${argText}（约 ${delay}ms）`
        : `预览跳过命令：${command}${argText}`;
      setRun((current) =>
        current && current.runId === runId
          ? { ...current, log: appendLog(current.log, entry) }
          : current,
      );
      if (delay > 0) {
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, delay);
        });
      }
    },
    [],
  );

  return { run, start, stop, advance, skip, runCommand };
}
