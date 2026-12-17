// Max's standing publication authorization, 2026-12-17. No generation or network.
import { createHash } from 'node:crypto';
import { createApi } from './review/api.js';
import { validatePuzzle } from '../src/source/validate-puzzle.js';
import { checkBoard } from '../src/engine/board-integrity.js';
import { deriveWords } from '../src/engine/arrangements.js';
import { morningWindow, morningDateFromRunId } from './morning-window.js';

const publicationSlug = runId => {
  const slug = `auto-${runId.replace(/[^a-z0-9-]/gi, '-').toLowerCase()}`;
  return slug.length <= 64 ? slug : `${slug.slice(0, 47)}-${createHash('sha256').update(runId).digest('hex').slice(0, 16)}`;
};

function validateCompleteBoard(board) {
  if (!validatePuzzle(board).ok || !checkBoard(board).ok) throw new Error('board validation failed');
  const defined = new Set((board.definitions ?? []).map(e => e.word.toLowerCase()));
  if (deriveWords(board.sets).some(word => !defined.has(word.toLowerCase()))) {
    throw new Error('Learning Mode definitions are incomplete; preserve the board for repair');
  }
}

export async function autoPublish({ store, puzzles, runIds = store.listRuns(), apply = false,
  backlog = false, scheduledDate, now = () => new Date() }) {
  if (backlog && scheduledDate !== undefined) throw new Error('backlog and scheduled date are mutually exclusive');
  const results = [];
  for (const runId of [...runIds].sort()) {
    const slug = publicationSlug(runId);
    let written = null;
    try {
      const result = await store.withRunTransaction(runId, async locked => {
        const manifest = locked.readManifest(runId);
        const gate = () => {
          if (!apply || backlog) return;
          if (!scheduledDate || morningDateFromRunId(runId) !== scheduledDate || !morningWindow(scheduledDate, now()).allowed) {
            throw new Error('skip: automatic publication is outside its scheduled morning window');
          }
        };
        gate();
        if (locked.readDecisions(runId).some(e => e.type === 'publish')) return { runId, status: 'already-published' };
        if (manifest.brief.mock || !['awaiting-review', 'approved', 'failed'].includes(manifest.status)) return { runId, status: 'excluded' };
        puzzles.assertReadableCatalog();
        if (puzzles.has(slug)) throw new Error('publication file already exists without a completed run record; reconcile manually');
        const attempts = manifest.status === 'failed' ? locked.listAttempts(runId).reverse() : [manifest.currentAttemptId];
        let selected;
        let lastError;
        for (const attemptId of attempts) {
          if (!attemptId || locked.readAttempt(runId, attemptId).status !== 'complete') continue;
          // Do not discard recorded editorial intent, even when the older API
          // treats an action as advisory. Human repair can resolve these holds.
          if (locked.readFeedback(runId).some(e => e.attemptId === attemptId &&
            ['revise-board', 'reject-board', 'change-label', 'change-explanation'].includes(e.action))) {
            throw new Error('unresolved board-level or wording editorial request');
          }
          let prepared;
          let event;
          const previewStore = { ...locked,
            readManifest: id => id === runId ? { ...manifest, status: 'approved', currentAttemptId: attemptId } : locked.readManifest(id),
            appendDecision: (_id, value) => { event = value; },
          };
          previewStore.withRunTransaction = async (_id, fn) => fn(previewStore);
          const previewPuzzles = { ...puzzles, publish: ({ board }) => {
            validateCompleteBoard(board); prepared = board;
            return { title: board.title, date: puzzles.nextFreeDate() };
          } };
          const preview = await createApi({ store: previewStore, puzzles: previewPuzzles }).handle({
            method: 'POST', path: `/api/runs/${runId}/publish`, body: { slug },
          });
          if (preview.status !== 200) {
            lastError = preview.body.error;
            if (/board validation failed|definitions are incomplete/.test(lastError) && manifest.status === 'failed') continue;
            throw new Error(lastError);
          }
          selected = { attemptId, prepared, event }; break;
        }
        if (!selected) {
          if (lastError) throw new Error(lastError);
          return { runId, status: 'incomplete' };
        }
        const { attemptId, prepared, event } = selected;
        const entry = { runId, attemptId, title: prepared.title, slug, status: 'ready' };
        if (apply) {
          // The run lock stays held through publication and its audit record.
          // Storage rechecks the clock immediately before writing public bytes.
          gate();
          written = puzzles.publishQueued({ board: prepared, slug, guard: gate });
          locked.recordAutomaticPublication(runId, attemptId, {
            ...event, type: 'publish', attemptId, publishedAs: written.filename,
            publishedId: written.id, boardId: written.originalId, date: written.date,
            republished: false, authority: 'Max 2026-12-17: automatic approval and publication',
          });
          Object.assign(entry, { status: 'published', date: written.date });
        }
        return entry;
      });
      results.push(result);
    } catch (error) {
      // A durable public write followed by an audit failure is not unpublished.
      // Refuse automatic retry; preserve the file and report reconciliation.
      const landed = written || (apply && puzzles.has(slug));
      results.push({ runId, slug, status: landed ? 'published-unrecorded' : 'blocked',
        ...(written ? { date: written.date } : {}), reason: error.message });
    }
  }
  return results;
}
