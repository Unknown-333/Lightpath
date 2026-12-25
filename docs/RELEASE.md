# Releasing Lightpath

A checklist for the owner. Agents prepare a release; only the owner publishes. Keep every token in a password manager: never in chat, a file, or the repo.

Commands are PowerShell on Windows. If `pnpm` isn't on `PATH`, run `corepack enable` once, or start each shell with `$env:PATH = "$env:LOCALAPPDATA\corepack-shims;$env:PATH"`.

Steps 1 to 7 are how 0.0.1 went out. For 0.0.2, follow [Releasing 0.0.2](#releasing-002). For 0.1.0, follow [Releasing 0.1.0](#releasing-010). For 0.1.1, follow [Releasing 0.1.1](#releasing-011) at the end.

## What 0.0.1 publishes

| Registry            | Name                                                                            | Account                                         |
| ------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------- |
| npm                 | 7 packages under `@lightpath-dev/`                                              | `unknown-333`, owner of the `lightpath-dev` org |
| VS Code Marketplace | `lightpath-dev.lightpath-vscode`                                                | publisher `lightpath-dev` (D-066)               |
| PyPI                | `lightpath-agent` 0.0.1: already published on 2026-10-28 (D-065), nothing to do |                                                 |

## 1. Start from a clean clone of main

The release PR is merged and every CI check on `main` is green. Then:

```powershell
git clone https://github.com/Unknown-333/Lightpath.git lightpath-publish
cd lightpath-publish
pnpm install --frozen-lockfile
pnpm check
pnpm build
```

A fresh clone, not your working checkout: `pnpm publish` refuses to run unless the tree is clean, the branch is `main`, and it is up to date with `origin`. Untracked scratch files such as `day1.tmp` count as a dirty tree.

## 2. Test what users will install

Pack the 7 packages and install them into a copy of the example shop outside the repo, in a folder whose path has a space:

```powershell
$tgz = "$env:TEMP\lightpath-0.0.1\tgz"
$shop = "$env:TEMP\lightpath-0.0.1\fresh install\my shop"
New-Item -ItemType Directory -Force $tgz, $shop | Out-Null
foreach ($p in 'protocol', 'core', 'node-agent', 'browser', 'daemon', 'mcp', 'cli') {
  Push-Location "packages\$p"; pnpm pack --pack-destination $tgz; Pop-Location
}
tar -xOf "$tgz\lightpath-dev-cli-0.0.1.tgz" package/package.json | Select-String workspace   # must print nothing
```

Copy the shop without `node_modules`, `dist` and `.lightpath`, and make it self-contained: its tsconfig files extend `../../tsconfig.base.json`, which exists only in the repo. Change the copy, never `examples/shop`.

```powershell
Copy-Item examples\shop\* $shop -Recurse -Exclude node_modules, dist, .lightpath
Copy-Item tsconfig.base.json $shop
foreach ($f in 'tsconfig.json', 'tsconfig.server.json') {
  $file = Join-Path $shop $f
  (Get-Content $file -Raw).Replace('"../../tsconfig.base.json"', '"./tsconfig.base.json"') | Set-Content $file -NoNewline
}
cd $shop
npm install
npm install -D (Get-ChildItem $tgz\*.tgz).FullName
```

Then check, in `my shop`:

| Step                                                          | Expected                                                                                    |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `npx lightpath --version`                                     | `lightpath/0.0.1 ...`                                                                       |
| `npx lightpath doctor`                                        | five ✓                                                                                      |
| `npx lightpath dev -- node dev.mjs`                           | Chrome opens on the shop. If the product list is empty, reload the page once (see below)    |
| Add to cart, then Checkout                                    | the terminal's Checkout trace lists `src/Cart.tsx` and `server/routes/orders.ts` with lines |
| Reload the page, Add to cart, Checkout                        | the same files and lines again, no `no-source` (D-101)                                      |
| `npx lightpath doctor` in `my shop\src`, in a second terminal | `running on port ..., pid ... (started in ...\my shop)` (D-102)                             |

Stop `lightpath dev` with Ctrl+C.

## 3. Test the VS Code package

```powershell
pnpm --filter lightpath-vscode exec vsce package
$env:LIGHTPATH_VSCODE_VSIX = "$PWD\extensions\vscode\lightpath-vscode-0.0.1.vsix"
pnpm test:vscode
Remove-Item Env:LIGHTPATH_VSCODE_VSIX
```

Expected: `extension 0.0.1 from ...\Temp\lightpath-vscode-...\extensions\lightpath-dev.lightpath-vscode-0.0.1`, then `VS CODE TEST PASSED`. With the variable set, the test installs the `.vsix` into a throwaway profile and tests that copy (D-103). Without it, it tests the source folder. The `.vsix` holds 6 files, about 100 KB. Don't commit it (`*.vsix` is ignored).

## 4. Publish to npm

```powershell
npm login                      # as unknown-333, in the browser
npm whoami                     # must print unknown-333
npm org ls lightpath-dev       # unknown-333 must be listed as owner
pnpm -r --filter "./packages/*" publish --dry-run   # shows the 7 tarballs, sends nothing
```

Then publish in this order. Each package depends only on packages above it, so the CLI goes last and `npx @lightpath-dev/cli` never meets a missing dependency:

```powershell
pnpm --filter @lightpath-dev/protocol publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/node-agent publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/core publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/browser publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/daemon publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/mcp publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/cli publish --publish-wait-timeout 600000
```

- Use `pnpm publish`, not `npm publish`. pnpm replaces each `workspace:*` dependency with `0.0.1`; plain `npm publish` in a package folder ships `workspace:*` as written, and nobody can install the package.
- `--publish-wait-timeout` waits until npm serves the new version (npm scans each upload first), so the next package finds its dependency.
- With two-factor authentication pnpm asks for the one-time code, or pass `--otp <code>`.
- `publishConfig.access` is `public` in every package (D-099), so the scoped packages are public on the first publish.
- npm accepts each version once, even after an unpublish. If a publish fails halfway, fix the cause and continue with the packages not yet published; never publish a version twice.

Check:

```powershell
npm view @lightpath-dev/cli@0.0.1 dependencies   # every @lightpath-dev/* entry is 0.0.1
cd $env:TEMP; npx -y @lightpath-dev/cli@0.0.1 --version
```

## 5. Publish to the VS Code Marketplace

```powershell
pnpm --filter lightpath-vscode exec vsce login lightpath-dev
pnpm --filter lightpath-vscode exec vsce publish --packagePath lightpath-vscode-0.0.1.vsix
```

`vsce login` asks for a personal access token from Azure DevOps (scope Marketplace: Manage) and keeps it in your system's credential store. `--packagePath` publishes the exact `.vsix` that step 3 tested. The listing appears at [marketplace.visualstudio.com](https://marketplace.visualstudio.com/items?itemName=lightpath-dev.lightpath-vscode) after the Marketplace's own checks, usually within minutes.

## 6. PyPI

`lightpath-agent` 0.0.1 was uploaded on 2026-10-28 at 19:21 UTC, after the last change to `agents/python` (d922587). PyPI accepts each file name once, so 0.0.1 has nothing to upload: `twine upload` would answer `400 File already exists`. For the next Python release:

```powershell
cd agents\python
# set the new version in pyproject.toml and in src\lightpath_agent\__init__.py (__version__)
Remove-Item -Recurse -Force dist   # dist\* still holds the 0.0.1 files
python -m build
python -m twine check dist/*
python -m twine upload dist/*      # user __token__, with a token scoped to the lightpath-agent project
```

## 7. After publishing

```powershell
git tag -a v0.0.1 -m "Lightpath 0.0.1"
git push origin v0.0.1
```

Then change the `0.0.1` heading in `CHANGELOG.md` from "not published yet" to the publish date, in a small PR.

## What the 0.0.1 checks found

- A first `lightpath dev` in a fresh install reloads the page once (Vite optimizes its dependencies), and every reload lost the frontend files. Fixed before release (D-101); step 2 reloads on purpose to keep it fixed.
- `lightpath doctor` in a subfolder disagreed with `lightpath mcp` about whether the daemon runs. Fixed (D-102).
- The example shop's `dev.mjs` starts Vite and the API at the same time. When the browser opens before the API listens, the product list stays empty until a reload. The same race makes the first `pnpm e2e` or `pnpm test:vscode` after a build time out now and then on the product list; a second run passes.
- `pnpm test:vscode` tests the source folder unless `LIGHTPATH_VSCODE_VSIX` names a `.vsix` (D-103).


## Releasing 0.0.2

0.0.2 publishes 2 npm packages: `@lightpath-dev/browser` (the D-105 fix) and `@lightpath-dev/cli` (its npm page README, and it needs browser 0.0.2). Everything else stays at 0.0.1 (D-107):

| Stays at 0.0.1                                                   | Why                                                                                                                                                   |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@lightpath-dev/protocol`, `core`, `node-agent`, `daemon`, `mcp` | No file they ship changed since `v0.0.1`                                                                                                              |
| VS Code extension `lightpath-dev.lightpath-vscode`               | Not republished: nothing in `extensions/vscode` changed since `v0.0.1`, and it bundles only `core` and `protocol` (D-100), which didn't change either |
| `lightpath-agent` (PyPI)                                         | Nothing in `agents/python` changed                                                                                                                    |

The release PR is merged and every CI check on `main` is green. Then, in a new PowerShell window:

```powershell
$env:PATH = "$env:LOCALAPPDATA\corepack-shims;$env:PATH"
cd $HOME\Desktop\lightpath-publish
git switch main
git pull
git status                     # must say "nothing to commit, working tree clean"
pnpm install --frozen-lockfile
pnpm check
pnpm build
npm whoami                     # must print unknown-333; if not, run npm login first
pnpm -r --filter @lightpath-dev/browser --filter @lightpath-dev/cli publish --dry-run   # shows the 2 tarballs, sends nothing
```

The dry run must list `@lightpath-dev/browser@0.0.2` and `@lightpath-dev/cli@0.0.2` and nothing else. Then publish browser first, then cli. The cli's `package.json` names browser `0.0.2`, so npm must serve browser 0.0.2 before anyone installs cli 0.0.2:

```powershell
pnpm --filter @lightpath-dev/browser publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/cli publish --publish-wait-timeout 600000
```

What 0.0.1 taught: each publish asks for the security key. If you tick "don't ask again for 5 minutes", the wait after a publish (`--publish-wait-timeout`, while npm scans the upload) can use up those 5 minutes, so the cli publish may ask for the key again. Have the key ready for both.

Check:

```powershell
npm view @lightpath-dev/cli@0.0.2 dependencies   # @lightpath-dev/browser 0.0.2; daemon, mcp, node-agent, protocol 0.0.1
cd $env:TEMP; npx -y @lightpath-dev/cli@0.0.2 --version   # lightpath/0.0.2 ...
```

Then tag the release:

```powershell
cd $HOME\Desktop\lightpath-publish
git tag -a v0.0.2 -m "Lightpath 0.0.2"
git push origin v0.0.2
```

Then change the `0.0.2` heading in `CHANGELOG.md` from "not published yet" to the publish date, in a small PR.

What the 0.0.2 checks found: the 2 packed tarballs, installed with the 0.0.1 packages from npm into a copy of the shop (step 2's copy and tsconfig fix), print `lightpath/0.0.2`, pass `lightpath doctor`, and both Checkout traces, before and after a reload, list `src/Cart.tsx` and `server/routes/orders.ts` with lines.

## Releasing 0.1.0

0.1.0 publishes all 7 npm packages (D-133). The VS Code extension stays at 0.0.1 on the Marketplace, which still reads 0.1.0 traces (D-137). `lightpath-agent` (PyPI) stays at 0.0.1: nothing in `agents/python` changed.

| Moves to 0.1.0                                                            | Why                                                                                                                           |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `protocol`, `core`, `node-agent`, `browser`, `daemon`, `mcp`, `cli` (npm) | Each one's shipped code changed since `v0.0.2` (run_action, compact output, init, errors, auto-start, redaction, run_request) |

| Stays                                                       | Why                                                                                      |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| VS Code extension `lightpath-dev.lightpath-vscode` at 0.0.1 | The owner's priority is the MCP for agents; republishing brings no editor change (D-137) |
| `lightpath-agent` (PyPI) at 0.0.1                           | Nothing in `agents/python` changed                                                       |

The benchmark result is in the 0.1.0 entry of `CHANGELOG.md` and in the README.

### 1. Sync the clean clone

The release PR is merged into `main` and every CI check on `main` is green. Then, in a new PowerShell window:

```powershell
$env:PATH = "$env:LOCALAPPDATA\corepack-shims;$env:PATH"
cd $HOME\Desktop\lightpath-publish
git switch main
git pull
git status                     # must say "nothing to commit, working tree clean"
pnpm install --frozen-lockfile
pnpm check
pnpm build
pnpm bundle
npm whoami                     # must print unknown-333; if not, run npm login first
pnpm -r --filter "./packages/*" publish --dry-run   # shows the 7 tarballs at 0.1.0, sends nothing
```

The dry run must list exactly these 7, each at `0.1.0`: `@lightpath-dev/protocol`, `node-agent`, `core`, `browser`, `daemon`, `mcp`, `cli`.

### 2. Publish to npm, in dependency order

Each package depends only on packages above it, so the cli goes last and `npx @lightpath-dev/cli@0.1.0` never meets a missing dependency. Have the security key ready for every line: the wait after one publish can outlast a "don't ask again for 5 minutes" choice.

```powershell
pnpm --filter @lightpath-dev/protocol publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/node-agent publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/core publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/browser publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/daemon publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/mcp publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/cli publish --publish-wait-timeout 600000
```

If one fails, fix the cause and go on with the ones not yet published. npm accepts each version once; never publish a version twice.

### 3. Check what npm serves

```powershell
npm view @lightpath-dev/cli@0.1.0 dependencies   # every @lightpath-dev/* entry is 0.1.0
npm view @lightpath-dev/cli@0.1.0 mcpName        # io.github.Unknown-333/lightpath
cd $env:TEMP; npx -y @lightpath-dev/cli@0.1.0 --version   # lightpath/0.1.0 ...
```

### 4. Tag the release

```powershell
cd $HOME\Desktop\lightpath-publish
git tag -a v0.1.0 -m "Lightpath 0.1.0"
git push origin v0.1.0
```

### 5. After publishing

Change the `0.1.0` heading in `CHANGELOG.md` from "TBD (not published yet)" to the publish date, in a small PR. Then the MCP Registry entry can go up ([docs/launch/awesome-mcp.md](launch/awesome-mcp.md)): it reads `mcpName` from the published cli.

What the 0.1.0 checks found: see "Install test" in the release prep PR. The 7 packed tarballs, installed together into a fresh folder outside the repo, print `lightpath/0.1.0`, and `lightpath init --agent kiro` and `lightpath doctor` run there.

## Releasing 0.1.1

0.1.1 publishes 3 npm packages: `@lightpath-dev/browser`, `@lightpath-dev/mcp` and `@lightpath-dev/cli`. The other 4 stay at 0.1.0, because their tarballs are byte for byte the same as 0.1.0's (D-107, D-148).

| Moves to 0.1.1           | Why                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------ |
| `@lightpath-dev/browser` | Fix 1 (sign-in pages, D-139) and the `press` key (D-140) in `dist/target.js`                     |
| `@lightpath-dev/mcp`     | Fixes 2 to 6 (D-140 to D-144), `includeCode` and the source redaction fix (D-145, D-146)         |
| `@lightpath-dev/cli`     | The `lightpath init` fix-check line (D-144), the npm page README, and it needs browser/mcp 0.1.1 |

| Stays                                                       | Why                                                                                                                                    |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `@lightpath-dev/protocol`, `core`, `node-agent`, `daemon`   | Packed from `main`, each tarball is identical to the 0.1.0 one on npm                                                                  |
| VS Code extension `lightpath-dev.lightpath-vscode` at 0.0.1 | Not republished (D-137). Its icon (`extensions/vscode/media/icon.png`) changed in the repo only, so the Marketplace keeps the old look |
| `lightpath-agent` (PyPI) at 0.0.1                           | Nothing in `agents/python` changed                                                                                                     |

Publishing must run in a real interactive terminal: a PowerShell window you type in. npm asks for the security key on every publish. A non-interactive shell (an agent, a script, CI) can't answer it and fails with `ERR_PNPM_OTP_NON_INTERACTIVE` or `EOTP`, as happened on the first try of 0.1.0.

### 1. Sync the clean clone

The release PR is merged into `main` and every CI check on `main` is green. Then, in a new PowerShell window:

```powershell
$env:PATH = "$env:LOCALAPPDATA\corepack-shims;$env:PATH"
cd $HOME\Desktop\lightpath-publish
git switch main
git pull
git status                     # must say "nothing to commit, working tree clean"
pnpm install --frozen-lockfile
pnpm check
pnpm build
npm whoami                     # must print unknown-333; if not, run npm login first
pnpm -r --filter @lightpath-dev/browser --filter @lightpath-dev/mcp --filter @lightpath-dev/cli publish --dry-run   # shows 3 tarballs, sends nothing
```

`pnpm bundle` isn't needed: it builds only the VS Code extension, which isn't published.

The dry run must list exactly these 3, each at `0.1.1`, and nothing else: `@lightpath-dev/browser`, `@lightpath-dev/mcp`, `@lightpath-dev/cli`.

### 2. Publish to npm, in dependency order

browser and mcp first, cli last: the cli's `package.json` names browser 0.1.1 and mcp 0.1.1, so npm must serve both before anyone installs cli 0.1.1. Have the security key ready for every line.

```powershell
pnpm --filter @lightpath-dev/browser publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/mcp publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/cli publish --publish-wait-timeout 600000
```

If one fails, fix the cause and go on with the ones not yet published. npm accepts each version once; never publish a version twice.

### 3. Check what npm serves

```powershell
npm view @lightpath-dev/cli@0.1.1 dependencies   # browser 0.1.1, mcp 0.1.1; daemon, node-agent, protocol 0.1.0
npm view @lightpath-dev/browser@0.1.1 dependencies   # core 0.1.0, protocol 0.1.0
npm view @lightpath-dev/mcp@0.1.1 dependencies   # protocol 0.1.0
npm view @lightpath-dev/cli@0.1.1 mcpName        # io.github.Unknown-333/lightpath
cd $env:TEMP; npx -y @lightpath-dev/cli@0.1.1 --version   # lightpath/0.1.1 ...
```

### 4. Tag the release

```powershell
cd $HOME\Desktop\lightpath-publish
git tag -a v0.1.1 -m "Lightpath 0.1.1"
git push origin v0.1.1
```

### 5. After publishing

Change the `0.1.1` heading in `CHANGELOG.md` from "TBD (not published yet)" to the publish date, in a small PR.

What the 0.1.1 checks found: see "Install test" in the release prep PR. The 7 tarballs packed from the release branch (3 at 0.1.1, 4 at 0.1.0), installed together into a fresh folder outside the repo, print `lightpath/0.1.1`. `lightpath init --agent kiro` writes `@lightpath-dev/cli@0.1.1` into `.kiro/settings/mcp.json`, `lightpath doctor` passes, and `tools/list` over stdio shows `includeCode` in `run_action`.

## Releasing 0.1.2

0.1.2 publishes 5 npm packages: `@lightpath-dev/protocol`, `core`, `daemon`, `mcp` and `cli`. `browser` stays at 0.1.1 and `node-agent` at 0.1.0: packed before the bump, their tarballs were identical to what npm serves (D-107, D-154).

| Moves to 0.1.2            | Why                                                             |
| ------------------------- | --------------------------------------------------------------- |
| `@lightpath-dev/protocol` | `FunctionHit.unknown` (D-153)                                   |
| `@lightpath-dev/core`     | The line rule (D-149) and lines after a call that threw (D-153) |
| `@lightpath-dev/daemon`   | Passes `unknown` into traces (D-153)                            |
| `@lightpath-dev/mcp`      | Prints `unknown: … (a call threw on or after line N)` (D-153)   |
| `@lightpath-dev/cli`      | Its `package.json` names daemon, mcp and protocol 0.1.2         |

Publish from a real interactive terminal, as for 0.1.1: npm asks for the security key on every publish.

### 1. Sync the clean clone

The release PR is merged into `main` and every CI check on `main` is green. Then:

```powershell
$env:PATH = "$env:LOCALAPPDATA\corepack-shims;$env:PATH"
cd $HOME\Desktop\lightpath-publish
git switch main
git pull
git status                     # must say "nothing to commit, working tree clean"
pnpm install --frozen-lockfile
pnpm check
pnpm accuracy                  # the trace accuracy audit: must end with ACCURACY PASSED
npm whoami                     # must print unknown-333; if not, run npm login first
pnpm -r --filter @lightpath-dev/protocol --filter @lightpath-dev/core --filter @lightpath-dev/daemon --filter @lightpath-dev/mcp --filter @lightpath-dev/cli publish --dry-run   # 5 tarballs, sends nothing
```

The dry run must list exactly these 5, each at `0.1.2`: `protocol`, `core`, `daemon`, `mcp`, `cli`.

### 2. Publish to npm, in dependency order

```powershell
pnpm --filter @lightpath-dev/protocol publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/core publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/daemon publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/mcp publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/cli publish --publish-wait-timeout 600000
```

If one fails, fix the cause and go on with the ones not yet published. Never publish a version twice.

### 3. Check what npm serves

```powershell
npm view @lightpath-dev/cli@0.1.2 dependencies      # daemon 0.1.2, mcp 0.1.2, protocol 0.1.2; browser 0.1.1, node-agent 0.1.0
npm view @lightpath-dev/daemon@0.1.2 dependencies   # core 0.1.2, protocol 0.1.2
npm view @lightpath-dev/mcp@0.1.2 dependencies      # protocol 0.1.2
npm view @lightpath-dev/core@0.1.2 dependencies     # protocol 0.1.2
cd $env:TEMP; npx -y @lightpath-dev/cli@0.1.2 --version   # lightpath/0.1.2 ...
```

### 4. Tag the release

```powershell
cd $HOME\Desktop\lightpath-publish
git tag -a v0.1.2 -m "Lightpath 0.1.2"
git push origin v0.1.2
```

### 5. After publishing

Change the `0.1.2` heading in `CHANGELOG.md` from "TBD (not published yet)" to the publish date, in a small PR.

## Releasing 0.1.3

0.1.3 publishes 2 npm packages: `@lightpath-dev/browser` and `@lightpath-dev/cli`. `protocol`, `core`, `daemon` and `mcp` stay at 0.1.2 and `node-agent` at 0.1.0: no file under them changed since `v0.1.2` (D-107, D-156).

| Moves to 0.1.3           | Why                                                                                    |
| ------------------------ | -------------------------------------------------------------------------------------- |
| `@lightpath-dev/browser` | 0.1.1 → 0.1.3: one reload when the page's data requests failed as it loaded (D-156)    |
| `@lightpath-dev/cli`     | `init --agent other` (D-155), the text-only config merge (D-151, D-152), browser 0.1.3 |

Steps 1, 4 and 5 are as for 0.1.2, with `0.1.3` in place of `0.1.2`. The dry run in step 1 is:

```powershell
pnpm -r --filter @lightpath-dev/browser --filter @lightpath-dev/cli publish --dry-run   # 2 tarballs, both 0.1.3, sends nothing
```

Publish in this order:

```powershell
pnpm --filter @lightpath-dev/browser publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/cli publish --publish-wait-timeout 600000
```

Check what npm serves:

```powershell
npm view @lightpath-dev/cli@0.1.3 dependencies   # browser 0.1.3; daemon, mcp, protocol 0.1.2; node-agent 0.1.0
cd $env:TEMP; npx -y @lightpath-dev/cli@0.1.3 --version   # lightpath/0.1.3 ...
```

## Releasing 0.1.6

0.1.6 publishes 7 npm packages: `protocol`, `node-agent`, `daemon`, `mcp`, `browser` and `cli` move to 0.1.6, and `@lightpath-dev/playwright` is published for the first time, at 0.1.6. `core` stays at 0.1.2: no file under it changed since `v0.1.5`; packed from the release branch, it differs from npm's 0.1.2 only in its `protocol` pin (D-107, D-168).

| Package                     | Why                                                                                          |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| `@lightpath-dev/protocol`   | `follow`, `TraceFollow` and `shared` (D-164, D-167)                                          |
| `@lightpath-dev/node-agent` | 0.1.0 → 0.1.6: the `shared` timer count (D-167)                                              |
| `@lightpath-dev/daemon`     | follow-up requests and `shared` in the correlator (D-164, D-167)                             |
| `@lightpath-dev/mcp`        | `follow`, the follow and shared lines, exports for `lightpath open` (D-164, D-165, D-167)    |
| `@lightpath-dev/playwright` | new: the Playwright Test fixture (D-166)                                                     |
| `@lightpath-dev/browser`    | the follow window, the `lightpath login` hint, the `SingletonLock` rule (D-163, D-164)       |
| `@lightpath-dev/cli`        | `login`, `init --profile`, `open`, `follow` in the config, the terminal lines; pins the five |

Steps 1 and 4 are as for 0.1.2, with `0.1.6` in place of `0.1.2`. The dry run in step 1 is:

```powershell
pnpm -r --filter @lightpath-dev/protocol --filter @lightpath-dev/node-agent --filter @lightpath-dev/daemon --filter @lightpath-dev/mcp --filter @lightpath-dev/playwright --filter @lightpath-dev/browser --filter @lightpath-dev/cli publish --dry-run   # 7 tarballs, all 0.1.6, sends nothing
```

Publish with `pnpm`, never `npm publish`: only pnpm turns `workspace:*` into real versions (an `npm pack` of `packages/playwright` keeps `workspace:*`). Publish in this order; `playwright` needs `protocol`, `daemon` and `mcp`, and `cli` needs all but `playwright`:

```powershell
pnpm --filter @lightpath-dev/protocol publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/node-agent publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/daemon publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/mcp publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/playwright publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/browser publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/cli publish --publish-wait-timeout 600000
```

Check what npm serves:

```powershell
npm view @lightpath-dev/cli@0.1.6 dependencies          # browser, daemon, mcp, node-agent, protocol 0.1.6
npm view @lightpath-dev/playwright@0.1.6 dependencies   # daemon, mcp, protocol 0.1.6
npm view @lightpath-dev/playwright@0.1.6 peerDependencies   # @playwright/test >=1.40.0
cd $env:TEMP; npx -y @lightpath-dev/cli@0.1.6 --version   # lightpath/0.1.6 ...
```

Then publish `server.json` (version 0.1.6) to the Official MCP Registry with `mcp-publisher login github`, `mcp-publisher validate` and `mcp-publisher publish`, only after `npm view @lightpath-dev/cli@0.1.6 mcpName` prints `io.github.Unknown-333/lightpath`. The root `Dockerfile` (Glama) installs cli 0.1.6, so a Glama build of `main` fails until the cli is on npm.

## Releasing 0.1.8

0.1.8 publishes 9 npm packages. `protocol`, `node-agent`, `daemon`, `mcp`, `playwright`, `browser` and `cli` move from 0.1.6 to 0.1.8, `core` from 0.1.2 to 0.1.8, and `@lightpath-dev/api-test` is published for the first time (D-107, D-181). There is no 0.1.7.

| Package                     | Why                                                                                    |
| --------------------------- | -------------------------------------------------------------------------------------- |
| `@lightpath-dev/protocol`   | unmapped-source and limit fields (D-174, D-179)                                        |
| `@lightpath-dev/core`       | Next.js paths, the throw rule, ids with no secret word (D-173, D-179, D-183)           |
| `@lightpath-dev/node-agent` | webpack sources and `eval` modules, `next dev` (D-172, D-173)                          |
| `@lightpath-dev/daemon`     | bad maps, trace limits, whole discovery file (D-175, D-179, D-186)                     |
| `@lightpath-dev/mcp`        | auto-start fixes, trace lines, `lightpath try` exports (D-171, D-182, D-183)           |
| `@lightpath-dev/playwright` | no source change; pins the new `protocol`, `daemon` and `mcp`                          |
| `@lightpath-dev/api-test`   | new: per-test traces for Node API tests (D-180)                                        |
| `@lightpath-dev/browser`    | fill and `within` targets, external maps, exact fix lines (D-169, D-176, D-184, D-185) |
| `@lightpath-dev/cli`        | `lightpath try`, Next.js in `init` and `doctor`, dev lifecycle (D-171, D-178, D-182)   |

Steps 1 and 4 are as for 0.1.2, with `0.1.8` in place of `0.1.2`. The dry run in step 1 is:

```powershell
pnpm -r --filter @lightpath-dev/protocol --filter @lightpath-dev/core --filter @lightpath-dev/node-agent --filter @lightpath-dev/daemon --filter @lightpath-dev/mcp --filter @lightpath-dev/playwright --filter @lightpath-dev/api-test --filter @lightpath-dev/browser --filter @lightpath-dev/cli publish --dry-run   # 9 tarballs, all 0.1.8, sends nothing
```

Publish with `pnpm`, never `npm publish`: only pnpm turns `workspace:*` into real versions (an `npm pack` of `packages/api-test` keeps `workspace:*`). The cli's `prepack` builds `demo/invoices` for `lightpath try`. Publish in this order, so each package's dependencies are on npm before it:

```powershell
pnpm --filter @lightpath-dev/protocol publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/core publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/node-agent publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/daemon publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/mcp publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/playwright publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/api-test publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/browser publish --publish-wait-timeout 600000
pnpm --filter @lightpath-dev/cli publish --publish-wait-timeout 600000
```

Check what npm serves:

```powershell
npm view @lightpath-dev/cli@0.1.8 dependencies              # browser, daemon, mcp, node-agent, protocol 0.1.8
npm view @lightpath-dev/browser@0.1.8 dependencies          # core, protocol 0.1.8
npm view @lightpath-dev/daemon@0.1.8 dependencies           # core, protocol 0.1.8
npm view @lightpath-dev/playwright@0.1.8 dependencies       # daemon, mcp, protocol 0.1.8
npm view @lightpath-dev/api-test@0.1.8 dependencies         # daemon, mcp, node-agent, protocol 0.1.8
npm view @lightpath-dev/api-test@0.1.8 peerDependencies     # vitest >=3.2.0
cd $env:TEMP; npx -y @lightpath-dev/cli@0.1.8 --version      # lightpath/0.1.8 ...
cd $env:TEMP; npx -y @lightpath-dev/cli@0.1.8 try --no-open  # prints getSummary 14-28 ×1 not run: 16-27
```

Then publish `server.json` (version 0.1.8) to the Official MCP Registry with `mcp-publisher login github`, `mcp-publisher validate` and `mcp-publisher publish`, only after `npm view @lightpath-dev/cli@0.1.8 mcpName` prints `io.github.Unknown-333/lightpath`. The root `Dockerfile` (Glama) installs cli 0.1.8, so a Glama build of `main` fails until the cli is on npm.
