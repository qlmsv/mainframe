import globals from 'globals';
import js from '@eslint/js';

const rules = {
  ...js.configs.recommended.rules,
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
  // Terminal escapes and NUL separators are matched on purpose.
  'no-control-regex': 'off',
};
export default [
  { ignores: ['node_modules/**', 'personal/**', 'vendor/**', 'public/shots/**'] },
  { files: ['src/**/*.js', 'scripts/**/*.{js,mjs}', 'test/**/*.js'], languageOptions: { globals: globals.node }, rules },
  { files: ['scripts/spark-stickers.mjs'], languageOptions: { globals: { window: 'readonly' } } },
  { files: ['public/**/*.js'], languageOptions: { globals: { ...globals.browser, ...globals.serviceworker } }, rules },
];
