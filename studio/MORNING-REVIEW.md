# Automatic daily publishing policy

## Subscription only, December 17, 2026

Max authorized automatic publication without manual approval. Only an actual
hosted ChatGPT/Codex task with included usage may author candidates. No model
APIs, paid credits, API credentials, external generators, local machines, Mac
heartbeat, email, calendar changes or exposed Studio. Never use studio/run.js
or the retired paid runner. Stop on an unavailable subscription or tool.
Activation and recovery are described in ../docs/cloud-publishing.md.

### Daily task

1. Confirm the execution provider is Cloud, use a fresh Linux clone of
   https://github.com/maxrowe1031-ROTN/ASTO.git on main, Node 24, no dependencies.
   Fix the date from the scheduled occurrence in America/Denver. Run only for
   that date, from 06:25 until 07:30 exclusive, normally at 06:30. No catch-up.
2. Before drafting, run `node tools/subscription.js claim YYYY-MM-DD` with that
   date. Only author slots in the returned JSON array, in order. Stop if empty
   or on any error. Never repeat a slot, even if a run was interrupted.
3. Read recent titles in puzzles/index.json and the editorial rules in
   studio/corpus. Write one original candidate per claimed slot yourself.
   Use distinct subjects, concise inviting titles, four analogies of increasing
   difficulty, 16 distinct tiles, a clear parallel relationship in each direction,
   and tempting near misses without defensible alternative solutions. Check facts,
   solve it blind, then review explanations and all definitions for answer leaks.
   Hold weak, disputed, rejected, archived, mock or incomplete material. Never
   generate replacements or use prior Studio artifacts as new submissions.
4. Put a JSON array in ignored `dist/boards.json`. Each entry is null for a hold,
   or an object with only the following fields.
   - `title` is a short string.
   - `sets` contains four objects in Green, Yellow, Red, Black order. Each has
     only `pairs` (two ordered two-string arrays), `relationshipLabel` and
     `explanation`. Explain both halves of the analogy.
   - `definitions` maps all sixteen exact tiles to plain nonempty meanings.
   - Optional `glossary` is one object with `word` and `definition`.
5. Run `node tools/subscription.js publish dist/boards.json` once in the same
   clone. This runs the Studio checks, queues eligible boards, runs npm test
   and npm run check-schedule, checks staged paths and pushes main and the
   ledger together. Never force, override the clock, retry failed generation,
   or commit anything separately. If a check fails, preserve the checkout.
6. Confirm the matching GitHub Actions run and Pages deployment. Use
   `NODE_USE_ENV_PROXY=1 NODE_USE_SYSTEM_CA=1 npm run check-deploy -- SLUG ...`
   with every returned public slug. Allow time for Pages propagation. Report
   held slots, release dates, commit and verification evidence or specific
   failure. A queued file alone does not prove deployment.

### Isolated rehearsal

When explicitly testing, skip the production claim and publish commands.
Author two original candidates using the same format and run only
`node tools/subscription.js rehearse dist/boards.json`. Never send rehearsal
boards, Studio records or logs to GitHub.

## Publication authority (December 17, 2026)

Max authorized publishing the complete backlog and automatically publishing future
puzzles without his approval. This supersedes older prompts prohibiting approval,
publication, commits, pushes and deployment for this task. Human review is optional.
Keep schema, board-integrity, bounded generation and content tests as hard checks.
Do not publish rejected, archived, mock, incomplete or invalid boards.

The December 17 backlog release is an explicit one-time publication of saved boards,
not catch-up generation. The live site reveals one queued puzzle per calendar day.
Keep the two-candidate cap and 06:30 Denver schedule.

For manual recovery only, use `node tools/auto-publish.js` to preview eligible saved runs. Use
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
