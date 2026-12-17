import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validateBillingRules } from '@deepseek-ai/dsh-token-monitor-contract'
import { billUsage, defaultBillingRules } from '../src/billing.ts'
import { officialBillingTemplates } from '../src/billing-templates.ts'
import { PRICE_TABLE } from '../src/pricing.ts'
import { createTokenCostProjectionDefinition } from '../src/projection.ts'
import { DetailQueries, DetailStore } from '../src/details.ts'
import { UsageStorage } from '../src/storage.ts'
import { summarizeTodaySpend } from '../src/todaySpend.ts'
import { summarizeUsage } from '../src/usage-summary.ts'
import type { UsageRecord } from '../src/types.ts'

const now = Date.parse('2026-12-17T04:00:00Z')
const rules = validateBillingRules(defaultBillingRules(PRICE_TABLE, now))
const snapshot = { rules, revision: 12 }
function record(provider: string, model: string, inputTokens = 100_000, cacheReadTokens = 0, cacheWriteTokens = 0): UsageRecord {
  const usage = { inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens: 0 }
  return { sessionId: 'mixed', turn: 1, step: 1, timestamp: now, provider, model, reasoningTokens: 0, ...usage,
    ...billUsage(snapshot, usage, provider, model, now) }
}

describe('official model rates', () => {
  it('uses verified domestic CNY and international USD without guessing a provider or a price', () => {
    const all = rules.providers.flatMap(group => group.models)
    expect(all).toHaveLength(256)
    for (const { provider, models } of rules.providers) {
      const currency = ['openai', 'google', 'xai', 'anthropic'].includes(provider) ? 'USD' : 'CNY'
      for (const model of models) {
        expect(model.currency).toEqual(currency)
        expect(model.source).toMatchObject({ templateId: provider + '/' + model.model, originalCurrency: currency,
          verifiedAt: '2026-12-17', url: expect.stringMatching(/^https:\/\//), modified: false })
        expect(record(provider, model.model).billingStatus).toEqual('priced')
      }
    }
    expect(record('xiaomi', 'mimo-v2.6-pro', 1_000_000, 1_000_000, 1_000_000)).toMatchObject({ cost: 3.025, costCacheWrite: 0 })
    expect(record('qwen', 'qwen4-max', 20, 1)).toMatchObject({ billingStatus: 'unpriced', billingReason: 'rate-missing' })
    expect(record('foreign', 'mimo-v2.6-pro').billingStatus).toEqual('unpriced')
    expect(record('openai', 'unknown').billingStatus).toEqual('unpriced')
    const broken = structuredClone(rules)
    Object.assign(broken.providers[0]!.models[0]!, { currency: 'EUR' })
    expect(() => validateBillingRules(broken)).toThrow(/currency/)
  })

  it('includes served models, scheduled retirements, redirects and separate non-token price cards', () => {
    const catalog = validateBillingRules(officialBillingTemplates(now))
    const names = (provider: string) => catalog.providers.find(g => g.provider === provider)!.models.map(rule => rule.model)
    expect(names('openai')).toHaveLength(91)
    expect(names('google')).toHaveLength(54)
    expect(names('anthropic')).toHaveLength(20)
    expect(names('xai')).toHaveLength(53)
    const cards = catalog.providers.flatMap(g => g.models.filter(m => m.source?.referenceOnly))
    expect(cards).toHaveLength(82)
    expect(cards.every(m => m.fixed.input === null && m.fixed.output === null && m.source?.url?.startsWith('https://'))).toBe(true)
    expect(record('xai', 'grok-imagine-video').billingStatus).toBe('unpriced')
    expect(record('google', 'gemini-3.7-flash').billingApplied?.rate).toEqual(record('google', 'gemini-3.8-flash').billingApplied?.rate)
    expect(record('xai', 'grok-build-latest').billingApplied?.rate).toEqual(record('xai', 'grok-4.5').billingApplied?.rate)
    expect(record('xai', 'grok-4.20').billingApplied?.rate).toEqual(record('xai', 'grok-4.20-0309-reasoning').billingApplied?.rate)
    expect(record('openai', 'gpt-4o').billingApplied?.rate.input).toBe(2.5)
    expect(record('anthropic', 'claude-opus-4-5-20251101').billingApplied?.rate.cacheWrite).toBe(6.25)
    expect(record('anthropic', 'claude-sonnet-4-5-20250929').billingStatus).toBe('unpriced')
    const future = officialBillingTemplates(Date.UTC(2027, 3, 1)).providers.flatMap(p => p.models.map(m => m.model))
    for (const retired of ['gpt-4o', 'gpt-5.3-codex', 'claude-opus-4-5-20251101', 'gemini-3.1-flash-tts-preview']) {
      expect(future).not.toContain(retired)
    }
  })

  it.each([
    ['openai', 'gpt-6.3-astra', 272_000, 8, 16],
    ['google', 'gemini-3.1-pro-preview', 200_000, 2, 4],
    ['xai', 'grok-4.7', 199_999, 2, 4],
    ['zhipu', 'glm-5.1', 31_999, 6, 8],
    ['qwen', 'qwen3.7-flash', 32_000, .2, .6],
    ['qwen', 'qwen3.7-flash', 256_000, .6, 1.2],
    ['anthropic', 'claude-haiku-5-5', 100_000, .1, .5],
  ] as const)('counts all input at %s/%s tier boundary %i', (provider, model, through, first, next) => {
    expect(record(provider, model, through - 2, 1, 1).billingApplied?.rate.input).toBe(first)
    expect(record(provider, model, through - 2, 2, 1).billingApplied?.rate.input).toBe(next)
  })

  it('switches published Gemini templates on the announced date without changing a saved rule', () => {
    const future = defaultBillingRules(PRICE_TABLE, Date.UTC(2027, 0, 1))
    const flash = future.providers.find(p => p.provider === 'google')!.models.find(m => m.model === 'gemini-3.8-flash')!
    expect(flash.fixed.input).toBe(1.5)
    expect(flash.source?.effectiveAt).toBe('2027-01-01')
    expect(record('google', flash.model).billingApplied?.rate.input).toBe(.75)
  })

  it('shares identical immutable rates without merging distinct charges or leaking changes across pages', () => {
    const dir = mkdtempSync(join(tmpdir(), 'billing-replay-'))
    try {
      const ledger = new UsageStorage(() => true, dir), details = new DetailStore(dir)
      const first = record('xai', 'grok-4.7', 199_999)
      const next = record('xai', 'grok-4.7', 200_000)
      ledger.add({ ...first, sourceEventSeq: 1 })
      ledger.add({ ...first, sourceEventSeq: 2 })
      ledger.add({ ...next, sourceEventSeq: 3 })
      const [a, b, c] = ledger.history()
      expect(a!.billingRule).toBe(b!.billingRule)
      expect(a!.billingApplied).toBe(b!.billingApplied)
      expect(a!.billingApplied).not.toBe(c!.billingApplied)
      expect(Object.isFrozen(a!.billingRule!.tiers![0])).toBe(true)
      expect(Object.isFrozen(first.billingRule)).toBe(false)
      const queries = new DetailQueries(ledger, details, PRICE_TABLE)
      const before = queries.query(new URLSearchParams('range=all'), now)
      details.add({ id: 'mixed:3', sessionId: 'mixed', provider: 'xai', model: 'grok-4.7',
        sourceEventSeq: 3, status: 'success', firstMs: 14, timestamp: now })
      before.rows[0]!.feeExplanation!.rule!.tiers![0]!.input = 999
      const after = queries.query(new URLSearchParams('range=all'), now + 1)
      expect(after.rows[0]!.firstMs).toBe(14)
      const replay = queries.query(new URLSearchParams({ range: 'all', snapshot: before.snapshot }), now + 2)
      expect(replay.rows[0]!.firstMs).toBeUndefined()
      expect(replay.rows[0]!.feeExplanation!.rule!.tiers![0]!.input).toBe(2)
      ledger.clearBilling()
      expect(ledger.history().every(r => !r.billingRule && r.cost === 0)).toBe(true)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('keeps CNY budgets and both currency totals independent through restart and projection replay', () => {
    const dir = mkdtempSync(join(tmpdir(), 'billing-currencies-'))
    try {
      const cny = record('xiaomi', 'mimo-v2.6-pro', 1_000_000)
      const usd = record('openai', 'gpt-6.3-astra', 125_000)
      const ledger = new UsageStorage(() => true, dir)
      expect(ledger.add(usd)).toMatchObject({ cost: 0, costUsd: 1 })
      expect(ledger.add(cny)).toMatchObject({ cost: 3, costUsd: 1 })
      const restored = new UsageStorage(() => true, dir)
      expect(restored.get('mixed')).toMatchObject({ cost: 3, costUsd: 1, calls: 2 })
      expect(restored.todaySpend(now)).toMatchObject({ cost: 3, costUsd: 1 })
      expect(summarizeTodaySpend(restored.history(), now)).toEqual(restored.todaySpend(now))
      expect(summarizeUsage(restored.history(), 'today', now)).toMatchObject({
        spendCny: 3, spendUsd: 1, activeDaySpendCny: 3, activeDaySpendUsd: 1, costPer100mTokensCny: 300, costPer100mTokensUsd: 800,
      })
      expect(summarizeUsage(restored.history(), 'today', now, 'openai')).toMatchObject({ spendCny: null, spendUsd: 1 })
      const projection = createTokenCostProjectionDefinition(PRICE_TABLE)
      let state = projection.init()
      for (const row of restored.history()) {
        state = projection.apply(state, { type: 'token-usage/record', data: { record: row } } as never)
      }
      expect(projection.schema.parse(projection.view(state))).toMatchObject({ cost: 3, costUsd: 1 })
      const old = structuredClone(usd)
      delete old.billingRule!.currency
      expect(summarizeTodaySpend([old], now)).toMatchObject({ cost: 1, currency: 'CNY' })
      expect(summarizeUsage([old], 'today', now)).not.toHaveProperty('spendUsd')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
