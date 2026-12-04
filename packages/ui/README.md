# Shared UI

`@fuda/ui` is the shared Preact UI for all three frontends. Its subpaths are listed in `package.json` `exports`. The API imports `/wallet-button`, a `hono/html` helper that must stay independent of Preact.

`wallet-view` is a separate Preact entry so bundled Wallet artwork stays out of unrelated routes. Its buttons render ordinary escaped JSX and share bundled artwork with the API's Hono helper. QR markup is generated locally by the SDK.
