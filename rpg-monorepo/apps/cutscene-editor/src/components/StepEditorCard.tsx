'use client';

import type { CutsceneStepDef } from '@sylvie/types';

import {
  COMMAND_PRESETS,
  EFFECT_TYPE_HINTS,
  STEP_TYPES,
  stepDisplayName,
  stepSummary,
  stringifyJsonValue,
} from '@/lib/cutscene-model';
import type {
  CutsceneJsonDraft,
  CutsceneMediaItem,
  CutsceneReferences,
  StepType,
} from '@/lib/cutscene-model';

interface StepEditorCardProps {
  step: CutsceneStepDef;
  index: number;
  total: number;
  references: CutsceneReferences;
  media: CutsceneMediaItem[];
  argsDraft: CutsceneJsonDraft | undefined;
  effectsDraft: CutsceneJsonDraft | undefined;
  onUpdate(step: CutsceneStepDef): void;
  onTypeChange(type: StepType): void;
  onMove(delta: -1 | 1): void;
  onDuplicate(): void;
  onDelete(): void;
  onArgsChange(text: string): void;
  onEffectsChange(text: string): void;
  onClearArgsDraft(): void;
}

function parseOptionalNumber(raw: string): number | undefined {
  if (raw.trim() === '') {
    return undefined;
  }
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

interface MediaSourceFieldProps {
  label: string;
  kind: 'video' | 'image';
  value: string;
  placeholder: string;
  listId: string;
  media: CutsceneMediaItem[];
  onChange(value: string): void;
}

function MediaSourceField({
  label,
  kind,
  value,
  placeholder,
  listId,
  media,
  onChange,
}: MediaSourceFieldProps) {
  const matching = media.filter(
    (item) => item.kind === kind && (item.key === value.trim() || item.fileName === value.trim()),
  );
  const selectValue = matching[0]?.key ?? '';
  return (
    <label className="editor-field is-wide">
      {label}
      <div className="media-source-row">
        <input
          className="editor-input"
          list={listId}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <select
          className="editor-input media-select"
          value={selectValue}
          onChange={(event) => {
            if (event.target.value) {
              onChange(event.target.value);
            }
          }}
          aria-label={`${label}：从媒体列表选择`}
        >
          <option value="">从媒体列表选择…</option>
          {media
            .filter((item) => item.kind === kind)
            .map((item) => (
              <option key={item.fileName} value={item.key}>
                {item.key}（{item.fileName}）
              </option>
            ))}
        </select>
      </div>
      <small className="editor-hint">
        {kind === 'video' ? '视频' : '图片'}目录已识别{' '}
        {media.filter((item) => item.kind === kind).length} 个文件；可填资源键、文件名或直接 URL / data URL。
      </small>
    </label>
  );
}

export function StepEditorCard({
  step,
  index,
  total,
  references,
  media,
  argsDraft,
  effectsDraft,
  onUpdate,
  onTypeChange,
  onMove,
  onDuplicate,
  onDelete,
  onArgsChange,
  onEffectsChange,
  onClearArgsDraft,
}: StepEditorCardProps) {
  const effectsText = effectsDraft?.text ?? stringifyJsonValue(step.effects);
  const effectsError = effectsDraft?.error;

  const renderTypeFields = () => {
    switch (step.type) {
      case 'video': {
        return (
          <>
            <MediaSourceField
              label="视频资源 src"
              kind="video"
              value={step.src}
              placeholder="forest-restored 或 https://…"
              listId="cutscene-video-options"
              media={media}
              onChange={(value) => onUpdate({ ...step, src: value })}
            />
            <MediaSourceField
              label="视频封面 poster（可选）"
              kind="image"
              value={step.poster ?? ''}
              placeholder="可选，播放前显示的封面图"
              listId="cutscene-image-options"
              media={media}
              onChange={(value) =>
                onUpdate({ ...step, poster: value || undefined })
              }
            />
            <label>
              音量 volume（0–1）
              <input
                className="editor-input"
                type="number"
                min={0}
                max={1}
                step={0.05}
                placeholder="默认 1"
                value={step.volume ?? ''}
                onChange={(event) =>
                  onUpdate({ ...step, volume: parseOptionalNumber(event.target.value) })
                }
              />
            </label>
            <label>
              兜底停留 fallbackDuration（ms）
              <input
                className="editor-input"
                type="number"
                min={0}
                step={100}
                placeholder="加载失败时停留，默认 800"
                value={step.fallbackDuration ?? ''}
                onChange={(event) =>
                  onUpdate({
                    ...step,
                    fallbackDuration: parseOptionalNumber(event.target.value),
                  })
                }
              />
            </label>
            <label className="editor-check">
              <input
                type="checkbox"
                checked={step.muted === true}
                onChange={(event) =>
                  onUpdate({ ...step, muted: event.target.checked })
                }
              />
              静音播放（muted；自动播放被拦截时播放器也会静音重试）
            </label>
            <label className="editor-check">
              <input
                type="checkbox"
                checked={step.loop === true}
                onChange={(event) =>
                  onUpdate({ ...step, loop: event.target.checked })
                }
              />
              循环播放（loop）
            </label>
          </>
        );
      }
      case 'image': {
        return (
          <>
            <MediaSourceField
              label="图片资源 src"
              kind="image"
              value={step.src}
              placeholder="star-sanctum 或 https://…"
              listId="cutscene-image-options"
              media={media}
              onChange={(value) => onUpdate({ ...step, src: value })}
            />
            <label className="editor-field is-wide">
              字幕 caption（可选）
              <textarea
                className="editor-input"
                value={step.caption ?? ''}
                onChange={(event) =>
                  onUpdate({ ...step, caption: event.target.value || undefined })
                }
              />
            </label>
            <label>
              自动推进时长 duration（ms）
              <input
                className="editor-input"
                type="number"
                min={0}
                step={100}
                placeholder="留空或 0 等待确认"
                value={step.duration ?? ''}
                onChange={(event) =>
                  onUpdate({ ...step, duration: parseOptionalNumber(event.target.value) })
                }
              />
              <small className="editor-hint">时长 &gt; 0 自动推进，否则等待点击 / Enter / Space</small>
            </label>
            <label>
              适配方式 fit
              <select
                className="editor-input"
                value={step.fit ?? 'cover'}
                onChange={(event) =>
                  onUpdate({
                    ...step,
                    fit: event.target.value === 'contain' ? 'contain' : 'cover',
                  })
                }
              >
                <option value="cover">cover · 裁剪铺满</option>
                <option value="contain">contain · 完整显示</option>
              </select>
            </label>
            <label className="editor-check">
              <input
                type="checkbox"
                checked={step.waitForInput === true}
                onChange={(event) =>
                  onUpdate({ ...step, waitForInput: event.target.checked || undefined })
                }
              />
              等待玩家确认（waitForInput；运行时以 duration &gt; 0 优先自动推进）
            </label>
          </>
        );
      }
      case 'text': {
        return (
          <>
            <label className="editor-field is-wide">
              文本 text
              <textarea
                className="editor-input"
                placeholder="旁白或对话字幕内容"
                value={step.text}
                onChange={(event) => onUpdate({ ...step, text: event.target.value })}
              />
            </label>
            <label>
              说话人 speaker（可选）
              <input
                className="editor-input"
                list="cutscene-speaker-options"
                placeholder="如 旁白 / 角色名"
                value={step.speaker ?? ''}
                onChange={(event) =>
                  onUpdate({ ...step, speaker: event.target.value || undefined })
                }
              />
              <small className="editor-hint">
                可选 {references.speakers.length} 个说话人 / {references.characters.length} 个角色
              </small>
            </label>
            <label>
              自动推进时长 duration（ms）
              <input
                className="editor-input"
                type="number"
                min={0}
                step={100}
                placeholder="留空或 0 等待确认"
                value={step.duration ?? ''}
                onChange={(event) =>
                  onUpdate({ ...step, duration: parseOptionalNumber(event.target.value) })
                }
              />
              <small className="editor-hint">时长 &gt; 0 自动推进，否则等待玩家确认</small>
            </label>
            <label className="editor-check">
              <input
                type="checkbox"
                checked={step.waitForInput === true}
                onChange={(event) =>
                  onUpdate({ ...step, waitForInput: event.target.checked || undefined })
                }
              />
              等待玩家确认（waitForInput；运行时以 duration &gt; 0 优先自动推进）
            </label>
          </>
        );
      }
      case 'wait': {
        return (
          <label>
            等待时长 duration（ms，必填）
            <input
              className="editor-input"
              type="number"
              min={0}
              step={100}
              value={step.duration}
              onChange={(event) =>
                onUpdate({
                  ...step,
                  duration: parseOptionalNumber(event.target.value) ?? 0,
                })
              }
            />
            <small className="editor-hint">保持当前画面（透明）等待指定毫秒后自动推进</small>
          </label>
        );
      }
      case 'fade': {
        return (
          <>
            <label>
              方向 direction
              <select
                className="editor-input"
                value={step.direction ?? 'out'}
                onChange={(event) =>
                  onUpdate({
                    ...step,
                    direction: event.target.value === 'in' ? 'in' : 'out',
                  })
                }
              >
                <option value="out">out · 淡出（0 → 1）</option>
                <option value="in">in · 淡入（1 → 0）</option>
              </select>
            </label>
            <label>
              颜色 color（可选）
              <input
                className="editor-input"
                placeholder="#000000"
                value={step.color ?? ''}
                onChange={(event) =>
                  onUpdate({ ...step, color: event.target.value || undefined })
                }
              />
            </label>
            <label>
              时长 duration（ms）
              <input
                className="editor-input"
                type="number"
                min={0}
                step={50}
                placeholder="默认 500"
                value={step.duration ?? ''}
                onChange={(event) =>
                  onUpdate({ ...step, duration: parseOptionalNumber(event.target.value) })
                }
              />
            </label>
          </>
        );
      }
      case 'flash': {
        return (
          <>
            <label>
              颜色 color（可选）
              <input
                className="editor-input"
                placeholder="#ffffff"
                value={step.color ?? ''}
                onChange={(event) =>
                  onUpdate({ ...step, color: event.target.value || undefined })
                }
              />
            </label>
            <label>
              时长 duration（ms）
              <input
                className="editor-input"
                type="number"
                min={0}
                step={50}
                placeholder="默认 250"
                value={step.duration ?? ''}
                onChange={(event) =>
                  onUpdate({ ...step, duration: parseOptionalNumber(event.target.value) })
                }
              />
            </label>
            <label>
              强度 intensity（0–1）
              <input
                className="editor-input"
                type="number"
                min={0}
                max={1}
                step={0.05}
                placeholder="默认 1"
                value={step.intensity ?? ''}
                onChange={(event) =>
                  onUpdate({ ...step, intensity: parseOptionalNumber(event.target.value) })
                }
              />
            </label>
          </>
        );
      }
      case 'command': {
        const preset = COMMAND_PRESETS.some((item) => item.value === step.command);
        const argsText = argsDraft?.text ?? stringifyJsonValue(step.args);
        const argsError = argsDraft?.error;
        return (
          <>
            <label>
              预置命令
              <select
                className="editor-input"
                value={preset ? step.command : '__custom__'}
                onChange={(event) => {
                  const value = event.target.value;
                  onClearArgsDraft();
                  if (value === '__custom__') {
                    onUpdate({ ...step, command: '' });
                    return;
                  }
                  const found = COMMAND_PRESETS.find((item) => item.value === value);
                  const hasArgs =
                    step.args !== undefined && Object.keys(step.args).length > 0;
                  const nextArgs =
                    found?.defaultArgs && !hasArgs
                      ? structuredClone(found.defaultArgs)
                      : step.args;
                  onUpdate({ ...step, command: value, args: nextArgs });
                }}
              >
                <option value="__custom__">自定义命令…</option>
                {COMMAND_PRESETS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              命令 command
              <input
                className="editor-input"
                placeholder="如 camera.pan / world.refresh / 自定义"
                value={step.command}
                onChange={(event) =>
                  onUpdate({ ...step, command: event.target.value })
                }
              />
              <small className="editor-hint">
                camera.* 由 Phaser 导演执行；world.refresh 重载当前地图使隐藏对象变化生效
              </small>
            </label>
            <label className="editor-field is-wide">
              参数 args（JSON 对象，可选）
              <textarea
                className={`editor-input code-input${argsError ? ' is-invalid' : ''}`}
                rows={4}
                spellCheck={false}
                placeholder='{ "duration": 500, "intensity": 0.01 }'
                value={argsText}
                onChange={(event) => onArgsChange(event.target.value)}
              />
              {argsError ? (
                <small className="editor-error-text">{argsError}</small>
              ) : (
                <small className="editor-hint">
                  实时解析 JSON 对象；留空表示无参数。切换到预置命令时，空参数会填入示例值。
                </small>
              )}
            </label>
            <label className="editor-check">
              <input
                type="checkbox"
                checked={step.wait !== false}
                onChange={(event) =>
                  onUpdate({ ...step, wait: event.target.checked ? undefined : false })
                }
              />
              等待命令完成（wait，默认 true；取消勾选则发出后立即继续）
            </label>
          </>
        );
      }
      default:
        return null;
    }
  };

  return (
    <div className="step-card">
      <div className="step-card-head">
        <div className="step-card-title">
          <span className="step-index">#{index + 1}</span>
          <select
            className="editor-input step-type-select"
            aria-label="步骤类型"
            value={step.type}
            onChange={(event) => onTypeChange(event.target.value as StepType)}
          >
            {STEP_TYPES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <span
            className="step-summary"
            title={`${stepDisplayName(step)} · ${stepSummary(step)}`}
          >
            {stepSummary(step)}
          </span>
          {step.label ? <span className="step-badge">{step.label}</span> : null}
          {step.skippable === false ? (
            <span className="step-badge is-warn">不可跳过</span>
          ) : null}
          {step.effects && step.effects.length > 0 ? (
            <span className="step-badge is-effect">效果 ×{step.effects.length}</span>
          ) : null}
        </div>
        <div className="step-card-tools">
          <button
            type="button"
            className="editor-button"
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            上移
          </button>
          <button
            type="button"
            className="editor-button"
            disabled={index === total - 1}
            onClick={() => onMove(1)}
          >
            下移
          </button>
          <button type="button" className="editor-button" onClick={onDuplicate}>
            复制
          </button>
          <button
            type="button"
            className="editor-button is-danger"
            onClick={onDelete}
          >
            删除
          </button>
        </div>
      </div>

      <div className="step-fields">{renderTypeFields()}</div>

      <div className="step-fields step-base-fields">
        <label>
          步骤标签 label（可选）
          <input
            className="editor-input"
            placeholder="用于调试与时间线展示"
            value={step.label ?? ''}
            onChange={(event) =>
              onUpdate({ ...step, label: event.target.value || undefined })
            }
          />
        </label>
        <label className="editor-check">
          <input
            type="checkbox"
            checked={step.skippable !== false}
            onChange={(event) =>
              onUpdate({
                ...step,
                skippable: event.target.checked ? undefined : false,
              })
            }
          />
          当前步骤允许跳过（skippable；取消后玩家需看完本步）
        </label>
      </div>

      <div className="step-fields step-effects-fields">
        <label className="editor-field is-wide">
          进入步骤效果 effects（GameEffect[] JSON，可选）
          <textarea
            className={`editor-input code-input${effectsError ? ' is-invalid' : ''}`}
            rows={3}
            spellCheck={false}
            placeholder='[{ "type": "setFlag", "flag": "door_open", "value": true }]'
            value={effectsText}
            onChange={(event) => onEffectsChange(event.target.value)}
          />
          {effectsError ? (
            <small className="editor-error-text">{effectsError}</small>
          ) : (
            <small className="editor-hint">
              进入该步骤时按顺序应用；支持 {EFFECT_TYPE_HINTS.slice(0, 8).join(' / ')} 等。
              配合 command 步骤的 world.refresh 可让地图中的隐藏对象立即生效。
            </small>
          )}
        </label>
      </div>
    </div>
  );
}
