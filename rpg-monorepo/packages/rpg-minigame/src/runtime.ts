import type { MiniGameDef, MiniGameResult } from '@sylvie/types';

import type {
  AnyMiniGamePlugin,
  MiniGamePlugin,
  MiniGamePluginContext,
  MiniGameRuntimeContext,
  MiniGameStepContext,
  MiniGameValidationContext,
} from './types';

/**
 * 单个小游戏实例的运行时。
 * 由插件驱动纯状态机；宿主通过 dispatch / tick 推进，并在结果产生后结算奖励。
 */
export class MiniGameRuntime<
  Config = unknown,
  State = unknown,
  Action = unknown,
  View = unknown,
> {
  readonly definition: MiniGameDef;
  readonly config: Config;
  private readonly context: MiniGamePluginContext;
  private state: State;
  private result: MiniGameResult | null = null;

  constructor(
    readonly plugin: MiniGamePlugin<Config, State, Action, View>,
    definition: MiniGameDef,
    context: Partial<MiniGameRuntimeContext> = {},
  ) {
    this.definition = definition;
    this.context = {
      rng: context.rng ?? Math.random,
      now: context.now ?? Date.now,
      flags: { ...(context.flags ?? {}) },
    };
    this.config = plugin.normalizeConfig
      ? plugin.normalizeConfig(definition.config ?? {})
      : (definition.config as Config);
    this.state = plugin.createState(this.config, this.context);
    this.syncResult();
  }

  getState(): State {
    return this.state;
  }

  getView(): View {
    return this.plugin.getView(this.state, this.config);
  }

  getResult(): MiniGameResult | null {
    this.syncResult();
    return this.result;
  }

  isFinished(): boolean {
    return this.result !== null || this.plugin.isFinished?.(this.state) === true;
  }

  dispatch(action: Action): string[] {
    if (this.isFinished()) {
      return [];
    }
    const transition = this.plugin.reduce(
      this.state,
      action,
      this.stepContext(),
    );
    this.state = transition.state;
    this.syncResult();
    return transition.events ?? [];
  }

  tick(deltaMs: number): string[] {
    if (
      this.isFinished() ||
      !this.plugin.tick ||
      !Number.isFinite(deltaMs) ||
      deltaMs <= 0
    ) {
      return [];
    }
    const transition = this.plugin.tick(
      this.state,
      deltaMs,
      this.stepContext(),
    );
    this.state = transition.state;
    this.syncResult();
    return transition.events ?? [];
  }

  /** 返回最终结果；插件未给出结果时回退为空完成结果 */
  finish(): MiniGameResult {
    this.syncResult();
    if (!this.result) {
      this.result = { outcome: 'completed', rewards: [] };
    }
    return this.result;
  }

  private stepContext(): MiniGameStepContext<Config> {
    return { ...this.context, config: this.config };
  }

  private syncResult(): void {
    if (this.result) {
      return;
    }
    const result = this.plugin.getResult(this.state, this.config);
    if (result) {
      this.result = result;
    }
  }
}

/** 插件注册表：按 kind 查找、校验配置并创建运行时 */
export class MiniGameRegistry {
  private readonly plugins = new Map<string, AnyMiniGamePlugin>();

  register<Config, State, Action, View>(
    plugin: MiniGamePlugin<Config, State, Action, View>,
  ): this {
    this.plugins.set(plugin.kind, plugin as unknown as AnyMiniGamePlugin);
    return this;
  }

  get(kind: string): AnyMiniGamePlugin | undefined {
    return this.plugins.get(kind);
  }

  has(kind: string): boolean {
    return this.plugins.has(kind);
  }

  kinds(): string[] {
    return [...this.plugins.keys()].sort();
  }

  validateConfig(
    definition: MiniGameDef,
    context?: MiniGameValidationContext,
  ): ReturnType<NonNullable<MiniGamePlugin['validateConfig']>> {
    const plugin = this.plugins.get(definition.kind);
    if (!plugin) {
      return [
        {
          severity: 'error',
          path: `miniGames.${definition.id}.kind`,
          message: `未注册的小游戏类型：${definition.kind}`,
        },
      ];
    }
    return plugin.validateConfig ? plugin.validateConfig(definition.config, context) : [];
  }

  createRuntime(
    definition: MiniGameDef,
    context: Partial<MiniGameRuntimeContext> = {},
  ): MiniGameRuntime<unknown, unknown, unknown, unknown> | null {
    const plugin = this.plugins.get(definition.kind);
    if (!plugin) {
      return null;
    }
    return new MiniGameRuntime(plugin, definition, context);
  }
}

export function createMiniGameRegistry(): MiniGameRegistry;
export function createMiniGameRegistry<Config, State, Action, View>(
  plugin: MiniGamePlugin<Config, State, Action, View>,
): MiniGameRegistry;
export function createMiniGameRegistry<Config, State, Action, View>(
  plugins: ReadonlyArray<MiniGamePlugin<Config, State, Action, View>>,
): MiniGameRegistry;
export function createMiniGameRegistry(
  pluginsOrPlugin:
    | MiniGamePlugin<unknown, unknown, unknown, unknown>
    | ReadonlyArray<MiniGamePlugin<unknown, unknown, unknown, unknown>> = [],
): MiniGameRegistry {
  const registry = new MiniGameRegistry();
  const plugins = Array.isArray(pluginsOrPlugin) ? pluginsOrPlugin : [pluginsOrPlugin];
  for (const plugin of plugins) {
    registry.register(plugin);
  }
  return registry;
}
