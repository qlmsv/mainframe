import globals from 'globals';
import js from '@eslint/js';

const rules = {
  ...js.configs.recommended.rules,
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
  'no-control-regex': 'off',
};
export default [
  { ignores: ['node_modules/**', 'data/**'] },
  { files: ['src/**/*.js', 'test/**/*.js', 'eslint.config.js'], languageOptions: { globals: globals.node }, rules },
  { files: ['public/**/*.js'], languageOptions: { globals: globals.browser }, rules },
];
