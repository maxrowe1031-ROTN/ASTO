import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRunStore } from '../../studio/storage/run-store.js';
import { createPuzzleStore } from '../../studio/storage/puzzle-store.js';
import { autoPublish } from '../../studio/auto-publish.js';
import { deriveWords } from '../../src/engine/arrangements.js';
const board = JSON.parse(readFileSync(new URL('../../puzzles/first-light.json', import.meta.url)));
board.definitions = deriveWords(board.sets).map(word => ({ word, definition: 'A word used in this test board.' }));
function setup(t) {
 const root = mkdtempSync(join(tmpdir(), 'asto-auto-')); t.after(()=>rmSync(root,{recursive:true,force:true}));
 const store=createRunStore({rootDir:join(root,'runs'),clock:()=> '2026-12-17T13:00:00.000Z'});
 const puzzles=createPuzzleStore({rootDir:join(root,'puzzles'),today:()=> '2026-12-17'});
 function seed(slug, value=board) {
  const {runId}=store.createRun({slug}); const id=store.createAttempt(runId);store.updateStatus(runId,'running');
  store.writeAttemptArtifact(runId,id,'board.json',value);
  if (value.definitions) store.writeStageArtifact(runId,id,'10-definitions-author','output.json',{definitions:value.definitions});
  store.completeAttempt(runId,id,{status:'complete'});store.updateStatus(runId,'awaiting-review');return runId;
 }
 return {store,puzzles,seed};
}
test('dry run does not approve; publish queues consecutive days and repeat does nothing',async t=>{
 const {store,puzzles,seed}=setup(t);const a=seed('a');seed('b');
 await autoPublish({store,puzzles}); assert.equal(store.readManifest(a).status,'awaiting-review');assert.equal(puzzles.list().length,0);
 const result=await autoPublish({store,puzzles,apply:true});assert.deepEqual(result.map(r=>r.date),['2026-12-17','2026-12-18']);
 assert.equal((await autoPublish({store,puzzles,apply:true})).every(r=>r.status==='already-published'),true);assert.equal(puzzles.list().length,2);
});
test('rejected and incomplete runs stay out; invalid board is not approved',async t=>{
 const {store,puzzles,seed}=setup(t);const rejected=seed('reject');store.updateStatus(rejected,'rejected');
 const invalid=seed('invalid',{...board,sets:[]});store.createRun({slug:'empty'});
 const result=await autoPublish({store,puzzles,apply:true});assert.equal(result.find(r=>r.runId===invalid).status,'blocked');assert.equal(store.readManifest(invalid).status,'awaiting-review');assert.equal(puzzles.list().length,0);
});
test('failed revision selects original completed board without changing either artifact',async t=>{
 const {store,puzzles,seed}=setup(t);const id=seed('fallback');store.updateStatus(id,'revision-requested');store.updateStatus(id,'revising');
 const second=store.createAttempt(id);store.completeAttempt(id,second,{status:'failed'});store.updateStatus(id,'failed');
 const result=await autoPublish({store,puzzles,apply:true});assert.equal(result[0].attemptId,'0001');assert.equal(result[0].status,'published');assert.equal(store.readAttempt(id,second).status,'failed');
});

test('missing Learning Mode definitions block publication without writing a public board', async t => {
 const {store,puzzles,seed}=setup(t);
 seed('missing-definitions', {...board, definitions: undefined});
 const result=await autoPublish({store,puzzles,apply:true});
 assert.equal(result[0].status,'blocked');assert.match(result[0].reason,/definitions are incomplete/);
 assert.equal(puzzles.list().length,0);
});
