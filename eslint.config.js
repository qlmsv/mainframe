import globals from 'globals';
import js from '@eslint/js';

const rules = {
  ...js.configs.recommended.rules,
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
  // Terminal escapes and NUL separators are matched on purpose.
  'no-control-regex': 'off',
};
// Page globals that shadow our own helpers: Chrome's Observable API adds window.when(), and a missing
// import of when() or clients() ran silently against them ([object Observable] on the pult, 6.12.2026).
const SHADOWED = ['when', 'clients'];
const browser = Object.fromEntries(Object.entries(globals.browser).filter(([k]) => !SHADOWED.includes(k)));
export default [
  { ignores: ['node_modules/**', 'personal/**', 'vendor/**', 'public/shots/**', 'public/glass/vendor/**'] },
  { files: ['src/**/*.js', 'scripts/**/*.{js,mjs}', 'test/**/*.js'], languageOptions: { globals: globals.node }, rules },
  { files: ['scripts/spark-stickers.mjs'], languageOptions: { globals: { window: 'readonly' } } },
  { files: ['public/**/*.js'], ignores: ['public/sw.js'], languageOptions: { globals: browser }, rules },
  { files: ['public/sw.js'], languageOptions: { globals: globals.serviceworker }, rules },
];
