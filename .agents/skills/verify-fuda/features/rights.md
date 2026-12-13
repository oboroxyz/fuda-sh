# Issue and revoke a right

An administrator issues a bearer credential, finds it in Rights and revokes it.

## Sub-features

- `rights-issue` shows the new bearer QR value.
- `rights-list` identifies the active right by member ID.
- `rights-revoke` persists revocation.

## How to get to it (user POV)

Open the dashboard at /, choose admin token sign-in and Continue. Use Issue to create a right. Use Rights to find it and choose Revoke.

## Driving it with pnpm verify

Preconditions: Default desktop viewport (1280×800) on a healthy local dash stack on 6175 with the e2e admin token unset.

- **Issue.** Fill Member ID and press Issue right. Expect the issued bearer value.
- **Revoke.** Confirm Revoke right for the Active row. Reload and require Revoked on the same row.

```sh
cat > "$proof/rights.ts" <<'JOURNEY'
export default {
  surface: 'dash',
  async run({ page, step, note }) {
    const member = 'member-' + Date.now()
    note('member', member)
    const button = name => page.getByRole('button', { name, exact: true })
    await page.goto('/')
    await page.getByText('Sign in with an admin token instead').click()
    await button('Continue').click()
    await page.getByRole('heading', { name: 'Overview' }).waitFor()
    await page.getByRole('link', { name: 'Issue', exact: true }).first().click()
    await page.getByLabel('Member ID').fill(member)
    await step('issue-form')
    await button('Issue right').click()
    await page.getByText(/^Issued bearer/).waitFor()
    await page.getByText(/^fuda:v1:0x[0-9a-f]{64}$/).waitFor()
    await step('issued')
    await page.getByRole('link', { name: 'Rights', exact: true }).first().click()
    const row = page.getByRole('row').filter({ hasText: member })
    await row.getByText('Active', { exact: true }).waitFor()
    await row.getByRole('button', { name: 'Revoke' }).click()
    const dialog = page.getByRole('dialog', { name: 'Revoke this right?' })
    await dialog.waitFor()
    await step('confirm')
    await dialog.getByRole('button', { name: 'Revoke right' }).click()
    await row.getByText('Revoked', { exact: true }).waitFor()
    await page.reload()
    await row.getByText('Revoked', { exact: true }).waitFor()
    await step('revoked')
  }
}
JOURNEY
pnpm verify drive "$proof/rights.ts" "$proof/rights"
```

## Gotchas

Empty admin login is local to this e2e target. Never try it against a deployment. Small screens use cards instead of table rows. Match the member ID before revoking, even when only one row appears.
