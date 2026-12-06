import assert from 'node:assert/strict';
import { test } from 'node:test';
import { htmlToText, markdownToHtml, safeUrl, summarize, telegramToHtml } from '../src/format.js';

test('markdown: headings, emphasis, lists, quotes, code', () => {
  const html = markdownToHtml('# Заголовок\n**жирный** и _курсив_\n\n- раз\n- два\n\n1. один\n\n> цитата\n\n```\n<b>код</b>\n```');
  assert.match(html, /<h2>Заголовок<\/h2>/);
  assert.match(html, /<b>жирный<\/b> и <i>курсив<\/i>/);
  assert.match(html, /<ul><li>раз<\/li><li>два<\/li><\/ul>/);
  assert.match(html, /<ol><li>один<\/li><\/ol>/);
  assert.match(html, /<blockquote>цитата<\/blockquote>/);
  assert.match(html, /<pre><code>&lt;b&gt;код&lt;\/b&gt;<\/code><\/pre>/);
});

test('markdown escapes raw HTML and refuses unsafe links', () => {
  const html = markdownToHtml('<script>alert(1)</script> [x](javascript:alert(1)) [ok](https://a.com/?q="1")');
  assert.doesNotMatch(html, /<script/);
  assert.doesNotMatch(html, /href="javascript/);
  assert.match(html, /href="https:\/\/a\.com\/\?q=&quot;1&quot;"/);
});

test('markdown keeps underscores inside links', () => {
  const html = markdownToHtml('see https://x.com/_a_b_ now');
  assert.match(html, /href="https:\/\/x\.com\/_a_b_"/);
  assert.doesNotMatch(html, /<i>/);
});

test('telegram entities become nested, escaped HTML', () => {
  // "Привет 👋 мир <3": the emoji is two UTF-16 units, offsets follow Telegram's counting.
  const text = 'Привет 👋 мир <3';
  const html = telegramToHtml(text, [
    { type: 'bold', offset: 0, length: 9 },
    { type: 'italic', offset: 7, length: 2 },
    { type: 'text_link', offset: 10, length: 3, url: 'https://t.me/x' },
  ]);
  assert.equal(html, '<b>Привет <i>👋</i></b> <a href="https://t.me/x" target="_blank" rel="noopener">мир</a> &lt;3');
});

test('telegram: unsafe text_link stays plain text, newlines become <br>', () => {
  assert.equal(telegramToHtml('a\nb', [{ type: 'text_link', offset: 0, length: 1, url: 'javascript:x' }]), 'a<br>b');
});

test('safeUrl, htmlToText, summarize', () => {
  assert.equal(safeUrl('t.me/abc'), 'https://t.me/abc');
  assert.equal(safeUrl('data:text/html,x'), null);
  assert.equal(htmlToText('<p>a &amp; b</p><p>c</p>'), 'a & b\nc');
  assert.equal(summarize('коротко'), 'коротко');
  const long = summarize('слово '.repeat(60), 50);
  assert.ok(long.length <= 51 && long.endsWith('…'));
});
