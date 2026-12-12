import type {
  DialogueChoiceDef,
  DialogueCondition,
  DialogueDef,
  DialogueNodeDef,
  GameEffect,
} from '@sylvie/types';

export interface DialogueContext {
  checkCondition(condition: DialogueCondition): boolean;
  applyEffects(effects: GameEffect[]): void;
  /** 效果执行后是否仍应保持对话（进入战斗/商店/结局时返回 false） */
  canContinue?(): boolean;
}

export interface DialogueRuntime {
  def: DialogueDef;
  nodeId: string;
  node: DialogueNodeDef;
}

/**
 * 通用对话运行时：条件路由、空节点跳过、选项过滤、离场效果。
 * 条件判断与效果执行由宿主注入，因此不依赖具体游戏状态。
 */
export class DialogueRunner {
  private runtime: DialogueRuntime | null = null;

  constructor(private readonly context: DialogueContext) {}

  get current(): DialogueRuntime | null {
    return this.runtime;
  }

  get active(): boolean {
    return this.runtime !== null;
  }

  start(def: DialogueDef): boolean {
    const resolved = this.resolve(def, def.entry);
    if (!resolved) {
      this.runtime = null;
      return false;
    }
    this.runtime = { def, nodeId: resolved.nodeId, node: resolved.node };
    return true;
  }

  end(): void {
    this.runtime = null;
  }

  choices(): DialogueChoiceDef[] {
    const node = this.runtime?.node;
    if (!node?.choices) {
      return [];
    }
    return node.choices.filter(
      (choice) =>
        !choice.condition || this.context.checkCondition(choice.condition),
    );
  }

  /** 推进一页；存在可见选项时不可推进 */
  advance(): void {
    const current = this.runtime;
    if (!current) {
      return;
    }
    if (this.choices().length > 0) {
      return;
    }
    this.context.applyEffects(current.node.effects ?? []);
    if (this.context.canContinue?.() === false) {
      this.end();
      return;
    }
    this.follow(current.def, current.node.next);
  }

  choose(index: number): void {
    const current = this.runtime;
    if (!current) {
      return;
    }
    const choice = this.choices()[index];
    if (!choice) {
      return;
    }
    this.context.applyEffects(current.node.effects ?? []);
    if (this.context.canContinue?.() === false) {
      this.end();
      return;
    }
    this.context.applyEffects(choice.effects ?? []);
    if (this.context.canContinue?.() === false) {
      this.end();
      return;
    }
    this.follow(current.def, choice.next);
  }

  private follow(def: DialogueDef, target: string | undefined): void {
    if (!target) {
      this.end();
      return;
    }
    const resolved = this.resolve(def, target);
    if (!resolved) {
      this.end();
      return;
    }
    this.runtime = { def, nodeId: resolved.nodeId, node: resolved.node };
  }

  private resolve(
    def: DialogueDef,
    startNodeId: string,
  ): { nodeId: string; node: DialogueNodeDef } | null {
    let currentId: string | undefined = startNodeId;
    let guard = 0;
    while (currentId && guard < 64) {
      guard += 1;
      const node: DialogueNodeDef | undefined = def.nodes[currentId];
      if (!node) {
        return null;
      }
      if (node.condition && !this.context.checkCondition(node.condition)) {
        currentId = node.fallback ?? node.next;
        continue;
      }
      if (node.text.trim() === '') {
        // 空文本节点可作为纯效果节点；跳过前先执行其效果
        const effects = node.effects ?? [];
        if (effects.length > 0) {
          this.context.applyEffects(effects);
          if (this.context.canContinue?.() === false) {
            return null;
          }
        }
        currentId = node.next;
        continue;
      }
      return { nodeId: currentId, node };
    }
    return null;
  }
}
