// Max's standing publication authorization, 2026-12-17. No generation or network.
import { createHash } from 'node:crypto';
import { createApi } from './review/api.js';
import { editedBoardFile } from './edits.js';
import { validatePuzzle } from '../src/source/validate-puzzle.js';
import { checkBoard } from '../src/engine/board-integrity.js';
import { deriveWords } from '../src/engine/arrangements.js';
import { morningWindow, morningDateFromRunId } from './morning-window.js';

const publicationSlug = runId => {
  const slug = `auto-${runId.replace(/[^a-z0-9-]/gi, '-').toLowerCase()}`;
  return slug.length <= 64 ? slug : `${slug.slice(0, 47)}-${createHash('sha256').update(runId).digest('hex').slice(0, 16)}`;
};

function validateBoard(board) {
  if (!validatePuzzle(board).ok || !checkBoard(board).ok) throw new Error('board validation failed');
}

function checkDefinitions(board) {
  const defined = new Set((board.definitions ?? []).map(e => e.word.toLowerCase()));
  if (deriveWords(board.sets).some(word => !defined.has(word.toLowerCase()))) {
    throw new Error('Learning Mode definitions are incomplete; preserve the board for repair');
  }
}

export async function autoPublish({ store, puzzles, runIds = store.listRuns(), apply = false,
  backlog = false, scheduledDate, now = () => new Date() }) {
  const results = [];
  for (const runId of [...runIds].sort()) {
    try {
      const manifest = store.readManifest(runId);
      const gate = () => {
        if (!apply || backlog) return;
        if (morningDateFromRunId(runId) !== scheduledDate ||
            !scheduledDate || !morningWindow(scheduledDate, now()).allowed) {
          throw new Error('skip: automatic publication is outside its scheduled morning window');
        }
      };
      gate();
      if (store.readDecisions(runId).some(e => e.type === 'publish')) {
        results.push({ runId, status: 'already-published' }); continue;
      }
      if (manifest.brief.mock || !['awaiting-review', 'approved', 'failed'].includes(manifest.status)) {
        results.push({ runId, status: 'excluded' }); continue;
      }
      const attempts = manifest.status === 'failed' ? store.listAttempts(runId).reverse() : [manifest.currentAttemptId];
      let attemptId;
      let invalid = false;
      for (const id of attempts) {
        if (!id || store.readAttempt(runId, id).status !== 'complete') continue;
        const board = store.hasRunArtifact(runId, editedBoardFile(id))
          ? store.readRunArtifact(runId, editedBoardFile(id)).board
          : store.readAttemptArtifact(runId, id, 'board.json');
        try { validateBoard(board); attemptId = id; break; } catch { invalid = true; }
      }
      if (!attemptId) {
        if (invalid) throw new Error('no complete valid attempt');
        results.push({ runId, status: 'incomplete' }); continue;
      }
      // Read existing optional artifacts strictly before the legacy API can treat
      // an unreadable file as absent. Missing historical stages are legitimate.
      for (const [stage, field] of [['09-glossary-author', 'glossary'], ['10-definitions-author', 'definitions']]) {
        if (store.hasStageArtifact(runId, attemptId, stage, 'output.json')) {
          const output = store.readStageArtifact(runId, attemptId, stage, 'output.json');
          if (!Array.isArray(output?.[field])) throw new Error(`invalid saved ${field}`);
        }
      }
      const boardRequests = store.readFeedback(runId).filter(e => e.attemptId === attemptId &&
        ['revise-board', 'reject-board'].includes(e.action));
      if (boardRequests.length) throw new Error('unresolved board-level editorial request');
      puzzles.assertReadableCatalog();
      const slug = publicationSlug(runId);
      if (puzzles.has(slug)) throw new Error('publication file already exists without a completed run record; reconcile manually');
      // Preflight through the real API with read-only adapters. Neither approval
      // nor selection changes until editorial, glossary and definition checks pass.
      let prepared;
      const previewStore = { ...store,
        readManifest: id => id === runId ? { ...manifest, status: 'approved', currentAttemptId: attemptId } : store.readManifest(id),
        appendDecision: () => {},
      };
      const previewPuzzles = { ...puzzles, publish: ({ board }) => {
        validateBoard(board); checkDefinitions(board); prepared = board;
        return { title: board.title, date: puzzles.nextFreeDate() };
      } };
      const preview = await createApi({ store: previewStore, puzzles: previewPuzzles }).handle({
        method: 'POST', path: `/api/runs/${runId}/publish`, body: { slug },
      });
      if (preview.status !== 200) throw new Error(preview.body.error);
      const entry = { runId, attemptId, title: prepared.title, slug, status: 'ready' };
      if (apply) {
        gate();
        if (manifest.status !== 'approved') {
          store.selectCompletedAttempt(runId, attemptId);
          const approval = await createApi({ store, puzzles }).handle({ method: 'POST', path: `/api/runs/${runId}/approve`, body: {} });
          if (approval.status !== 200) throw new Error(approval.body.error);
          store.appendDecision(runId, { type: 'auto-approval-authority', attemptId, authority: 'Max 2026-12-17: publish backlog and future daily candidates' });
        }
        const queuedPuzzles = { ...puzzles, publish: options => {
          gate(); validateBoard(options.board); checkDefinitions(options.board);
          return puzzles.publishQueued(options);
        } };
        const publication = await createApi({ store, puzzles: queuedPuzzles }).handle({
          method: 'POST', path: `/api/runs/${runId}/publish`, body: { slug },
        });
        if (publication.status !== 200) {
          if (manifest.status !== 'approved') store.reopenUnpublishedAutoApproval(runId);
          throw new Error(publication.body.error);
        }
        Object.assign(entry, { status: 'published', date: publication.body.published.date });
      }
      results.push(entry);
    } catch (error) { results.push({ runId, status: 'blocked', reason: error.message }); }
  }
  return results;
}
