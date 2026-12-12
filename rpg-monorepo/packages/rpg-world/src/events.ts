export type EventListener<T> = (event: T) => void;

/**
 * 轻量同步事件总线。
 * 游戏内核、场景层与 UI 都可以用同一套事件契约，而无需互相 import 实现。
 */
export class EventBus<T> {
  private readonly listeners = new Set<EventListener<T>>();

  on(listener: EventListener<T>): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  once(listener: EventListener<T>): () => void {
    const unsubscribe = this.on((event) => {
      unsubscribe();
      listener(event);
    });
    return unsubscribe;
  }

  emit(event: T): void {
    for (const listener of [...this.listeners]) {
      listener(event);
    }
  }

  clear(): void {
    this.listeners.clear();
  }

  get size(): number {
    return this.listeners.size;
  }
}
