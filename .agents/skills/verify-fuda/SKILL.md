---
name: verify-fuda
description: Drive fuda's real local stack (api plus the gate, app or dash frontend) in a headless browser and save proof that a user-facing change works. Use after changing apps/gate, apps/app, apps/dash, packages/ui or an api route, when a claim needs evidence beyond unit tests, or when asked to show a flow working. Not for real devices, Wallet saves, NFC or deployed services.
---

# Verify fuda

`scripts/fuda-verify` starts the isolated stack `pnpm e2e` uses (an `e2e`-target api with an empty D1, a fake chain, no secrets, plus one frontend), drives a journey in Chromium, saves evidence and stops only what it started. The implementation and its usage line are in `packages/e2e/scripts/verify.ts`; the journey API is its `Journey` and `JourneyContext` types.

```sh
S=.agents/skills/verify-fuda/scripts/fuda-verify
$S up gate                 # or app, dash; refuses if its ports are taken
$S doctor                  # before every drive; `headMatchesLaunch: false` means down, then up
$S seed bearer             # bearer | venue | pass | operator, through public api routes
$S drive packages/e2e/journeys/gate-bearer-once.ts
$S down                    # always, also after a failure
```

Read `features/README.md`, then the feature file for the flow you prove. Write a one-off journey anywhere; import only `type { Journey }` by absolute path and take everything else from `ctx`. Add a journey to `packages/e2e/journeys/` only when the feature map should keep it.

If `void` exits with "Node.js 24.22+ … is required", an older `node` is first on PATH. Set `FUDA_VERIFY_NODE=/path/to/node`, and run a bare `pnpm e2e` as `PATH=<node 24 bin>:$PATH pnpm e2e`.

## What counts as proof

- Go through the user's path: the screen's controls or keystrokes, located by role and accessible name, never coordinates. Seed through the api; never call the action endpoint in place of the control being proved.
- `step` before and after each action whose result is the claim.
- Prove side effects with `d1()` or an api read that did not make the change, and `note` them. A verdict on screen alone is not proof.
- Mock only what the stack already isolates: the fake chain and throwaway keys. Never stub the api from the browser.
- Hand off the evidence path from `drive`'s output, with viewport, locale, theme and the fact that all data is fictional.
