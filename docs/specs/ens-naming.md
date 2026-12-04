# ENS naming

fuda names two things with ENS: the **issuer** that attests rights and the **member number** printed on a pass. A name is a display and destination layer. It never grants authority, never replaces the onchain right, and never enters the admission decision.

> **ENS names the relationship. EAS proves the right.**

## Shipped implementation boundary

The naming implementation is in `packages/ens-contracts` (the hybrid `FudaResolver`, the voucher-gated `FudaSubnameRegistrar`, the claim and renew typed-data builders, the pinned ENSv2 deployment manifest with its preflight, and the deployment and verification tooling) and in `apps/api/src/ens/` (the D1 `ens_names` mirror, lookup, the signed gateway and the claim flow). The shared Handle and member-number rules are in `@fuda/sdk`.

`fuda.eth` is registered and the topology is deployed and verified on Ethereum Sepolia. The resolver and registrar addresses are `ENS_RESOLVER_ADDRESSES` and `ENS_REGISTRAR_ADDRESS` in `apps/api/targets.jsonc`. The rest of the deployed state is not in code:

| Contract or role               | Address                                      |
| ------------------------------ | -------------------------------------------- |
| User Registry                  | `0xBf987666C8e4e78d3226aA86A9A7FE141F63C99D` |
| parent owner and registry root | `0x5A89D95Ad9f964C75F4Adc2122ADb70Cc6607Cd4` |
| voucher signer                 | `0x5c5DE7F78d90701066f5C52e8100B5e2c73845F9` |
| gateway signer                 | `0xf0D345D00fA513D92ACCbc10Db721792577FcF9f` |

Live `.eth` verification through a third-party client and the `fuda.sh` DNS change remain external blockers. No Gate or Entry path calls ENS or the gateway.

## Claiming a name, and what writes the mirror

Claiming is optional. A venue registers, creates cards, issues passes and serves its public page without ever claiming its ENS name. None of those paths reads the issuer's `ens_names` row, and none depends on `ENS_PARENT_NAME` being configured. Everywhere outside `/profile` the venue is identified by its name, its Handle and its public URL `/@<handle>`. An unclaimed venue shows nothing in place of an ENS name. The issuer's own name resolves before any claim. For a never-claimed name, the gateway answers with the registered operator's wallet, read from the `issuers` table. That wallet is the one a claim would make the owner. A signed but unused voucher (`voucher_issued`) or a `failed` row counts as never claimed only when it has no previous claim transaction. Once a claim is confirmed, the `claimed` mirror row answers instead, and from then on the name never falls back to `issuers`, even after it expires or is unregistered (see [the claim marker](#append-only-claim-marker)). As with a claimed name, revoking the issuer's delegation does not take an unclaimed name dark. This answer makes the operator's wallet discoverable from the Handle before the operator opts into a claim. A claim would publish the same wallet onchain. Member names (`<member-no>.<issuer>.fuda.eth`) are mirrored offchain at issuance whether or not the issuer's own name is claimed. A cancelled wallet prompt or failed confirmation changes nothing but the claim itself and offers another attempt. Deployments without ENS configured show that ENS names are unavailable on `/profile` and otherwise behave the same.

A name is held by a wallet, so only a venue owned by an address can claim one. On a venue a passkey account owns, both claim routes answer `409 wallet_required` before any chain read, the dashboard says a wallet is needed, and the never-claimed name resolves to nothing, because there is no wallet to answer with. Such a venue cannot gain a wallet later. An operator who wants a name signs in with a wallet and makes the venue there.

The dashboard shows the ENS name beside the venue name and public URL on `/profile`. A confirmed claim shows a verification mark, which indicates a confirmed ENS claim and not independent verification of the business. An unclaimed name offers a Claim button with progress and retry feedback.

An operator claims their venue's name from the dashboard in one press. fuda signs the voucher. The operator's own wallet submits it on Ethereum Sepolia in a sponsored transaction, so a venue owner needs neither that chain's native token nor a second wallet. The flow has three steps (routes under `apps/api/routes/v1/issuers/me/ens/` and `apps/api/routes/v1/ens/`):

