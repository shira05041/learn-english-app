import { defaultClientConditions } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // The speech worker names the engine file it needs. Without this a second, larger one is published for nothing.
    conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions],
  },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
});
