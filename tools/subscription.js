#!/usr/bin/env node
// Run in a fresh clone. The ChatGPT author sits between claim and publish.
// A rehearsal uses the identical transaction against a new local bare origin.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dateKeyFor, nextDay } from '../src/source/release.js';
import { createRunStore } from '../studio/storage/run-store.js';
import { createPuzzleStore } from '../studio/storage/puzzle-store.js';
import { claimSlot } from '../studio/cloud-state.js';
import { queueCandidate } from '../studio/subscription.js';
import { analyzeSchedule } from '../studio/schedule.js';
import { cloudWindow } from './cloud-publish.js';
import { buildPages } from './build-pages.js';
import { compareDeploy, DEPLOY_CHECK_FILES } from './check-deploy.js';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const write = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
const git = (cwd, ...args) => execFileSync('git', [
  '-c', 'user.name=ASTO publisher', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com',
  ...args,
], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const head = cwd => git(cwd, 'rev-parse', 'HEAD');
const stateRef = 'refs/heads/automation-state';
const mainRef = 'refs/heads/main';

function saveLedger(state, ledger, message) {
  write(join(state, 'ledger.json'), ledger);
  git(state, 'commit', '-qm', message, '--only', '--', 'ledger.json');
  return head(state);
}

function publisher(root, now) {
  const dir = join(root, 'dist', 'morning');
  mkdirSync(join(root, "dist"), {recursive: true});
  const state = join(dir, 'state');
  const ticket = join(dir, 'ticket.json');
  const store = createRunStore({ rootDir: join(dir, 'runs'), clock: () => now().toISOString() });
  const puzzles = createPuzzleStore({ rootDir: join(root, 'puzzles'), today: () => dateKeyFor(now()) });
  const guard = date => {
    if (!cloudWindow(date, now())) throw new Error('outside scheduled Denver window');
  };
  const clean = () => assert.equal(git(root, 'status', '--porcelain'), '', 'use a clean checkout');
  const checkTips = (main, stateTip) => {
    const tips = git(root, 'ls-remote', 'origin', mainRef, stateRef).split('\n');
    assert(tips.includes(main + '\t' + mainRef) && tips.includes(stateTip + '\t' + stateRef),
      'remote changed or push unconfirmed, stop for reconciliation');
  };
  function claim(date) {
    guard(date);
    clean();
    git(root, 'fetch', '-q', 'origin', stateRef);
    const tip = git(root, 'rev-parse', 'FETCH_HEAD');
    checkTips(head(root), tip);
    const ledger = JSON.parse(git(root, 'show', tip + ':ledger.json'));
    assert(ledger.schemaVersion === 1 && ledger.slots && !Array.isArray(ledger.slots));
    const owner = randomUUID();
    const known = [...createRunStore({rootDir: join(root, 'studio/runs')}).listRuns(),
      ...puzzles.list().map(p => p.slug)];
    const slots = [1, 2].filter(n => !known.some(id => id.endsWith('-morning-' + date + '-' + n)))
      .map(n => claimSlot(ledger, date, n, owner)).filter(Boolean);
    if (!slots.length) return [];
    mkdirSync(dir, {mode: 0o700});
    git(root, 'worktree', 'add', '-q', '--detach', state, tip);
    const claimed = saveLedger(state, ledger, 'Reserve ASTO morning slots ' + date);
    guard(date);
    git(root, 'push', '-q', 'origin', claimed + ':' + stateRef);
    checkTips(head(root), claimed);
    guard(date);
    write(ticket, { date, owner, slots, claimed, main: head(root) });
    return slots;
  }
  async function publish(drafts) {
    const { date, owner, slots, claimed, main } = read(ticket);
    guard(date);
    clean();
    assert.equal(head(root), main);
    assert.equal(head(state), claimed);
    checkTips(main, claimed);
    const ledger = JSON.parse(git(root, 'show', claimed + ':ledger.json'));
    const owned = [1, 2].map(n => 'morning-' + date + '-' + n)
      .filter(id => ledger.slots[id]?.owner === owner && ledger.slots[id].state === 'claimed');
    assert.deepEqual(slots, owned);
    assert(Array.isArray(drafts) && drafts.length === slots.length && slots.length > 0, 'one entry per claim');
    // One submission only, even if a later validation, audit or push fails.
    writeFileSync(join(dir, 'submitted'), '', { flag: 'wx' });
    const queued = [];
    for (const [i, slug] of slots.entries()) {
      guard(date);
      const entry = ledger.slots[slug];
      if (drafts[i] === null) { entry.state = 'held'; continue; }
      const result = await queueCandidate({ draft: drafts[i], slug, store, puzzles, date, now });
      assert.equal(result.status, 'published', result.reason);
      Object.assign(entry, { state: 'delivered', runId: result.runId, slug: result.slug, date: result.date });
      queued.push(result);
    }
    if (queued.length) {
      const list = puzzles.readManifest().puzzles;
      assert.equal(new Set(list.map(p => p.date)).size, list.length, 'duplicate release day');
      assert.deepEqual(analyzeSchedule(list, [], date).gaps, []);
      const npm = args => execFileSync('npm', args, {cwd: root, encoding: 'utf8', maxBuffer: 16*1024*1024});
      console.log(npm(['test']).trim().split('\n').slice(-8).join('\n'));
      console.log(npm(['run', 'check-schedule']).trim());
      const paths = ['puzzles/index.json', ...queued.map(p => 'puzzles/' + p.slug + '.json')];
      git(root, 'add', '--', ...paths);
      assert.deepEqual(git(root, 'diff', '--cached', '--name-only').split('\n').sort(), paths.sort());
      git(root, 'commit', '-qm', 'Publish ASTO daily queue ' + date, '--only', '--', ...paths);
      clean();
    }
    const saved = saveLedger(state, ledger, 'Record ASTO morning results ' + date);
    checkTips(main, claimed);
    guard(date);
    git(root, 'push', '-q', '--atomic', 'origin', head(root) + ':' + mainRef, saved + ':' + stateRef);
    checkTips(head(root), saved);
    return queued;
  }
  return { claim, publish };
}

async function rehearse(root, drafts) {
  const scratch = mkdtempSync(join(root, 'dist', 'rehearsal-'));
  const remote = join(scratch, 'origin.git');
  const copy = join(scratch, 'checkout');
  git(root, 'fetch', '-q', 'origin', stateRef);
  git(root, 'init', '-q', '--bare', '-b', 'main', remote);
  git(root, 'push', '-q', remote, 'HEAD:' + mainRef, 'FETCH_HEAD:' + stateRef);
  git(root, 'clone', '-q', remote, copy);
  assert.equal(git(copy, 'remote', 'get-url', '--push', 'origin'), remote);
  const date = nextDay(dateKeyFor(new Date()));
  // 13:25 UTC falls within the Denver window in both seasons.
  const job = publisher(copy, () => new Date(date + 'T13:25:00Z'));
  assert.equal(job.claim(date).length, 2);
  const results = await job.publish(drafts);
  assert.equal(results.length, 2);
  assert.equal(results[1].date, nextDay(results[0].date));
  assert.deepEqual(job.claim(date), []);
  const site = join(scratch, 'site');
  const deployed = join(scratch, 'deployed');
  git(root, 'clone', '-q', remote, deployed);
  buildPages(deployed, site);
  const report = await compareDeploy({
    files: [...DEPLOY_CHECK_FILES, ...results.map(r => 'puzzles/' + r.slug + '.json')],
    readLocal: async path => readFileSync(join(copy, path), 'utf8'),
    fetchRemote: async path => ({ok:true, body:readFileSync(join(site, path),'utf8')}),
  });
  assert(report.ok, 'Pages artifact mismatch');
  console.log('Rehearsal only. Two boards queued, duplicate run skipped, Pages artifact matches.', results);
}

async function main([action, arg]) {
  const root = resolve('.');
  mkdirSync(join(root, 'dist'), {recursive: true});
  if (action === 'rehearse') return rehearse(root, read(arg));
  assert.equal(process.platform, 'linux', 'hosted Linux only');
  assert.equal(git(root, 'remote', 'get-url', '--push', 'origin').toLowerCase(),
    'https://github.com/maxrowe1031-rotn/asto.git');
  const job = publisher(root, () => new Date());
  if (action === 'claim') console.log(JSON.stringify(job.claim(arg)));
  else if (action === 'publish') console.log(await job.publish(read(arg)));
  else throw new Error('expected claim YYYY-MM-DD, publish file.json, or rehearse file.json');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
