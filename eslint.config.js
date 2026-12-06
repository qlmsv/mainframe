import globals from 'globals';
export default [
  { ignores: ['node_modules/**', 'personal/**', 'vendor/**', 'public/shots/**'] },
  { files: ['src/**/*.js', 'scripts/**/*.{js,mjs}', 'test/**/*.js'], languageOptions:{globals:globals.node}, rules:{'no-undef':'error'} },
  { files: ['scripts/spark-stickers.mjs'], languageOptions:{globals:{window:'readonly'}} },
  { files: ['public/**/*.js'], languageOptions:{globals:{...globals.browser,...globals.serviceworker}}, rules:{'no-undef':'error'} },
];
