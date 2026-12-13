---
name: verify-fuda
description: "Verify fuda's member app, gate scanner and dashboard in Chromium against the local Worker and D1. Use for browser regressions, reproductions and proof of user-visible changes."
---

# Verify fuda

Read [the feature map](features/README.md) first. Run commands from the repository root in one shell. Pick one surface per run.

## Launch

Use Linux with Git, ss, ps, sqlite3, pnpm and Node 24.22+ (set FUDA_VERIFY_NODE to the Node executable if needed). Install once with `pnpm install --frozen-lockfile` and `pnpm --dir packages/e2e exec playwright-core install chromium`.

Check that `packages/e2e/.e2e/verify` is absent and `ss -Hltnp` shows free ports for the API (8797), inspector (9339) and selected UI (app 6173, gate 6174, dash 6175). Stop if occupied. Never share with another run or overlap with `pnpm e2e`. Launch resets that surface's local D1, runs migrations, builds the e2e Worker and starts Vite. It temporarily rewrites Void locks. Leave them alone until teardown.

```sh
proof=$(mktemp -d /tmp/fuda-verify.XXXXXX)
echo "$proof"
pnpm verify up gate
```

For other recipes substitute `pnpm verify up app` or `pnpm verify up dash`. Require ready=true and record the returned surface, URL, commit and pgid. After Doctor, require the recipe's initial screen and seed to succeed. Always finish with `pnpm verify down` for your own stack, including on failure.

## Doctor

Run `pnpm verify doctor` after launch and first on any unexpected behavior. Require ok=true, the expected surface and loopback URL, owned ports, live group, serving API and UI, and matching HEAD. Restart after local code changes even if HEAD matches. Doctor does not check sessions. Gate and claim start anonymously. Require Overview after admin login. For poster editing, seed an operator session and require the card editor. On failure save the launch log from the reported path before cleanup.

## Drive

```sh
pnpm verify drive packages/e2e/journeys/gate-bearer-once.ts "$proof/gate"
```

This seeds a single-use right, pastes its QR in the textbox named `paste fuda:v1:… or 0x…`, presses Check twice with a verdict dismissal between scans and checks the entry log. Run the second gate block for station modes. For app and dash run the corresponding feature blocks. Each drive opens a fresh en-US browser in Asia/Tokyo.

## Evidence

Record feature ID, entry point, command, exit code and proof path. Inspect the input and outcome PNGs and URL-prefixed ARIA snapshots, journey.webm and trace.zip. Require journey.json to show passed, the intended build and steps, and inspect notes or a second view for persisted effects. Report errors and missing evidence. Keep artifacts private because QR values and credentials can appear in recordings.

Use seeds only for preconditions. Perform the action through the UI. Never substitute internal setters or test endpoints. Mock only at existing external service boundaries. Inspect trace requests and stored effects before claiming an operation skipped external calls or writes. Browser traces alone cannot establish Worker egress.

## Cleanup

Compare the pgid in `packages/e2e/.e2e/verify/stack.json` with the launch record before running `pnpm verify down`. For a failed launch only clean up a stack you can attribute to that attempt. Never kill by name. Check ports are free, the verify directory and corresponding .e2e/state surface directory are gone, and original lock changes are preserved. Confirm the proof files still exist under "$proof" outside the stack. Keep them until reviewed. Copy approved redacted evidence elsewhere before temporary storage expires.

## Helpers

`pnpm verify` invokes the repository's executable packages/e2e/scripts/fuda-verify. The feature blocks pass journey modules to its drive command. For broad regression coverage after teardown use `pnpm e2e`. The suite runs separately from evidence capture.
