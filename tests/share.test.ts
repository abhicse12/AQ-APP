import { expect, it } from 'vitest'
import { readShare, shareHash } from '../shared/share'
import { defaults, demoGrounds } from '../shared/grounds'
import { plan } from '../shared/engine'
import { replay } from '../src/demo/replay'
const date = '2026-12-15'
const result = plan(demoGrounds, replay(demoGrounds), date, defaults.slots)
it('shares only the explicit read-only plan fields and preserves station times', () => {
  const option = {
    ...result.best,
    ground: { ...result.best.ground, name: 'पुणे Ground', notes: 'Private note' },
  }
  const hash = shareHash(option, date, result.now, 'Replay', true)!
  expect(hash).toMatch(/^#practice=[\w-]+$/)
  const shared = readShare(hash)!
  expect(shared.name).toBe('पुणे Ground')
  expect(shared.reports[0][2]).toBe(Date.parse(option.evidence.filter((x) => x.used)[0].at))
  const raw = Buffer.from(hash.slice(10), 'base64url').toString()
  expect(raw).not.toContain('Private note')
  expect(raw).not.toMatch(/"lat"|"lon"|"owner"|"sensitive"|"id"/)
})
it('rejects incomplete and malformed links', () => {
  for (const hash of [
    '#practice=',
    'bad',
    '#practice=!!!',
    '#practice=e30',
    '#practice=' + 'x'.repeat(17000),
  ])
    expect(readShare(hash)).toBeNull()
})