1. `claim-voucher` reads the registrar nonce, signs a `ClaimVoucher` for the operator's address, and records the name as `voucher_issued`.
2. The operator's wallet switches to Ethereum Sepolia and calls `claim`, sponsored through `POST /v1/ens/paymaster`.
3. `claimed` verifies that the receipt carries the registrar's own `IssuerClaimed` for that exact label and issuer, then records `claimed`.

A voucher that is signed and never used costs nothing. The nonce is unspent, so the next press signs a fresh voucher at the same nonce. Step 3 records a claim only when the chain agrees. Any other result leaves the name pending, which is recoverable, instead of recording a claim that did not happen. Issuer claim writes must be persisted before the API reports success; persistence failure returns `503 ens_persistence_failed`. A late voucher write cannot replace a live confirmed claim with a pending one, and a replayed confirmation with an earlier expiry cannot replace a later registration's hash and expiry. At the exclusive registry expiry, the dashboard reports the name as unclaimed and a fresh voucher may move it to `voucher_issued`. The mirror retains the previous claim transaction and expiry until confirmation, so a pending re-registration never restores the never-claimed gateway fallback. Once the wallet accepts a claim, the dashboard retains its bundle ID in browser storage for the API and issuer, replacing it with the transaction hash when available. A polling timeout shows a pending claim with a recheck action. The next profile visit resumes polling and confirmation without submitting another transaction. A confirmed server state or a different current ENS name supersedes the stored receipt. A receipt that does not yet prove the expected claim returns `409 claim_unconfirmed`, and the confirmation can be retried with the same transaction hash. A voucher request for a name already claimed returns `409 already_claimed`. A reverted receipt returns `409 claim_failed`, and the dashboard clears it and allows a fresh claim attempt. Every one of these routes answers `503` until `ENS_PARENT_NAME` and all five claim bindings are configured.

`POST /v1/ens/paymaster` is fuda's own ERC-7677 endpoint. It exists because no paymaster vendor can restrict sponsorship by destination contract. Vendor allowlists are by sender, and a venue's account does not exist until it claims. It decodes the user operation's call data and pays only for `claim` and `renew` on the configured registrar. It refuses anything else before it contacts the vendor, because an operation that reverts still spends the sponsor's money. The vendor key stays a Worker secret, and the api injects the gas policy id server-side.

The `ens_names` mirror is written in exactly three places:

| When | Row |
| --- | --- |
| a claim voucher is signed, and again when the claim is confirmed | the issuer's own name, `voucher_issued` then `claimed` |
| a right is issued under a venue | `<member-no>.<issuer>.fuda.eth`, `offchain`, holding the holder's address |
| a right is revoked | that member name moves to `unregistered`, and lookup stops answering on the same request |

Only a generated member number becomes a label. The admin path accepts free text for `memberId`, and that text never reaches the ENS namespace. A mirror write for a member never fails the operation that triggered it. A name is a convenience attached to a right, and the right is the product.

## Deployment namespace

All ENS operations target the dedicated ETHOnline 2026 ENSv2 deployment on Ethereum Sepolia (`chainId = 11155111`). It is one indivisible address family. The package pins all of its addresses and the runtime code hashes of every protocol contract the tooling calls (`packages/ens-contracts/src/deployment.ts`), and must not mix them with normal Sepolia ENS addresses. Every client must override viem's normal Sepolia Universal Resolver with the dedicated proxy. Preflight fails on a wrong chain or Universal Resolver, absent or changed runtime code, a mixed address family, an unavailable parent without its expected owner, or a resumed fuda contract whose owner or implementation differs.

