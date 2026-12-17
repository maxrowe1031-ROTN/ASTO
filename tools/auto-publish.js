#!/usr/bin/env node
// Dry run by default. --apply publishes; optional --run ID limits to one run.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRunStore } from '../studio/storage/run-store.js';
import { createPuzzleStore } from '../studio/storage/puzzle-store.js';
import { autoPublish } from '../studio/auto-publish.js';
const args = process.argv.slice(2);
const allowed = new Set(['--apply', '--root', '--run', '--date', '--backlog']);
const options = {};
for (let i = 0; i < args.length; i++) {
  if (!allowed.has(args[i])) throw new Error(`unknown option: ${args[i]}`);
  if (['--apply', '--backlog'].includes(args[i])) options[args[i].slice(2)] = true;
  else { const key = args[i].slice(2); if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`missing ${key}`); options[key] = args[++i]; }
}
if (options.backlog && (options.date !== undefined || options.run !== undefined)) throw new Error('--backlog cannot be combined with --date or --run');
const root = resolve(options.root ?? fileURLToPath(new URL('../', import.meta.url)));
const store = createRunStore({ rootDir: resolve(root, 'studio/runs') });
const puzzles = createPuzzleStore({ rootDir: resolve(root, 'puzzles') });
const results = await autoPublish({ store, puzzles, apply: options.apply, backlog: options.backlog, scheduledDate: options.date, ...(options.run ? { runIds: [options.run] } : {}) });
console.log(JSON.stringify(results, null, 2));
if (results.some(r => ['blocked', 'published-unrecorded'].includes(r.status))) process.exitCode = 1;
