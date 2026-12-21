import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'test-results', 'playwright-report', '.wrangler'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // The core holds the game rules and must stay free of browser and rendering code.
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', 'window', 'document', 'navigator', 'localStorage', 'fetch'],
      'no-restricted-imports': [
        'error',
        { patterns: ['three*', '../ui/*', '../scene/*', '../audio/*', '../speech/*', '../storage/*', '../game/*'] },
      ],
    },
  },
);
