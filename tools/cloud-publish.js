#!/usr/bin/env node
// GitHub-hosted adapter around the existing pipeline. Durable claims precede spend.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRunStore } from '../studio/storage/run-store.js';
import { createPuzzleStore } from '../studio/storage/puzzle-store.js';
import { autoPublish } from '../studio/auto-publish.js';
import { morningWindow, morningDateFromRunId } from '../studio/morning-window.js';
import { encryptState, decryptState, claimSlot } from '../studio/cloud-state.js';

export function scheduledDate(createdAt) {
  const instant = new Date(createdAt);
  if (!Number.isFinite(instant.getTime())) throw new Error('missing or invalid workflow creation time');
  return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Denver',year:'numeric',month:'2-digit',day:'2-digit'}).format(instant);
}
export function cloudWindow(date, now = new Date()) {
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Denver',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]));
  return morningWindow(date,now).allowed && Number(parts.hour)*60+Number(parts.minute)>=6*60+25;
}

async function main() {
  if (process.env.GITHUB_ACTIONS !== 'true') throw new Error('cloud publishing runs only in GitHub Actions');
  const root=resolve('.');
  const temp=process.env.RUNNER_TEMP;
  const owner=process.env.GITHUB_RUN_ID;
  if (!temp || !/^\d+$/.test(owner ?? '')) throw new Error('missing runner identity');
  const run=(cmd,args,cwd=root)=>execFileSync(cmd,args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:4*1024*1024});
  const info=JSON.parse(run('gh',['api',`repos/${process.env.GITHUB_REPOSITORY}/actions/runs/${owner}`]));
  const date=scheduledDate(info.created_at);
  if (!cloudWindow(date)) { console.log('Skipped: outside the same-date Denver morning window.'); return; }
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('Add the ANTHROPIC_API_KEY repository secret before cloud generation can run.');
  const key=process.env.ASTO_STATE_KEY;
  // Validate the key before taking a slot or making a paid request.
  encryptState({},key);
  const state=join(temp,'asto-durable-state');
  run('git',['fetch','origin','automation-state']);
  run('git',['worktree','add','--detach',state,'FETCH_HEAD']);
  const ledgerPath=join(state,'ledger.json');
  const ledger=JSON.parse(readFileSync(ledgerPath,'utf8'));
  if (ledger.schemaVersion!==1 || !ledger.slots) throw new Error('invalid durable slot ledger');
  const runsDir=join(temp,'asto-private-runs');mkdirSync(runsDir,{recursive:true});
  const store=createRunStore({rootDir:runsDir});
  const puzzles=createPuzzleStore({rootDir:join(root,'puzzles')});
  const records=new Map();
  const pending=new Map();
  const archives=readdirSync(join(state,'encrypted')).filter(f=>f.endsWith('.enc')).sort((a,b)=>a==='bootstrap.enc'?-1:b==='bootstrap.enc'?1:a.localeCompare(b));
  for(const file of archives) {
    const saved=decryptState(readFileSync(join(state,'encrypted',file)),key);
    for(const entry of saved.runs) records.set(entry.runId,entry);
    for(const entry of saved.publications ?? []) pending.set(entry.slug,entry);
  }
  for(const record of records.values()) store.importRun(record);
  for(const [slot,entry] of Object.entries(ledger.slots)) {
    if(entry.state==='published' && entry.slug && !puzzles.has(entry.slug)) {
      const saved=pending.get(entry.slug);
      if(!saved) throw new Error(`missing encrypted publication for ${slot}`);
      if (!cloudWindow(date)) return;
      puzzles.publish({slug:entry.slug,board:saved.board,guard:()=>{
        if (!cloudWindow(date)) throw new Error('Morning publication window closed.');
      }});
    }
  }
  run('git',['config','user.name','ASTO publishing bot']);
  run('git',['config','user.email','41898282+github-actions[bot]@users.noreply.github.com']);
  const saveState=(message)=>{
    writeFileSync(ledgerPath,JSON.stringify(ledger,null,2)+'\n');
    run('git',['add','--','ledger.json','encrypted'],state);
    if(run('git',['diff','--cached','--name-only'],state).trim()) {
      run('git',['commit','-m',message],state);
      run('git',['push','origin','HEAD:automation-state'],state);
    }
  };
  const publications=[...pending.values()].filter(p=>Object.values(ledger.slots).some(e=>e.state==='published'&&e.slug===p.slug));
  const checkpoint=()=>{
    const ids=store.listRuns().filter(id=>morningDateFromRunId(id)===date);
    if(ids.length) writeFileSync(join(state,'encrypted',`${date}.enc`),encryptState({runs:ids.map(id=>store.exportRun(id)),publications},key));
    saveState(`Save ASTO private state ${date}`);
  };
  let failures=0;
  let generatedPublications=0;
  for(const slot of [1,2]) {
    if(!cloudWindow(date)) break;
    const expected=`morning-${date}-${slot}`;
    if(store.listRuns().some(id=>id.endsWith(`-${expected}`))) continue;
    const slug=claimSlot(ledger,date,slot,owner);
    if(!slug) continue; // Claimed means never buy this slot again, including reruns.
    saveState(`Claim ASTO slot ${slug}`); // Push must succeed before any paid request.
    if(!cloudWindow(date)) break;
    const privateLog=join(temp,`asto-${slot}.log`);
    let checkpointError;
    const code=await new Promise((resolveExit,reject)=>{
      const child=spawn(process.execPath,['studio/run.js','--slug',slug,'--runs-dir',runsDir],{cwd:root,stdio:['ignore','pipe','pipe']});
      child.stdout.on('data',bytes=>appendFileSync(privateLog,bytes));
      child.stderr.on('data',bytes=>appendFileSync(privateLog,bytes));
      const timer=setInterval(()=>{
        try { checkpoint(); }
        catch(error) { checkpointError=error;child.kill('SIGTERM'); }
      },60_000);
      child.on('error',error=>{clearInterval(timer);reject(error)});
      child.on('exit',code=>{clearInterval(timer);resolveExit(code ?? 1)});
    });
    if(checkpointError) throw new Error('Durable checkpoint failed; generation stopped to prevent unrecorded spend.');
    const matches=store.listRuns().filter(id=>id.endsWith(`-${slug}`));
    if(matches.length!==1) {
      ledger.slots[slug].state='failed';failures++;checkpoint();continue;
    }
    const runId=matches[0];ledger.slots[slug].runId=runId;
    ledger.slots[slug].state=code===0?'generated':'failed';
    checkpoint(); // Save failed/complete artifacts even if the window has closed.
    if(!cloudWindow(date)) break;
    const [result]=await autoPublish({store,puzzles,runIds:[runId],apply:true,scheduledDate:date});
    if(result.status==='published') {
      generatedPublications++;
      publications.push({slug:result.slug,board:puzzles.read(result.slug)});
      Object.assign(ledger.slots[slug],{state:'published',slug:result.slug,date:result.date});
    } else { ledger.slots[slug].state=result.status;failures++; }
    checkpoint();
  }
  if(cloudWindow(date)) {
    // Validate content before staging any public files. Private state stays off main.
    run('npm',['test']);
    run('npm',['run','check-schedule']);
    const paths=Object.values(ledger.slots).filter(e=>e.state==='published'&&e.slug).map(e=>`puzzles/${e.slug}.json`);
    if(paths.length) {
      run('git',['add','--','puzzles/index.json',...paths]);
      if(run('git',['diff','--cached','--name-only']).trim()) {
        run('git',['commit','-m',`Publish ASTO daily queue ${date}`]);
        if(!cloudWindow(date)) return;
        run('git',['push','origin','HEAD:main']); // A concurrent human push fails safely; never force.
      }
      for(const entry of Object.values(ledger.slots)) if(entry.state==='published'&&entry.slug&&puzzles.has(entry.slug)) entry.state='delivered';
      saveState(`Record ASTO public delivery ${date}`);
    }
  }
  const summary=`ASTO ${date}: ${generatedPublications} new board(s) queued; ${failures} slot(s) held or failed.\n`;
  console.log(summary.trim());
  if(process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary+'\n[Open ASTO](https://www.playasto.com/)\n');
  if(failures) process.exitCode=1;
}
if(process.argv[1]===fileURLToPath(import.meta.url)) main().catch(error=>{
  // Subprocess errors may include private pipeline output. Do not print stderr.
  console.error(error.status!==undefined?'Cloud operation failed; inspect the encrypted checkpoint and workflow status.':error.message);
  process.exitCode=1;
});
