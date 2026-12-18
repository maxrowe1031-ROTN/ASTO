// Nonpaid cloud acceptance check: authenticate and restore private snapshots.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { decryptState } from '../studio/cloud-state.js';
import { createRunStore } from '../studio/storage/run-store.js';
try {
  const dir=mkdtempSync(join(process.env.RUNNER_TEMP,'asto-state-check-'));
  const git=(args)=>execFileSync('git',args,{stdio:['ignore','pipe','pipe']});
  git(['fetch','origin','automation-state']);
  const state=join(dir,'state');
  git(['worktree','add','--detach',state,'FETCH_HEAD']);
  const store=createRunStore({rootDir:join(dir,'runs')});
  const records=new Map();
  const files=readdirSync(join(state,'encrypted')).filter(f=>f.endsWith('.enc')).sort((a,b)=>a==='bootstrap.enc'?-1:b==='bootstrap.enc'?1:a.localeCompare(b));
  for(const name of files) {
    const saved=decryptState(readFileSync(join(state,'encrypted',name)),process.env.ASTO_STATE_KEY);
    for(const record of saved.runs) records.set(record.runId,record);
  }
  for(const record of records.values()) store.importRun(record);
  console.log(`Encrypted cloud state verified: ${records.size} runs restored privately; no paid requests.`);
} catch {
  console.error('Encrypted cloud state could not be restored. Check ASTO_STATE_KEY and the automation-state branch.');
  process.exitCode=1;
}
