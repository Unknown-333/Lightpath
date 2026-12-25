# Suite v2, Step 6: rule for a retest from a signed-in start

Status: **approved by the owner 2026-12-25 09:05 NPT ("move forward with step 6"), cap 20 test credits.** He approved this file as drafted. Anything changed after his approval goes in "Changes after approval" at the end, with its date and reason.

## What it tests

In Step 4 and Step 5 no `run_action` call reached the step a bug is on. Every `with` run spent its first steps on tududi's sign-in page (Step 5: past sign-in 0 of 9; `results/2026-12-24-step5.md`). D-170 adds `run.mjs --signed-in`. Before the agent starts, the harness resets the trial's database and signs in as the seeded dev user. Then `lightpath dev` opens the `with` arm's saved profile signed in, as README tells a user to set it up (`lightpath login`, D-163). D-169 (main `ddfd64d`) also changed how `fill` targets resolve on sign-in forms. The agent doesn't need that here, but it is in the tested build.

Step 6 asks one question: from a signed-in start, does the `with` agent call `run_action` on the bug's step, and what happens to fixes and steps against `without`?

## Bugs and arms

- Bugs: v01, v04, v08, the three Step 5 bugs, all tududi. They were picked after Step 4, so the pick is post-hoc. v01's fix is public.
- Arms: `without` and `with` only. The `browser` arm is left out: its chrome-devtools MCP runs `--isolated`, so its browser would start signed out (D-170).
- What is the same for both arms: the database at the agent's start (reset, then one signed-in session for the dev user with the welcome screen done). Only the `with` arm's browser starts signed in. `without` has no browser. Both runs get the same prompt, tools, deny rules and checks. Nothing tells the agent it is signed in.
- 3 runs per bug per arm, 18 runs. Order per bug: without 1, with 1, without 2, with 2, without 3, with 3.

## Fixed setup

- `node bench/agent-suite/run.mjs --suite v2 --signed-in --bug <id> --condition <arm> --run <n> --max-steps 12 --fresh`, model `claude-sonnet-5.5`, effort `medium`, kiro-cli 2.37.0 (the same binary as Step 5), Windows. The 15-minute limit, backend wait, scoring and void rules are Step 5's.
- Void, added by D-170: a signed-in start that fails (the current user is not `dev@tududi.test`), or a profile folder or lock left after the trial, is harness void. A void run is rerun once; a second void counts as not correct (as in Step 5).
- Tested build: the commit that holds D-170 when the owner approves. It is recorded under "Changes after approval" before the first run. The dry run passed on `8366d7e` (`results/2026-12-25-signed-in-dry.txt`).
- Raw lines: `results/<date>-step6.jsonl`. Result: `results/<date>-step6.md`.

## Measures (defined before running)

From each run's `tool-calls.json`, not counting `tool_load` and `tool_search`:

1. **Bug-step rate** (`with` only): runs with at least one `run_action` on the step the user's report names (not sign-in, not navigation). Step 5: 0 of 9.
2. **First-call rate** (`with` only): runs whose first call is `run_action`. Step 5: 9 of 9.
3. **Fix rate** per bug and arm.
4. **Mean steps** per bug and arm (min-max, sd). A capped run counts 12.
5. Credits and estimated tokens per run and in total, and Lightpath calls per tool.

How to read it, written now: 9 runs per arm can't show that Lightpath helps. If the owner wants a "helps / no gain / inconclusive" call, he sets its numbers here before approving: a fix rate at least X of 9 higher, or the same fix rate with at least Y% fewer mean steps. Without those numbers, the result is described only.

## Spend

- Proposed hard cap: **20 test credits** for the 18 runs. Step 5 used 17.76 for the same bugs and arms. The owner sets the number.
- Capped runs report no credits. They are estimated at 1.381e-4 credits per estimated token, as in Steps 4 and 5.
- Before each run, the driver stops and reports if the total so far plus the largest run so far (at least 1.5) would pass the cap, or if one run cost over 3 credits.
- Lead and worker session credits are reported apart.

## Limits stated with the result

3 post-hoc bugs, 3 runs per bug per arm, one model, one agent, Windows only, v01's fix public. The `browser` arm is left out. The two arms differ in one more way than Lightpath: only `with` has a browser that starts signed in. `without` never had a browser.

## Changes after approval

- 2026-12-25, before the first run: tested build is main `83fc495` (holds D-169 `ddfd64d` and D-170 `7253c96`; branch `bench/step6-results` starts there). `run.mjs` packs `packages/` from this commit for every `with` run.
- 2026-12-25, before the first run: agent binary is kiro-cli 2.37.0 (`kiro-cli --version` → `kiro-cli 2.37.0`; `kiro-cli.exe` SHA-256 starts `4096F26424F15031`), the same 2.37.0 build Step 5 used. Node v24.13.0, Windows.
- Nothing else in the rule changed.
- 2026-12-25, after the runs (a fact, not a change): `run.mjs` packs from the worktree's HEAD, so `with` lines name `f20f54a` (5 runs) or `b49ab83` (4 runs, after a raw-lines checkpoint commit). Both change only `bench/`; `git diff 83fc495 b49ab83 -- packages` is empty.
