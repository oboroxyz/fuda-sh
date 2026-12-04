# The Graph in fuda

> **Status.** fuda no longer issues or discovers +Private rights, so the rights subgraph indexes EAS only and the member app reads only rights by holder ([What left the product](../specs/pass-types-and-flows.md#what-left-the-product)). The ERC-5564 Substreams packages were archived on 2026-11-10 under [`.archive/substreams`](../../.archive/substreams), and CI no longer builds them. This page covers the subgraph. The archived packages keep their own [spec](../../.archive/substreams/SPEC.md).

**What fuda does.** A membership, a ticket or an event badge becomes a revocable on-chain record. A venue issues a right, a standard pass goes to Apple Wallet, Google Wallet or a browser, and the hosted scanner asks the fuda API to check EAS and enforce admission state in D1.

**Where The Graph sits.** On the read path of two of the four surfaces. The member app and the operator dashboard query a subgraph for on-chain status. The API's own announcement cache was deleted when the subgraph landed, so there is no fallback index. The gate never touches The Graph. Its API checks EAS and fails closed.

```mermaid
flowchart LR
    EAS[("EAS<br/>singleton, every OP Stack chain")]

    subgraph query["Query lane — fuda-rights · Subgraph Studio"]
        SG["Right · Delegation<br/>Attendance"]
    end

    EAS --> SG

    SG ==> APP["Member app<br/>right cards"]
    SG ==> DASH["Operator dashboard<br/>On-chain status"]

    GATE["Gate admission"] ==> API["fuda API<br/>D1 admission state"]
    API ==>|"eth_call, fail-closed"| EAS
```

**Stop the subgraph and on-chain status becomes unavailable.** **The gate never goes through The Graph.** Standard Wallet delivery and QR verification do not depend on The Graph.

Deeper background: [archived Substreams contracts](../../.archive/substreams/SPEC.md) · [why the subgraph is the only read-path indexer](../architecture.md#authority-and-trust-boundaries) · [what left the product](../specs/pass-types-and-flows.md#what-left-the-product) · [deploying and smoke-testing the subgraph](../runbook.md)

## EAS underneath

[EAS](https://attest.org) is a singleton at `0x4200000000000000000000000000000000000021` on every OP Stack chain. It is a public contract for signed, schema-typed, revocable statements. fuda puts three kinds there: a right (`Entitlement`), a venue's authority to issue (`IssuerDelegation`), and a visit (`Attendance`). The hosted gate resolves the first two by `eth_call` through the API and enforces admission with D1 state. Revoked rights are rejected on the next verification. The subgraph is never the authority for admission. Live UIDs are in [Evidence](#evidence), and the model is in [`attestation-model.md`](../specs/attestation-model.md).

The archived Substreams packages also extracted ERC-5564 announcements for the removed +Private level. The product no longer writes to or reads from the Announcer.

## What was built

[`packages/subgraphs/rights/`](../../packages/subgraphs/rights) is `fuda-rights`, an AssemblyScript subgraph with one `ethereum/events` source, for EAS `Attested` and `Revoked`, that produces `Right`, `Delegation` and `Attendance` entities. It indexes the contracts directly and is deployed to Subgraph Studio. `scripts/prepare.ts` **generates** its `subgraph.yaml` and schema-UID map **from the API's Sepolia schema and start-block configuration** (`apps/api/targets.jsonc`), and fails loudly while `EAS_SCHEMAS` or `GRAPH_START_BLOCK` are unset, so the indexer accepts the same schema UIDs as the API. Rebuild and deploy both after changing those inputs. The subgraph builds independently and is not a pnpm workspace member.

## On the product's read path

When the subgraph landed, the API's D1 announcement crawl and its `GET /announcements` route were **deleted** (migration [`0001_drop_announcement_cache.sql`](../../apps/api/migrations/0001_drop_announcement_cache.sql)). There is no fuda-hosted fallback index.

| Surface | What it reads from the Graph | Code |
| --- | --- | --- |
| Member app `/rights` | Public rights by holder, combined with device memory and live API status checks | [`RightsList.tsx`](../../apps/app/src/member/RightsList.tsx) |
| Operator dashboard, "On-chain status" | Rights by holder, Attendance by right, IssuerDelegation by issuer, shown next to the operator's own rows, never merged | [`on-chain-status.ts`](../../apps/dash/src/on-chain-status.ts), [`OnChainStatus.tsx`](../../apps/dash/src/OnChainStatus.tsx) |
| Shared SDK | The only Graph client: three typed fetchers with full response validation, integer scalars kept as `bigint` | [`graph.ts`](../../packages/sdk/src/graph.ts) |
| Config | `VITE_GRAPH_RIGHTS_ENDPOINT`, baked in at build time. When it is empty, on-chain status reports missing configuration, and `/rights` falls back to device-remembered passes | [`app/config.ts`](../../apps/app/src/config.ts), [`dash/config.ts`](../../apps/dash/src/config.ts) |

Gate admission and issuance are absent from that table on purpose. The gate calls the API, which checks EAS and D1, and issuance writes EAS and D1.

## Evidence

The identifiers and results below are dated captures, not a fresh health check. Rerun the steps in [Reproduce it](#reproduce-it) to establish current state.

### Identifiers

| Item | Value |
| --- | --- |
| Subgraph | `fuda-rights` v0.1.0 on Subgraph Studio, `https://api.studio.thegraph.com/query/87336/fuda-rights/v0.1.0` |
| Deployment | `QmRGTZM5fsiCqh15aQAKwnEG2fzs1h8gymKAHzddf6LZgP` |
| Network / start block | Base Sepolia, from block `7552655` |
| Attester for every capture below | `0xAA64E3814A88f4bA4588787EB04e5eACBabcd77E` |

### Captured from the live subgraph

[`queries/smoke.graphql`](../../packages/subgraphs/rights/queries/smoke.graphql) answered from Studio with the Bearer right `0x2211134e…b966`, its delegation `0x7bb324ad…6155`, attendance `0x0e92458a…00d9`, and a non-null `revokedAt` after a revoke, matching the transaction receipts.

### Verify it independently

None of this requires trusting this page or any fuda service. The 9/6 attestations check out on a third-party EAS explorer and in the subgraph.

| What | UID on the Base Sepolia EAS explorer | Schema |
| --- | --- | --- |
| Bearer right (revoked) | [`0x2211134e…57abb966`](https://base-sepolia.easscan.org/attestation/view/0x2211134ef501c67828d03fd12fadc2b36937e9924a3f96cfa75ee61557abb966) | Entitlement |
| Root delegation (active) | [`0x7bb324ad…1a6e155`](https://base-sepolia.easscan.org/attestation/view/0x7bb324ad1ec399488f18178153a046d7bcca44bb9688e72e0ce9581a61a6e155) | IssuerDelegation |
| Attendance | [`0x0e92458a…3800d9`](https://base-sepolia.easscan.org/attestation/view/0x0e92458a6f8bb9a8053eaad0d52658f6125683198dce30e3ae9d1aca943800d9) | Attendance |

The Bearer right and the Attendance share recipient `0xb682824e…e4B4`. The shared recipient expresses "this holder attended" without a database.

The three schemas are what the subgraph's `handleAttested` decodes and what the `develop` target in [`targets.jsonc`](../../apps/api/targets.jsonc) lists in `EAS_SCHEMAS`, so you can compare the explorer, the Worker and the indexer directly:

| Schema | UID | Fields |
| --- | --- | --- |
| Entitlement | [`0x42ffdba9…d86d616`](https://base-sepolia.easscan.org/schema/view/0x42ffdba952267e373cb33ecf9fdc190fb27b30140d0695dabb8383bbed86d616) | `address holder, address issuer, uint8 usageModel, uint8 tier, uint8 level, bytes32 serial, uint64 validFrom, uint64 validUntil, string metaURI` |
| IssuerDelegation | [`0x62c93e6e…3895f327`](https://base-sepolia.easscan.org/schema/view/0x62c93e6e95f3956ba5937fc8454203ba781af5e455657952e915e71c3895f327) | `address issuer, bool active, string name` |
| Attendance | [`0x22a41470…6e10241`](https://base-sepolia.easscan.org/schema/view/0x22a41470aabe3a0edec1f9948975a887f21adddd6cf009e865e267cac6e10241) | `bytes32 rightUID, address holder, uint64 enteredAt, bytes32 slotId` |

The same UIDs come back from the subgraph, with `revokedAt` non-null for the revoked Bearer right:

```sh
curl -s -X POST -H 'content-type: application/json' \
  -d '{"query":"{ _meta { block { number } hasIndexingErrors } rights(first:10){ id revokedAt delegation { name active } } attendances(first:10){ id } }"}' \
  https://api.studio.thegraph.com/query/87336/fuda-rights/v0.1.0
```

The Graph endpoint is compiled into each bundle at build time, so it is visible in the shipped JavaScript for <https://app.fuda.sh> and <https://dash.fuda.sh>, and absent from <https://gate.fuda.sh>:

```sh
curl -s https://app.fuda.sh/ | grep -o '/assets/index-[^"]*\.js' | head -1
curl -s https://app.fuda.sh/assets/index-<hash>.js | grep -o 'api\.studio\.thegraph\.com[^"]*'
```

## Reproduce it

### From a clean clone, no credentials

```sh
pnpm install --frozen-lockfile
pnpm --ignore-workspace --dir packages/subgraphs/rights install --frozen-lockfile

# the subgraph mappings. `subgraph.yaml`, `src/schema-uids.ts` and `generated/`
# are gitignored; prepare reads the develop vars from apps/api/targets.jsonc.
pnpm graph:prepare
pnpm graph:codegen
pnpm graph:test
# Matchstick ships no binary for some kernels; if it fails to start,
# run the same suite in Docker with `graph test -d`.
```

[`docs/runbook.md`](../runbook.md) covers deploying and operating the subgraph: §7 for the deploy and §9 for the smoke query against real UIDs.
