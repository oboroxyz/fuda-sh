# Single-use admission

A gate operator can admit the holder once and see why another attempt fails.

## Sub-features

- `scan-no-venue` shows the unconfigured station.
- `scan-admit` accepts a fresh bearer QR.
- `scan-already-used` rejects its reuse.
- `scan-reader` accepts another keyboard scan during a verdict.
- `scan-venue` rejects a pass from a different shop.

## How to get to it (user POV)

Open gate at / and paste a QR into the scanner. For a desk reader open /?camera=off. To check one shop open /?venue=handle. A camera scan is a separate physical entry point.

## Driving it with pnpm verify

Preconditions: Healthy gate stack on 6174. The journey issues a fresh single-use bearer right.

```sh
pnpm verify drive packages/e2e/journeys/gate-bearer-once.ts "$proof/gate"
```

- **Open.** `page.goto('/')` shows “no venue set” in scanner-ready.
- **Submit.** Fill the paste box with `right.qr` and click Check. Compare qr-entered and first-scan-admit for ADMIT.
- **Retry.** Click “tap to scan again”, paste the same value and click Check. Require REJECT and ALREADY_USED.
- **Confirm.** Check journey.json notes for one slot and two ordered entryLog rows, qr:ADMIT:OK then qr:REJECT:ALREADY_USED.

- **Reader.** Run the second block on the same stack. Scan twice without dismissing ADMIT. The second verdict should replace it.
- **Venue.** Present one membership QR at another shop and then its own shop. Check the station labels, WRONG_VENUE and ADMIT.

```sh
cat > "$proof/station.ts" <<'JOURNEY'
export default {
  surface: 'gate',
  async run({ page, seed, step, check }) {
    const right = await seed.bearer()
    const verdict = page.getByRole('button', { name: /tap to scan again/ })
    const box = page.getByRole('textbox', { name: 'paste fuda:v1:… or 0x…' })
    await page.goto('/?camera=off')
    await page.getByText('present your pass').waitFor()
    check(await box.isHidden(), 'reader station has no paste box')
    await step('reader-ready')
    for (const result of ['ADMIT', 'ALREADY_USED']) {
      await page.keyboard.type(right.qr)
      await page.keyboard.press('Enter')
      await verdict.filter({ hasText: result }).waitFor()
      await step('reader-' + result)
    }
    const shop = await seed.pass('Shop A')
    const other = await seed.venue('Shop B')
    for (const [handle, result] of [[other.handle, 'WRONG_VENUE'], [shop.handle, 'ADMIT']]) {
      await page.goto('/?venue=' + handle)
      await page.getByText('checking for @' + handle).waitFor()
      await box.fill(shop.qr)
      await step('station-' + handle)
      await page.getByRole('button', { name: 'Check' }).click()
      await verdict.filter({ hasText: result }).waitFor()
      await step('station-' + result)
    }
  }
}
JOURNEY
pnpm verify drive "$proof/station.ts" "$proof/station"
```

## Gotchas

Keyboard events simulate the reader. Physical hardware remains untested. The venue parameter is operator configuration, not authentication.

The preview can still say ADMIT after use. Only a recorded scan consumes the slot. Report camera decoding as skipped on headless Chromium.
