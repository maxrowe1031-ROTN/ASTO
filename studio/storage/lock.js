// Per-run mutation lock — an exclusive .lock file recording the holder's pid.
//
// 'wx' creation is the atomic test-and-set. A lock whose recorded pid is no
// longer alive is stale (the process died mid-mutation) and may be stolen;
// a lock held by a live process blocks with LockHeldError so callers can
// distinguish "busy" from real failures.

import { closeSync, openSync, readFileSync, unlinkSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export class LockHeldError extends Error {
  constructor(lockPath, holderPid) {
    super(`lock already held by pid ${holderPid}: ${lockPath}`);
    this.name = 'LockHeldError';
    this.holderPid = holderPid;
  }
}

const isProcessAlive = (pid) => {
  try {
    process.kill(pid, 0); // signal 0: existence check only
    return true;
  } catch (error) {
    return error.code === 'EPERM'; // alive, but owned by someone else
  }
};

const tryCreate = (lockPath, pid, token) => {
  const fd = openSync(lockPath, 'wx');
  writeSync(fd, `${JSON.stringify({ pid, token, acquiredAt: new Date().toISOString() }, null, 2)}\n`);
  closeSync(fd);
};

export function acquireLock(runDir, { pid = process.pid } = {}) {
  const lockPath = join(runDir, '.lock');
  const token = randomUUID();
  try {
    tryCreate(lockPath, pid, token);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const holder = readHolderPid(lockPath);
    if (holder === null || isProcessAlive(holder)) {
      throw new LockHeldError(lockPath, holder);
    }
    // Serialize stale recovery and re-read the owner inside that mutex.
    // An abandoned recovery mutex fails closed and needs manual inspection.
    const recoveryPath = join(runDir, '.lock-recovery');
    let recovery;
    try { recovery = openSync(recoveryPath, 'wx'); }
    catch { throw new LockHeldError(recoveryPath, null); }
    try {
      const current = readHolderPid(lockPath);
      if (current === null || isProcessAlive(current)) throw new LockHeldError(lockPath, current);
      unlinkSync(lockPath);
      tryCreate(lockPath, pid, token);
    } finally { closeSync(recovery); unlinkSync(recoveryPath); }
  }

  let released = false;
  return function release() {
    if (released) return;
    released = true;
    try {
      const owner = JSON.parse(readFileSync(lockPath, 'utf8'));
      if (owner.token === token) unlinkSync(lockPath);
    } catch {
      // Already gone — releasing an absent lock is not an error.
    }
  };
}

const readHolderPid = (lockPath) => {
  try {
    const holder = JSON.parse(readFileSync(lockPath, 'utf8'));
    return Number.isInteger(holder.pid) ? holder.pid : null;
  } catch {
    return null; // unreadable ⇒ treat as stale
  }
};

export function withLock(runDir, fn) {
  const release = acquireLock(runDir);
  try {
    return fn();
  } finally {
    release();
  }
}
