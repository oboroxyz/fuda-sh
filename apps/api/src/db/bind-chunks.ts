import { inArray } from 'drizzle-orm'
import type { Column, SQL, SQLWrapper } from 'drizzle-orm'

// D1 rejects a statement that binds more than this many values, so a query over
// a variable-length list — a page of uids, a set of ids — cannot be one
// statement. It is split into batches of this size and the results merged. The
// same cap applies to a multi-row insert: rows × columns bound values.
export const D1_MAX_BOUND_PARAMS = 100

declare const bound: unique symbol

// A list that one statement can bind. Only `bindChunks` and `withinBound` make
// one, so `inBound` cannot receive a list nobody has measured against the cap.
export type BoundList<T> = readonly T[] & { readonly [bound]: true }

const fitsCap = <T>(values: readonly T[], cap: number): values is BoundList<T> =>
  cap <= D1_MAX_BOUND_PARAMS && values.length <= cap

// A list whose length a schema or constant already caps at `cap`, such as a
// request body's `maxLength`. It throws rather than send D1 a statement it would
// refuse, so a cap raised past the limit fails in tests, not in production.
export const withinBound = <T>(values: readonly T[], cap: number): BoundList<T> => {
  if (!fitsCap(values, cap)) {
    throw new RangeError(
      `a list of ${values.length} (cap ${cap}) exceeds D1's ${D1_MAX_BOUND_PARAMS} bound parameters`,
    )
  }
  return values
}

// The list in order, split into batches of at most `size` values. An empty list
// yields no batches at all, so a caller skips the query rather than building an
// `IN ()` that binds nothing. `size` is the number of values the batch binds,
// which equals the batch length only when the list is the statement's only bound
// parameter; a statement with other placeholders passes a smaller size.
export const bindChunks = <T>(values: readonly T[], size: number = D1_MAX_BOUND_PARAMS): BoundList<T>[] => {
  const batches: BoundList<T>[] = []
  for (let start = 0; start < values.length; start += size) {
    batches.push(withinBound(values.slice(start, start + size), size))
  }
  return batches
}

// `inArray` over a measured list or a subquery. drizzle's own `inArray` is
// banned in apps/api/src by lint, so every IN list passes through here.
export const inBound = (column: Column, values: BoundList<unknown> | SQLWrapper): SQL =>
  inArray(column, values)
