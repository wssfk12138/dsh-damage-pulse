/** Freeze exact model rules and original-currency costs at collection time. */
import { createHash } from 'node:crypto'
import { type BillingSnapshot, type BillingModelRule, type BillingApplied } from '@deepseek-ai/dsh-token-monitor-contract'
import { isOfficialProvider, isStatutoryHoliday, type CostBreakdown } from './pricing.ts'
import { resolveBillingProvider } from './billing-rule-resolution.ts'

/** Rule identity and settlement facts stored with each usage ledger record. */
/**
 * 官方峰谷口径的适用范围：DeepSeek 模型无论由官方供应商还是第三方接入，
 * 都在中国法定节假日整天空闲、工作日按配置窗口计高峰。
 */
function isDeepseekBillingModel(provider: string, model: string): boolean {
  return isOfficialProvider(provider) || /deepseek/i.test(model)
}

export interface BillingDecision extends CostBreakdown {
  billingStatus: 'priced' | 'unpriced' | 'disabled'
  billingRuleVersion: number
  modelMultiplier: number
  billingRule?: BillingModelRule
  billingApplied?: BillingApplied
  billingReason?: 'provider-disabled' | 'model-disabled' | 'rule-missing' | 'rate-missing' | 'invalid-usage'
}

export { defaultBillingRules } from './billing-templates.ts'

/** Select tiers by total input context and charge disjoint categories; image input is already included.
 * @param snapshot Validated Host configuration and revision.
 * @param usage Disjoint token counts.
 * @param provider Exact provider id.
 * @param model Exact model id.
 * @param timestamp Settlement time.
 * @returns Frozen costs and explicit billing state.
 */
export function billUsage(snapshot: BillingSnapshot, usage: { inputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; outputTokens: number }, provider: string, model: string, timestamp: number): BillingDecision {
  // 规则归属与查询工具同源：显式账号条目整体优先，否则按官方族回退。
  const { owner } = resolveBillingProvider(snapshot.rules, provider)
  const rule = owner?.models.find(item => item.model === model)
  const result: BillingDecision = { cost: 0, costInput: 0, costCache: 0, costCacheRead: 0, costCacheWrite: 0, costOutput: 0, peak: false, billingStatus: 'unpriced', billingRuleVersion: snapshot.revision, modelMultiplier: rule?.multiplier ?? 1, ...(rule ? { billingRule: structuredClone(rule) } : {}) }
  if (owner?.enabled === false || rule?.enabled === false) return { ...result, billingStatus: 'disabled', billingReason: owner?.enabled === false ? 'provider-disabled' : 'model-disabled' }
  if (!rule) return { ...result, billingReason: 'rule-missing' }
  const date = new Date(timestamp + 8 * 3600_000)
  const minute = date.getUTCHours() * 60 + date.getUTCMinutes()
  const statutoryHoliday = isDeepseekBillingModel(provider, rule.model) && isStatutoryHoliday(timestamp)
  const peak = rule.mode === 'peak' && !statutoryHoliday && rule.periods.some(period => period.days.includes(date.getUTCDay()) && minute >= period.start && minute < period.end)
  const baseRate = rule.mode === 'fixed' ? rule.fixed : peak ? rule.peak : rule.offPeak
  const contextTokens = usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
  const tiers = rule.mode === 'fixed' ? rule.tiers : (peak ? rule.peakTiers : rule.offPeakTiers) ?? rule.tiers
  const tier = tiers?.find(item => item.maxInputTokens === null || contextTokens <= item.maxInputTokens)
  const selectedRate = tier ?? baseRate
  const rate = { input: selectedRate.input, cacheHit: selectedRate.cacheHit, output: selectedRate.output, cacheWrite: selectedRate.cacheWrite === undefined || selectedRate.cacheWrite === 'input' ? selectedRate.input : selectedRate.cacheWrite }
  const ruleJson = JSON.stringify([provider, rule], (_key, value: unknown) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value)
  result.billingApplied = { ruleId: createHash('sha256').update(ruleJson).digest('hex'),
    mode: rule.mode === 'fixed' ? 'fixed' : peak ? 'peak' : 'offPeak', ...(tier ? { tierMax: tier.maxInputTokens } : {}), rate }
  if (Object.values(rate).every(value => value === null) || (usage.inputTokens > 0 && rate.input === null) || (usage.cacheWriteTokens > 0 && rate.cacheWrite === null) || (usage.cacheReadTokens > 0 && rate.cacheHit === null) || (usage.outputTokens > 0 && rate.output === null)) return { ...result, peak, billingReason: 'rate-missing' }
  const costInput = usage.inputTokens / 1e6 * (rate.input ?? 0) * rule.multiplier
  const costCacheRead = usage.cacheReadTokens / 1e6 * (rate.cacheHit ?? 0) * rule.multiplier
  const costCacheWrite = usage.cacheWriteTokens / 1e6 * (rate.cacheWrite ?? 0) * rule.multiplier
  const costOutput = usage.outputTokens / 1e6 * (rate.output ?? 0) * rule.multiplier
  const costCache = costCacheRead + costCacheWrite, cost = costInput + costCache + costOutput
  if (![cost, timestamp, ...Object.values(usage)].every(Number.isFinite)) return { ...result, peak, billingReason: 'invalid-usage' }
  return { ...result, costInput, costCacheRead, costCacheWrite, costOutput, costCache, cost, peak, billingStatus: 'priced' }
}
