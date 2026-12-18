import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRunStore } from '../../studio/storage/run-store.js';
import { createPuzzleStore } from '../../studio/storage/puzzle-store.js';
import { autoPublish } from '../../studio/auto-publish.js';
import { createApi } from '../../studio/review/api.js';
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
 return {store,puzzles,seed,root};
}
test('dry run does not approve; publish queues consecutive days and repeat does nothing',async t=>{
 const {store,puzzles,seed}=setup(t);const a=seed('a');seed('b');
 await autoPublish({store,puzzles}); assert.equal(store.readManifest(a).status,'awaiting-review');assert.equal(puzzles.list().length,0);
 const result=await autoPublish({store,puzzles,apply:true,backlog:true});assert.deepEqual(result.map(r=>r.date),['2026-12-17','2026-12-18']);
 assert.equal((await autoPublish({store,puzzles,apply:true,backlog:true})).every(r=>r.status==='already-published'),true);assert.equal(puzzles.list().length,2);
});
test('rejected and incomplete runs stay out; invalid board is not approved',async t=>{
 const {store,puzzles,seed}=setup(t);const rejected=seed('reject');store.updateStatus(rejected,'rejected');
 const invalid=seed('invalid',{...board,sets:[]});store.createRun({slug:'empty'});
 const result=await autoPublish({store,puzzles,apply:true,backlog:true});assert.equal(result.find(r=>r.runId===invalid).status,'blocked');assert.equal(store.readManifest(invalid).status,'awaiting-review');assert.equal(puzzles.list().length,0);
});
test('failed revision selects original completed board without changing either artifact',async t=>{
 const {store,puzzles,seed}=setup(t);const id=seed('fallback');store.updateStatus(id,'revision-requested');store.updateStatus(id,'revising');
 const second=store.createAttempt(id);store.completeAttempt(id,second,{status:'failed'});store.updateStatus(id,'failed');
 const result=await autoPublish({store,puzzles,apply:true,backlog:true});assert.equal(result[0].attemptId,'0001');assert.equal(result[0].status,'published');assert.equal(store.readAttempt(id,second).status,'failed');
});

test('missing Learning Mode definitions block publication without writing a public board', async t => {
 const {store,puzzles,seed}=setup(t);
 seed('missing-definitions', {...board, definitions: undefined});
 const result=await autoPublish({store,puzzles,apply:true,backlog:true});
 assert.equal(result[0].status,'blocked');assert.match(result[0].reason,/definitions are incomplete/);
 assert.equal(puzzles.list().length,0);
});

test('board and set editorial requests block before approval, including dry run', async t => {
 for (const action of ['revise-board','set-needs-edit']) {
  const {store,puzzles,seed}=setup(t);const id=seed(action);
  store.appendFeedback(id,{schemaVersion:'1.0',id:'fb-1',attemptId:'0001',action,
   scope:action==='revise-board'?{type:'board'}:{type:'set',setId:board.sets[0].id},tags:[],source:'review-studio'});
  for (const apply of [false,true]) {
   const result=await autoPublish({store,puzzles,apply,backlog:true});
   assert.equal(result[0].status,'blocked');assert.equal(store.readManifest(id).status,'awaiting-review');
  }
  assert.equal(puzzles.list().length,0);
 }
});
test('long run names fit the filename limit and remain repeat safe', async t => {
 const {store,puzzles,seed}=setup(t);seed('a'.repeat(64));
 const result=await autoPublish({store,puzzles,apply:true,backlog:true});
 assert.equal(result[0].status,'published');assert.ok(result[0].slug.length<=64);
 assert.equal((await autoPublish({store,puzzles,apply:true,backlog:true}))[0].status,'already-published');
});
test('morning publication rejects stale dates and exact cutoff, permits eligible date', async t => {
 const {store,puzzles,seed}=setup(t);const id=seed('morning-2026-12-17-1');
 for (const [date,time] of [['2026-12-16','2026-12-17T13:30:00Z'],['2026-12-17','2026-12-17T14:30:00Z']]) {
  const r=await autoPublish({store,puzzles,apply:true,scheduledDate:date,now:()=>new Date(time)});
  assert.equal(r[0].status,'blocked');assert.equal(store.readManifest(id).status,'awaiting-review');
 }
 const r=await autoPublish({store,puzzles,apply:true,scheduledDate:'2026-12-17',now:()=>new Date('2026-12-17T13:30:00Z')});
 assert.equal(r[0].status,'published');
});
test('corrupt saved glossary or catalog blocks before approval', async t => {
 for (const corrupt of ['glossary','catalog']) {
  const {store,puzzles,seed,root}=setup(t);const id=seed(corrupt);
  const checked=corrupt==='glossary'?{...store,withRunTransaction:(id,fn)=>store.withRunTransaction(id,locked=>fn({...locked,hasStageArtifact:()=>true,readStageArtifact:()=>{throw new Error('corrupt glossary')}}))}:store;
  if(corrupt==='catalog') {puzzles.publish({board,slug:'existing'});writeFileSync(join(root,'puzzles/existing.json'),'{');}
  const r=await autoPublish({store:checked,puzzles,apply:true,backlog:true});
  assert.equal(r[0].status,'blocked');assert.equal(store.readManifest(id).status,'awaiting-review');
 }
});
test('fallback searches past an invalid complete revision', async t => {
 const {store,puzzles,seed}=setup(t);const id=seed('older-valid');
 store.updateStatus(id,'revision-requested');store.updateStatus(id,'revising');
 const bad=store.createAttempt(id);store.writeAttemptArtifact(id,bad,'board.json',{...board,sets:[]});store.completeAttempt(id,bad,{status:'complete'});
 const failed=store.createAttempt(id);store.completeAttempt(id,failed,{status:'failed'});store.updateStatus(id,'failed');
 const r=await autoPublish({store,puzzles,apply:true,backlog:true});assert.equal(r[0].status,'published');assert.equal(r[0].attemptId,'0001');
});

