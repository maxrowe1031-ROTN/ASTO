// A scheduled ChatGPT task authors the text itself. This boundary accepts only
// game content, never a Studio export, a run status, a release date or a command.
import { validatePuzzle } from '../src/source/validate-puzzle.js';
import { checkBoard } from '../src/engine/board-integrity.js';
import { autoPublish } from './auto-publish.js';

function fields(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(k => !allowed.includes(k))) throw new Error('unexpected candidate fields');
}

const key = text => text.normalize('NFKC').trim().toLowerCase();
const group = set => JSON.stringify(set.pairs.flat().map(key).sort());

export function candidateBoard(draft, puzzles) {
  fields(draft, ['title', 'sets', 'definitions', 'glossary']);
  const { title, sets, definitions, glossary } = draft;
  if (!Array.isArray(sets) || sets.length !== 4) throw new Error('expected four sets');
  const board = {
    id: 'asto-candidate', title,
    sets: sets.map((set, i) => {
      fields(set, ['pairs', 'relationshipLabel', 'explanation']);
      return { id: 'set-' + (i + 1), difficulty: i + 1, ...set };
    }),
    definitions: Object.entries(definitions ?? {}).map(([word, definition]) => ({ word, definition })),
  };
  if (glossary !== undefined) {
    fields(glossary, ['word', 'definition']);
    board.glossary = [glossary];
  }
  const validation = validatePuzzle(board);
  if (!validation.ok) throw new Error(validation.errors.map(e => e.path + ' ' + e.message).join('\n'));
  if (board.definitions.length !== 16) throw new Error('expected sixteen definitions');
  const words = sets.flatMap(set => set.pairs.flat());
  if (words.some(w => w !== w.trim()) || new Set(words.map(key)).size !== 16 || !checkBoard(board).ok) {
    throw new Error('board integrity failed');
  }
  const groups = new Set(sets.map(group));
  for (const {slug} of puzzles.list()) {
    const prior = puzzles.read(slug);
    if (key(title) === key(prior.title) || prior.sets.some(set => groups.has(group(set)))) {
      throw new Error('title or set already used');
    }
  }
  return board;
}

// Use the same audited approval path, glossary merge, run lock and queue lock
// as other Studio publications. No LLM transport or environment loader.
export async function queueCandidate({ draft, slug, store, puzzles, date, now }) {
  if (![1, 2].some(n => slug === `morning-${date}-${n}`)) throw new Error('wrong slot');
  if (store.listRuns().some(id => id.endsWith('-' + slug))) throw new Error('slot already used');
  const board = candidateBoard(draft, puzzles);
  const { runId } = store.createRun({ slug, theme: board.title, brief: { source: 'chatgpt-subscription' } });
  const attempt = store.createAttempt(runId);
  store.updateStatus(runId, 'running');
  const { definitions, glossary = [], ...base } = board;
  store.writeAttemptArtifact(runId, attempt, 'board.json', base);
  store.writeStageArtifact(runId, attempt, '09-glossary-author', 'output.json', { glossary });
  store.writeStageArtifact(runId, attempt, '10-definitions-author', 'output.json', { definitions });
  store.completeAttempt(runId, attempt, { status: 'complete' });
  store.updateStatus(runId, 'awaiting-review');
  const [result] = await autoPublish({ store, puzzles, runIds: [runId], apply: true, scheduledDate: date, now });
  return result;
}
