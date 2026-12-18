// Shared timing policy only. The former paid GitHub runner is retired.
import { morningWindow } from '../studio/morning-window.js';

export function scheduledDate(createdAt) {
  const instant = new Date(createdAt);
  if (!Number.isFinite(instant.getTime())) throw new Error('missing or invalid workflow creation time');
  return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Denver',year:'numeric',month:'2-digit',day:'2-digit'}).format(instant);
}
export function cloudWindow(date, now = new Date()) {
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Denver',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]));
  return morningWindow(date,now).allowed && Number(parts.hour)*60+Number(parts.minute)>=6*60+25;
}

if (process.argv[1] === import.meta.filename) {
  console.error('Paid cloud generation is disabled. See studio/MORNING-REVIEW.md.');
  process.exitCode = 1;
}
