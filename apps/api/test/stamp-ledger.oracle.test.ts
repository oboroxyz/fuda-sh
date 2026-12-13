import { differs, oracleProperty, pass as passed } from '@tanstack/oracles'
import type { Observation } from '@tanstack/oracles'
import { array, constant, constantFrom, integer, oneof, record } from 'fast-check'
import type { Arbitrary } from 'fast-check'

import { getJson } from './operator.ts'
import { setup } from './stamp-ledger-fixture.ts'
import type { LedgerBody } from './stamp-ledger-fixture.ts'

const GOAL = 3
const LAWS = ['commit', 'replay', 'id conflict', 'not full', 'below zero'] as const

type PassName = 'A' | 'B'
type Step = { pass: PassName; slot: 0 | 1 | 2 } & ({ kind: 'redeem' } | { kind: 'adjust'; delta: number })
interface History {
  credits: Record<PassName, number>
  steps: Step[]
}
interface Entry {
  delta: number
  kind: string
  note: string
}
type Reply = { entry: Entry; total: number } | { error: string }
interface Ledger {
  entries: Entry[]
  total: number
}
interface Answer {
  law: (typeof LAWS)[number]
  reply: Reply
  status: number
}
interface Seen {
  after: Record<PassName, Ledger>
  reply: Reply
  status: number
}
interface Outcome {
  law: (typeof LAWS)[number]
  seen: Seen
}

const model = ({ credits, steps }: History): Outcome[] => {
  const receipts = new Map<Step['slot'], { entry: Entry; pass: PassName }>()
  const ledger = (pass: PassName): Ledger => {
    const entries = [...receipts.values()].filter((r) => r.pass === pass).map((r) => r.entry)
    return {
      entries: entries.toReversed(),
      total: entries.reduce((sum, entry) => sum + entry.delta, credits[pass]),
    }
  }
  const answer = (step: Step, index: number): Answer => {
    const delta = step.kind === 'redeem' ? -GOAL : step.delta
    const previous = receipts.get(step.slot)
    if (previous !== undefined) {
      const same =
        previous.pass === step.pass && previous.entry.kind === step.kind && previous.entry.delta === delta
      return same
        ? { law: 'replay', reply: { entry: previous.entry, total: ledger(step.pass).total }, status: 200 }
        : { law: 'id conflict', reply: { error: 'bad_input' }, status: 409 }
    }
    if (ledger(step.pass).total + delta < 0) {
      return step.kind === 'redeem'
        ? { law: 'not full', reply: { error: 'not_full' }, status: 409 }
        : { law: 'below zero', reply: { error: 'below_zero' }, status: 409 }
    }
    const entry = { delta, kind: step.kind, note: step.kind === 'redeem' ? '' : `step ${index}` }
    receipts.set(step.slot, { entry, pass: step.pass })
    return { law: 'commit', reply: { entry, total: ledger(step.pass).total }, status: 200 }
  }
  return steps.map((step, index) => {
    const { law, reply, status } = answer(step, index)
    return { law, seen: { after: { A: ledger('A'), B: ledger('B') }, reply, status } }
  })
}

let venue: ReturnType<typeof setup> | undefined
const fixture = async () => await (venue ??= setup(GOAL))

const entryOf = ({ delta, kind, note }: Entry): Entry => ({ delta, kind, note })

const ledgerOf = async (uid: string): Promise<Ledger> => {
  const f = await fixture()
  const response = await getJson(f.app, f.bindings, `/v1/issuers/me/stamps/${uid}`, f.token)
  if (response.status !== 200) {
    throw new Error(`ledger read answered ${response.status}: ${await response.text()}`)
  }
  const { entries, summary } = await response.json<LedgerBody>()
  return { entries: entries.map(entryOf), total: summary.total }
}

const driver = async (
  { credits, steps }: History,
  observe: (checkpoint: string, value: unknown) => void,
): Promise<void> => {
  const f = await fixture()
  const uids = { A: await f.pass(credits.A), B: await f.pass(credits.B) }
  const ids = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()] as const
  const runStep = async (step: Step, index: number): Promise<Seen> => {
    const uid = uids[step.pass]
    const response = await (step.kind === 'redeem'
      ? f.redeem(uid, ids[step.slot])
      : f.adjust(uid, step.delta, `step ${index}`, ids[step.slot]))
    const body = await response.json<LedgerBody | { error: string }>()
    const reply = 'entry' in body ? { entry: entryOf(body.entry), total: body.summary.total } : body
    const [A, B] = await Promise.all([ledgerOf(uids.A), ledgerOf(uids.B)])
    return { after: { A, B }, reply, status: response.status }
  }
  for (const [index, step] of steps.entries()) {
    // oxlint-disable-next-line no-await-in-loop -- observe both balances before the next write
    observe(`step ${index}`, await runStep(step, index))
  }
}

