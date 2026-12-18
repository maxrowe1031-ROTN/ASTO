# ASTO cloud publishing

## Current override — no additional API spending

On December 17, Max clarified that he wants no additional API costs. The cloud
generation schedule and paid workflow step are disabled. The Mac generator stays
paused. Do not add API credentials, reactivate paid generation, or treat older
authorization below as permission to incur new API costs. GitHub still deploys
existing public content on pushes or manual dispatch; the saved daily queue
continues revealing puzzles without the Mac through February 17, 2027. Historical
cloud setup details below describe the prepared implementation, not an active
paid generator. A no-additional-API-cost replenishment method remains unresolved.


GitHub Actions runs the existing two-candidate pipeline daily at 06:30 Denver time.
The public website consumes the dated queue independently of any running computer.

## One-time setup

1. Add `ANTHROPIC_API_KEY` to repository Actions secrets at
   https://github.com/maxrowe1031-ROTN/ASTO/settings/secrets/actions.
   Paste it directly in GitHub, never in a chat, repository file, or workflow log.
2. Migration installs `ASTO_STATE_KEY` and an encrypted historical snapshot on
   `automation-state`. Keep the key unchanged; losing it makes those snapshots
   unreadable. Local originals are preserved separately on Max's Mac.
3. Pages must use **GitHub Actions** as its build source, keeping www.playasto.com.
4. After a successful nonpaid workflow deployment, pause the old Mac heartbeat
   before enabling the API key. Only one daily generator may be active. The existing
   public queue continues releasing daily while the key is pending.

Manual workflow dispatch is a safe deployment check and never buys puzzles.
The first scheduled run after setup verifies real cloud generation. Watch it at
https://github.com/maxrowe1031-ROTN/ASTO/actions/workflows/asto.yml.

## Normal behavior

- Two daily slots maximum; bounded existing revision attempts and paid pipeline.
- Valid complete boards are automatically queued behind existing published boards.
- Invalid boards, unresolved editorial requests, and interrupted slots remain held.
- No approval emails. Workflow summaries show queued/failed counts and the site link.
- Generation ends at 07:30 Denver; delayed or missed runs are skipped without catch-up.
- GitHub schedules are best effort. The existing queue protects daily availability.

## Recovery

Do not delete ledger entries to retry a failed paid slot. Do not rotate the state
key independently. Never print decrypted snapshots or pipeline logs in public
Actions output. State snapshots are authenticated encrypted JSON/gzip; restore
through `decryptState` and run-store's `importRun` into an empty private folder.
The initial bootstrap and per-day snapshots are cumulative by run ID, newest wins.

A failed public push keeps its board in encrypted pending state. The next eligible
morning can deliver it before generating new slots. Tests or a date conflict stop
delivery safely; investigate without deleting existing public boards. Any missing
or inconsistent publication audit requires manual repair, never a replacement buy.

To roll back to the Mac scheduler, first disable the cloud schedule and restore
cloud run history privately through the store, then reactivate the old heartbeat.
Never run both schedulers or regenerate already claimed slots.

## Migration verification — December 17, 2026

Workflow run 50191420891 passed on GitHub: 238 private runs restored successfully,
all 1,916 tests passed, and the public Pages deployment completed. The live-site
comparison matched. The Mac heartbeat was then paused through its supported API.
ANTHROPIC_API_KEY remains the one-time user setup requirement; no paid cloud
request was made during migration. Existing public coverage ends February 17, 2027.
