// Max's standing publication authorization, 2026-12-17. No generation or network.
import { createApi } from './review/api.js';
import { editedBoardFile } from './edits.js';
import { validatePuzzle } from '../src/source/validate-puzzle.js';
import { checkBoard } from '../src/engine/board-integrity.js';
import { deriveWords } from '../src/engine/arrangements.js';

export async function autoPublish({ store, puzzles, runIds = store.listRuns(), apply = false }) {
  // Automatic publication always joins the future queue; a draft's old date
  // must never replace today's release or collide with another queued board.
  const queuedPuzzles = {
    ...puzzles,
    publish: options => {
      const defined = new Set((options.board.definitions ?? []).map(e => e.word.toLowerCase()));
      if (deriveWords(options.board.sets).some(word => !defined.has(word.toLowerCase()))) {
        throw new Error('Learning Mode definitions are incomplete; preserve the board for repair');
      }
      return puzzles.publish({
        ...options, board: { ...options.board, date: puzzles.nextFreeDate() },
      });
    },
  };
  const api = createApi({ store, puzzles: queuedPuzzles });
  const results = [];
  for (const runId of [...runIds].sort()) {
    try {
      const manifest = store.readManifest(runId);
      if (store.readDecisions(runId).some(e => e.type === 'publish')) {
        results.push({ runId, status: 'already-published' }); continue;
      }
      if (manifest.brief.mock || !['awaiting-review', 'approved', 'failed'].includes(manifest.status)) {
        results.push({ runId, status: 'excluded' }); continue;
      }
      const attemptId = manifest.status === 'failed'
        ? store.listAttempts(runId).reverse().find(id => store.readAttempt(runId, id).status === 'complete')
        : manifest.currentAttemptId;
      if (!attemptId || store.readAttempt(runId, attemptId).status !== 'complete') {
        results.push({ runId, status: 'incomplete' }); continue;
      }
      const board = store.hasRunArtifact(runId, editedBoardFile(attemptId))
        ? store.readRunArtifact(runId, editedBoardFile(attemptId)).board
        : store.readAttemptArtifact(runId, attemptId, 'board.json');
      if (!validatePuzzle(board).ok || !checkBoard(board).ok) throw new Error('board validation failed');
      // Stable unique name makes daily retries independent of duplicate titles.
      const slug = `auto-${runId.replace(/[^a-z0-9-]/gi, '-').toLowerCase()}`;
      const entry = { runId, attemptId, title: board.title, slug, status: 'ready' };
      if (apply) {
        if (manifest.status !== 'approved') {
          store.selectCompletedAttempt(runId, attemptId);
          const approval = await api.handle({ method: 'POST', path: `/api/runs/${runId}/approve`, body: {} });
          if (approval.status !== 200) throw new Error(approval.body.error);
          store.appendDecision(runId, { type: 'auto-approval-authority', attemptId, authority: 'Max 2026-12-17: publish backlog and future daily candidates' });
        }
        // Existing API preserves hand edits, glossary, definitions, and validation.
        const publication = await api.handle({ method: 'POST', path: `/api/runs/${runId}/publish`, body: { slug } });
        if (publication.status !== 200) throw new Error(publication.body.error);
        Object.assign(entry, { status: 'published', date: publication.body.published.date });
      }
      results.push(entry);
    } catch (error) { results.push({ runId, status: 'blocked', reason: error.message }); }
  }
  return results;
}
