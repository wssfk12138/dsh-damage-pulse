import type { DetailRow } from '@deepseek-ai/dsh-token-monitor-contract'
import { serviceRequests } from './service-usage.ts'
import { isOfficialProvider, sameProviderFamily } from './pricing.ts'
import { beijingDateKey } from './todaySpend.ts'
import type { UsageRecord } from './types.ts'

export type UsageSummaryRange = 'all' | '30d' | '7d' | 'yesterday' | 'today' | 'custom'

/** Inclusive millisecond window shared by the overview and the usage record list. */
export interface UsageSummaryWindow {
  from: number
  to: number
}

export interface UsageSummary {
  statementUnavailable?: boolean
  range: UsageSummaryRange
  from: string | null
  to: string
  spendCny: number | null
  spendUsd?: number
  costPer100mTokensUsd?: number | null
  activeDaySpendUsd?: number
  requestCount: number
  totalTokens: number
  cacheHitTokens: number
  cacheHitRate: number
  activeDays: number
  costPer100mTokensCny: number | null
  activeDaySpendCny: number | null
}

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  const utc = Date.UTC(year, month - 1, day + days)
  const shifted = new Date(utc)
  return `${shifted.getUTCFullYear().toString().padStart(4, '0')}-${(shifted.getUTCMonth() + 1).toString().padStart(2, '0')}-${shifted.getUTCDate().toString().padStart(2, '0')}`
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isValidRecord(record: UsageRecord): boolean {
  return Number.isFinite(record.timestamp)
    && isFiniteNonNegative(record.cost)
    && isFiniteNonNegative(record.inputTokens)
    && isFiniteNonNegative(record.outputTokens)
    && isFiniteNonNegative(record.cacheReadTokens)
    && isFiniteNonNegative(record.cacheWriteTokens)
}

function rangeStart(range: UsageSummaryRange, today: string): string | null {
  if (range === 'all') return null
  if (range === 'today' || range === 'yesterday') return today
  if (range === '7d') return addDays(today, -6)
  return addDays(today, -29)
}

/** A custom range is only aggregatable with finite, ordered, non-negative millisecond bounds. */
function validWindow(window: UsageSummaryWindow | undefined): UsageSummaryWindow | undefined {
  if (window === undefined) return undefined
  return Number.isFinite(window.from) && Number.isFinite(window.to) && window.from >= 0 && window.to >= window.from ? window : undefined
}

/** Aggregate all usage identities; historical prices only contribute to monetary metrics. */
export function summarizeUsage(records: readonly UsageRecord[], range: UsageSummaryRange, now = Date.now(), provider?: string, window?: UsageSummaryWindow, services: readonly DetailRow[] = [], statementUnavailable = false): UsageSummary | undefined {
  if (!['all', '30d', '7d', 'yesterday', 'today', 'custom'].includes(range)) return undefined
  // 自定义范围按调用方给出的毫秒边界聚合，与使用记录列表使用同一窗口；边界非法时不可聚合。
  const custom = range === 'custom' ? validWindow(window) : undefined
  if (range === 'custom' && custom === undefined) return undefined
  const today = Number.isFinite(now) ? beijingDateKey(now) : '1970-01-01'
  const to = custom ? beijingDateKey(custom.to) : range === 'yesterday' ? addDays(today, -1) : today
  const from = custom ? beijingDateKey(custom.from) : rangeStart(range, to)
  const days = new Set<string>(), yuan = new Set<string>(), dollars = new Set<string>()
  function selectedDay(timestamp: number) {
    if (custom ? timestamp < custom.from || timestamp > custom.to : timestamp > now) return
    const day = beijingDateKey(timestamp)
    if (custom || ((!from || day >= from) && day <= to)) return day
  }

  let requestCount = 0, totalTokens = 0, inputTokens = 0, cacheHitTokens = 0
  let spendCny = 0, spendUsd = 0, cnyTokens = 0, usdTokens = 0, servicesCny = 0
  for (const row of records) {
    if (!isValidRecord(row) || !sameProviderFamily(provider, row.provider)) continue
    const day = selectedDay(row.timestamp)
    if (!day) continue
    days.add(day)
    requestCount++
    const tokens = row.inputTokens + row.cacheReadTokens + row.cacheWriteTokens + row.outputTokens
    totalTokens += tokens
    inputTokens += row.inputTokens
    cacheHitTokens += row.cacheReadTokens
    if (row.billingStatus !== undefined && row.billingStatus !== 'priced') continue
    if (row.billingRule?.currency === 'USD') {
      dollars.add(day)
      spendUsd += row.cost
      usdTokens += tokens
    } else {
      yuan.add(day)
      spendCny += row.cost
      cnyTokens += tokens
    }
  }
  const includeServices = !provider || isOfficialProvider(provider)
  let hasYuan = yuan.size > 0
  if (includeServices) for (const row of services) {
    if (row.status !== 'success' || !Number.isFinite(row.timestamp)) continue
    const day = selectedDay(row.timestamp)
    if (!day) continue
    days.add(day)
    yuan.add(day)
    requestCount += serviceRequests(row)
    if (row.cost !== undefined) { servicesCny += row.cost; hasYuan = true }
  }

  const rounded = days.size && !hasYuan ? null : Math.round((spendCny + servicesCny) * 1e6) / 1e6
  const cnyDays = dollars.size ? yuan.size : days.size
  return {
    ...(statementUnavailable && includeServices ? { statementUnavailable: true } : {}),
    range,
    from: days.size ? from ?? [...days].reduce((a,b) => a < b ? a : b) : null,
    to,
    spendCny: rounded,
    ...(dollars.size ? { spendUsd, costPer100mTokensUsd: usdTokens ? spendUsd / usdTokens * 1e8 : null,
      activeDaySpendUsd: spendUsd / dollars.size } : {}),
    requestCount,
    totalTokens,
    cacheHitTokens,
    cacheHitRate: inputTokens + cacheHitTokens > 0 ? cacheHitTokens / (inputTokens + cacheHitTokens) : 0,
    activeDays: days.size,
    costPer100mTokensCny: cnyTokens > 0 && rounded !== null ? spendCny / cnyTokens * 1e8 : null,
    activeDaySpendCny: cnyDays > 0 && rounded !== null ? rounded / cnyDays : null,
  }
}