test('overlapping automatic publication never overwrites or duplicates a run', async t => {
 const {store,puzzles,seed}=setup(t);seed('overlap');
 const results=await Promise.all([autoPublish({store,puzzles,apply:true,backlog:true}),autoPublish({store,puzzles,apply:true,backlog:true})]);
 assert.equal(results.flat().filter(r=>r.status==='published').length,1);assert.equal(puzzles.list().length,1);
});
test('a failed write leaves the run unapproved and editable', async t => {
 const {store,puzzles,seed}=setup(t);const id=seed('write-fails');
 const failing={...puzzles,publishQueued:()=>{throw new Error('disk failure')}};
 const result=await autoPublish({store,puzzles:failing,apply:true,backlog:true});
 assert.equal(result[0].status,'blocked');assert.equal(store.readManifest(id).status,'awaiting-review');
});

test('label and explanation requests block automatic approval', async t => {
 for(const action of ['change-label','change-explanation']) {
  const {store,puzzles,seed}=setup(t);const id=seed(action);
  store.appendFeedback(id,{schemaVersion:'1.0',id:'fb-1',attemptId:'0001',action,scope:{type:'set',setId:board.sets[0].id},tags:[],source:'review-studio',after:{[action==='change-label'?'label':'explanation']:'Requested replacement'}});
  assert.equal((await autoPublish({store,puzzles,apply:true,backlog:true}))[0].status,'blocked');
 }
});
test('manual publication and feedback cannot race an automatic run transaction',async t=>{
 const {store,puzzles,seed}=setup(t);const id=seed('manual-overlap');store.updateStatus(id,'approved');
 const automatic=autoPublish({store,puzzles,apply:true,backlog:true});
 const manual=await createApi({store,puzzles}).handle({method:'POST',path:`/api/runs/${id}/publish`,body:{slug:'manual-name'}});
 assert.notEqual(manual.status,200);assert.equal((await automatic)[0].status,'published');assert.equal(puzzles.list().length,1);
});
test('audit write failure is reported as published-unrecorded without approving or deleting',async t=>{
 const {store,puzzles,seed}=setup(t);const id=seed('audit-failure');
 const failing={...store,withRunTransaction:(id,fn)=>store.withRunTransaction(id,locked=>fn({...locked,recordAutomaticPublication:()=>{throw new Error('audit disk failure')}}))};
 const result=await autoPublish({store:failing,puzzles,apply:true,backlog:true});
 assert.equal(result[0].status,'published-unrecorded');assert.equal(puzzles.list().length,1);assert.equal(store.readManifest(id).status,'awaiting-review');
});
test('fallback skips a complete revision missing definitions',async t=>{
 const {store,puzzles,seed}=setup(t);const id=seed('incomplete-defs');store.updateStatus(id,'revision-requested');store.updateStatus(id,'revising');
 const second=store.createAttempt(id);store.writeAttemptArtifact(id,second,'board.json',board);store.completeAttempt(id,second,{status:'complete'});store.updateStatus(id,'failed');
 const result=await autoPublish({store,puzzles,apply:true,backlog:true});assert.equal(result[0].status,'published');assert.equal(result[0].attemptId,'0001');
});

