# AGENTS.md

Lints, types and tests hold this repository's mechanical rules, and their messages say how to comply. This file keeps only what they cannot check.

## Checks

Install with `pnpm install --frozen-lockfile`, plus `pnpm --ignore-workspace --dir packages/subgraphs/rights install --frozen-lockfile`, because `pnpm check` type-checks that project.

While working, run the narrowest check that covers the change. Before calling a change complete, run `pnpm check`, `pnpm test` and `pnpm fallow:audit` on the final content, plus `pnpm e2e` when a frontend or api route changed, and report each result. A result holds until the checked content changes. For documentation only, read the diff and run `git diff --check`. Say what you could not verify, such as real devices and deployed services.

Before deleting code Fallow calls unused, confirm it with `pnpm exec fallow dead-code --trace <file>:<export>`.
