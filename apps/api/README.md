# fuda-api

Cloudflare Worker built with Void, whose handlers are Hono handlers. `routes/` is the complete list of endpoints; each file re-exports its handler from `src/handlers/`. Behavior is in the [specifications](../../docs/specs/README.md), and routing is in [API routing](../../docs/architecture.md#api-routing).

Programmatic endpoints live under `routes/v1/`. Pass, asset, ENS gateway, MCP and health URLs stay unversioned because deployed wallets, contracts and agents retain them. There is no separate production Hono router or Worker entry.

Error codes: `ERROR_CODES` in `packages/sdk/src/constants.ts`.

## Run locally

```bash
cp .env.example targets/local/.env
pnpm --filter api migrate:local
pnpm --filter api dev
```

`USE_FAKE_CHAIN=1` (the default in `.env.example`) runs the api against an in-memory `FakeChain`, so no signer or funds are needed. Setting `SIGNER_PRIVATE_KEY` or `BASE_RPC_URL` always wins over `USE_FAKE_CHAIN`: the fake chain is never constructed in production, only under this explicit local opt-in. Either binding also arms the admin lock, so set `ADMIN_TOKEN` in `targets/local/.env` alongside it, or `/v1/issue`, `/v1/revoke` and `/v1/members` answer `401` with `x-auth-mode: locked`.

EOA signatures verify offline. Local smart-wallet signatures, including Base Account passkeys, use read-only verification against the default Base Sepolia RPC, so they still need network access.

`pnpm --filter api d1:local "…"` runs SQL against the same local database after a `migrate:local`.

## Targets

Void has no named environments, so each target is its own Void project under `targets/`: `local`, `develop` (the live Base Sepolia Worker), `production` (Base mainnet, deployed at the cutover) and `e2e`. [`targets.jsonc`](targets.jsonc) holds each block, and [`targets.ts`](targets.ts) turns one into that project's `void.config.ts`. The `migrate:*` and `deploy*` scripts in `package.json` select the target.

Each target's `db/migrations` symlink shares the hand-written SQL in `migrations/`. Schema inference stays off: deploy does not generate or apply migrations. Remote D1 keeps its `d1_migrations` history, and local databases track theirs in `_void_migrations`. A local database with only Wrangler's history stops with an error, and `void db reset` recreates it.

## Migrations

Migrations under `migrations/` are hand-written SQL. There is no `drizzle-kit` snapshot (`migrations/meta/`) yet. Before ever running `drizzle-kit generate` for a schema change, bootstrap that baseline snapshot first. Otherwise `generate` has no prior state to diff against and re-emits every table as a new migration instead of just the change.

## Browser-based pass

The frontend Workers call the api server to server ([Frontend Workers](../../docs/architecture.md#frontend-workers)). Each sends the visitor's address in `x-real-ip`, which Cloudflare turns into `CF-Connecting-IP` on a same-zone subrequest, so the rate limits still count visitors.

To check a `.pkpass` signature, unzip it and run `openssl smime -verify -in signature -inform DER -content manifest.json -noverify`, or open it on an iPhone.

## Chain setup, secrets and deploy

See [`docs/runbook.md`](../../docs/runbook.md). `src/env.ts` names every deployed binding, and the local-only `USE_FAKE_CHAIN` lives in `DevBindings` in `src/runtime.ts`.

## Smoke test

`scripts/smoke-live.ts` drives a live api through three ladders (`bearer`, `signed`, `card`; pick with `--ladder` or `SMOKE_LADDERS`, default all) and exits non-zero on the first unexpected verdict. `API_URL` defaults to `http://localhost:8787`.

```bash
API_URL=https://api.fuda.sh ADMIN_TOKEN=… pnpm --filter api smoke:live --ladder signed
```

Every returned issue UID is revoked in `finally`, including when an assertion or a later request fails. If the revoke request fails, the script exits non-zero and logs the issue UID, so retry `/v1/revoke` with it. An interrupted process, or an issue response lost after on-chain issuance, still requires reconciling the chain by hand.

Use the rights-subgraph smoke query after Graph deployment; see [The Graph in fuda](../../docs/integrations/thegraph.md).
