// Private morning automation policy. No scheduler, credentials, or I/O here.
// Keep the date fixed for the whole invocation: never roll missed work forward.
import { StudioFailure, TERMINAL_CONTENT } from './failures.js';

export const MORNING_TIME_ZONE = 'America/Denver';
const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: MORNING_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function morningWindow(date, now = new Date()) {
  const parts = Object.fromEntries(formatter.formatToParts(now).map(p => [p.type, p.value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  const allowed = date === today && minutes < 7 * 60 + 30;
  return { allowed, date, today, timeZone: MORNING_TIME_ZONE,
    reason: allowed ? 'within morning window' : 'skip: outside the scheduled date’s pre-07:30 America/Denver window' };
}

export function morningDateFromSlug(slug) {
  return /^morning-(\d{4}-\d{2}-\d{2})-[12]$/.exec(slug ?? '')?.[1] ?? null;
}

// Run IDs are the immutable creation timestamp followed by the original slug.
export function morningDateFromRunId(runId) {
  return morningDateFromSlug(runId.replace(/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z-/, ''));
}

export function assertMorningWindow(date, now = new Date()) {
  const result = morningWindow(date, now);
  if (!result.allowed) throw new StudioFailure(TERMINAL_CONTENT, result.reason, { code: 'MORNING_EXPIRED' });
  return result;
}

// An in-flight call may finish and be recorded. Every later call (including
// retries and revisions) rechecks the wall clock, including after Mac sleep.
export function guardMorningTransport(transport, date, clock = () => new Date()) {
  return async request => {
    assertMorningWindow(date, clock());
    return transport(request);
  };
}
