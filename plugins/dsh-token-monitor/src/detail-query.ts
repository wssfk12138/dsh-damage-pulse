import type { DetailRow, DetailSession, DetailPage } from '@deepseek-ai/dsh-token-monitor-contract'
import type { UsageRecord } from './types.ts'
import type { UsageStorage } from './storage.ts'
import type { DetailStore } from './details.ts'
import { publicAttempt } from './details.ts'
import type { PricingTable } from './pricing.ts'
import { displayProviderId, sameProviderFamily } from './pricing.ts'

/** Only the visible page needs a full public row and its fee breakdown.
 * Ledger entries are append-only. Capture the matching telemetry at the same
 * time so that later arrivals cannot change an older page. */
type IndexedRow = DetailRow & { record?: UsageRecord; telemetry?: DetailRow | undefined }

function detailRow(item: IndexedRow): DetailRow {
  const { record, telemetry, id, status } = item
  if (!record) return { ...item }
  const row = publicAttempt({ ...telemetry, ...record, id, status })
  row.feeExplanation = { ...(record.billingRule ? { rule: structuredClone(record.billingRule) } : {}),
    ...(record.billingApplied ? { applied: structuredClone(record.billingApplied) } : {}),
    ...(record.billingReason ? { reason: record.billingReason } : {}),
    costInput: record.costInput, costOutput: record.costOutput,
    ...(record.cacheBreakdownRecorded === false ? {} : { costCacheRead: record.costCacheRead, costCacheWrite: record.costCacheWrite }) }
  if (item.linkedServices) row.linkedServices = [...item.linkedServices]
  return row
}

/** Freeze query membership while the user pages through incoming request history. */
export class DetailQueries {
  private snapshots = new Map<string, { at: number; rows: IndexedRow[]; sessions: DetailSession[] }>()
  private generation = 0
  private readonly index = new WeakMap<UsageRecord, IndexedRow>()
  constructor(private ledger: UsageStorage, private store: DetailStore, _table: PricingTable, private services: () => DetailRow[] = () => []) {}
  /** Query one bounded page; reject invalid time bounds and expired snapshots. */
  query(p: URLSearchParams, now = Date.now()): DetailPage {
    const size = Number(p.get('size') ?? 20), page = Number(p.get('page') ?? 1), tab = p.get('tab') ?? 'usage', range = p.get('range') ?? 'today'
    if (![20, 50, 100].includes(size) || !Number.isSafeInteger(page) || page < 1 || !['usage', 'errors'].includes(tab) || !['all', '30d', '7d', 'yesterday', 'today', 'custom'].includes(range)) throw new Error('INVALID_QUERY')
    for (const [key, value] of this.snapshots) if (now - value.at > 30 * 60_000) this.snapshots.delete(key)
    let token = p.get('snapshot') ?? '', snapshot = this.snapshots.get(token)
    if (token && !snapshot) throw new Error('SNAPSHOT_EXPIRED')
    if (!snapshot) {
      const merged = new Map<string, IndexedRow>()
      this.ledger.history().forEach((record, index) => {
        let item = this.index.get(record)
        const id = item?.id ?? (record.sourceEventSeq === undefined ? 'legacy:' + index : record.sessionId + ':' + record.sourceEventSeq)
        const telemetry = this.store.attempts.get(id)
        if (!item || item.telemetry !== telemetry) {
          item = { id, record, telemetry, sessionId: record.sessionId, provider: record.provider, model: record.model,
            timestamp: record.timestamp, status: telemetry?.status ?? 'success', errorType: telemetry?.errorType }
          this.index.set(record, item)
        }
        merged.set(id, item)
      })
      for (const row of this.store.attempts.values()) if (!row.serviceUsage && !merged.has(row.id)) merged.set(row.id, row)
      for (const row of this.services()) {
        const owner = this.store.serviceParents?.get(row.id)
        const parent = owner ? merged.get(owner) : undefined
        if (parent && row.serviceUsage) {
          const linkedServices = [...new Set([...(parent.linkedServices ?? []), row.serviceUsage.kind])]
          merged.set(parent.id, { ...parent, linkedServices })
          merged.set(row.id, { ...row, sessionId: parent.sessionId })
        } else merged.set(row.id, row)
      }
      snapshot = { at: now, sessions: [...this.store.sessions.values()], rows: [...merged.values()].sort((a,b) => b.timestamp - a.timestamp || b.id.localeCompare(a.id)) }
      token = now + ':' + ++this.generation
      if (this.snapshots.size >= 8) this.snapshots.delete(this.snapshots.keys().next().value!)
      this.snapshots.set(token, snapshot)
    }
    const midnight = Math.floor((snapshot.at + 8 * 3600_000) / 86400_000) * 86400_000 - 8 * 3600_000
    let from = range === 'all' ? 0 : midnight - (range === '7d' ? 6 : range === '30d' ? 29 : 0) * 86400_000, to = snapshot.at
    if (range === 'yesterday') { from = midnight - 86400_000; to = midnight - 1 }
    if (range === 'custom') {
      from = Number(p.get('from')); to = Number(p.get('to'))
      if (!p.has('from') || !p.has('to') || !Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to < from) throw new Error('INVALID_TIME')
    }
    const sessions = new Map(snapshot.sessions.map(s => [s.id, s])), session = p.get('session')
    const belongs = (id: string) => {
      const visited = new Set<string>()
      while (id && !visited.has(id)) { if (id === session) return true; visited.add(id); id = sessions.get(id)?.parent ?? '' }
      return false
    }
    const provider = p.get('provider'), model = p.get('model'), project = p.get('project')
    const search = p.get('sessionText')?.toLowerCase(), error = p.get('errorType'), cancelled = p.get('cancelled') === 'true'
    const models = new Set<string>(), providers = new Set<string>()
    const rows = snapshot.rows.filter(row => {
      providers.add(displayProviderId(row.provider))
      if (!sameProviderFamily(provider, row.provider)) return false
      models.add(row.model)
      return row.timestamp >= from && row.timestamp <= to
        && (tab === 'usage' ? row.status === 'success' : row.status === 'error' || (cancelled && row.status === 'cancelled'))
        && (!model || row.model === model) && (!project || sessions.get(row.sessionId)?.project === project)
        && (!search || ((sessions.get(row.sessionId)?.title ?? '') + ' ' + row.sessionId).toLowerCase().includes(search))
        && (!session || belongs(row.sessionId)) && (tab === 'usage' || !error || (row.errorType ?? 'unknown') === error)
    })
    const pages = Math.max(1, Math.ceil(rows.length / size)), actual = Math.min(page, pages)
    return { snapshot: token, capturedAt: snapshot.at, rows: rows.slice((actual - 1) * size, actual * size).map(detailRow), total: rows.length, page: actual, pages, size,
      sessions: snapshot.sessions, models: [...models].sort(), providers: [...providers].sort() }
  }
}
