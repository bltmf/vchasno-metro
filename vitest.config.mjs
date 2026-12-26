import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { include: ['tests/unit/**/*.test.*', 'tests/worker/**/*.test.mjs'], testTimeout: 15000, hookTimeout: 40000 },
});
