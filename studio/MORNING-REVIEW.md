# Automatic daily publishing policy

## Current override — no additional API spending

On December 17, Max clarified that he wants no additional API costs. The cloud
generation schedule and paid workflow step are disabled. The Mac generator stays
paused. Do not add API credentials, reactivate paid generation, or treat older
authorization below as permission to incur new API costs. GitHub still deploys
existing public content on pushes or manual dispatch; the saved daily queue
continues revealing puzzles without the Mac through February 17, 2027. Historical
cloud setup details below describe the prepared implementation, not an active
paid generator. A no-additional-API-cost replenishment method remains unresolved.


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

## Cloud execution (December 17, 2026)

Max authorized running generation and publication without his Mac. The production
scheduler is `.github/workflows/asto.yml`: GitHub-hosted Linux, daily 06:30
America/Denver. Pause the old `asto-morning-puzzle-review` Mac heartbeat at cutover;
never leave both schedulers active. Preserve its identity for optional rollback.
An old queued Mac prompt must stop when that heartbeat is paused. Do not change
Max's calendar event or expose the local Studio.

`tools/cloud-publish.js` uses the workflow creation date in Denver, fixed for the
invocation. Generation and public writes require the same date between 06:25
and **07:30 exclusive**. The existing pipeline checks before every paid request,
including retries. An in-flight request may finish and its artifacts may be saved
past the cutoff; no new paid request or public push may start then. Never backfill
missed dates or automatically resume expired runs. Push/manual-dispatch workflows
only validate and deploy existing content; they do not generate paid candidates.

Each eligible day has exactly `morning-YYYY-MM-DD-1` and `-2`. A durable claim on
the separate `automation-state` branch must be pushed before each paid run.
Claimed slots are never purchased again on reruns, even after runner interruption.
No replacements or extra retries beyond the existing pipeline limits. Existing
archived slots also prevent duplicate generation. A failed slot stays held.

Private artifacts are restored through run-store into a temporary isolated folder.
AES-256-GCM encrypted snapshots are saved every minute during generation and on
completion to `automation-state`; original local runs remain untouched. Abrupt
runner loss can lose the last minute of artifacts but cannot cause a repeat buy.
The branch contains only encrypted snapshots, a minimal slot ledger and README.
Never commit plaintext run records, logs, credentials or environment files. The
public Pages artifact is built with an explicit public-file allowlist.

Required GitHub repository secrets:
- `ANTHROPIC_API_KEY`: entered directly by Max in GitHub's encrypted secrets UI.
- `ASTO_STATE_KEY`: a random base64-encoded 32-byte encryption key installed during
  migration. Do not replace it without re-encrypting every saved snapshot.

Use only `GITHUB_TOKEN` for the repository and Pages deployment. Keep default
branch protections and required checks; never bypass or force-push. Tests and the
schedule validator must pass before public content is committed. If main moves,
the push fails safely and encrypted pending boards can be delivered next morning.
The workflow builds/deploys the current queue even if generation fails. Verify
Actions and the live site before claiming delivery.

Daily Gmail review/publishing emails are retired with the Mac heartbeat. Cloud
jobs write GitHub Actions summaries and report failures through workflow status;
GitHub notification delivery depends on Max's account settings. No new email
service or credentials are configured. Existing emails and boards are preserved.
The queued site reveals one puzzle daily without any running Studio or Mac.

See `docs/cloud-publishing.md` for setup, verification and recovery.