const passName = constantFrom<PassName>('A', 'B')
const slot = constantFrom<Step['slot']>(0, 1, 2)
const stepArbitrary: Arbitrary<Step> = oneof(
  record({ kind: constant('redeem' as const), pass: passName, slot }),
  record({
    delta: constantFrom(-4, -3, -2, -1, 1, 2, 3, 4),
    kind: constant('adjust' as const),
    pass: passName,
    slot,
  }),
)
const credit = integer({ max: 4, min: 0 })

const corruptStep =
  (index: number, change: (seen: Seen) => Seen) =>
  (trace: readonly Observation[]): Observation[] =>
    trace.map((o, i) => (i === index ? { ...o, value: change(o.value as Seen) } : o))

oracleProperty<History, Outcome[]>({
  calibrations: [
    {
      corrupt: corruptStep(2, (seen) => ({ ...seen, reply: { ...seen.reply, total: 0 } })),
      history: { fixed: 'replay after the balance moved' },
      law: 'replay',
      name: 'replay answers with the stale total',
    },
    {
      corrupt: corruptStep(2, (seen) => ({
        ...seen,
        after: {
          ...seen.after,
          A: { ...seen.after.A, entries: [...seen.after.A.entries, ...seen.after.A.entries.slice(-1)] },
        },
      })),
      history: { fixed: 'replay after the balance moved' },
      law: 'replay',
      name: 'replay inserts a second entry',
    },
    {
      corrupt: corruptStep(2, (seen) => ({ ...seen, reply: { error: 'bad_input' }, status: 409 })),
      history: { fixed: 'refused id then commits' },
      law: 'commit',
      name: 'a refusal burns the request id',
    },
  ],
  check: (_history, trace, expected) =>
    expected
      .map((owed, index) => differs(`step ${index}`, owed.law, trace[index]?.value, owed.seen))
      .find((verdict) => verdict !== undefined) ?? passed,
  driver,
  histories: {
    arbitrary: record({
      credits: record({ A: credit, B: credit }),
      steps: array(stepArbitrary, { maxLength: 8, minLength: 1 }),
    }),
    fixed: [
      {
        enters: ['commit', 'replay'],
        history: {
          credits: { A: 3, B: 0 },
          steps: [
            { kind: 'redeem', pass: 'A', slot: 0 },
            { delta: 1, kind: 'adjust', pass: 'A', slot: 1 },
            { kind: 'redeem', pass: 'A', slot: 0 },
          ],
        },
        name: 'replay after the balance moved',
      },
      {
        enters: ['not full', 'commit'],
        history: {
          credits: { A: 0, B: 0 },
          steps: [
            { kind: 'redeem', pass: 'A', slot: 0 },
            { delta: 3, kind: 'adjust', pass: 'A', slot: 1 },
            { kind: 'redeem', pass: 'A', slot: 0 },
          ],
        },
        name: 'refused id then commits',
      },
      {
        enters: ['commit', 'id conflict', 'replay'],
        history: {
          credits: { A: 3, B: 3 },
          steps: [
            { delta: 1, kind: 'adjust', pass: 'A', slot: 0 },
            { delta: 1, kind: 'adjust', pass: 'B', slot: 0 },
            { kind: 'redeem', pass: 'A', slot: 0 },
            { delta: 2, kind: 'adjust', pass: 'A', slot: 0 },
            { delta: 1, kind: 'adjust', pass: 'A', slot: 0 },
          ],
        },
        name: 'id reused across pass, kind and delta',
      },
      {
        enters: ['commit', 'below zero'],
        history: {
          credits: { A: 2, B: 0 },
          steps: [
            { delta: -2, kind: 'adjust', pass: 'A', slot: 0 },
            { delta: -1, kind: 'adjust', pass: 'A', slot: 1 },
          ],
        },
        name: 'adjust to zero then below',
      },
    ],
    fixedSeeds: [1],
    measured: LAWS,
    runs: 20,
  },
  id: 'stamp-ledger',
  law: {
    authority: 'docs/specs/pass-types-and-flows.md, Stamps',
    limits:
      'Sequential requests, one venue, active passes with stamps on, fewer entries than a ledger page. Not races, auth, QR input or amount bounds.',
    statement:
      'An accepted request id moves a balance once, a repeat answers with its entry and the current total, a refused request changes nothing, and no balance goes below zero.',
  },
  model,
  reached: (_history, _trace, expected) => new Set(expected.map((o) => o.law)),
})
