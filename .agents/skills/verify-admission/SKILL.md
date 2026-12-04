---
name: verify-admission
description: Check that a SINGLE_USE fuda pass is admitted at most once and that reception never awards more stamps on a day than its daily limit, under every interleaving of concurrent gate scans, reception scans, retries, a limit change and midnight. Use before merging any change to admitSingleUse, recordReception, the verify or reception handlers, or the entry_log, slots, stamp_credits or reception_requests tables.
---

# Verify admission and stamp limits

Two promises:

- **Single use.** A SINGLE_USE pass shows ADMIT at most once, across gate scans, signed admissions, reception scans and retries. Broken, one ticket admits two people.
- **Daily cap.** Stamps booked to a Tokyo day never exceed the highest daily limit in force while that day was current, and a retried reception request awards at most one stamp. Broken, a customer collects rewards faster than the shop allows.

`apps/api/test/admission-interleavings.test.ts` cuts each request into the steps its handler takes between D1 batches (its comments map each step builder to the handler), runs every ordering of a few concurrent requests against the real store functions on a fresh D1, and checks both promises. It runs in `pnpm test`; alone: `cd apps/api && pnpm exec vp test test/admission-interleavings.test.ts`. A failure prints the broken promise and the ordering as step labels.

It runs the real SQL instead of a TLA+ model because a hand-written model can drift from the SQL unnoticed; this check fails as soon as the SQL changes behavior.

## Outside the bounds

At most four concurrent requests, one midnight, one raised limit. It assumes every request sees a valid level-0 right with an ADMIT verdict (no revocation racing an admission), seeds no Sensitive card, and leaves out redemption, adjustments, the Attendance hook and the signed path's challenge. It relies on a D1 batch being one transaction, which `apps/api/test/admit.test.ts` pins. A pass says nothing beyond these bounds.

## Finding 1 (open, pinned by the test)

A stamp can land on the previous day under a limit raised after midnight: scan B reads the clock before midnight, the operator raises the limit from 1 to 2 after midnight, and B's batch compares the old day's count against the new limit. The fix is a product decision: book to the commit day, or record the limit with the day. The test expects exactly `STALE_DAY_SCHEDULES` such violations, so a fix fails it; then replace that scenario's two `expect` lines with `expect(shown(result.violations)).toStrictEqual([])` and delete `STALE_DAY_SCHEDULES` and `staleDayAfterRaise`.

## When the code changes

A new await between a read and the batch that uses it is a new step. A write split out of a batch is two steps. A new writer of `slots`, `stamp_credits` or an ADMIT `entry_log` row is a new request kind (`rg -n "insert\(slots\)|INTO slots|INTO stamp_credits|admitSingleUse|recordReception" apps/api/src`). Update the step builders and expected schedule counts to match.

When the check fails, replay the ordering against the handlers. If the handlers can run in that order, it is a real bug: report the ordering, and never weaken a promise, cut a scenario or edit the expected violations. If they cannot, fix the builders. A thrown error rather than a violation means the seed broke.

After editing the check, prove it still bites, then restore the file: append `.onConflictDoNothing()` to the slot insert in `admitSingleUse` (single use must fail), or change `< COALESCE(s.daily_limit, 1)` in `recordReception` to `< 1000` (daily cap and retry must fail).
