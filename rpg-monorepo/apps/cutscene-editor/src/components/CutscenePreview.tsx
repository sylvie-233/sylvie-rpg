'use client';

import { useEffect, useMemo, useRef } from 'react';

import { createCutsceneView } from '@sylvie/rpg-cutscene';
import { CutscenePlayer } from '@sylvie/rpg-react-cutscene';
import type { CutsceneDef, CutsceneStepDef } from '@sylvie/types';

import {
  DEFAULT_MEDIA_DIR_HINT,
  findMediaForSrc,
  isDirectMediaSrc,
  isKnownMedia,
  resolveMediaUrl,
} from '@/lib/cutscene-model';
import type { CutsceneMediaItem } from '@/lib/cutscene-model';

import type { CutscenePreviewRun } from './use-cutscene-preview';

interface CutscenePreviewProps {
  run: CutscenePreviewRun | null;
  entry: CutsceneDef | undefined;
  media: CutsceneMediaItem[];
  /** 当前项目的媒体目录相对路径提示 */
  mediaDirHint?: string;
  onStart(): void;
  onStop(): void;
  onAdvance(): void;
  onSkip(): void;
  onCommand(
    runId: number,
    command: string,
    args?: Record<string, unknown>,
  ): Promise<void> | void;
}

function mediaIssueForValue(
  value: string | undefined,
  kind: 'video' | 'image',
  label: string,
  media: readonly CutsceneMediaItem[],
  mediaDirHint: string,
): string | null {
  const src = value?.trim() ?? '';
  if (!src) {
    return `${label}资源为空，未找到媒体`;
  }
  if (isDirectMediaSrc(src)) {
    return null;
  }
  if (isKnownMedia(src, media, kind)) {
    return null;
  }
  const other = findMediaForSrc(src, media);
  if (other) {
    return `${label}类型不匹配：${src} 是${other.kind === 'video' ? '视频' : '图片'}，当前步骤需要${kind === 'video' ? '视频' : '图片'}`;
  }
  return `未找到${label}媒体：${src}（请将文件放入 ${mediaDirHint}）`;
}

function collectStepMediaIssues(
  step: CutsceneStepDef | undefined,
  media: readonly CutsceneMediaItem[],
  mediaDirHint: string,
): string[] {
  if (!step) {
    return [];
  }
  const issues: string[] = [];
  if (step.type === 'video') {
    const srcIssue = mediaIssueForValue(
      step.src,
      'video',
      '视频',
      media,
      mediaDirHint,
    );
    if (srcIssue) {
      issues.push(srcIssue);
    }
    if (step.poster?.trim()) {
      const posterIssue = mediaIssueForValue(
        step.poster,
        'image',
        '视频封面',
        media,
        mediaDirHint,
      );
      if (posterIssue) {
        issues.push(posterIssue);
      }
    }
  } else if (step.type === 'image') {
    const srcIssue = mediaIssueForValue(
      step.src,
      'image',
      '图片',
      media,
      mediaDirHint,
    );
    if (srcIssue) {
      issues.push(srcIssue);
    }
  }
  return issues;
}

const STATUS_LABELS: Record<string, string> = {
  playing: '播放中',
  finished: '预览完成',
  skipped: '已跳过',
};

