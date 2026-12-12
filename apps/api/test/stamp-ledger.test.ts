import { env } from 'cloudflare:test'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

import { getDb } from '../src/db/client.ts'
import {
  cards,
  entryLog,
  issuers,
  members,
  sessions,
  stampAdjustments,
  stampCredits,
} from '../src/db/schema.ts'
import { HOLDER, NOW } from './fixtures.ts'
import { getJson, postJson } from './operator.ts'
import { setup, uidOf } from './stamp-ledger-fixture.ts'
import type { LedgerBody } from './stamp-ledger-fixture.ts'

const db = getDb({ DB: env.DB })

const statuses = async (pending: Promise<Response>[]): Promise<number[]> => {
  const responses = await Promise.all(pending)
  return responses.map((response) => response.status)
}

describe('stamp ledger', () => {
  beforeEach(async () => {
    await env.DB.prepare('DELETE FROM stamp_adjustments').run()
    await env.DB.prepare('DELETE FROM stamp_credits').run()
    await env.DB.prepare('DELETE FROM card_stamp_settings').run()
    await db.delete(entryLog)
    await db.delete(members)
    await db.delete(cards)
    await db.delete(sessions)
    await db.delete(issuers)
  })

  it('redeems a full card for the goal and keeps the credits', async () => {
    const f = await setup()
    const uid = await f.pass(4)
    const response = await f.redeem(uid)
    expect(response.status).toBe(200)
    const body = await response.json<LedgerBody>()
    expect(body.entry).toMatchObject({ delta: -3, kind: 'redeem' })
    expect(body.summary).toMatchObject({ goal: 3, total: 1 })
    await expect(db.select().from(stampCredits)).resolves.toHaveLength(4)
    const read = await getJson(f.app, f.bindings, `/v1/stamps/${uid}`)
    await expect(read.json()).resolves.toMatchObject({ total: 1 })
  })

  it('refuses a redemption below the goal', async () => {
    const f = await setup()
    const uid = await f.pass(2)
    const response = await f.redeem(uid)
    expect(response.status).toBe(409)
    await expect(response.json()).resolves.toStrictEqual({ error: 'not_full' })
    await expect(db.select().from(stampAdjustments)).resolves.toHaveLength(0)
  })

  it('does nothing twice for a repeated request id', async () => {
    const f = await setup()
    const uid = await f.pass(6)
    const requestId = crypto.randomUUID()
    const first = await f.redeem(uid, requestId)
    const second = await f.redeem(uid, requestId)
    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    await expect(second.json<LedgerBody>()).resolves.toMatchObject({ summary: { total: 3 } })
    await expect(db.select().from(stampAdjustments)).resolves.toHaveLength(1)
    const reused = await f.adjust(uid, 1, 'other', requestId)
    expect(reused.status).toBe(409)
  })

  it('lets only one of two simultaneous redemptions of the last goal through', async () => {
    const f = await setup()
    const uid = await f.pass(3)
    const results = await Promise.all([f.redeem(uid), f.redeem(uid), f.redeem(uid)])
    expect(results.map((r) => r.status).toSorted((a, b) => a - b)).toStrictEqual([200, 409, 409])
    await expect(db.select().from(stampAdjustments)).resolves.toHaveLength(1)
    const read = await getJson(f.app, f.bindings, `/v1/stamps/${uid}`)
    await expect(read.json()).resolves.toMatchObject({ total: 0 })
  })

  it('adjusts up and down and never goes below zero', async () => {
    const f = await setup()
    const uid = await f.pass(2)
    const up = await f.adjust(uid, 3, '  forgot to stamp  ')
    expect(up.status).toBe(200)
    await expect(up.json<LedgerBody>()).resolves.toMatchObject({
      entry: { delta: 3, kind: 'adjust', note: 'forgot to stamp' },
      summary: { total: 5 },
    })
    const down = await f.adjust(uid, -5)
    expect(down.status).toBe(200)
    const belowZero = await f.adjust(uid, -1)
    expect(belowZero.status).toBe(409)
    await expect(belowZero.json()).resolves.toStrictEqual({ error: 'below_zero' })
  })

  it('rejects a zero, fractional or out-of-range amount and a missing note', async () => {
    const f = await setup()
    const uid = await f.pass(2)
    await expect(
      statuses([
        f.adjust(uid, 0),
        f.adjust(uid, 1.5),
        f.adjust(uid, 51),
        f.adjust(uid, -51),
        f.adjust(uid, 1, '   '),
        f.adjust(uid, 1, 'x'.repeat(201)),
      ]),
    ).resolves.toStrictEqual([400, 400, 400, 400, 400, 400])
    await expect(db.select().from(stampAdjustments)).resolves.toHaveLength(0)
  })

  it('sums credits, redemptions and corrections and lists the ledger newest first', async () => {
    const f = await setup()
    const uid = await f.pass(5)
    await f.redeem(uid)
    await f.adjust(uid, -1, 'counted twice')
    const read = await getJson(f.app, f.bindings, `/v1/issuers/me/stamps/${uid}`, f.token)
    expect(read.status).toBe(200)
    const body = await read.json<Omit<LedgerBody, 'entry'>>()
    expect(body.summary.total).toBe(1)
    expect(body.entries.map((e) => [e.kind, e.delta])).toStrictEqual([
      ['adjust', -1],
      ['redeem', -3],
    ])
    const listed = await getJson(f.app, f.bindings, '/v1/issuers/me/passes', f.token)
    await expect(listed.json()).resolves.toMatchObject({
      passes: [{ stamps: 1, uid }],
      summary: { stamps: 1 },
    })
  })

  it('accepts the scanned qr instead of a uid', async () => {
    const f = await setup()
    const uid = await f.pass(3)
    const response = await postJson(
      f.app,
      f.bindings,
      '/v1/issuers/me/stamps/redeem',
      { qr: `fuda:v1:${uid}`, requestId: crypto.randomUUID() },
      f.token,
    )
    expect(response.status).toBe(200)
    const both = await postJson(
      f.app,
      f.bindings,
      '/v1/issuers/me/stamps/redeem',
      { qr: `fuda:v1:${uid}`, requestId: crypto.randomUUID(), uid },
      f.token,
    )
    expect(both.status).toBe(400)
  })

  it("does not touch another venue's pass", async () => {
    const f = await setup()
    await db.insert(issuers).values({
      brandColor: '#000000',
      createdAt: NOW,
      handle: 'tea',
      id: crypto.randomUUID(),
      name: 'Tea',
      operatorAddress: HOLDER,
    })
    const other = await db.select().from(issuers).where(eq(issuers.handle, 'tea')).get()
    if (other === undefined) {
      throw new Error('other venue missing')
    }
    const uid = await f.pass(5, { issuerId: other.id })
    await expect(
      statuses([
        f.redeem(uid),
        f.adjust(uid, 1),
        getJson(f.app, f.bindings, `/v1/issuers/me/stamps/${uid}`, f.token),
      ]),
    ).resolves.toStrictEqual([404, 404, 404])
    await expect(db.select().from(stampAdjustments)).resolves.toHaveLength(0)
  })

  it('refuses a revoked pass for both actions', async () => {
    const f = await setup()
    const revoked = await f.pass(5, { status: 'revoked' })
    const redeemed = await f.redeem(revoked)
    expect(redeemed.status).toBe(409)
    await expect(redeemed.json()).resolves.toStrictEqual({ error: 'revoked' })
    await expect(statuses([f.adjust(revoked, 1)])).resolves.toStrictEqual([409])
    await expect(db.select().from(stampAdjustments)).resolves.toHaveLength(0)
  })

  it('refuses an unknown uid, a malformed uid and a signed-out caller', async () => {
    const f = await setup()
    const uid = await f.pass(5)
    const anonymous = postJson(f.app, f.bindings, '/v1/issuers/me/stamps/redeem', {
      requestId: crypto.randomUUID(),
      uid,
    })
    await expect(statuses([f.redeem(uidOf(999)), f.redeem('nope'), anonymous])).resolves.toStrictEqual([
      404, 400, 401,
    ])
  })

  it('refuses both when the card has stamps turned off', async () => {
    const f = await setup()
    const uid = await f.pass(5)
    await env.DB.prepare('UPDATE card_stamp_settings SET enabled = 0').run()
    const response = await f.redeem(uid)
    expect(response.status).toBe(409)
    await expect(response.json()).resolves.toStrictEqual({ error: 'stamps_disabled' })
    await expect(statuses([f.adjust(uid, 1)])).resolves.toStrictEqual([409])
  })
})
