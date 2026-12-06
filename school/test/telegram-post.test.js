import assert from 'node:assert/strict';
import { test } from 'node:test';
import { afterCommand, readPost, sliceEntities, splitTitle } from '../src/telegram-post.js';

test('readPost takes caption, entities and the largest photo', () => {
  const p = readPost({ caption: 'hi', caption_entities: [{ type: 'bold', offset: 0, length: 2 }], photo: [{ file_id: 's' }, { file_id: 'L' }] });
  assert.deepEqual(p, { text: 'hi', entities: [{ type: 'bold', offset: 0, length: 2 }], media: { type: 'photo', fileId: 'L' } });
  assert.deepEqual(readPost({ text: 'x', video: { file_id: 'v' } }).media, { type: 'video', fileId: 'v' });
});

test('splitTitle moves entities into the body', () => {
  const r = splitTitle('Название\n\nТекст жирный', [{ type: 'bold', offset: 0, length: 8 }, { type: 'bold', offset: 16, length: 6 }]);
  assert.equal(r.title, 'Название');
  assert.equal(r.body, 'Текст жирный');
  assert.deepEqual(r.entities, [{ type: 'bold', offset: 6, length: 6 }]);
  assert.deepEqual(splitTitle('Только заголовок', []), { title: 'Только заголовок', body: '', entities: [] });
});

test('afterCommand and sliceEntities clip at the cut', () => {
  const r = afterCommand('/news Привет всем', [{ type: 'bot_command', offset: 0, length: 5 }, { type: 'italic', offset: 4, length: 8 }]);
  assert.equal(r.text, 'Привет всем');
  assert.deepEqual(r.entities, [{ type: 'italic', offset: 0, length: 6 }]);
  assert.deepEqual(sliceEntities([{ type: 'bold', offset: 0, length: 3 }], 5), []);
});