The address family comes from the [ENS docs deployment table pinned at docs commit `825aca8a882b56557607fde7dc477bc9ca68e06d`](https://github.com/ensdomains/docs/blob/825aca8a882b56557607fde7dc477bc9ca68e06d/scripts/ensv2-deployments.ts#L84-L264). There is no published matching `ensdomains/contracts-v2` source ref. fuda therefore trusts the pinned addresses and observed runtime hashes, uses only its minimal ABI, simulates every write, validates receipt events, and verifies the resulting topology.

## Name hierarchy and ownership

```text
fuda.eth                              parent (Ethereum Sepolia, ENSv2)
└── <issuer>.fuda.eth                 issuer — a User Registry entry owned by the issuer wallet
    └── <member-no>.<issuer>.fuda.eth member number — offchain only, one per right
fuda.sh  ──alias──►  fuda.eth         planned DNS alias; the zone is not changed yet
```

- An **issuer label** is the issuer's public Handle (`/@<handle>`), restricted to lowercase ASCII `[a-z0-9-]`, 1–63 bytes, without a leading or trailing hyphen. Within this ASCII subset, [ENSIP-15](https://docs.ens.domains/ensip/15/#validate) also forbids hyphens in both the third and fourth positions (`ab--cd`, including the `xn--` Punycode prefix). The dashboard checks this before requesting availability. Registration and ENS name construction use the same shared rule. Card slugs are not ENS labels and do not inherit this extra restriction. A reserved set is refused on top of that rule: fuda's own hostnames, the api's route prefixes, and the static segments under `/issuers/` (`me`, `check`, `cards`), which a venue name would otherwise shadow. A claimed label is an ENSv2 User Registry entry owned onchain by the issuer wallet.
- A **member label** is the right's member number, exactly as printed on the pass after display formatting is removed. Member labels never become User Registry entries and members hold no ENS-side key. All member records remain offchain.
- One shared `FudaResolver` is configured on `fuda.eth` and on every claimed issuer entry. The User Registry owns claimed issuer state. D1 owns unclaimed and member answers: never-claimed issuer names from the `issuers` table, and member names from the `ens_names` mirror.
- `fuda.sh` is intended to be a read-only alias of the `.eth` tree. The `fuda.sh` zone is DNSSEC-signed (validated by public resolvers) and carries a TXT record `ENS1 dnsalias.ens.eth sh eth`. That record aliases the name through **production ENS on Ethereum mainnet**, not through this hackathon deployment's `DNSAliasResolver`. The hackathon alias record documented in the runbook has not been set, no `<venue>.fuda.sh` name resolves to a venue entry, and nothing in the product depends on the alias.

## Member number

Every self-serve right receives its own member number at issuance. Admin-issued rights retain the supplied member id or holder address.

The generator and validator are `generateMemberNumber` and `isMemberNumber` in `@fuda/sdk` (`packages/sdk/src/member-number.ts`), and `formatMemberNumber` renders the display form. The number is 13 lowercase characters, 12 random (about 58 bits) plus a Luhn check character. The alphabet leaves out `0 1 i l o` and `b s z`, which read as `8 5 2` upper-cased. The canonical form has no separators, is stored as-is, and is the exact ENS label. Display formatting (upper-case, `4-4-5` groups) is applied only by the pass and dashboard renderers, and a typed-in number is lower-cased and stripped of hyphens before lookup. The check character lets any receiver reject a corrupted or mistyped number before a lookup. There is one number per **right**, unique per issuer, regenerated on collision.

Hyphens never enter storage, the API, or ENS.

Why random, not sequential: a counter would make member names enumerable, reveal issue order and issuer size, and correlate with the order of fuda's issuance onchain. Randomness costs nothing and removes all three.

**Member number and the admin `memberId`.** The member number is the identifier the self-serve issuance path (`POST /issuers/:handle/:slug/issue`) generates for a right. The admin path (`POST /issue` from the dashboard) accepts `memberId` as free text, meaning any non-empty string the operator chooses, and stores it as-is in `members.member_id`. That path neither validates it against the member-number format nor converts it to that format. The two coexist. Uniqueness is scoped to the **issuer**, because the number is a label under the issuer. A partial unique index on `(issuer_id, member_id)` enforces it, with `members.issuer_id` denormalized from the card because SQLite cannot constrain across the join. Two cards of one venue therefore never mint the same number, and a member who claims both holds two unrelated numbers.

A card's slug (`fuda.sh/@<handle>/<slug>`) is a product path and never an ENS label. The hierarchy stays `<member-no>.<issuer>.fuda.eth` with no card level.

## Hybrid resolution

A member's `addr()` is the right's stable fuda-owned smart-account address, for a Bearer and a Signed right alike. The member label itself is random and reveals nothing about the person.

`FudaResolver` first parses and hashes the complete DNS-wire name, validates a supported ETH address record's node against that namehash, and locates an exact or nearest-ancestor claimed issuer marker. When a marker exists, it reads the issuer's current owner from the User Registry before deciding whether the query may go offchain.

For legacy `addr(bytes32)`, an empty local answer encodes `address(0)`. For multicoin `addr(bytes32,uint256)` with coin type 60, it encodes `bytes("")`. Selectors eligible for offchain handling emit `OffchainLookup`. The gateway still decides which record types it supports. The current gateway answers the two ETH address forms.

By issuer state: a never-claimed issuer and its members answer through the signed gateway. A claimed, active issuer answers its exact ETH address onchain from the User Registry owner, and everything else through the gateway after an onchain owner read. A claimed issuer that has expired or been unregistered answers a selector-specific zero or empty result for its ETH address, and reverts with `InactiveIssuer` locally for every other record, for its members too. A valid re-registration returns the issuer to the active row. The routing is in `packages/ens-contracts/contracts/FudaResolver.sol`.

The active boundary is exclusive: the User Registry masks the owner when `block.timestamp >= expiry`. A registry read failure propagates and never falls back to D1. Malformed DNS names and mismatches between an address record and its namehash fail before a registry read or gateway request.

**Why one shared resolver.** Claimed ownership and expiry must be enforced by ENSv2 state while member records stay offchain. ENS selects the deepest configured resolver, so a conventional resolver on a claimed issuer would stop its descendants from reaching the parent gateway.

Rejected:

- **Stock Permissioned Resolver.** It has no signed gateway, and as the deepest resolver it would cut off member descendants.
- **One resolver per issuer.** It creates a deployment, configuration and rotation lifecycle for every claim.
- **Parent-only offchain resolution.** The claimed address and expiry would stay in D1, making the on-chain claim cosmetic.

### Append-only claim marker

The resolver stores an append-only mapping from each full claimed issuer namehash to its User Registry label hash. Only the configured registrar may mark a label. The marker deliberately survives expiry and unregister.

The marker creates the **no-offchain-resurrection invariant**: once an issuer label has been claimed, neither its exact name nor any member descendant may fall back to stale offchain data while that claimed namespace is inactive. It stays dark until a valid re-registration makes the User Registry return a nonzero owner again.

### Signed gateway transport

For queries that hybrid routing finds eligible for offchain resolution, the CCIP-Read exchange is:

```mermaid
sequenceDiagram
    participant Client as ENS client
    participant Resolver as FudaResolver<br/>packages/ens-contracts
    participant Gateway as POST /ens/gateway<br/>apps/api
    participant DB as D1 naming data

    Client->>Resolver: resolve(name, record)
    Resolver->>Resolver: Parse name and check<br/>claim marker + registry
    Resolver-->>Client: OffchainLookup only when<br/>currently gateway-eligible

    Client->>Gateway: sender + original request
    Gateway->>DB: Look up ENS name
    DB-->>Gateway: Stable address
    Gateway->>Gateway: Sign resolver + expiry<br/>+ request + result
    Gateway-->>Client: Signed response envelope

    Client->>Resolver: resolveWithProof(response)
    Resolver->>Resolver: Verify target, expiry,<br/>signer, request, and result
    Resolver->>Resolver: Re-run the exact request;<br/>require the current exact OffchainLookup
    Resolver-->>Client: Verified result
```

`POST /ens/gateway` takes the `sender` resolver and the complete ENSIP-10 `resolve(bytes,bytes)` call. `sender` must match a configured resolver address, case-insensitively. Responses use `Cache-Control: no-store`, and errors are in `apps/api/src/handlers/ens-gateway.ts`.

The endpoint is public and does not use `ADMIN_TOKEN`. It is rate-limited per client IP, which requires `CF-Connecting-IP`. The resolver allowlist prevents the service from signing responses for arbitrary verifier contracts. It resolves nothing until `ENS_PARENT_NAME`, `ENS_RESOLVER_ADDRESSES` and `ENS_GATEWAY_SIGNER_KEY` are all configured.

The response carries a result, an expiry and a signature over the resolver address, the expiry, the full request and the result (`apps/api/src/ens/gateway.ts`). The expiry is the earlier of five minutes after the request and the name's own expiry. The callback binds the signature to the resolver, request, result, and expiry. It rejects expired, malformed, invalid-recovery-id, high-s, and wrong-signer responses. It then re-executes the exact signed request against the resolver. It returns the signed result only if the request still produces the current exact `OffchainLookup` envelope. Local routing, an inactive issuer, registry failure, malformed input, or any other outcome fails closed with a callback-state error. Onchain issuer answers never enter this callback and require no gateway signature.

The gateway signer, voucher signer, parent owner, and EAS issuer key are separate roles and must not reuse keys.

The gateway signer, voucher signer, parent owner, and EAS issuer key are separate roles and must not reuse keys.

## Issuer claim and renewal

`FudaSubnameRegistrar` is the sole issuer-name claim and renewal module. `ClaimVoucher` and `RenewVoucher` are separate EIP-712 primary types, so one action's signature cannot authorize the other. They carry the same fields and domain, which are in `packages/ens-contracts/src/vouchers.ts`.

For both actions, the sender is unconstrained. The voucher signature is the whole authorization. A venue owner holds no gas on Ethereum Sepolia, so the owner's own wallet submits the claim in a sponsored transaction, or fuda relays it. Whoever sends it, the name goes to the signed `issuer` and the nonce it spends is that issuer's, so front-running a voucher gains nothing. The registrar requires the signed label hash to match the canonical label, the per-issuer nonce to equal the next stored nonce, `block.timestamp <= deadline`, `block.timestamp < expiry`, and a canonical 65-byte low-s ECDSA signature from the current voucher signer. It consumes the nonce before external registry calls. A reverted transaction rolls back the nonce and all registry and marker effects.

`expiry` is the registry's absolute, exclusive upper bound. The typed-data helper converts fuda's inclusive validity: the earliest nonzero finite bound `t` becomes `t + 1`; all-zero or unbounded bounds become `type(uint64).max`; and a finite `type(uint64).max` bound is rejected. Claim writes exactly `owner = issuer`, `subregistry = address(0)`, the shared resolver, and a child role bitmap of exactly `0`. The zero bitmap makes claimed issuer entries non-transferable and prevents the issuer from redirecting resolver or registry settings.

Renew requires the active User Registry owner to equal the issuer and cannot reduce expiry. An expired or unregistered label is re-registered with a fresh claim voucher instead of renewed. Signer rotation is owner-only, and the registrar exposes no operation that unregisters a label or grants roles.

The registrar receives only root `REGISTRAR | RENEW`. It holds no `UNREGISTER` role and exposes no operation that would use one, so claim power does not imply revocation power.

### Root role custody

`UNREGISTER` is not unowned. The User Registry is initialized with the parent owner as its root principal, and that principal holds:

| Power | Form | Meaning |
| --- | --- | --- |
| `SET_PARENT` | held directly | `setParent(address,string)`, which repoints the registry's parent |
| `UPGRADE` | held directly, and its admin bit | the registry proxy's upgrade role |
| `REGISTRAR`, `RENEW`, `UNREGISTER` | admin bit only | `grantRootRoles` may assign them to any address |

The parent owner therefore does not itself unregister an issuer entry. It can give itself that power. `grantRootRoles` assigns `UNREGISTER` to any account, its own included. What the repository verifies stops there. The pinned minimal ABI has no unregister call, and the matching `ensdomains/contracts-v2` source is unpublished, so the steps after the grant belong to the deployment, not to this repository. The guarantee is the separation of roles, not an absence of custody. fuda holds the root of its own issuer namespace.

**Why the root is kept.** A claim writes the issuer's child role bitmap as exactly `0`, so an issuer cannot transfer its own entry or redirect its resolver, and every recovery path has to come from the root. `FudaSubnameRegistrar` is deliberately narrow and cannot repair a mis-signed claim, respond to an abusive label or upgrade a preview-stage registry.

Rejected:

- **Renounce the root roles.** It is the honest end state for a naming layer, but it makes an upgrade impossible and leaves no recovery path. It is rejected for the current deployment, not on principle. It belongs with a mainnet deployment and a real venue population, and it is one-way.
- **Grant the registrar `UNREGISTER`.** A voucher-signer compromise would become a namespace-wide takedown.
- **A multisig or timelock.** It is right for production but disproportionate to a single-operator Sepolia deployment, and a timelock would block the recovery cases that motivate custody.

Every surface therefore treats a name as a destination and the delegation check as the authority, because a resolving name reflects fuda's continued cooperation as well as the issuer's on-chain claim.

Deployment asserts the exact root bitmap and the standalone verifier re-checks it, so a drift in root custody fails topology verification instead of passing silently.

## Lifecycle

Names follow the venue and its rights:

```text
registered venue, confirmed claim or issued right -> resolvable name
revoked right or passed registry expiry           -> dark name
```

Normal application flows drive every step. A registered venue's name resolves from the `issuers` table. A confirmed claim and every right issued under a venue write the mirror, as [what writes the mirror](#claiming-a-name-and-what-writes-the-mirror) describes. Revoking a right takes its member name dark, and lookup stops answering a claimed name once its registry expiry passes. Member names carry no expiry of their own. They end with the right's revocation.

A claim voucher is signed only while the deployment's issuing delegation is live. Venues have no delegation of their own. Every right a venue issues points at the one `IssuerDelegation` named by `DELEGATION_UID`. Before signing, `POST /issuers/me/ens/claim-voucher` runs the gate's own delegation check against the deployment's signer. The delegation must be root-attested under an accepted schema, active and unrevoked, and must name that signer as its issuer, so a voucher is signed only when the rights this deployment issues would verify. A missing, revoked or inactive delegation, or one naming another issuer, answers `403 not_delegated`. An unreadable chain answers `502 chain_error`, and missing issuing bindings or no signer answer `503 ens_not_configured`. None of them writes a mirror row. Confirmation is not gated. A claim the chain has confirmed is recorded whatever the delegation's state. A name is not authority, so the check decides when fuda hands out names, not what a name proves. A later revocation leaves names already claimed resolving.

Revoking an issuer's delegation does not take its claimed name dark. The name keeps resolving to the issuer's wallet, and its member descendants keep resolving, until the registry expiry passes. The behavior is deliberate, not an oversight. A name is a destination, the delegation check is a separate fact every surface performs, and tying revocation to an onchain unregister would require handing revocation power to a live principal. A member name does go dark when its own right is revoked, because its answer comes from the mirror.

## Invariants

- **Not authority.** A resolving name never makes an issuer legitimate or a right valid. Surfaces show the name and the delegation and right checks as separate facts and fall back to the raw address when resolution fails.
- **Revocation does not dark a claimed name.** A revoked delegation leaves the issuer's claimed name resolving until expiry. The mirror-backed member answers are the only ones a revocation can stop.
- **Not in the Gate path.** Admission never waits on ENS. Member names are never shown at the Gate, written to Entry logs, or included in any public record.
- **No offchain resurrection.** Once claimed, an inactive issuer namespace cannot fall back to stale gateway data.
- **No self-identifying labels.** Labels are Issuer Handles or random member numbers. No email, member database id, attestation UID, or proof material is published in an ENS record.
- **Offchain member layer.** Members never own subnames. Only issuer labels are User Registry entries.

## Related specs

- [Architecture overview](../architecture.md)
- [Attestation model](./attestation-model.md)
- [Pass types and flows](./pass-types-and-flows.md)
