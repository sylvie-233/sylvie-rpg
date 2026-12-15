import type { MiniGameConfigIssue, MiniGameDef, MiniGameResult } from '@sylvie/types';

/** 运行时注入上下文：随机数、时间与当前世界旗帜 */
export interface MiniGameRuntimeContext {
  rng: () => number;
  now?: () => number;
  flags?: Record<string, boolean>;
}

/** 传递给插件状态机的上下文 */
export interface MiniGamePluginContext {
  rng: () => number;
  now: () => number;
  flags: Record<string, boolean>;
}

export interface MiniGameStepContext<Config = unknown> extends MiniGamePluginContext {
  config: Config;
}

/** 状态转移结果；events 用于 UI 播放音效/提示，可为简短事件名 */
export interface MiniGameTransition<State = unknown> {
  state: State;
  events?: string[];
}

export interface MiniGameValidationContext {
  hasItem?: (itemId: string) => boolean;
}

/**
 * 小游戏插件契约。
 * 插件只负责纯逻辑：配置归一化/校验、状态初始化、动作/时间推进、视图与结果生成。
 * UI 渲染、奖励发放与模式切换由宿主层完成，因此同一插件可用于任意 RPG。
 */
export interface MiniGamePlugin<
  Config = unknown,
  State = unknown,
  Action = unknown,
  View = unknown,
> {
  readonly kind: string;
  normalizeConfig?(raw: Record<string, unknown>): Config;
  validateConfig?(raw: unknown, context?: MiniGameValidationContext): MiniGameConfigIssue[];
  createState(config: Config, context: MiniGamePluginContext): State;
  reduce(
    state: State,
    action: Action,
    context: MiniGameStepContext<Config>,
  ): MiniGameTransition<State>;
  tick?(
    state: State,
    deltaMs: number,
    context: MiniGameStepContext<Config>,
  ): MiniGameTransition<State>;
  getView(state: State, config: Config): View;
  /** 达到终态时返回结束结果；否则返回 null */
  getResult(state: State, config: Config): MiniGameResult | null;
  isFinished?(state: State): boolean;
  /** 插件配置引用的物品 ID，供宿主构建展示所需物品表 */
  collectItemIds?(config: Config): string[];
}

export type AnyMiniGamePlugin = MiniGamePlugin<unknown, unknown, unknown, unknown>;

export type { MiniGameConfigIssue, MiniGameDef, MiniGameResult };
