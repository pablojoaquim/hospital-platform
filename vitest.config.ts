import { defineConfig, mergeConfig } from 'vitest/config';
import { baseVitestConfig } from '@hmp/config/vitest';

export default mergeConfig(
  baseVitestConfig,
  defineConfig({
    test: {
      include: [
        'tests/unit/**/*.test.ts',
        'tests/lint/**/*.test.ts',
        'tests/integration/**/*.test.ts',
      ],
    },
  }),
);
