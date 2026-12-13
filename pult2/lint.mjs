import { ESLint } from 'eslint';
import globals from 'globals';
import js from '@eslint/js';
const rules = {
  ...js.configs.recommended.rules,
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
};
const lint = new ESLint({
  overrideConfig: [
    { files: ['pult2/*.js'], languageOptions: { globals: globals.browser }, rules },
    { files: ['pult2/*.mjs'], languageOptions: { globals: { ...globals.node, ...globals.browser } }, rules },
  ],
});
const results = await lint.lintFiles('pult2/*.{js,mjs}');
console.log((await lint.loadFormatter('stylish')).format(results));
if (results.some((r) => r.errorCount)) process.exitCode = 1;
else console.log(results.length, 'files OK');
