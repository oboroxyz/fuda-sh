# `@fuda/libs`

Shared library integrations, exposed through independent subpaths (`query`, `auth`, `wallet`, `worker`; see `package.json` `exports`). Import only the integration you need; there is no root barrel export. Browser and backend integrations coexist here, with runtime-specific dependencies kept behind their own entry points. Reconsider separate packages if their dependency or deployment requirements diverge.

## `@fuda/libs/query`

Shared in-memory read caching for Preact uses TanStack Query Core. Its results and cache remain Query Core's rather than a second state model.

One lazy observer belongs to each hook. Its external-store subscription survives rerenders, and optimistic results switch keys in the render that receives the new options. A key change never displays the previous key's result. Unsubscribing cancels a request when no other observer needs it and the query function consumes its AbortSignal. Independent scopes never share a cache. SSR does not subscribe, mount a client or start a query request.

Query keys must include every input that changes the returned data, and must exclude session tokens and credentials. Keep signing keys, member secrets, PRF output and vault contents out of query state. Clear or replace a scope when its authorization boundary changes. Writes remain explicit and update or invalidate the affected read query after success. Use `createQueryClient` when the caller needs an explicit cache lifetime; its freshness and retry policy are in `src/query/client.ts`.

## `@fuda/libs/wallet`

The caller selects chains and sponsorship when it creates the Base Account provider, because member entry and venue ENS claims use different configuration.

## `@fuda/libs/auth`

Product-specific reads and navigation stay with the caller of `authenticateWallet`. Aborting stops subsequent prompts and requests after the current step settles; controllers still invalidate their UI immediately and discard stale work. It does not cancel an already submitted wallet operation or HTTP request.

Session tokens never reach the browser: each frontend's Worker keeps them in an HttpOnly cookie (`@fuda/libs/worker`).

## `@fuda/libs/worker`

The server half every frontend Worker shares ([Frontend Workers](../../docs/architecture.md#frontend-workers)). `forwardToApi` and `apiHeaders` set `x-real-ip` to the visitor's address, because the api rate-limits by `CF-Connecting-IP` and a same-zone subrequest takes it from `x-real-ip`. Without it every visitor would share the Worker's budget. `forwardToApi` also drops any credential the browser sent and adds the session's own. `crossOriginWrite` refuses a non-GET request whose `Origin` is another site; every route that sets a session cookie calls it, or any page could sign the browser in to an account of its choosing.
