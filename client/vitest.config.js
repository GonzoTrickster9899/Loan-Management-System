import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.js';

// Tests reuse the app's Vite config, so they compile the code the same way the build does.
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{js,jsx}'],
      setupFiles: ['./src/test/setup.js'],
    },
  })
);
