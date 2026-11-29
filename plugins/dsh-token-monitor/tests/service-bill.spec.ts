import { afterEach, expect, it } from 'vitest'
import { readFile, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isServiceBillLine } from '@deepseek-ai/dsh-token-monitor-contract/src/service-bill.ts'
import { ServiceBillLedger } from '../src/service-bill.ts'

import { eraseData } from '../src/runtime-core.ts'
import { eraseRemovedPlugin } from '../src/module-cleanup.ts'
import { UsageStorage } from '../src/storage.ts'
import { DetailStore } from '../src/details.ts'
import type { ModuleServices } from '../src/module-services.ts'

const paths: string[] = []
afterEach(async () => { await Promise.all(paths.splice(0).map(path => rm(path, { recursive: true, force: true }))) })
const line = { service: 'search' as const, reference: 'statement/1', date: '2026-11-29', quantity: 1, microCny: 5000 }

it('validates statement units and identifiers', () => {
  expect(isServiceBillLine(line)).toBe(true)
  for (const patch of [{ date: '2026-02-30' }, { quantity: 0.5 }, { quantity: 0 }, { microCny: -1 }, { service: 'server-search' }, { reference: '' }, { extra: '' }]) {
    expect(isServiceBillLine({ ...line, ...patch })).toBe(false)
  }
})

it('locks duplicate submissions, rejects conflicting edits and preserves damaged storage', async () => {
  const path = await mkdtemp(join(tmpdir(), 'service-bill-')); paths.push(path)
  const a = new ServiceBillLedger(path), b = new ServiceBillLedger(path)
  expect((await Promise.all([a.save(line), b.save(line)])).sort()).toEqual(['duplicate', 'saved'])
  const edited = { ...line, microCny: 4000 }
  expect(await a.save(edited)).toBe('conflict')
  expect(await a.save(edited, line)).toBe('saved')
  expect(await b.save({ ...line, quantity: 2 }, line)).toBe('conflict')
  expect(await b.read()).toEqual([edited])
  await writeFile(join(path, 'service-bill.json'), '{')
  expect(b.readCurrent()).toBeUndefined()
  await expect(b.save(line)).rejects.toThrow()
  expect(await readFile(join(path, 'service-bill.json'), 'utf8')).toBe('{')
  await writeFile(join(path, 'service-bill.json'), JSON.stringify([edited]))
  expect(b.readCurrent()).toEqual([edited])
})

it.each(['plugin', 'overview', 'billing', 'removed'])('honors history retention for %s', async id => {
  const dir = await mkdtemp(join(tmpdir(), 'clear-service-'))
  paths.push(dir)
  const ledger = new ServiceBillLedger(dir)
  const details = new DetailStore(dir)
  const services = { storage: new UsageStorage(() => true, dir), details } as ModuleServices
  details.add({ id: 'sample', sessionId: '', timestamp: 1, provider: 'deepseek-official', model: 'Search', status: 'success',
    cost: .005, serviceUsage: { kind: 'search', references: [], quantity: 1, source: 'observed' } })
  await ledger.save(line)
  const erase = (history: boolean) => id === 'removed'
    ? eraseRemovedPlugin({} as never, dir, { configuration: false, history })
    : eraseData({} as never, services, id, { configuration: false, history })
  await erase(false)
  expect(ledger.readCurrent()).toEqual([line])
  await erase(true)
  await erase(true)
  expect(ledger.readCurrent()).toEqual([])
  const reloaded = new DetailStore(dir)
  expect(reloaded.serviceAttempts.size).toBe(id === 'billing' ? 1 : 0)
  expect(reloaded.serviceAttempts.get('sample')?.cost).toBeUndefined()
})
