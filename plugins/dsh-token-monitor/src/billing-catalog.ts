/** Additional active SKUs and aliases verified against the vendors' pricing and
 * retirement pages. Dates filter newly offered templates, never saved rules. */
import { emptyBillingRule, type BillingRules, type BillingModelRule, type BillingPrice } from '@deepseek-ai/dsh-token-monitor-contract'
import { addReferenceCards } from './billing-reference-cards.ts'

export type Rate = [input: number, hit: number | null, output: number | null, write?: number | undefined]
function rate([input, cacheHit, output, cacheWrite]: Rate): BillingPrice {
  return { input, cacheHit, output, ...(cacheWrite === undefined ? {} : { cacheWrite }) }
}

export function fixed([model, base, ...steps]: [string, Rate, ...[number, Rate][]]): BillingModelRule {
  const rule = emptyBillingRule(model)
  rule.fixed = rate(base)
  if (steps.length) {
    const tiers = [base, ...steps.map(([, next]) => next)]
    rule.tiers = tiers.map((values, i) => ({ maxInputTokens: steps[i]?.[0] ?? null, ...rate(values) }))
  }
  return rule
}

export function catalogWriter(rules: BillingRules, now: number) {
  return (provider: string) => {
    const group = rules.providers.find(p => p.provider === provider)!
    const base = group.models[0]!
    function add(ids: string, rates: Rate | string | null, note: string, until?: string, steps: [number, Rate][] = []) {
      if (until && now >= Date.parse(until)) return
      for (const model of ids.split(' ')) {
        const original = typeof rates === 'string' ? group.models.find(m => m.model === rates)! : base
        const rule = Array.isArray(rates) ? fixed([model, rates, ...steps])
          : rates === null ? emptyBillingRule(model) : structuredClone(original)
        rule.model = model
        rule.currency = base.currency!
        const source = original.source!
        rule.source = { ...source, templateId: provider + '/' + model,
          conversionBasis: [note, typeof rates === 'string' ? source.conversionBasis : '', until && (until + ' 停服')].filter(Boolean).join(' · '),
          ...(rates === null ? { originalUnit: '见计价说明', referenceOnly: true } : {}) }
        group.models.push(rule)
      }
    }
    return add
  }
}

