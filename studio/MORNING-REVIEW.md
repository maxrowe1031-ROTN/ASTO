# Automatic daily publishing policy

## Publication authority (December 17, 2026)

Max authorized publishing the complete backlog and automatically publishing future
puzzles without his approval. This supersedes older prompts prohibiting approval,
publication, commits, pushes and deployment for this task. Human review is optional.
Keep schema, board-integrity, bounded generation and content tests as hard checks.
Do not publish rejected, archived, mock, incomplete or invalid boards.

The December 17 backlog release is an explicit one-time publication of saved boards,
not catch-up generation. The live site reveals one queued puzzle per calendar day.
Keep the existing two-candidate paid generation cap and daily 06:30 schedule.

Use `node tools/auto-publish.js` to preview eligible saved runs. Use
`node tools/auto-publish.js --apply --date YYYY-MM-DD --run RUN_ID` to publish each eligible morning
slot. Use `--apply --backlog` (without `--run`) only for an explicitly requested backlog release. The command
uses saved hand edits, glossary and definitions through the existing publishing API,
checks editorial requests and complete definitions before approval, records publication, and assigns the next free release day. It skips
already published runs. If a revision failed, it may select the latest complete,
valid original; failed and partial artifacts remain intact. Unapplied editorial
requests and failed manual revisions still block publication. Publication holds a run
lock and a queue lock; a saved publication intent prevents duplicates after interruption.
A `published-unrecorded` result means a file landed but its audit record needs repair;
do not publish it again under another name. Studio republish reuses the existing name. Do not generate replacements to bypass a failure.

Publication writes local puzzle files; delivery requires a separate checked release:
- Inspect the exact files in the command report and current git state.
- Validate with `npm test` and `npm run check-schedule`.
- Commit only the new public puzzle files and `puzzles/index.json`, following the
  project delivery policy. Never include Studio runs, logs, secrets or unrelated edits.
- Fetch remote state; integrate safely, never force-push or overwrite local work.
- Push the checked release to main and run `npm run check-deploy` after Pages builds.
  Confirm today's public puzzle is available. Do not claim delivery from local files.
- If release is blocked, preserve the queued files and report the specific problem.
  A later eligible morning may deliver those already-published files without regenerating.

The existing daily email may summarize publishing and link to https://www.playasto.com/;
it must not request approval. Use subject `ASTO publishing — YYYY-MM-DD`, recipient
maxrowe1031@gmail.com only. Search Sent for that exact subject and recipient before
sending, and after ambiguous send results. Send only within the gate below. Report
actual live/queued counts and failures honestly; no answers, credentials or raw logs.
Private Studio/Tailscale access is optional and does not block public publication.
Do not change the calendar event, expose Studio publicly, or add another scheduler.

## Generation and notification window


Max requested this on October 18, 2026: if his Mac misses the morning, skip that
day, without creating a backlog. This supersedes old morning prompts that said
to send whenever generation finishes. It does not change public puzzle dates.

Max moved review to 07:30 on November 16, 2026, with a one-hour lead.

The existing `asto-morning-puzzle-review` heartbeat stays ACTIVE, daily at 06:30
America/Denver. It prepares at most two candidates for automatic publication using the existing
`morning-YYYY-MM-DD-1` and `-2` slots. Do not add another schedule.

Before doing any work, use the trigger's scheduled Denver date when supplied.
Never turn an old trigger into today's batch. If no nominal date is supplied,
fix the current Denver date once for the whole invocation; existing slots still
prevent more than two candidates on that date. Do not loop over missed days.
Run `node studio/check-morning-window.js YYYY-MM-DD`. Only exit 0 permits work;
exit 78, any error, missing gate or uncertain date means skip quietly.

The deadline is **07:30 exclusive, America/Denver, on that date**.
The scheduler may dispatch a few minutes before nominal 06:30; this is allowed.
Recheck before each candidate/resume and immediately before every Gmail send or
retry (after all verification and Sent deduplication checks). Do not start a send
at or after 07:30, including status/failure emails. A send already submitted
before 07:30 can arrive later; Gmail delivery time cannot be guaranteed.

If the Mac wakes after the window, skip that day. If an on-time run overruns or
sleeps past the deadline, stop the batch. The CLI rejects expired morning slugs
and checks the clock before every paid transport request, including retries.
An in-flight request may complete and save its output; its cost cannot be undone.
Keep all partial/completed artifacts for optional manual review; publish only inside the window. Do not start the next
candidate, retry later, send a late email, or resume expired runs next morning.
Manual Studio review remains available. Future eligible mornings run normally.

The Gmail connector is operated by the automation agent, not this repository;
the mandatory pre-send gate is an instruction, not a connector-level interceptor.
A queued copy of an old prompt must read this policy before acting. Existing
emails and candidate boards are never deleted. No backfill for October 16–17.

Local scheduler access: `automation.toml` is outside this repository. Its update
must preserve ID, target thread, ACTIVE state and approved daily 06:30 recurrence.
There is no verified scheduler-level misfire setting in this task; the guards make stale
execution harmless rather than claiming the scheduler cannot wake late.
