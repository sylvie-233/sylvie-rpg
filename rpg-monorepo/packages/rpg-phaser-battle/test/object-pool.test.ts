import { describe, expect, it, vi } from 'vitest';

import { createObjectPool } from '../src/object-pool';

function makePool(maxSize = 2) {
  const destroy = vi.fn();
  const factory = vi.fn(() => ({ id: Math.random() }));
  const pool = createObjectPool(factory, destroy, maxSize);
  return { pool, destroy, factory };
}

describe('对象池', () => {
  it('复用对象并在池满时销毁', () => {
    const { pool, destroy, factory } = makePool(2);
    const first = pool.acquire();
    pool.release(first);
    expect(pool.acquire()).toBe(first);
    expect(factory).toHaveBeenCalledTimes(1);

    const second = pool.acquire();
    const third = pool.acquire();
    pool.release(second);
    pool.release(third);
    pool.release(first);
    expect(pool.available).toBe(2);
    expect(destroy).toHaveBeenCalledWith(first);
  });

  it('clear 销毁空闲对象并重置', () => {
    const { pool, destroy } = makePool(3);
    const value = pool.acquire();
    pool.release(value);
    pool.clear();
    expect(destroy).toHaveBeenCalledWith(value);
    expect(pool.available).toBe(0);
    expect(pool.size).toBe(0);
  });
});
