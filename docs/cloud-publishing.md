# Subscription publishing

The scheduler is a hosted ChatGPT/Codex task. The task itself writes original
puzzle text with included usage. It never invokes a model API, CLI model client,
paid Studio pipeline, external generation service or local machine. GitHub Actions
only validates encrypted history, tests and deploys main to Pages. No cron belongs
in the workflow. Keep the old Mac heartbeat paused.

The account owner confirmed on December 17, 2026 that there are no purchased
credits or automatic top-ups available. Scheduled tasks have no per-task spending
switch. Keep that account setting in place. Pause the task before enabling any
credit balance or automatic purchase. Exhausted usage means a missed run.

## Activation

Do not enable daily runs based on a saved task, next-run timestamp, shell in a
manual chat, or a successful Pages build alone. First observe an actual scheduled
Cloud run with repository access and a complete successful rehearsal. A rehearsal
uses fresh original candidates and the actual main and state history, with an
isolated Git origin, simulated next morning and a local Pages build. It never
pushes test boards to GitHub. A fresh checkout must have the tested code committed.
Run `node tools/subscription.js rehearse dist/boards.json`. Check both boards,
the suite, calendar, two-branch push, idempotent rerun and Pages comparison.
Separately verify production Pages and GitHub Actions. Keep the daily task off if
the hosting or test evidence is missing. When verified, use 06:30 every day in
America/Denver with the instructions in studio/MORNING-REVIEW.md.

## Recovery

Claims live in ledger.json on automation-state. A single non-forced atomic push
must advance both the ledger and main. Historical encrypted snapshots stay
unchanged. Only the existing Actions check needs ASTO_STATE_KEY. Never expose
or rotate it independently. Subscription submissions use an isolated run store
in the Cloud checkout under ignored dist/morning. No API credentials, private
prompts, logs or run files go into either branch. New delivered boards and
their slot, date and run IDs are durable in Git. Temporary draft and audit
artifacts are local to that run and can disappear with its checkout.

Do not delete claims or regenerate on failure. If the job stops, inspect both
remote tips before deciding whether delivery occurred. An unconfirmed push is
not permission to retry. Preserve any remaining checkout for reconciliation.
A failed deployment after a successful push can be retried by dispatching
[the Pages workflow](https://github.com/maxrowe1031-ROTN/ASTO/actions/workflows/asto.yml)
on main. Recheck the live content after deployment. Pause the hosted task to
stop generation. The existing dated queue continues independently.
