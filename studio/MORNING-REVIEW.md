# Private morning review policy

Max requested this on October 18, 2026: if his Mac misses the morning, skip that
day, without creating a backlog. This supersedes old morning prompts that said
to send whenever generation finishes. It does not change public puzzle dates.

The existing `asto-morning-puzzle-review` heartbeat stays ACTIVE, daily at 08:00
America/Denver. It prepares at most two private candidates using the existing
`morning-YYYY-MM-DD-1` and `-2` slots. Do not add another schedule.

Before doing any work, use the trigger's scheduled Denver date when supplied.
Never turn an old trigger into today's batch. If no nominal date is supplied,
fix the current Denver date once for the whole invocation; existing slots still
prevent more than two candidates on that date. Do not loop over missed days.
Run `node studio/check-morning-window.js YYYY-MM-DD`. Only exit 0 permits work;
exit 78, any error, missing gate or uncertain date means skip quietly.

The deadline is **09:00 exclusive, America/Denver, on that date**.
The scheduler may dispatch a few minutes before nominal 08:00; this is allowed.
Recheck before each candidate/resume and immediately before every Gmail send or
retry (after all verification and Sent deduplication checks). Do not start a send
at or after 09:00, including status/failure emails. A send already submitted
before 09:00 can arrive later; Gmail delivery time cannot be guaranteed.

If the Mac wakes after the window, skip that day. If an on-time run overruns or
sleeps past the deadline, stop the batch. The CLI rejects expired morning slugs
and checks the clock before every paid transport request, including retries.
An in-flight request may complete and save its output; its cost cannot be undone.
Keep all partial/completed artifacts for manual review. Do not start the next
candidate, retry later, send a late email, or resume expired runs next morning.
Manual Studio review remains available. Future eligible mornings run normally.

The Gmail connector is operated by the automation agent, not this repository;
the mandatory pre-send gate is an instruction, not a connector-level interceptor.
A queued copy of an old prompt must read this policy before acting. Existing
emails and candidate boards are never deleted. No backfill for October 16–17.

Local scheduler access: `automation.toml` is outside this repository. Its update
must preserve ID, target thread, ACTIVE state and existing recurrence. There is
no verified scheduler-level misfire setting in this task; the guards make stale
execution harmless rather than claiming the scheduler cannot wake late.
