import js from '@eslint/js';
import ts from 'typescript-eslint';

export default ts.config(
  { ignores: ['dist', 'docs', 'node_modules', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  { files: ['src/**/*.ts'], languageOptions: { parserOptions: { projectService: true } }, rules: { '@typescript-eslint/no-floating-promises': 'error' } },
  { files: ['scripts/*.mjs'], languageOptions: { globals: { console: 'readonly', process: 'readonly' } } },
  // The engine must run in a worker and in tests: no page, no 3D, no interface.
  { files: ['src/engine/**/*.ts'], rules: { 'no-restricted-imports': ['error', { patterns: ['three', '**/app/**', '**/ui/**', '**/learn/**', '**/scene3d/**'] }], 'no-restricted-globals': ['error', 'document', 'window'] } },
);
