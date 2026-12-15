import { defineConfig } from 'vitest/config';

// 部分测试会在真实内容表上执行保存/回滚，按文件串行可避免并行读取到写入中的 JSON
export default defineConfig({
  test: {
    fileParallelism: false,
  },
});