export function extendCatalog(rules: BillingRules, now: number, references: boolean) {
  const writer = catalogWriter(rules, now)
  if (references) return addReferenceCards(writer)
  const gpt = writer('openai')
  // https://developers.openai.com/api/docs/deprecations
  const legacy = '标准文本 · 仍可调用'
  gpt('gpt-5.4-nano gpt-5.4-nano-2026-03-17', [.2, .02, 1.25], legacy, '2027-04-01')
  gpt('gpt-5.3-codex', [1.75, .175, 14], legacy, '2027-04-01')
  gpt('gpt-5.1 gpt-5.1-2025-11-13', [1.25, .125, 10], legacy, '2027-04-01')
  gpt('gpt-4.1 gpt-4.1-2025-04-14', [2, .5, 8], legacy, '2027-01-14')
  gpt('gpt-4.1-mini gpt-4.1-mini-2025-04-14', [.4, .1, 1.6], legacy, '2027-01-14')
  gpt('gpt-4o gpt-4o-2024-08-06 gpt-4o-2024-11-20', [2.5, 1.25, 10], legacy, '2027-01-14')
  gpt('gpt-4o-mini gpt-4o-mini-2024-07-18', [.15, .075, .6], legacy, '2027-01-14')
  gpt('gpt-5.5-cyber-preview', [12.5, 1.25, 75], legacy, '2027-02-01')
  gpt('gpt-daybreak-red-latest', 'gpt-5.6-cyber', '官网别名 → gpt-5.6-cyber')
  gpt('gpt-daybreak-blue-latest', 'gpt-5.6-sol', '官网别名 → gpt-5.6-sol')
  gpt('text-embedding-3-large', [.13, null, null], '向量 · 仅输入')
  gpt('text-embedding-3-small', [.02, null, null], '向量 · 仅输入')
  gpt('text-embedding-ada-002', [.1, null, null], '向量 · 仅输入')
  gpt('omni-moderation-latest', [0, 0, 0], '内容审核 · 免费')
  gpt('gpt-4o-mini-tts gpt-4o-mini-tts-2025-03-20 gpt-4o-mini-tts-2025-12-15', [.6, null, 12], '文本输入 · 音频输出', '2027-01-06')

  // https://platform.claude.com/docs/en/about-claude/model-deprecations
  const claude = writer('anthropic')
  claude('claude-opus-4-5-20251101 claude-opus-4-5', [5, .5, 25, 6.25], '5 分钟缓存', '2027-01-22')
  claude('claude-haiku-4-5', 'claude-haiku-4-5-20251001', '官网别名 → claude-haiku-4-5-20251001')
  claude('claude-mythos-preview', [25, null, 125], '受限预览 · 额度用完后按量计费，未公布缓存价格及最终退役日')
  const preview = rules.providers.find(p => p.provider === 'anthropic')!.models.at(-1)!
  preview.source!.url = 'https://anthropic.com/glasswing'
  preview.fixed.cacheWrite = null

  // https://aistudio.google.com/docs/deprecations — endpoint redirects, not guessed aliases.
  const gemini = writer('google')
  gemini('gemini-4-argon', 'gemini-4-carbon', '仅存量项目 → gemini-4-carbon')
  gemini('gemini-3.7-flash gemini-2.5-pro', 'gemini-3.8-flash', '官网路由 → gemini-3.8-flash')
  gemini('gemini-3.5-flash', 'gemini-3.6-flash', '官网路由 → gemini-3.6-flash')
  gemini('gemini-2.5-flash', 'gemini-3.5-flash-lite', '官网路由 → gemini-3.5-flash-lite')
  const regular = now >= Date.UTC(2027, 0, 1)
  const promo = regular ? '2027-01-01 起生效' : '优惠至 2026-12-31，已保存规则到期后需重新套用'
  gemini('gemini-robotics-er-2-preview', regular ? [2, .2, 10] : [1, .1, 5], promo)
  gemini('gemini-robotics-er-2-streaming-preview', regular ? [2, null, 10] : [1, null, 5], promo)
  gemini('gemini-decision-2 gemini-decision-1', [.1, null, null], '仅输入 · 无输出 Token')
  gemini('gemini-embedding-001', [.15, null, null], '文本向量 · 仅输入', '2028-05-14')
  gemini('gemini-embedding-2', [.2, null, null], '仅文本向量 · 其他输入每百万 Token 图片 $0.45、音频 $6.50、视频 $12')
  const asr = '音频输入 · 文本输出'
  gemini('gemini-transcribe-1', [1.25, null, 7.5], asr)
  gemini('gemini-transcribe-live-1', [2.5, null, 15], asr)
  gemini('gemini-3.5-transcribe', [2, null, 12], asr)
  gemini('gemini-3.5-transcribe-live', [3.5, null, 21], asr)
  gemini('gemini-4-live-translate gemini-3.5-live-translate-preview', [3.5, null, 21], '音频输入与输出')
  const tts = '文本输入 · 音频输出'
  gemini('gemini-3.8-flash-tts', regular ? [1, null, 18] : [.5, null, 9], tts + ' · ' + promo)
  gemini('gemini-3.8-flash-lite-tts', regular ? [1, null, 12] : [.5, null, 6], tts + ' · ' + promo)
  gemini('gemini-3.1-flash-tts-preview', [1, null, 20], tts, '2026-12-18')
  gemini('gemini-2.5-flash-preview-tts', [.5, null, 10], tts, '2026-12-18')
  gemini('gemini-2.5-pro-preview-tts', [1, null, 20], tts, '2026-12-18')
  if (regular) {
    for (const model of rules.providers.find(p => p.provider === 'google')!.models) {
      if (model.source?.conversionBasis.includes(promo)) model.source.version = model.source.effectiveAt = '2027-01-01'
    }
  }

  // Exact aliases from each xAI model card. Never drop a suffix to guess a price.
  const xai = writer('xai')
  for (const model of ['grok-4.7', 'grok-4.6', 'grok-4.5', 'grok-4.3']) xai(model + '-latest', model, '官网别名 → ' + model)
  xai('grok-build-latest', 'grok-4.5', '官网别名 → grok-4.5')
  const grokAliases = (model: string, names: string[]) =>
    xai(names.map(id => 'grok-4.20' + id).join(' '), model, '官网别名 → ' + model)
  grokAliases('grok-4.20-multi-agent-0309', ['-multi-agent', '-multi-agent-latest', '-multi-agent-beta-latest',
    '-multi-agent-experimental-beta-0304', '-multi-agent-experimental-beta-latest', '-multi-agent-beta-0309'])
  grokAliases('grok-4.20-0309-reasoning', ['', '-reasoning-latest', '-reasoning', '-0309', '-beta-0309-reasoning',
    '-beta', '-beta-0309', '-beta-latest', '-beta-latest-reasoning', '-beta-reasoning', '-experimental-beta-0304-reasoning',
    '-experimental-beta-0304', '-experimental-beta-reasoning-latest', '-experimental-beta-latest', '-reasoning-gv2'])
  grokAliases('grok-4.20-0309-non-reasoning', ['-non-reasoning', '-non-reasoning-latest', '-beta-non-reasoning',
    '-beta-latest-non-reasoning', '-experimental-beta-0304-non-reasoning', '-experimental-beta-non-reasoning-latest',
    '-beta-0309-non-reasoning', '-non-reasoning-gv2'])

  const mi = writer('xiaomi')
  mi('mimo-v2.5-tts mimo-v2.5-tts-voiceclone mimo-v2.5-tts-voicedesign', [0, 0, 0], '中国内地 · 语音合成限时免费')
  const glm = writer('zhipu')
  glm('glm-ocr', [.2, null, .2], '中国内地 · 不支持缓存')
  glm('glm-asr-2512', [16, null, 0], '音频输入 · 输出不计费')
  glm('embedding-3 embedding-2', [.5, null, null], '向量 · 仅输入')
  glm('rerank glm-rerank-pro', [.8, null, null], '重排序 · 仅输入')
  const kimi = writer('kimi')
  const k2 = '中国内地 · 仅存量用户，计划 2026 年 12 月底下线'
  kimi('kimi-k2.7-code', [6.5, 1.3, 27], k2)
  kimi('kimi-k2.7-code-highspeed', [13, 2.6, 54], k2)
  kimi('kimi-k2.6', [6.5, 1.1, 27], k2)
  const mini = writer('minimax')
  mini('MiniMax-Internal-Model', [5, .3, 20], '中国内地 · 标准价')
  mini('MiniMax-H3-Context-IR', [5.8, null, 23], '中国内地 · 上下文')
  mini('H3-Image-Context-IR', [15, null, null], '中国内地 · 图片输入')

  const qwen = writer('qwen')
  const standard = '中国内地（北京）· 标准价'
  const cache = standard + ' · 隐式缓存'
  const undisclosed = cache + ' · 命中价未公开，命中时标为未计价'
  qwen('qwen3.8-max-0902', 'qwen3.8-max', '0902')
  qwen('qwen3.7-max-2026-06-08 qwen3.7-max-2026-05-20', 'qwen3.7-max', '快照')
  qwen('qwen3.7-max-preview qwen3.7-max-2026-05-17', [12, null, 36], standard)
  qwen('qwen-max', [2.4, null, 9.6], standard)
  qwen('qwen3.7-plus-2026-05-26', 'qwen3.7-plus', '快照')
  qwen('qwen3.7-flash-2026-07-15', 'qwen3.7-flash', '快照')
  qwen('qwen3.6-plus', [2, .4, 12], cache, undefined, [[256_000, [8, 1.6, 48]]])
  qwen('qwen3.6-plus-2026-04-02', [2, null, 12], standard, undefined, [[256_000, [8, null, 48]]])
  qwen('qwen3.6-flash', [1.2, .24, 7.2], cache, undefined, [[256_000, [4.8, .96, 28.8]]])
  qwen('qwen3.6-flash-2026-04-16', [1.2, null, 7.2], standard, undefined, [[256_000, [4.8, null, 28.8]]])
  qwen('qwen3.5-plus qwen3.5-plus-2026-04-20', [.8, .16, 4.8], cache, undefined, [[128_000, [2, .4, 12]], [256_000, [4, .8, 24]]])
  qwen('qwen3.5-plus-2026-02-15', [.8, null, 4.8], standard, undefined, [[128_000, [2, null, 12]], [256_000, [4, null, 24]]])
  qwen('qwen3.5-flash', [.2, .04, 2], cache, undefined, [[128_000, [.8, .16, 8]], [256_000, [1.2, .24, 12]]])
  qwen('qwen3.5-flash-2026-02-23', [.2, null, 2], standard, undefined, [[128_000, [.8, null, 8]], [256_000, [1.2, null, 12]]])
  qwen('qwen-plus', [.8, .16, 2], cache + ' · 非思考模式，思考输出分档为 8 / 24 / 64 元', undefined, [[128_000, [2.4, .48, 20]], [256_000, [4.8, .96, 48]]])
  qwen('qwen-plus-latest qwen-plus-2025-12-01', [.8, null, 2], standard + ' · 非思考模式，思考输出分档为 8 / 24 / 64 元', undefined, [[128_000, [2.4, null, 20]], [256_000, [4.8, null, 48]]])
  qwen('qwen-plus-2025-07-14 qwen-plus-2025-04-28', [.8, null, 2], standard + ' · 非思考模式，思考输出为 8 元')
  qwen('qwen-plus-2025-01-25 qwen-plus-2025-01-12 qwen-plus-2024-12-20', [.8, null, 2], standard)
  qwen('qwen-flash', [.15, .03, 1.5], cache, undefined, [[128_000, [.6, .12, 6]], [256_000, [1.2, .24, 12]]])
  qwen('qwen-flash-2025-07-28', [.15, null, 1.5], standard, undefined, [[128_000, [.6, null, 6]], [256_000, [1.2, null, 12]]])
  qwen('qwen-long', [.5, null, 2], standard)
  qwen('qwen3.8-omni-flash', [.8, .1, 2.7], standard)
  qwen('qwen3-vl-plus', [1, .2, 10], cache, undefined, [[32_000, [1.5, .3, 15]], [128_000, [3, .6, 30]]])
  qwen('qwen3.5-ocr', [.5, null, 2], standard)
  qwen('qwen-vl-ocr qwen-vl-ocr-2025-11-20', [.3, null, .5], standard)
  qwen('qwen-vl-ocr-2024-10-28', [5, null, 5], standard)
  qwen('qwen3-coder-flash', [1, .2, 4], cache, undefined, [[32_000, [1.5, .3, 6]], [128_000, [2.5, .5, 10]], [256_000, [5, 1, 25]]])
  qwen('qwen3-coder-flash-2025-07-28', [1, null, 4], standard, undefined, [[32_000, [1.5, null, 6]], [128_000, [2.5, null, 10]], [256_000, [5, null, 25]]])
  qwen('qwen-mt-uni', [65, null, null], standard + ' · 文本翻译，文档 20、图片 32、音频 400 元/百万 Token')
  qwen('qwen-mt-plus', [1.8, null, 5.4], standard)
  qwen('qwen-mt-flash', [.7, null, 1.95], standard)
  qwen('qwen-mt-lite', [.6, null, 1.6], standard)
  qwen('qwen-doc-turbo', [.6, .12, 1], cache)
  qwen('qwen-deep-research', [54, null, 163], standard)
  qwen('qwen-deep-research-2025-12-15', [79, null, 236], standard)
  qwen('qwen4-35b-a3b', [.4, null, 2.4], undisclosed)
  qwen('qwen3.8-2.4t-a95b', [12, null, 36], undisclosed)
  qwen('qwen3.8-27b', [3, .6, 12], cache)
  qwen('qwen3.6-35b-a3b', [1.8, null, 10.8], standard)
  qwen('qwen3.6-27b', [3, null, 18], standard)
  qwen('qwen3.5-397b-a17b', [1.2, null, 7.2], standard, undefined, [[128_000, [3, null, 18]]])
  qwen('qwen3.5-122b-a10b', [.8, null, 6.4], standard, undefined, [[128_000, [2, null, 16]]])
  qwen('qwen3.5-27b', [.6, null, 4.8], standard, undefined, [[128_000, [1.8, null, 14.4]]])
  qwen('qwen3.5-35b-a3b', [.4, null, 3.2], standard, undefined, [[128_000, [1.6, null, 12.8]]])
  qwen('qwen3.7-text-embedding qwen3.7-text-rerank qwen3-vl-rerank qwen3-rerank', [.5, null, null], standard + ' · 仅输入')
  qwen('qwen3.7-text-embedding-flash', [.125, null, null], standard + ' · 仅输入')
  qwen('qwen-plus-character', [.8, .16, 2], cache)
  qwen('qwen-flash-character', [.25, null, 1.5], standard)
  qwen('qwen-flash-character-2026-02-26', [.18, null, 1.5], standard)
}
