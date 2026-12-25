# Apps behind a sign-in page

Most apps open on a sign-in page. A coding agent calling `run_action` on such an app lands there
first, and its target isn't on the page. Lightpath has two ways past it:

1. **The agent signs in itself**, with `run_action` and `fill` (D-139). When a target isn't found
   on a page with a visible password field, the answer says the page is a sign-in form and gives a
   ready `run_action` call built from the form's own fields, with `<email>` and `<password>` in
   place of the values. This needs the agent to have the account's values. An `ambiguous` answer on
   that page has the same hint, and a `fill` target in plain text (`email`, `password`) finds the
   field by its label or placeholder, not a "Forgot your password?" link (D-169).
2. **A person signs in once**, and Lightpath keeps the sign-in between runs (D-158, D-163). That
   same answer ends with the command for it:

   ```text
   Or ask the user to sign in once with a test account: npx @lightpath-dev/cli login http://localhost:5173/login (it needs "profile": true; npx @lightpath-dev/cli init --profile sets it), then do your step again.
   ```

## Sign in once

```sh
lightpath init --profile          # sets "profile": true in lightpath.config.json, nothing else
lightpath login                   # opens "url" from lightpath.config.json
lightpath login http://localhost:5173/login   # or the page you give it
```

`lightpath login` opens a browser window on this project's saved profile. Sign in there, then close
the window (or press Enter in the terminal). Closing it writes the cookies to the profile. From then
on, `lightpath dev` starts signed in, including when an agent's MCP server starts it by itself
(`"autoStart": true`).

**Use a test account, not your own.** The profile keeps the cookies of every site you sign in to
there. On macOS and Linux the browser encrypts them only weakly (D-158).

What `lightpath login` does and doesn't do:

- It opens the page and waits for you. It never reads, types or stores a password, and it writes
  nothing to `lightpath.config.json`, logs or traces.
- It runs no collector and opens no debugging port, so nothing is traced while you sign in.
- When the URL doesn't answer and the config has a `"command"`, it runs that command for the
  sign-in only (without Lightpath's agent), and stops it after.
- It refuses while the profile is open in another browser: a running `lightpath dev` with
  `"profile": true` holds it. Stop that `lightpath dev` first. When your agent's MCP server started
  it, it stops when the agent's session ends, and the next Lightpath call starts it again.
- When `"profile"` is off, it still signs in, and says that `lightpath dev` starts signed out until
  you run `lightpath init --profile`.

`lightpath doctor` shows where the profile is and whether it exists ("not made yet; sign in once
with: lightpath login", or which browser made it). It warns when `"cdpPort"` is on too: while
`lightpath dev` runs, any program on this computer can then drive that signed-in browser with no
token (D-161).

To delete the profile and every sign-in in it: `lightpath profile clear`.

## What it covers, and what it doesn't

| Sign-in shape                                                                              | What happens                                                                                                                                                                              | Tested                                                                                               |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Email and password on one page (`/login`)                                                  | The hint fires, with `lightpath login <that page>`. After the sign-in, the same `run_action` traces its click.                                                                            | Yes: `scripts/e2e-signin.mjs` (the shop behind `examples/shop/signin`), `action.integration.test.ts` |
| The same form at `/signin` or any other path                                               | The hint doesn't depend on the path, only on a visible password field.                                                                                                                    | Text only: `target.test.ts`                                                                          |
| Email first, then a password page                                                          | The first page has no password field, so the hint doesn't fire there; it fires on the password page.                                                                                      | No                                                                                                   |
| A redirect to a sign-in provider on another site (OAuth, SSO)                              | When that page has a password field, the hint names the provider's page. Give `lightpath login` the app's own address instead, so the redirect comes back to the app and sets its cookie. | No                                                                                                   |
| Google and some SSO providers                                                              | They can refuse to sign in in a browser that automation started ("this browser may not be secure"). `lightpath login` can't get past that; use a test provider or a local account.        | No                                                                                                   |
| A sign-in kept only for the browser session (a cookie with no expiry, or `sessionStorage`) | The browser drops it when it closes, so the next run starts signed out. A cookie with `Max-Age` or `Expires`, or `localStorage`, is kept.                                                 | No                                                                                                   |

## Try it on the shop

`examples/shop/signin` puts the example shop behind a sign-in page (a demo gate, not real auth;
the test account is in `signin/vite.config.mjs`). `node dev.mjs` runs the shop as before.

```sh
cd examples/shop
echo '{ "command": "node signin/dev.mjs", "profile": true }' > lightpath.config.json
lightpath login http://localhost:5173/login   # sign in as test@example.com / shop-test-password
lightpath dev                                  # opens the shop signed in
```