test('explicit set rejection and failed manual revision hold the original',async t=>{
 for(const reason of ['reject','manual']) {
  const {store,puzzles,seed}=setup(t);const id=seed(reason);
  if(reason==='reject') store.appendFeedback(id,{schemaVersion:'1.0',id:'fb-1',attemptId:'0001',action:'reject-set',scope:{type:'set',setId:board.sets[0].id},tags:[],source:'review-studio'});
  else {
   store.updateStatus(id,'revision-requested');store.updateStatus(id,'revising');const child=store.createAttempt(id);store.completeAttempt(id,child,{status:'failed'});store.updateStatus(id,'failed');
   store.appendDecision(id,{type:'revision-requested',attemptId:child,parentAttemptId:'0001',notes:'Replace the set'});
  }
  assert.equal((await autoPublish({store,puzzles,apply:true,backlog:true}))[0].status,'blocked');assert.equal(puzzles.list().length,0);
 }
});
test('an applied wording request publishes the saved edit; a null edit is held',async t=>{
 for(const corrupt of [false,true]) {
  const {store,puzzles,seed}=setup(t);const id=seed(corrupt?'null-edit':'applied-edit');
  const edited=structuredClone(board);edited.sets[0].explanation='A revised explanation.';
  store.appendFeedback(id,{schemaVersion:'1.0',id:'fb-1',attemptId:'0001',action:'change-explanation',scope:{type:'set',setId:board.sets[0].id},tags:[],source:'review-studio',after:{explanation:edited.sets[0].explanation}});
  store.writeRunArtifact(id,'edited-board-0001.json',corrupt?null:{attemptId:'0001',board:edited});
  const result=await autoPublish({store,puzzles,apply:true,backlog:true});
  assert.equal(result[0].status,corrupt?'blocked':'published');
  if(!corrupt) assert.equal(puzzles.read(result[0].slug).sets[0].explanation,edited.sets[0].explanation);
 }
});
test('Studio republish reuses automatic filename and cannot duplicate it',async t=>{
 const {store,puzzles,seed}=setup(t);const id=seed('republish');await autoPublish({store,puzzles,apply:true,backlog:true});
 const api=createApi({store,puzzles});const result=await api.handle({method:'POST',path:`/api/runs/${id}/publish`,body:{}});
 assert.equal(result.status,200);assert.equal(puzzles.list().length,1);
 const renamed=await api.handle({method:'POST',path:`/api/runs/${id}/publish`,body:{slug:'another-name'}});
 assert.equal(renamed.status,409);assert.equal(puzzles.list().length,1);
});
test('pending audit recovery blocks manual duplicate and expired repeat is already-published',async t=>{
 const {store,puzzles,seed}=setup(t);const id=seed('morning-2026-12-17-1');store.updateStatus(id,'approved');
 const failing={...store,withRunTransaction:(id,fn)=>store.withRunTransaction(id,locked=>fn({...locked,recordAutomaticPublication:()=>{throw new Error('audit failed')}}))};
 assert.equal((await autoPublish({store:failing,puzzles,apply:true,backlog:true}))[0].status,'published-unrecorded');
 assert.equal((await createApi({store,puzzles}).handle({method:'POST',path:`/api/runs/${id}/publish`,body:{slug:'duplicate'}})).status,409);
 assert.equal(puzzles.list().length,1);
 const other=setup(t);other.seed('morning-2026-12-17-1');await autoPublish({...other,apply:true,backlog:true});
 assert.equal((await autoPublish({...other,apply:true,scheduledDate:'2026-12-17',now:()=>new Date('2026-12-17T20:00:00Z')}))[0].status,'already-published');
});
test('fallback skips a structurally malformed complete board before glossary merging',async t=>{
 const {store,puzzles,seed}=setup(t);const id=seed('null-sets');store.updateStatus(id,'revision-requested');store.updateStatus(id,'revising');
 const bad=store.createAttempt(id);store.writeAttemptArtifact(id,bad,'board.json',{...board,sets:null});store.completeAttempt(id,bad,{status:'complete'});store.updateStatus(id,'failed');
 const result=await autoPublish({store,puzzles,apply:true,backlog:true});assert.equal(result[0].status,'published');assert.equal(result[0].attemptId,'0001');
});
