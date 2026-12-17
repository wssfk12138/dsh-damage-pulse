/** Official real-time text API snapshots. No exchange rate or batch discounts. */
import { emptyBillingRule, type BillingModelRule, type BillingPrice, type BillingRules } from '@deepseek-ai/dsh-token-monitor-contract'
import { extendCatalog } from './billing-catalog.ts'
import { PRICE_TABLE, type PricingTable } from './pricing.ts'

const verified = '2026-12-17'
type Currency = NonNullable<BillingModelRule['currency']>
type Provider = BillingRules['providers'][number]
type Rate = [input: number, cacheHit: number | null, output: number, cacheWrite?: number | undefined]
type Entry = [model: string, base: Rate, ...steps: Array<[through: number, next: Rate]>]

function price([input, cacheHit, output, cacheWrite]: Rate): BillingPrice {
  return { input, cacheHit, output, ...(cacheWrite === undefined ? {} : { cacheWrite }) }
}

function fixed([model, base, ...steps]: Entry): BillingModelRule {
  const rates = [base, ...steps.map(([, next]) => next)]
  return { ...emptyBillingRule(model), fixed: price(base),
    tiers: steps.length ? rates.map((rate, i) => ({ maxInputTokens: steps[i]?.[0] ?? null, ...price(rate) })) : [] }
}

function group(provider: string, name: string, currency: Currency, url: string, basis: string, models: BillingModelRule[]): Provider {
  for (const rule of models) {
    rule.currency = currency
    rule.source = { templateId: provider + '/' + rule.model, version: verified, name, url, verifiedAt: verified,
      originalCurrency: currency, originalUnit: 'per million tokens', conversionBasis: basis, modified: false }
  }
  return { provider, enabled: true, models }
}

