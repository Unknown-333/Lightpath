# Suite v2, Step 5: pre-registered rule for a small wording retest

Status: **approved by the owner as written (option A), 2026-12-24**, after this file was pushed at `664de34` and before any Step 5 run. His round-9 rule: no benchmark run before he approves the decision rule. This file is committed and pushed before any Step 5 run; any change after his approval is listed at the end with its date and reason.

## What it tests

D-160 rewrites the agent texts (the `run_action` description, the server instructions and the `lightpath init` AGENTS.md block). D-134's text already said "reproduce it with run_action before searching files", and Step 4 ran with it (`results/2026-11-05-step4.md`). In Step 4's `with` runs on v01, v04 and v08:

| Bug | `with` runs whose first call (after `tool_load`) was `run_action` | `with` runs with a `run_action` past sign-in | Fixed  | Mean steps        |
| --- | ----------------------------------------------------------------- | -------------------------------------------- | ------ | ----------------- |
| v01 | 1 of 3                                                            | 0 of 3                                       | 3 of 3 | 8.3               |
| v04 | 0 of 3                                                            | 0 of 3                                       | 3 of 3 | 8.0               |
| v08 | 3 of 3                                                            | 0 of 3                                       | 0 of 3 | 12.0 (all capped) |
| All | 4 of 9                                                            | 0 of 9                                       | 6 of 9 | 9.4               |

(Counted from each run's `tool-calls.json` in `step4-trials/_runs/`. A capped run counts 12 steps, as in Step 4.)

Step 5 asks one narrow question: with the D-160 texts, does the agent start with `run_action` and go on past sign-in more often on these bugs, and what does that do to steps? It cannot show that Lightpath helps.

## Bugs and why

- **v01, v04**: the two bugs where Step 4's `with` agent skipped `run_action` most (1 of 3, 0 of 3). Their transcripts give the reason D-160 answers ("reproducing ... would take several steps", "seems to require database changes").
- **v08**: the agent called `run_action` first in 3 of 3, but only to sign in, then searched files. D-160 adds "through X, then read X's trace", so v08 tests that clause.
- These three were picked from Step 4's results, so the pick is post-hoc. Fix rate is at its ceiling on v01 and v04 (3 of 3 `with`) and at 0 on v08, so fix rate is not expected to move and is described only.
- Not included: the other 9 bugs (cost), and v09 the control (the owner may add it; see the ask).

## Fixed setup

- Per bug: 3 fresh `without` runs and 3 `with` runs, 18 runs in all. Order per bug: without 1, with 1, without 2, with 2, without 3, with 3. The `without` arm is rerun because Step 4 was run 7 weeks earlier; it is not changed in any way.
- Same as Step 4: `run.mjs --suite v2 --max-steps 12 --fresh`, model `claude-sonnet-5.5`, effort `medium`, kiro-cli 2.37.0 (`LP_KIRO_CLI` = `C:\Users\user\lightpath-trials\tools\kiro-cli-2.37.0\LocalApp\Kiro-Cli\kiro-cli.exe`), the same prompts, tools, deny rules, 15-minute limit, backend wait and void rules as `STEP4-RULE.md`.
- Lightpath (`with`) = the workspace build of main at the first commit that has the D-160 texts, packed by `run.mjs` (D-130). The result names that commit and lists every file under `packages/` that differs from Step 4's packed build (`9e86616`), so other changes in the build (such as W1's browser and settle changes, if merged first) are stated, not hidden.
- Raw lines: `results/<date>-step5.jsonl`. Result: `results/<date>-step5.md`.

## Measures (defined before running)

From each run's `tool-calls.json`, `tool_load` and `tool_search` calls are not "first calls":

1. **First-call rate** (`with` only): runs whose first call is `run_action`. Step 4: 4 of 9.
2. **Past-sign-in rate** (`with` only): runs with at least one `run_action` whose target is not the sign-in button. Step 4: 0 of 9.
3. **Mean steps** per bug and arm (min-max, sd), `with` against the fresh `without` and against Step 4's `with`.
4. **Fix rate**: reported per bug and arm, described only.
5. Credits and tokens per run and in total; Lightpath tool calls per tool.

How to read it, written now: these are 9 `with` runs and 9 `without` runs. The result is descriptive, not proof. It may say "the first-call rate went from 4 of 9 to N of 9", and nothing about "helps", "no gain" or fix rate beyond the counts. A rise in the first-call or past-sign-in rate with more mean steps is reported as that: more Lightpath calls cost steps.

## Spend

- Hard cap: **20 test credits** for all 18 runs. Step 4's credits for these bugs and arms were 16.58 (v01 2.91 + 2.23, v04 3.39 + 2.13, v08 2.71 + 3.21).
- Runs stopped at the step cap report no credits. Their credits are estimated from their tokens at **1.381e-4 credits per estimated token**, as in Step 4 and the difficulty check. The result says which credits are reported and which are estimated.
- Before each run: stop, and report, if the total so far plus the largest single run so far (at least 1.5) would pass 20, or if one run cost over 3 credits. Runs already done are reported as they are; nothing is rerun to replace them unless void.
- Lead and worker session credits are not in this number and are reported apart.

## Limits stated with the result

3 bugs picked after Step 4, 3 runs per bug per arm, one model, one agent (kiro-cli), Windows only. v01's fix is public, so the model may have seen it. Capped runs' credits are estimates.

## Changes after approval

- 2026-12-24, conductor's ruling: the first 5 run attempts (v01 `without` 1 twice, v01 `with` 1 twice, v01 `without` 2) never reached the model. Each kiro-cli run exited 1 on `HTTP 403 AccessDeniedException` ("User is not authorized to make this call"), and `kiro-cli chat --list-models` failed the same way. They count as harness void from a sign-in outage, not as the rule's one rerun of a void run. They used no reported credits. Their lines are kept outside the repo (`goal/step5-raw/outage-2026-12-24.jsonl`) and are reported with the result. All 18 runs start fresh after the owner signs in to kiro-cli again. No other rule text changed. (The title and status line also say "approved" now.)
- 2026-12-24, tested build: all 18 runs test the PR head `2a20972` (main at `2d46995`, with W1's D-158 and D-159, merged into the D-160 branch; only `CHANGELOG.md` and `decisions.md` had conflicts). `run.mjs` packs that commit for every `with` run. The sign-in check passed at 15:07 NPT and the runs started at 15:08 NPT. This line was written at about 15:25 NPT, after 3 runs had finished, when the conductor asked for the head to be recorded before the first run; it records what was already fixed, and nothing in the runs changed. Main's later PR #85 (D-161, Playwright MCP) is not in the tested build: it changes no file under `packages/mcp/`, and its AGENTS.md line is written only by `init --with-playwright`, which the trials don't use, so the agent sees the same texts. #85 is merged into the PR after the 18 runs.
