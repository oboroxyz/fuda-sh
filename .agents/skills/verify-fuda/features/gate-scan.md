# Gate scan

Staff at a door scan a member's pass on the gate. A valid pass shows a full-screen green ADMIT. A single-use pass that was already admitted, a pass from another shop, or anything that isn't a fuda pass shows a red REJECT with the reason. A station can be set to one shop and can run with only a desk QR reader and no camera.

## Sub-features

- `scan-admit`: a `fuda:v1:` payload shows `ADMIT`.
- `scan-already-used`: a second admission of a single-use Bearer Right reads `REJECT` with `ALREADY_USED`.
- `scan-unreadable`: input that is not a pass reads `REJECT`, `not a fuda pass`, with no api call.
- `scan-reader`: the gate scans a desk reader's keystrokes and Enter when no field has focus, even while a verdict shows.
- `scan-venue`: `?venue=<handle>` admits that shop's pass and rejects another shop's with `WRONG_VENUE — pass of another shop`.
- `scan-no-venue`: without `?venue`, the header warns `no venue set: any shop's pass is admitted`.

## How to get to it (user POV)

- Open the gate at `/` and paste a pass into the box, then choose `Check`.
- Open `/?camera=off` on a reader-only station and scan with the reader (keystrokes, then Enter).
- Open `/?venue=<handle>` for a station that checks one shop. It can be combined with `camera=off`.
- Tap the verdict (`tap to scan again`) to return to the scanner, or wait 5 seconds (green) or 10 seconds (red).

## Driving it with fuda-verify

Every sub-feature has a test in `packages/e2e/tests/gate/scan.e2e.ts`. Follow its steps with `page` instead of `screen`. `packages/e2e/journeys/gate-bearer-once.ts` is the `fuda-verify drive` journey for `scan-admit`, `scan-already-used` and `scan-no-venue`, and it is the model for proof steps and D1 reads.

Preconditions:

- `fuda-verify up gate` is ready and `fuda-verify doctor` reports `"ok": true`.
- A Bearer Right from `seed.bearer()` for single-use admission, or `seed.pass()` and `seed.venue()` for venue passes. The venue test makes two shops and presents one shop's pass at the other's station.
- Journey viewport 1024×768, a tablet in landscape.

What the tests do not show:

- The paste box is the textbox named `paste fuda:v1:… or 0x…`. The verdict is the button matching `/tap to scan again/`.
- Single-use consumption: `d1("select slot from slots where uid = '<uid>'")` returns one row, and `entry_log` for the uid reads `qr ADMIT OK`, then `qr REJECT ALREADY_USED` (the journey reads both). `not a fuda pass` adds no `entry_log` row.
- On a reader-only station (`/?camera=off`) the page shows `present your pass` and has no paste box.

## Gotchas

- `GET /v1/verify/:uid` is a read-only preview. It never reads or consumes the slot, so it still answers `ADMIT OK` after a single-use admission. Prove consumption from `slots` and `entry_log`, not from the preview.
- A verdict returns to the scanner by itself after 5 seconds (green) or 10 seconds (red). Take the `step` straight after the verdict appears.
- Reader keystrokes go to the page only while no input or textarea has focus. On `/` the paste box takes focus, so test the reader on `/?camera=off`.
- While `checking pass…` shows, a new scan is ignored with `one pass at a time: scan the next pass again after this result`.
- A bare `0x…` uid is a preview, not an admission. Signed passes preview as yellow `VALID — signature required`. Use the `fuda:v1:` payload to prove admission.
- The gate renders in its dark theme whatever the browser's color scheme is. `journey.json` records the theme it found.
- Headless Chromium has no camera. Camera scanning is unverified here.