function deepseek(table: PricingTable): Provider {
  const periods = table.peakHours.map(([start, end]) => ({ days: [1, 2, 3, 4, 5], start: start * 60, end: end * 60 }))
  const models = Object.entries(table.models).map(([model, rates]) => ({
    ...emptyBillingRule(model), mode: 'peak' as const, peak: { ...rates.peak }, offPeak: { ...rates.offPeak }, periods: structuredClone(periods),
  }))
  if (table !== PRICE_TABLE && JSON.stringify(table) !== JSON.stringify(PRICE_TABLE)) {
    return { provider: 'deepseek-official', enabled: true, models: models.map(rule => ({ ...rule, currency: 'CNY' })) }
  }
  return group('deepseek-official', 'DeepSeek', 'CNY', 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/', '北京时间工作日峰谷价，法定节假日按低谷价', models)
}

function openai(): Provider {
  // Standard text API, 30-minute cache writes where separately priced. The long
  // context multiplier applies to the entire request, including cache tokens.
  const long = (model: string, [input, hit, output, write]: Rate): Entry =>
    [model, [input, hit, output, write], [272_000, [input * 2, hit === null ? null : hit * 2, Number((output * 1.5).toFixed(6)), write === undefined ? undefined : write * 2]]]
  const rows: Entry[] = [
    long('gpt-6.3-astra', [8, .4, 40, 10]), long('gpt-6.2-astra', [8, .4, 40, 10]),
    long('gpt-6.2-sol', [2, .1, 10, 2.5]), long('gpt-6.1-sol', [2, .1, 10, 2.5]),
    long('gpt-6.1-terra', [1, .05, 5, 1.25]), long('gpt-6-luna', [.1, .01, .5, .125]),
    long('gpt-6-astra', [10, 1, 50, 12.5]), long('gpt-6-sol', [2, .2, 10, 2.5]),
    long('gpt-5.6-sol', [5, .5, 30, 6.25]), long('gpt-5.6-terra', [2, .2, 12, 2.5]),
    long('gpt-5.6-luna', [.2, .02, 1.2, .25]), long('gpt-5.5', [5, .5, 30]),
    long('gpt-5.5-pro', [30, null, 180]), long('gpt-5.4', [2.5, .25, 15]),
    long('gpt-5.4-pro', [30, null, 180]), ['gpt-5.4-mini', [.75, .075, 4.5]],
    ['gpt-5.2', [1.75, .175, 14]], ['gpt-5.2-pro', [21, null, 168]],
    long('gpt-6-cyber', [20, 2, 100, 25]), ['gpt-5.6-cyber', [12.5, 1.25, 75, 15.625]],
    long('gpt-6-rosalind', [10, 1, 50, 12.5]), ['gpt-rosalind-research', [5, .5, 25]], ['gpt-rosalind-discovery', [5, .5, 25]],
    long('gpt-6.2-astra-law', [8, .4, 40, 10]), long('gpt-6-astra-law', [10, 1, 50]),
    long('gpt-6.3-astra-healthcare', [8, .4, 40, 10]), long('gpt-6.2-astra-healthcare', [8, .4, 40, 10]),
    long('gpt-6.2-sol-healthcare', [2, .1, 10, 2.5]), long('gpt-6-astra-healthcare', [10, 1, 50]),
    long('gpt-6.1-sol-healthcare', [2, .1, 10]), long('gpt-6.1-terra-healthcare', [1, .05, 5, 1.25]),
    long('gpt-6-luna-healthcare', [.1, .01, .5, .125]), ['chat-latest', [5, .5, 30]], ['gpt-5-search-api', [1.25, .125, 10]],
  ]
  return group('openai', 'OpenAI', 'USD', 'https://developers.openai.com/api/docs/pricing', 'Standard · Text · 30 min cache write where applicable', rows.map(fixed))
}

function google(now: number): Provider {
  const regular = now >= Date.UTC(2027, 0, 1)
  const flash: Rate = regular ? [1.5, .15, 7.5] : [.75, .075, 3.75]
  const rows: Entry[] = [
    ['gemini-4-carbon', [4, .2, 20]], ['gemini-4-neon', [3, .15, 15]], ['gemini-4-hydrogen', [1.5, .075, 7.5]],
    ['gemini-3.8-flash', flash], ['gemini-3.6-flash', flash], ['gemini-3.5-flash-lite', [.3, .03, 2.5]],
    ['gemini-3.1-pro-preview', [2, .2, 12], [200_000, [4, .4, 18]]],
    ['gemini-3.1-pro-preview-customtools', [2, .2, 12], [200_000, [4, .4, 18]]],
    ['gemini-3-flash-preview', [.5, .05, 3]],
    ['gemini-2.5-flash-lite', [.1, .01, .4]],
  ]
  if (now < Date.UTC(2027, 4, 7)) rows.push(['gemini-3.1-flash-lite', [.25, .025, 1.5]])
  const result = group('google', 'Google Gemini', 'USD', 'https://aistudio.google.com/docs/pricing', 'Standard · Text', rows.map(fixed))
  for (const rule of result.models) {
    if (rule.source && rule.model === 'gemini-3.1-flash-lite') rule.source.conversionBasis += ' · 2027-05-07 停服'
    if (!rule.source || !['gemini-3.8-flash', 'gemini-3.6-flash'].includes(rule.model)) continue
    if (regular) rule.source.version = rule.source.effectiveAt = '2027-01-01'
    else rule.source.conversionBasis += ' · 优惠至 2026-12-31，已保存规则到期后需重新套用'
  }
  return result
}

function grok(): Provider {
  const rows: Array<[string, Rate]> = [
    ['grok-4.7', [2, .5, 6]], ['grok-4.6', [2, .5, 6]], ['grok-4.5', [2, .3, 6]],
    ['grok-4.3', [1.25, .2, 2.5]], ['grok-4.20-0309-reasoning', [1.25, .2, 2.5]],
    ['grok-4.20-0309-non-reasoning', [1.25, .2, 2.5]], ['grok-4.20-multi-agent-0309', [1.25, .2, 2.5]],
  ]
  return group('xai', 'xAI Grok', 'USD', 'https://docs.grok.com/developers/pricing', 'Global · Text · ≥200K ×2',
    rows.map(([model, rate]) => fixed([model, rate, [199_999, [rate[0] * 2, rate[1]! * 2, rate[2] * 2]]])))
}

/** Defaults are used only without a saved configuration. The template picker
 * always requests the public table, independent of local DeepSeek overrides. */
export function defaultBillingRules(table: PricingTable = PRICE_TABLE, now = Date.now()): BillingRules {
  const catalog = (provider: string, name: string, currency: Currency, url: string, note: string, rows: Entry[]) =>
    group(provider, name, currency, url, note, rows.map(fixed))
  const qwen = catalog('qwen', '通义千问', 'CNY', 'https://help.aliyun.com/zh/model-studio/model-pricing', '中国内地（北京）· 标准价 · 隐式缓存', [
    ['qwen4-max', [10, null, 30]], ['qwen3.8-max', [12, null, 36]], ['qwen3.8-flash', [.8, null, 2.7]],
    ['qwen3.7-max', [12, 2.4, 36]], ['qwen3.7-plus', [2, .4, 8], [256_000, [6, 1.2, 24]]],
    ['qwen3.7-flash', [.2, .04, .8], [32_000, [.6, .12, 2.4]], [256_000, [1.2, .24, 4.8]]],
  ])
  for (const rule of qwen.models) {
    if (rule.fixed.cacheHit === null && rule.source) rule.source.conversionBasis += ' · 命中价未公开，命中时标为未计价'
  }
  const rules: BillingRules = { version: 1, providers: [
    deepseek(table),
    catalog('xiaomi', '小米 MiMo', 'CNY', 'https://mimo.mi.com/docs/price/pay-as-you-go', '中国内地 · 实时文本 · 缓存写入限时免费', [
      ['mimo-v2.6-pro', [3, .025, 6, 0]], ['mimo-v2.6-flash', [1, .02, 2, 0]], ['mimo-v2.6-pro-ultraspeed', [30, .25, 60, 0]],
    ]),
    catalog('zhipu', '智谱 GLM', 'CNY', 'https://docs.bigmodel.cn/cn/guide/start/pricing', '中国内地 · 标准价', [
      ['glm-5.4', [8, 2, 28]], ['glm-5.3', [8, 2, 28]], ['glm-5.2', [8, 2, 28]],
      ['glm-5.3-flash', [.8, .23, 2.8]], ['glm-5.3-flashx', [2, .57, 7]], ['glm-5.3-flashx-legal', [2, .57, 7]],
      ['glm-5.1', [6, 1.3, 24], [31_999, [8, 2, 28]]], ['glm-5-turbo', [5, 1.2, 22], [31_999, [7, 1.8, 26]]],
      ['glm-5v-turbo', [5, 1.2, 22], [31_999, [7, 1.8, 26]]], ['glm-5', [4, 1, 18], [31_999, [6, 1.5, 22]]],
    ]),
    catalog('kimi', 'Kimi', 'CNY', 'https://platform.kimi.com/docs/pricing/chat', '中国内地 · 5 分钟缓存', [
      ['kimi-k3.1-pro', [13, 1.3, 68, 13]], ['kimi-k3.1-pro-highspeed', [26, 1.3, 136, 26]], ['kimi-k3', [20, 2, 100, 20]],
    ]),
    catalog('minimax', 'MiniMax', 'CNY', 'https://platform.minimax.cn/docs/pricing/overview', '中国内地 · 实时文本', [
      ['MiniMax-M4', [5, .3, 20]], ['MiniMax-M4-Highspeed', [10, .6, 40]], ['MiniMax-M3.1-Flash', [1, .1, 4]],
    ]),
    qwen, openai(), google(now), grok(),
    catalog('anthropic', 'Anthropic Claude', 'USD', 'https://platform.claude.com/docs/en/about-claude/pricing', 'Standard · Text · 5 min cache write', [
      ['claude-mythos-5-2', [8, .2, 40, 10]], ['claude-fable-5-1', [10, .25, 50, 12.5]],
      ['claude-mythos-5-1', [10, .25, 50, 12.5]], ['claude-fable-5', [10, 1, 50, 12.5]], ['claude-mythos-5', [10, 1, 50, 12.5]],
      ['claude-haiku-4-5-20251001', [1, .1, 5, 1.25]],
      ['claude-fable-5-2', [8, .2, 40, 10]], ['claude-opus-5-5', [4, .2, 20, 5]], ['claude-sonnet-5-5', [2, .1, 10, 2.5]],
      ['claude-haiku-5-5', [.1, .01, .5, .125], [100_000, [.5, .05, 2.5, .625]]],
      ['claude-opus-4-8', [5, .5, 25, 6.25]], ['claude-opus-4-7', [5, .5, 25, 6.25]], ['claude-opus-4-6', [5, .5, 25, 6.25]],
      ['claude-opus-5', [5, .5, 25, 6.25]], ['claude-sonnet-4-6', [3, .3, 15, 3.75]], ['claude-sonnet-5', [2, .2, 10, 2.5]],
    ]),
  ] }
  extendCatalog(rules, now, false)
  return rules
}

/** Include price cards billed by non-token units only in the picker. */
export function officialBillingTemplates(now = Date.now()): BillingRules {
  const rules = defaultBillingRules(PRICE_TABLE, now)
  extendCatalog(rules, now, true)
  return rules
}
