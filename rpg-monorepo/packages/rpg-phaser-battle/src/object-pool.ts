export interface ObjectPool<T> {
  acquire(): T;
  release(value: T): void;
  clear(): void;
  readonly available: number;
  readonly size: number;
}

/**
 * 轻量对象池：减少战斗飘字等高频短生命周期对象的创建/销毁。
 * factory 创建对象，destroy 在池满或清理时释放。
 */
export function createObjectPool<T>(
  factory: () => T,
  destroy: (value: T) => void = () => undefined,
  maxSize = 32,
): ObjectPool<T> {
  const safeMax = Math.max(1, Math.floor(maxSize));
  const free: T[] = [];
  let size = 0;

  return {
    acquire() {
      const reused = free.pop();
      if (reused !== undefined) {
        return reused;
      }
      size += 1;
      return factory();
    },
    release(value) {
      if (free.length < safeMax) {
        free.push(value);
        return;
      }
      destroy(value);
      size = Math.max(0, size - 1);
    },
    clear() {
      for (const value of free) {
        destroy(value);
      }
      free.length = 0;
      size = 0;
    },
    get available() {
      return free.length;
    },
    get size() {
      return size;
    },
  };
}
