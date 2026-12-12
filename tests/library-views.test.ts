import assert from 'node:assert/strict';
import { test } from 'node:test';
import { completionDate, essaysInProgress, groupPublications, readingPercent } from '../web/library-views.ts';
import type { Article, Position } from '../web/device.ts';

const now = Date.UTC(2026, 11, 11);
const day = 86_400_000;
function essay(id: string, publication: string, age: number, fields: Partial<Article> = {}): Article {
  return {
    id, title: id, publication, publication_id: publication, added_at: now - age * day,
    platform: null, byline: null, url: 'https://example.com/', status: 'ready_to_download',
    version: 1, fraction: null, block_id: null, updated_at: null, progress_version: null,
    finished_at: null, reason: null, saved_manually: 1, saved_automatically: 0,
    ...fields,
  };
}

test('publications sort by the latest addition and badges count only readable unfinished essays in the last seven days', () => {
  const all = [
    essay('older', 'Field Notes', 8),
    essay('recent', 'Field Notes', 7, { fraction: 0.4 }),
    essay('finished', 'Field Notes', 3, { finished_at: now - day }),
    essay('capture-only', 'Mountain Review', 1, { version: null, status: 'needs_capture' }),
    essay('older-preview', 'Valley Review', 10, { version: null, status: 'needs_capture' }),
  ];
  const groups = groupPublications(all, all.filter(item => item.version !== null), now);
  assert.deepEqual(groups.map(entry => [entry.name, entry.newUnread]), [
    ['Mountain Review', 0], ['Field Notes', 1], ['Valley Review', 0],
  ]);
  assert.deepEqual(groups[1].unread.map(item => item.id), ['older', 'recent']);
});

test('reading history preserves completion dates when a local reading position advances', () => {
  const item = essay('one', 'Field Notes', 14);
  const position: Position = { version: 1, fraction: 1, blockId: null, updatedAt: now, finished: true, finishedAt: now - day };
  assert.equal(completionDate(item, position), now - day);
  assert.equal(completionDate({ ...item, finished_at: now - 2 * day }, position), now - 2 * day);
  assert.equal(completionDate(item, { ...position, finishedAt: undefined }), now);
});

test('the resume shelf only includes unfinished essays with visible reading progress', () => {
  const tiny = essay('tiny', 'Field Notes', 1, { fraction: 0.0049 });
  const zero = essay('zero', 'Field Notes', 1, { fraction: 0 });
  const started = essay('started', 'Field Notes', 1, { fraction: 0.005 });
  const finished = essay('finished', 'Field Notes', 1, { fraction: 1, finished_at: now });
  assert.equal(readingPercent(tiny), 0);
  assert.equal(readingPercent(started), 1);
  assert.deepEqual(essaysInProgress([tiny, zero, started, finished]), [started]);
  assert.deepEqual(essaysInProgress([tiny, zero, finished]), []);
});
