import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRunStore } from '../../studio/storage/run-store.js';
import { createPuzzleStore } from '../../studio/storage/puzzle-store.js';
import { candidateBoard, queueCandidate } from '../../studio/subscription.js';
import { cloudWindow } from '../../tools/cloud-publish.js';

const date = '2026-12-18';
const now = () => new Date('2026-12-18T13:30:00Z');
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'asto-include-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const store = createRunStore({rootDir:join(dir, 'runs'), clock: () => now().toISOString()});
  const puzzles = createPuzzleStore({rootDir:join(dir, 'puzzles'), today: () => date});
  const board = JSON.parse(readFileSync(new URL('../../puzzles/first-light.json', import.meta.url)));
  const draft = {
    title: board.title,
    sets: board.sets.map(({ pairs, explanation, relationshipLabel }) => ({ pairs, explanation, relationshipLabel })),
    definitions: Object.fromEntries(board.definitions.map(d => [d.word, d.definition])),
    glossary: board.definitions[0],
  };
  return { draft, puzzles, store, slug: 'morning-' + date + '-1', date, now };
}

test('new subscription content uses Studio decisions, glossary and definitions and cannot be reissued', async t => {
  const input = setup(t);
  const result = await queueCandidate(input);
  assert.equal(result.status, 'published');
  assert.equal(result.date, date);
  const board = input.puzzles.read(result.slug);
  assert.equal(board.definitions.length, 16);
  assert.deepEqual(board.glossary, [input.draft.glossary]);
  assert.equal(input.store.readDecisions(result.runId).at(-1).type, 'publish');
  await assert.rejects(queueCandidate(input), /already used/);
  input.draft.title += ' again';
  await assert.rejects(queueCandidate({...input, slug:'morning-' + date + '-2'}), /already used/);
  assert.equal(input.puzzles.list().length, 1);
});
test('only complete original inputs with public fields are eligible', async t => {
  const {draft, puzzles} = setup(t);
  for (const field of ['date', 'status', 'mock', 'brief', 'feedback', 'runId']) {
    assert.throws(() => candidateBoard({...draft, [field]: true}, puzzles));
  }
  assert.throws(() => candidateBoard({...draft, definitions: {}}, puzzles), /sixteen/);
  draft.sets[0].pairs[0][0] = draft.sets[1].pairs[1][1];
  assert.throws(() => candidateBoard(draft, puzzles));
});
test('two slots only and same-day cutoff even during approval', async t => {
  const input = setup(t);
  await assert.rejects(queueCandidate({...input, slug:'morning-' + date + '-3'}), /wrong slot/);
  const closed = () => new Date('2026-12-18T14:30:00Z');
  assert.equal(cloudWindow(date, new Date('2026-12-18T13:24:59Z')), false);
  assert.equal(cloudWindow(date, new Date('2026-12-18T13:25:00Z')), true);
  const result = await queueCandidate({...input, now:closed});
  assert.equal(result.status, 'blocked');
  assert.deepEqual(input.puzzles.list(), []);
});
