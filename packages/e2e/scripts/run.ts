// `pnpm e2e [surface...] [-- e2e run flags]`: runs each surface's config in
// turn, gate first, and stops at the first failing surface. With no surface
// named, all three run. The stack rewrites apps/*/void.lock.json with local
// values, so the exact bytes are put back however the run ends.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { API_PORT, INSPECTOR_PORT, SURFACES, isSurface, repoRoot } from '../stack.config.ts'
import type { SurfaceName } from '../stack.config.ts'

const ORDER: SurfaceName[] = ['gate', 'dash', 'app']

const args = process.argv.slice(2)
const split = args.indexOf('--')
const named = split === -1 ? args : args.slice(0, split)
const passthrough = split === -1 ? [] : args.slice(split + 1)
const unknown = named.filter((name) => !isSurface(name))
if (unknown.length > 0) {
  throw new Error(`unknown surface ${unknown.join(', ')}; expected ${Object.keys(SURFACES).join(', ')}`)
}
const surfaces = named.length === 0 ? ORDER : ORDER.filter((surface) => named.includes(surface))

// The ports are fixed, so a second run (or a `pnpm verify` stack) would collide.
const listening = spawnSync('ss', ['-Hltn'], { encoding: 'utf-8' }).stdout
const busy = [API_PORT, INSPECTOR_PORT, ...surfaces.map((surface) => SURFACES[surface].port)].filter((port) =>
  new RegExp(`:${String(port)}\\s`, 'u').test(listening),
)
if (busy.length > 0) {
  throw new Error(`ports ${busy.join(', ')} are taken, probably by another e2e run or pnpm verify stack`)
}

const locks = new Map(
  readdirSync(path.join(repoRoot, 'apps'))
    .map((app) => path.join(repoRoot, 'apps', app, 'void.lock.json'))
    .filter((file) => existsSync(file))
    .map((file) => [file, readFileSync(file)]),
)
const restoreLocks = (): void => {
  for (const [file, bytes] of locks) {
    writeFileSync(file, bytes)
  }
}
process.on('exit', restoreLocks)
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => process.exit(130))
}

const e2e = path.join(repoRoot, 'packages/e2e/node_modules/.bin/e2e')
for (const surface of surfaces) {
  const result = spawnSync(e2e, ['run', '--config', `${surface}.config.ts`, ...passthrough], {
    cwd: path.join(repoRoot, 'packages/e2e'),
    env: { ...process.env, E2E_TELEMETRY_DISABLED: '1' },
    stdio: 'inherit',
  })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}