export function CutscenePreview({
  run,
  entry,
  media,
  mediaDirHint,
  onStart,
  onStop,
  onAdvance,
  onSkip,
  onCommand,
}: CutscenePreviewProps) {
  const logRef = useRef<HTMLDivElement | null>(null);
  const view = useMemo(
    () => (run ? createCutsceneView(run.def, run.index) : null),
    [run],
  );
  const playing = run?.status === 'playing' && view !== null;
  const resolvedMediaDirHint = mediaDirHint?.trim() || DEFAULT_MEDIA_DIR_HINT;
  const mediaIssues = useMemo(
    () => collectStepMediaIssues(view?.step, media, resolvedMediaDirHint),
    [media, resolvedMediaDirHint, view?.step],
  );

  useEffect(() => {
    const element = logRef.current;
    if (element) {
      element.scrollTop = element.scrollHeight;
    }
  }, [run?.log.length]);

  const status = run?.status ?? 'idle';
  const statusLabel = run
    ? `${STATUS_LABELS[run.status] ?? run.status}${
        run.status === 'playing' ? ` ${run.index + 1} / ${run.def.steps.length}` : ''
      }`
    : '未开始';
  const step = view?.step;

  return (
    <aside className="preview-panel">
      <div className="editor-card preview-card">
        <div className="editor-card-head">
          <h2>演出预览</h2>
          <span className={`preview-status is-${status}`}>{statusLabel}</span>
        </div>
        <p className="editor-hint">
          在浏览器里用 <code>@sylvie/rpg-react-cutscene</code> 播放当前编辑快照（不写盘）。
          {entry?.title ? ` 当前：${entry.title}` : ''}
        </p>
        <div className="preview-controls">
          {playing ? (
            <>
              <button type="button" className="editor-button" onClick={onStop}>
                停止预览
              </button>
              <button
                type="button"
                className="editor-button"
                disabled={view ? !view.skippable : true}
                onClick={onSkip}
              >
                跳过预览
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="editor-button is-primary"
                disabled={!entry || entry.steps.length === 0}
                onClick={onStart}
              >
                {run ? '重新开始' : '预览演出'}
              </button>
              {run ? (
                <button type="button" className="editor-button" onClick={onStop}>
                  清除
                </button>
              ) : null}
            </>
          )}
        </div>

        {mediaIssues.length > 0 ? (
          <div className="preview-media-warning" role="alert">
            <strong>媒体资源提示</strong>
            <ul>
              {mediaIssues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="cutscene-preview-stage" data-status={status}>
          {playing && run && view ? (
            <CutscenePlayer
              key={`${run.runId}:${run.index}`}
              view={view}
              onAdvance={onAdvance}
              onSkip={onSkip}
              onCommand={(command, args) => onCommand(run.runId, command, args)}
              resolveAsset={(kind, src) => resolveMediaUrl(src, media, kind)}
              skipLabel="跳过预览"
              continueHint="点击或按 Enter / Space 推进"
            />
          ) : (
            <div className="cutscene-preview-placeholder">
              {run?.status === 'finished' ? (
                <>
                  <strong>预览已完成</strong>
                  <span>可以继续编辑，或点击「重新开始」再次播放。</span>
                </>
              ) : run?.status === 'skipped' ? (
                <>
                  <strong>已跳过预览</strong>
                  <span>点击「重新开始」可从第一步再次播放。</span>
                </>
              ) : (
                <>
                  <strong>16:9 预览舞台</strong>
                  <span>
                    {entry && entry.steps.length > 0
                      ? `共 ${entry.steps.length} 步，点击「预览演出」开始。`
                      : '当前演出还没有步骤，先添加一个步骤。'}
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {step ? (
          <p className="preview-step-meta">
            当前步骤：#{view!.stepIndex + 1} / {view!.totalSteps} · {step.type}
            {step.effects && step.effects.length > 0
              ? ` · 进入时应用 ${step.effects.length} 个效果`
              : ''}
          </p>
        ) : null}

        <div className="preview-log" ref={logRef} aria-label="预览日志">
          {run && run.log.length > 0 ? (
            run.log.map((line, index) => (
              <div key={`${index}-${line}`} className="preview-log-line">
                {line}
              </div>
            ))
          ) : (
            <div className="preview-log-line is-muted">预览命令、镜头模拟与步骤推进日志会显示在这里。</div>
          )}
        </div>

        <p className="editor-hint">
          媒体目录已识别 {media.length} 个文件；<code>resolveAsset</code> 按资源键或文件名映射到{' '}
          <code>/api/media</code>。跳过 / Enter / Space 可在舞台内交互。
        </p>
      </div>
    </aside>
  );
}
