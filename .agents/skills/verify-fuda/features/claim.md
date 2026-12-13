# Membership claim

A visitor gets a card that survives reload. A flyer link also records its source.

## Sub-features

- `claim-venue` displays the new membership number and QR.
- `claim-reload` restores the card.
- `claim-source` attributes a direct claim to the flyer.

## How to get to it (user POV)

Open the venue at /@handle or follow a flyer to /@handle/cardSlug?source=e2e-flyer.

## Driving it with pnpm verify

Preconditions: Healthy app stack on 6173. Seed one new published venue per entry.

- **Venue.** Choose Get your free membership card. Expect the named QR and number. Reload and check the claim button disappears.
- **Flyer.** Follow the card link and claim. Confirm the issuer sees exactly one pass with the flyer source.

```sh
cat > "$proof/claim.ts" <<'JOURNEY'
export default {
  surface: 'app',
  async run({ page, seed, step, note, apiRequest, v, check }) {
    const venue = await seed.venue()
    await page.goto('/@' + venue.handle)
    const claim = page.getByRole('button', { name: 'Get your free membership card' })
    const number = page.getByText(/^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{5}$/)
    await claim.waitFor()
    await step('venue')
    await claim.click()
    const qr = page.getByRole('img', { name: 'Your membership card QR code for ' + venue.name })
    await qr.waitFor()
    await number.waitFor()
    const id = await number.innerText()
    await step('claimed')
    await page.reload()
    await qr.waitFor()
    await claim.waitFor({ state: 'hidden' })
    check(await number.innerText() === id, 'same membership after reload')
    await step('restored')
    const flyer = await seed.venue()
    await page.goto('/@' + flyer.handle + '/' + flyer.cardSlug + '?source=e2e-flyer')
    const button = page.getByRole('button', { name: /^Get .*membership card$/ })
    await button.waitFor()
    await step('flyer')
    await button.click()
    await number.waitFor()
    await step('flyer-claimed')
    const { passes } = await apiRequest('/issuers/me/passes',
      v.object({ passes: v.array(v.object({ source: v.nullable(v.string()) })) }),
      { token: flyer.operatorToken })
    note('passes', passes)
    check(passes.length === 1 && passes[0].source === 'e2e-flyer', 'one attributed pass')
  }
}
JOURNEY
pnpm verify drive "$proof/claim.ts" "$proof/claim"
```

## Gotchas

A venue with an existing claim may already show a QR. Do not reuse it to prove acquisition. Reload in the same browser context.
