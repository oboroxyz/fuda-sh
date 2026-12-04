/* oxlint-disable eslint/sort-keys -- sections here are ordered by topic (lint → fmt), not alphabetically */
// fuda-sh unified toolchain config (Vite+ / `vp`): dev server, build, test,
// lint (oxlint) and fmt (oxfmt) in one file. `vp lint` / `vp fmt` / `vp check`.
//
// Lint philosophy — near-full-strict from day one. This repo is written fresh,
// so the Ultracite presets (core + anti-slop + vitest) run UNCURATED except for
// the handful of exclusions that are structural rather than taste:
//   1. tool conflicts (a fixer/formatter fight, a framework false positive),
//   2. rules that would WEAKEN assertions,
//   3. the test-fixture latitude every codebase needs.
//   4. Graph AssemblyScript, which is compiled by graph-cli rather than TypeScript.
//   5. generated declarations, which must remain byte-for-byte reproducible.
// Deliberate exceptions in code use `// oxlint-disable-next-line <rule> -- reason`
// (e.g. an intentional sequential-await loop over D1); keep them rare and reasoned.
import oxfmtPreset from 'ultracite/oxfmt'
import antiSlop from 'ultracite/oxlint/anti-slop'
import core from 'ultracite/oxlint/core'
import vitest from 'ultracite/oxlint/vitest'
import { defineConfig } from 'vite-plus'

export default defineConfig({
  lint: {
    extends: [core, antiSlop, vitest],
    ignorePatterns: [
      '**/worker-configuration.d.ts',
      'packages/subgraphs/rights/generated/**',
      'packages/subgraphs/rights/src/**',
      'packages/subgraphs/rights/tests/**',
    ],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    rules: {
      // -- structural exclusions (not taste) ----------------------------------
      // The fixer adds parentheses around nested ternaries; oxfmt strips them
      // again. The two tools cannot both be satisfied, in any codebase:
      'unicorn/no-nested-ternary': 'off',
      // False positive on Hono middleware (`await next()`):
      'node/callback-return': 'off',
      // False positive on Hono middleware: MiddlewareHandler's contract is Response | void,
      // so returning a Response on the early-exit path and nothing on the happy path is the API:
      'typescript/consistent-return': 'off',
      // -- config, not off ----------------------------------------------------
      // JSX component files keep PascalCase names (App.tsx); everything else kebab:
      'unicorn/filename-case': ['error', { cases: { kebabCase: true, pascalCase: true } }],
      // hono/jsx pragma comments are compiler directives, not doc tags:
      'jsdoc/check-tag-names': ['error', { definedTags: ['jsxRuntime', 'jsxImportSource'] }],
    },
    overrides: [
      // Vitest preset curation must live at override level (the preset applies
      // its rules via a test-file override, which top-level `rules` cannot beat).
      // `plugins: ['vitest']` is required here too: an override without its own
      // `plugins` list only inherits the base (non-test) `lint.plugins` list, which
      // doesn't include vitest, so `vitest/*` keys below are silently dropped
      // without it (see vite-plus monorepo docs, "root config with overrides").
      {
        files: ['**/*.test.ts', '**/*.test.tsx', '**/test/**'],
        env: { jest: true },
        plugins: ['vitest'],
        rules: {
          // These two rewrite exact `toBe(true/false)` into truthy/falsy checks —
          // they WEAKEN assertions, so they stay off even in a strict setup:
          'vitest/prefer-to-be-truthy': 'off',
          'vitest/prefer-to-be-falsy': 'off',
          // Test-fixture latitude: fakes and fixtures are built by casting.
          // All of these stay fully enforced in src:
          'typescript/no-explicit-any': 'off',
          'typescript/no-non-null-assertion': 'off',
          'anti-slop/no-chained-type-assertions': 'off',
          'anti-slop/no-unknown-parameters': 'off',
          'anti-slop/no-unknown-returns': 'off',
          'anti-slop/no-module-mocking': 'off',
          'anti-slop/require-safety-comment-for-type-assertion': 'off',
          // Same latitude for the `env as unknown as Bindings` style casts the
          // vitest-pool-workers test harness forces in test setup and fixtures:
          'typescript/no-unsafe-type-assertion': 'off',
          // `cloudflare:test`'s `env` is deprecated in favor of `cloudflare:workers`'s
          // `env`, but the latter is request-scoped (AsyncLocalStorage) and does not
          // work in top-level test setup or outside a request; tests keep the harness API:
          'typescript/no-deprecated': 'off',
        },
      },
      // D1 binds at most 100 values per statement, so every IN list goes through
      // the measured-list helpers instead of drizzle's unchecked `inArray`:
      {
        files: ['apps/api/src/**'],
        rules: {
          'eslint/no-restricted-imports': [
            'error',
            {
              paths: [
                {
                  name: 'drizzle-orm',
                  importNames: ['inArray', 'notInArray'],
                  message:
                    'D1 rejects a statement binding more than 100 values. Use inBound with bindChunks (variable-length lists) or withinBound (lists a schema caps) from src/db/bind-chunks.ts.',
                },
              ],
            },
          ],
        },
      },
      {
        files: ['apps/api/src/db/bind-chunks.ts'],
        rules: { 'eslint/no-restricted-imports': 'off' },
      },
      // The api renders the Wallet button with Hono's html helper, so it must not
      // pull in the frontends' renderer:
      {
        files: ['packages/ui/src/wallet-button.ts', 'packages/ui/src/wallet-assets.ts'],
        rules: {
          'eslint/no-restricted-imports': [
            'error',
            {
              patterns: [
                {
                  group: ['preact', 'preact/*', '@preact/*', '*.tsx'],
                  message: 'The api imports this helper; keep it free of the Preact frontend renderer.',
                },
              ],
            },
          ],
        },
      },
      // Cloudflare Worker entry code runs in the workerd global scope:
      {
        files: ['**/src/worker/**'],
        env: { serviceworker: true },
      },
    ],
  },

  fmt: {
    // Ultracite defaults plus the fuda house style.
    ...oxfmtPreset,
    printWidth: 110,
    semi: false,
    singleQuote: true,
    trailingComma: 'all',
    // Markdown prose is one paragraph per line; the viewer soft-wraps it, so a
    // reworded sentence diffs as one line rather than a reflowed block.
    proseWrap: 'never',
    ignorePatterns: [
      ...(oxfmtPreset.ignorePatterns ?? []),
      // Void owns these files and rewrites them with its own JSON layout on deploy.
      'apps/*/void.lock.json',
      'apps/api/targets/develop/void.lock.json',
      'packages/subgraphs/rights/generated/**',
      'packages/subgraphs/rights/src/**',
      'packages/subgraphs/rights/tests/**',
    ],
  },
})
