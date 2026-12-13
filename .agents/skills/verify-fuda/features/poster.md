# Apple poster

An operator can preview an Apple Wallet poster on a published card, save it and remove it.

## Sub-features

- `poster-preview` shows the selected image before saving.
- `poster-save` restores the saved image after reload.
- `poster-remove` clears the image across reload.

## How to get to it (user POV)

As the venue operator, open the card, choose Edit card and expand Apple poster. The editor URL is /cards/slug/edit.

## Driving it with pnpm verify

Preconditions: Healthy dash stack on 6175. The recipe signs in the owner of a new venue and makes a two-color PNG at the minimum size of 1074×1344.

- **Preview.** Choose the PNG and inspect the preview before saving.
- **Save.** Choose Save image inside Apple poster. Reload and reopen the section to verify the image loads.
- **Remove.** Choose Remove and reload. Confirm the preview is gone and Remove is disabled.

```sh
cat > "$proof/poster.ts" <<'JOURNEY'
export default {
  surface: 'dash',
  async run({ page, seed, signInOperator, step, check }) {
    const venue = await seed.venue()
    await signInOperator(venue.operatorToken)
    const data = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 1074
      canvas.height = 1344
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#006060'
      ctx.fillRect(0, 0, 1074, 1344)
      ctx.fillStyle = '#ffba60'
      ctx.fillRect(0, 460, 1074, 200)
      return canvas.toDataURL().split(',')[1]
    })
    await page.goto('/cards/' + venue.cardSlug + '/edit')
    const section = page.getByTestId('card-poster')
    const open = async () => {
      await section.locator('summary').click()
      await section.locator('input[type=file]').waitFor()
    }
    const image = section.locator('figure img').first()
    const remove = section.getByRole('button', { name: 'Remove' })
    await open()
    await section.locator('input[type=file]').setInputFiles({
      name: 'poster.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64')
    })
    await image.waitFor()
    await step('preview')
    await section.getByRole('button', { name: 'Save image' }).click()
    await section.locator('button:enabled').filter({ hasText: 'Remove' }).waitFor()
    await page.reload()
    await open()
    await image.waitFor()
    await image.evaluate(img => img.decode())
    check(await remove.isEnabled(), 'saved poster can be removed')
    await step('saved')
    await remove.click()
    await image.waitFor({ state: 'detached' })
    await page.reload()
    await open()
    check(await image.count() === 0 && await remove.isDisabled(), 'poster removed')
    await step('removed')
  }
}
JOURNEY
pnpm verify drive "$proof/poster.ts" "$proof/poster"
```

## Gotchas

Pass artwork has its own Save image button. Keep actions inside Apple poster. This checks the browser editor only. Rendering an installed pass needs a compatible Apple device.
