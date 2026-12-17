import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { morningWindow, morningDateFromSlug, guardMorningTransport } from '../../studio/morning-window.js';

const eligible = (date, now) => morningWindow(date, new Date(now)).allowed;
test('missed morning and several missed days skip; next morning still runs', () => {
  assert.equal(eligible('2026-10-16', '2026-10-16T16:30:00Z'), false);
  for (const date of ['2026-10-16', '2026-10-17', '2026-10-18']) {
    assert.equal(eligible(date, '2026-10-19T12:30:00Z'), false);
  }
  assert.equal(eligible('2026-10-19', '2026-10-19T12:30:00Z'), true);
});
test('exclusive 07:30 cutoff allows the scheduler’s early dispatch jitter', () => {
  for (const [now, expected] of [
    ['2026-10-18T12:29:59Z', true], ['2026-10-18T12:30:00Z', true],
    ['2026-10-18T13:29:59.999Z', true], ['2026-10-18T13:30:00Z', false],
  ]) assert.equal(eligible('2026-10-18', now), expected);
});
test('Denver date, DST, year rollover and malformed dates fail closed', () => {
  assert.equal(eligible('2026-10-18', '2026-10-18T00:30:00Z'), false);
  assert.equal(eligible('2026-11-01', '2026-11-01T13:30:00Z'), true);
  assert.equal(eligible('2026-11-01', '2026-11-01T14:29:59.999Z'), true);
  assert.equal(eligible('2026-11-01', '2026-11-01T14:30:00Z'), false);
  assert.equal(eligible('2027-03-14', '2027-03-14T12:30:00Z'), true);
  assert.equal(eligible('2027-03-14', '2027-03-14T13:30:00Z'), false);
  assert.equal(eligible('2026-12-31', '2027-01-01T13:30:00Z'), false);
  assert.equal(eligible('2027-01-01', '2027-01-01T13:30:00Z'), true);
  for (const date of [undefined, '', '2026-10-99']) assert.equal(eligible(date, '2026-10-18T12:30:00Z'), false);
});
test('only reserved morning slots are guarded', () => {
  assert.equal(morningDateFromSlug('morning-2026-10-18-1'), '2026-10-18');
  assert.equal(morningDateFromSlug('morning-2026-10-18-2'), '2026-10-18');
  assert.equal(morningDateFromSlug('handmade-board'), null);
});
test('in-flight response survives deadline; no further request after overrun or sleep', async () => {
  let now = new Date('2026-10-18T13:29:59Z');
  let calls = 0;
  const transport = guardMorningTransport(async () => {
    calls++;
    now = new Date('2026-10-18T13:32:00Z');
    return { text: 'saved result' };
  }, '2026-10-18', () => now);
  assert.deepEqual(await transport({}), { text: 'saved result' });
  await assert.rejects(transport({}), /skip:/);
  now = new Date('2026-10-19T12:45:00Z');
  await assert.rejects(transport({}), /skip:/);
  assert.equal(calls, 1);
});
test('actual CLI rejects stale queued slug before loading credentials or generation', () => {
  const result = spawnSync(process.execPath, ['studio/run.js', '--slug', 'morning-2000-01-01-1'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /skip:/);
  assert.equal(result.stdout, '');
});
test('email gate rejects absent or stale date without network', () => {
  for (const args of [[], ['2000-01-01']]) {
    const result = spawnSync(process.execPath, ['studio/check-morning-window.js', ...args], { encoding: 'utf8' });
    assert.equal(result.status, 78);
    assert.equal(JSON.parse(result.stdout).allowed, false);
  }
});

test('actual CLI rejects expired resume using its stored slug', () => {
  const result = spawnSync(process.execPath, ['studio/run.js', '--run',
    '2026-10-10T14-01-12.193Z-morning-2026-10-10-1'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /skip:/);
  assert.equal(result.stdout, '');
});
