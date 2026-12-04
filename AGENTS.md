# AGENTS.md

Lints, types and tests hold this repository's mechanical rules, and their messages say how to comply. This file keeps only what they cannot check.

## Repository

pnpm monorepo: `apps/*` are Cloudflare Workers, `packages/*` are shared packages. `packages/subgraphs/*` build on their own, outside the workspace. `.archive/` is not built or tested.

Before changing product behavior or a protocol, read the relevant [specification](docs/specs/README.md). Domain terms are in [the glossary](docs/CONTEXT.md), operations in [the runbook](docs/runbook.md).

## Before editing

Triage read-only. If requirements, product behavior, interfaces or architecture are open, settle them with the user first. When sources disagree, trust tests and code, then `docs/specs/`, then other documents, and say which you followed.

Record a decision a maintainer will question, with its reason, where it applies: a spec for product and protocol, `docs/architecture.md` for platform, the runbook for operations. Edit in place; Git keeps history. Update the document a change makes wrong in the same change. Keep plans and working notes out of the repository.

## Checks

Install with `pnpm install --frozen-lockfile`, plus `pnpm --ignore-workspace --dir packages/subgraphs/rights install --frozen-lockfile`, because `pnpm check` type-checks that project.

While working, run the narrowest check that covers the change. Before calling a change complete, run `pnpm check`, `pnpm test` and `pnpm fallow:audit` on the final content, plus `pnpm e2e` when a frontend or api route changed, and report each result. A result holds until the checked content changes. For documentation only, read the diff and run `git diff --check`. Say what you could not verify, such as real devices and deployed services.

Before deleting code Fallow calls unused, confirm it with `pnpm exec fallow dead-code --trace <file>:<export>`.

## Pull requests

Each multi-PR feature uses one `feat/<topic>` branch from `main`. Base each PR on it, or on one other open PR at most one level deep. Merge bottom-up. Retarget the upper PR to `feat/<topic>` before the lower branch is deleted, because GitHub closes a PR whose base is gone. Finish with one PR from `feat/<topic>` to `main`, after full checks and an independent review.

## Evidence

Prove a user-facing change with the `verify-fuda` skill. Save captures under `artifacts/<YYYY-MM-DD>-<task>/`, which Git ignores. Hand off a capture with its absolute path, viewport, locale, theme and the fact that its data is fictional.
