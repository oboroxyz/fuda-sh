import { env } from 'cloudflare:test'

import { getDb } from '../src/db/client.ts'
import { cards, entryLog, issuers, members, stampCredits } from '../src/db/schema.ts'
import { appWith, fakeChain } from './env.ts'
import { configuredEnv, HOLDER, NOW } from './fixtures.ts'
import { postJson, signIn } from './operator.ts'

const db = getDb({ DB: env.DB })

export interface LedgerBody {
  entries: { delta: number; kind: string; note: string }[]
  entry: { delta: number; kind: string; note: string }
  summary: { goal: number; total: number }
}

export const uidOf = (n: number): `0x${string}` => `0x${n.toString(16).padStart(64, '0')}`

export const setup = async (goal = 3) => {
  const chain = fakeChain()
  const app = appWith({ chain, now: () => NOW })
  const bindings = configuredEnv('0x')
  const { token } = await signIn(app, bindings)
  await postJson(
    app,
    bindings,
    '/v1/issuers',
    { brandColor: '#112233', handle: 'coffee', name: 'Coffee', tagline: '' },
    token,
  )
  const venue = await db.select().from(issuers).get()
  if (venue === undefined) {
    throw new Error('venue missing')
  }
  const cardId = crypto.randomUUID()
  await db.insert(cards).values({
    category: 'membership',
    createdAt: NOW,
    id: cardId,
    issuerId: venue.id,
    slug: 'coffee',
    title: 'Coffee membership',
  })
  await env.DB.prepare(
    'INSERT INTO card_stamp_settings (card_id, daily_limit, enabled, goal) VALUES (?, 1, 1, ?)',
  )
    .bind(cardId, goal)
    .run()
  let next = 1
  const nextUid = (): `0x${string}` => {
    next += 1
    return uidOf(next)
  }
  const pass = async (credits: number, over: { issuerId?: string; status?: 'active' | 'revoked' } = {}) => {
    const uid = nextUid()
    const issuerId = over.issuerId ?? venue.id
    await db.insert(members).values({
      attestationUid: uid,
      cardId,
      createdAt: NOW,
      holder: HOLDER,
      issuerId,
      level: 'bearer',
      memberId: `member-${uid.slice(-4)}`,
      status: over.status ?? 'active',
    })
    await Promise.all(
      Array.from({ length: credits }, async (_, index) => {
        const [log] = await db
          .insert(entryLog)
          .values({ at: NOW, decision: 'ADMIT', path: 'qr', reason: 'OK', uid })
          .returning({ id: entryLog.id })
        await db.insert(stampCredits).values({
          at: NOW,
          day: `2026-01-${String(index + 1).padStart(2, '0')}`,
          entryLogId: log.id,
          issuerId,
          operatorAddress: HOLDER,
          ordinal: 1,
          uid,
        })
      }),
    )
    return uid
  }
  const redeem = async (uid: string, requestId = crypto.randomUUID()) =>
    await postJson(app, bindings, '/v1/issuers/me/stamps/redeem', { requestId, uid }, token)
  const adjust = async (uid: string, delta: number, note = 'miscount', requestId = crypto.randomUUID()) =>
    await postJson(app, bindings, '/v1/issuers/me/stamps/adjust', { delta, note, requestId, uid }, token)
  return { adjust, app, bindings, cardId, pass, redeem, token, venue }
}
