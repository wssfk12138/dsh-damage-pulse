/**
 * 会话累计存储 + 单次用量明细持久化（JSONL）。
 * 会话累计（tokenCost projection）已由 session-projection-cache 持久化；
 * 这里额外落盘单次用量明细，供历史查询与导出。
 * @module dsh-token-monitor/storage
 */

import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { replaceHistoryFile } from './history-file.ts'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import { join } from 'node:path'
import { addUsageCost, beijingDateKey, foldUsage } from './todaySpend.ts'
import { freezeFacts, isValidUsageRecord, normalizeUsageRecord, type SessionSummary, type TodaySpendInfo, type UsageRecord } from './types.ts'

/** 明细数据目录：~/.dsh/data/dsh-token-monitor/ */
const DATA_DIR = dshHomePath('data', 'dsh-token-monitor')

  /** 保留参数用于兼容既有构造器；历史记录按写入时状态读取，不按当前规则重算。 */
export type UsageEligibility = (record: UsageRecord) => boolean

/** 按会话累计用量与金额，并追加持久化单次明细。 */
export class UsageStorage {
  // Intern only validated, byte-equivalent facts, including source and tier.
  // A rule ID alone cannot identify the rate applied to an individual request.
  private readonly facts = new Map<string, object>()
  private readonly summaries = new Map<string, SessionSummary>()
  private readonly records: UsageRecord[] = []
  private readonly dailySpend = new Map<string, { cost: number; costUsd?: number; calls: number }>()
  private readonly seenSourceEvents = new Set<string>()
  readonly dataDir: string

  /** Clear plugin-owned history without touching host session logs. */
  clear(): void {
    this.replaceHistory([])
  }

  /** Erase saved monetary decisions while retaining token usage; never reprice. */
  clearBilling(): void {
    this.replaceHistory(this.records.map(record => {
      const cleared: UsageRecord = { ...record, cost: 0, costInput: 0, costOutput: 0,
        costCache: 0, costCacheRead: 0, costCacheWrite: 0, billingStatus: 'unpriced', peak: false }
      delete cleared.billingRule
      delete cleared.billingApplied
      delete cleared.billingReason
      delete cleared.billingRuleVersion
      delete cleared.modelMultiplier
      return cleared
    }))
  }

  private replaceHistory(records: UsageRecord[]): void {
    replaceHistoryFile(join(this.dataDir, 'usage.jsonl'), records.map(record => JSON.stringify(record) + '\n').join(''))
    this.records.length = 0
    this.facts.clear()
    this.summaries.clear(); this.dailySpend.clear(); this.seenSourceEvents.clear()
    this.loadHistory()
  }

  constructor(_isEligible: UsageEligibility, dataDir: string = DATA_DIR) {
    this.dataDir = dataDir
    try {
      mkdirSync(this.dataDir, { recursive: true })
    } catch (error) {
      console.warn(`[dsh-token-monitor] 创建数据目录失败: ${String(error)}`)
    }
    this.loadHistory()
  }

  /** 冷启动回读历史明细（fail-soft：文件缺失/损坏行静默跳过）。 */
  private loadHistory(): void {
    try {
      const text = readFileSync(join(this.dataDir, 'usage.jsonl'), 'utf8')
      let excluded = 0
      for (const line of text.split('\n')) {
        const trimmed = line.trim()
        if (trimmed === '') continue
        try {
          const record = normalizeUsageRecord(JSON.parse(trimmed))
          if (record !== undefined && isValidUsageRecord(record)) this.index(record)
          else excluded++
        } catch {
          // 跳过损坏的行
        }
      }
      if (this.records.length > 0) {
        console.log(`[dsh-token-monitor] 已加载 ${this.records.length} 条历史明细`)
      }
      if (excluded > 0) {
        console.log(`[dsh-token-monitor] 已从运行时汇总排除 ${excluded} 条不合格历史明细（原始 JSONL 未修改）`)
      }
    } catch {
      // 首次运行无文件，静默
    }
  }

  private intern<T extends object>(value: T): T {
    const key = JSON.stringify(value)
    const prior = this.facts.get(key)
    if (prior) return prior as T
    if (this.facts.size >= 512) this.facts.delete(this.facts.keys().next().value!)
    const shared = freezeFacts(structuredClone(value))
    this.facts.set(key, shared)
    return shared
  }

  /** Cold replay and live appends use the same deduplication, totals and day index. */
  private index(record: UsageRecord): SessionSummary | undefined {
    if (this.isDuplicateSourceEvent(record)) return undefined
    if (record.billingRule) record.billingRule = this.intern(record.billingRule)
    if (record.billingApplied) record.billingApplied = this.intern(record.billingApplied)
    const { sessionId } = record
    const totals = foldUsage(this.summaries.get(sessionId), record)
    const totalTokens = totals.inputTokens + totals.cacheReadTokens + totals.cacheWriteTokens + totals.outputTokens
    const next = { sessionId, ...totals, totalTokens }
    this.summaries.set(sessionId, next)
    this.records.push(record)
    this.addToDailySpend(record)
    return next
  }

  /** 将合格明细累加到北京时间日期索引，避免今日消费查询重复扫描全部历史。 */
  private addToDailySpend(record: UsageRecord): void {
    if (record.billingStatus !== undefined && record.billingStatus !== 'priced') return
    const date = beijingDateKey(record.timestamp)
    const previous = this.dailySpend.get(date)
    this.dailySpend.set(date, { ...addUsageCost(previous, record), calls: (previous?.calls ?? 0) + 1 })
  }

  /** 把一条单次记录累加到对应会话，并追加持久化明细。 */
  add(record: UsageRecord): SessionSummary | undefined {
    if (!isValidUsageRecord(record)) return undefined
    const next = this.index({ ...record })
    if (!next) return undefined
    try {
      appendFileSync(join(this.dataDir, 'usage.jsonl'), `${JSON.stringify(record)}\n`, 'utf8')
    } catch (error) {
      console.warn(`[dsh-token-monitor] 明细落盘失败: ${String(error)}`)
    }

    return next
  }

  private isDuplicateSourceEvent(record: UsageRecord): boolean {
    if (record.sourceEventSeq === undefined) return false
    const key = JSON.stringify([record.sessionId, record.sourceEventSeq])
    if (this.seenSourceEvents.has(key)) return true
    this.seenSourceEvents.add(key)
    return false
  }

  get(sessionId: string): SessionSummary | undefined {
    return this.summaries.get(sessionId)
  }

  list(): SessionSummary[] {
    return [...this.summaries.values()]
  }

  /** 单次用量明细（可按会话过滤）。 */
  history(sessionId?: string): UsageRecord[] {
    if (sessionId === undefined) return [...this.records]
    return this.records.filter((record) => record.sessionId === sessionId)
  }

  /** 按北京时间自然日聚合当前运行时已通过资格门禁的记录。 */
  serviceSpend?: (date: string) => { cost: number; calls: number; statementUnavailable?: boolean }
  todaySpend(now = Date.now()): TodaySpendInfo {
    const date = beijingDateKey(now)
    const summary = this.dailySpend.get(date)
    const services = this.serviceSpend?.(date)
    return {
      date,
      timeZone: 'Asia/Shanghai',
      currency: 'CNY',
      ...(services?.statementUnavailable ? { statementUnavailable: true } : {}),
      ...(summary?.costUsd ? { costUsd: summary.costUsd } : {}),
      cost: (summary?.cost ?? 0) + (services?.cost ?? 0),
      calls: (summary?.calls ?? 0) + (services?.calls ?? 0),
      updatedAt: now,
    }
  }
}
