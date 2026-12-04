# Profile switching

An operator with two venues switches between them from the venue-name button above the dashboard navigation. Each venue's card list, counts and forms belong to that venue only. An unsaved card draft from one venue is not carried into the other. A form left open in an old tab cannot save into the venue the operator switched to in another tab.

## Sub-features

- `profile-switch`: the venue-name button opens a list of profiles. Choosing `@<handle>` switches the venue.
- `profile-counts`: `/cards` shows each venue's own issued and active counts and `Total stamps`.
- `profile-draft-reset`: an unsaved `/cards/new` draft does not survive a switch.
- `profile-stale-tab`: saving a stale form after a switch in another tab does not overwrite either venue.

## How to get to it (user POV)

- Choose the current venue's name above the navigation, then a profile marked `@<handle>`.
- Open `/profile` or `/cards` in two tabs.

## Driving it with fuda-verify

All four sub-features follow `packages/e2e/tests/dash/profiles.e2e.ts`. Translate its `screen` calls to `page`.

Preconditions:

- `fuda-verify up dash` is ready and `doctor` reports `"ok": true`.
- Two venues owned by one operator. Reuse `operatorWithTwoProfiles()` and `claimCard()` from `packages/e2e/tests/support/operator.ts` by importing them into the journey. Then call `signInOperator(first.token)`.

What the tests do not show:

- Prove the stale-tab case with `apiRequest('/issuers/me', ..., { token })` for both venues, which must return their original names.

## Gotchas

- A switch changes the session's venue on the server. Read both venues back through the api, not through the page that just saved.
- Leaving for `Profile` keeps a draft within one venue. Only a switch, a new session or a reload clears it.
- The stale-tab case needs a second named window (`window.open('', 'fuda-profile-switch')`). Close it before the journey ends.
