import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync,existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {createRunStore} from '../../studio/storage/run-store.js';
import {encryptState,decryptState,claimSlot} from '../../studio/cloud-state.js';
import {scheduledDate,cloudWindow} from '../../tools/cloud-publish.js';
import {buildPages} from '../../tools/build-pages.js';

function temporary(t) {const p=mkdtempSync(join(tmpdir(),'asto-cloud-'));t.after(()=>rmSync(p,{recursive:true,force:true}));return p;}
test('encrypted cloud state round-trips and rejects tampering or a wrong key',()=>{
 const key=randomBytes(32).toString('base64');const value={runs:[{private:'private author output'}]};
 const encrypted=encryptState(value,key);assert.equal(encrypted.includes(Buffer.from('private author output')),false);
 assert.deepEqual(decryptState(encrypted,key),value);
 const tampered=Buffer.from(encrypted);tampered[tampered.length-1]^=1;assert.throws(()=>decryptState(tampered,key));
 assert.throws(()=>decryptState(encrypted,randomBytes(32).toString('base64')));
 assert.throws(()=>encryptState(value,''));
});
test('durable slot claims prevent rerun spending and cap daily generation at two',()=>{
 const ledger={schemaVersion:1,slots:{}};
 assert.equal(claimSlot(ledger,'2026-12-18',1,'a'),'morning-2026-12-18-1');
 assert.equal(claimSlot(ledger,'2026-12-18',1,'b'),null);
 assert.ok(claimSlot(ledger,'2026-12-18',2,'a'));assert.throws(()=>claimSlot(ledger,'2026-12-18',3,'a'));
 const restored=JSON.parse(JSON.stringify(ledger));assert.equal(claimSlot(restored,'2026-12-18',1,'c'),null);
});
test('cloud date stays tied to workflow creation and observes Denver DST and cutoff',()=>{
 assert.equal(scheduledDate('2026-12-18T01:00:00Z'),'2026-12-17');
 assert.equal(cloudWindow('2026-12-17',new Date('2026-12-17T13:30:00Z')),true);
 assert.equal(cloudWindow('2026-12-17',new Date('2026-12-17T14:30:00Z')),false);
 assert.equal(cloudWindow('2026-12-17',new Date('2026-12-18T13:30:00Z')),false);
 assert.equal(cloudWindow('2026-07-01',new Date('2026-07-01T12:30:00Z')),true);
 assert.equal(cloudWindow('2026-12-17',new Date('2026-12-17T07:30:00Z')),false);
 assert.throws(()=>scheduledDate('not-a-date'));
});
test('run snapshots preserve artifacts but refuse path traversal or overwriting',t=>{
 const root=temporary(t),a=createRunStore({rootDir:join(root,'a')}),b=createRunStore({rootDir:join(root,'b')});
 const {runId}=a.createRun({slug:'snapshot'});a.writeRunArtifact(runId,'note.json',{hello:'world'});
 const backup=a.exportRun(runId);b.importRun(backup);assert.deepEqual(b.exportRun(runId),backup);
 assert.throws(()=>b.importRun(backup),/overwrite/);
 const unsafe={...backup,runId:'../../outside'};assert.throws(()=>b.importRun(unsafe));
 const c=createRunStore({rootDir:join(root,'c')});assert.throws(()=>c.importRun({...backup,files:{...backup.files,'../outside.json':'{}'}}));
 assert.equal(existsSync(join(root,'outside.json')),false);
});
test('pipeline supports an isolated cloud run directory without paid calls',t=>{
 const root=temporary(t);
 execFileSync(process.execPath,['studio/run.js','--mock','--slug','verify-cloud-storage','--runs-dir',root],{stdio:'pipe'});
 const store=createRunStore({rootDir:root});assert.equal(store.listRuns().length,1);
 const manifest=store.readManifest(store.listRuns()[0]);assert.equal(manifest.brief.mock,true);
 assert.equal(manifest.status,'awaiting-review');
});
test('Pages build includes public portfolio pages and excludes Studio and credentials',t=>{
 const out=join(temporary(t),'pages');buildPages(process.cwd(),out);
 for(const path of ['index.html','puzzles/index.json','docs/presentation/index.html','docs/asto-gdd.html']) assert.equal(existsSync(join(out,path)),true);
 for(const path of ['studio','.env','.git','tools','test']) assert.equal(existsSync(join(out,path)),false);
 assert.equal(readFileSync(join(out,'index.html'),'utf8'),readFileSync('index.html','utf8'));
});
