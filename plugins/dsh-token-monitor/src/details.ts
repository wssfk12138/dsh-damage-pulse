/** Detailed usage telemetry kept separate from the charge ledger. */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { replaceHistoryFile } from './history-file.ts'
import { join } from 'node:path'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import { assistantStreamFirstTokenTime, lastAssistantStreamChunk } from '@deepseek-ai/dsh-llm'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-session-title'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-session-persistence'
import type { Session } from '@deepseek-ai/dsh-session'
import type { DetailRow, DetailSession } from '@deepseek-ai/dsh-token-monitor-contract'
import type { PricingTable } from './pricing.ts'
import { sameProviderFamily } from './pricing.ts'
import { serviceUnits } from '@deepseek-ai/dsh-token-monitor-contract/src/service-bill.ts'
import { classifyFailure } from './request-failure.ts'
export { classifyFailure } from './request-failure.ts'
import { DetailQueries } from './detail-query.ts'
import { registerProtectedRoute } from './http-trust.ts'

export { DetailQueries } from './detail-query.ts'
/** Load titles on demand once per persisted revision, only for recorded sessions. */
export function createMetadataLoader(ctx: Context, store: DetailStore, ids: () => string[]) {
  const revisions = new Map<string, unknown>()
  let pending: Promise<void> | undefined
  let active = true
  ctx.effect(() => async () => { active = false; await pending }, 'token-monitor: metadata loading')
  return () => {
    if (!active) return Promise.resolve()
    return pending ??= (async () => {
    const persistence = ctx.get('sessionPersistence', false)
    if (!persistence) return
    const listed = await persistence.list(), wanted = new Set(ids())
    const parents = new Map<string, string>()
    for (const { header } of listed) if (header.origin === 'subagent' && header.parentSession) parents.set(header.id, header.parentSession)
    // Set iteration visits newly added parents and terminates even on a cycle.
    for (const id of wanted) {
      const parent = parents.get(id)
      if (parent) wanted.add(parent)
    }
    for (const { header, revision } of listed) {
      if (!active) return
      if (!wanted.has(header.id) || revisions.get(header.id) === revision) continue
      let title = store.sessions.get(header.id)?.title ?? header.id
      try {
        const handle = await persistence.open(header.id, 'read')
        try {
          const { events } = await handle.read(handle.inheritedEventCount)
          const latest = events.findLast(event => event.type === 'session/title')
          if (latest?.type === 'session/title') title = latest.data.title.slice(0, 300)
          revisions.set(header.id, revision)
        } finally { await handle.close() }
      } catch { /* Missing/corrupt old logs still retain ledger rows and their ids. */ }
      if (active) store.remember({ id: header.id, title, project: header.cwd ?? '', child: header.origin === 'subagent', parent: header.origin === 'subagent' ? header.parentSession : undefined })
    }
    })().finally(() => { pending = undefined })
  }
}
export class DetailStore {
  readonly serviceAttempts = new Map<string, DetailRow>()
  readonly serviceParents = new Map<string, string>()
  readonly attempts = new Map<string, DetailRow>()
  readonly sessions = new Map<string, DetailSession>()
  private readonly file: string
  /** Erase only plugin request metadata; collection can continue immediately. */
  clear(): void {
    replaceHistoryFile(this.file, '')
    this.serviceAttempts.clear(); this.serviceParents.clear()
    this.attempts.clear()
    this.sessions.clear()
  }
  clearServiceCosts(): void {
    if (![...this.serviceAttempts.values()].some(row => row.cost !== undefined)) return
    const lines = readFileSync(this.file, 'utf8').split('\n').map(line => {
      try {
        const record = JSON.parse(line)
        if (record.kind === 'attempt' && record.value?.serviceUsage && record.value.cost !== undefined) {
          delete record.value.cost
          return JSON.stringify(record)
        }
      } catch { /* Keep unrelated or unreadable history intact. */ }
      return line
    })
    replaceHistoryFile(this.file, lines.join('\n'))
    for (const row of this.serviceAttempts.values()) delete row.cost
  }
  constructor(dir = dshHomePath('data', 'dsh-token-monitor')) {
    this.file = join(dir, 'request-details.jsonl')
    try {
      mkdirSync(dir, { recursive: true })
      for (const line of readFileSync(this.file, 'utf8').split('\n')) {
        try {
          const v = JSON.parse(line)
          if (v.kind === 'session' && typeof v.value?.id === 'string' && typeof v.value.title === 'string' && typeof v.value.project === 'string') this.sessions.set(v.value.id, { id: v.value.id, title: v.value.title.slice(0, 300), project: v.value.project, child: v.value.child === true, parent: typeof v.value.parent === 'string' ? v.value.parent : undefined })
          if (v.kind === 'service-parent' && typeof v.value?.request === 'string' && typeof v.value.parent === 'string') this.serviceParents.set(v.value.request,v.value.parent)
          if (v.kind === 'attempt' && validAttempt(v.value)) this.index(publicAttempt(v.value))
        } catch { /* Preserve later rows after a malformed line. */ }
      }
    } catch { /* No telemetry file exists before activation. */ }
  }
  private save(kind: string, value: unknown) { try { appendFileSync(this.file, JSON.stringify({ kind, value }) + '\n', 'utf8') } catch { console.warn('[dsh-token-monitor] Request metadata persistence failed') } }
  remember(value: DetailSession) { if (JSON.stringify(this.sessions.get(value.id)) !== JSON.stringify(value)) { this.sessions.set(value.id, value); this.save('session', value) } }
  private index(row: DetailRow) {
    this.attempts.set(row.id, row)
    if (row.serviceUsage) this.serviceAttempts.set(row.id, row)
  }
  linkService(request: string, parent: string) {
    const previous = this.serviceParents.get(request)
    if (previous === parent || previous === '') return
    const owner = previous === undefined ? parent : ''
    this.serviceParents.set(request, owner)
    this.save('service-parent', {request, parent: owner})
  }
  add(value: DetailRow) { if (validAttempt(value) && !this.attempts.has(value.id)) { const safe = publicAttempt(value); this.index(safe); this.save('attempt', safe) } }
  latestSuccessful(scope?: { sessionId?: string; provider?: string; model?: string }): DetailRow | undefined {
    // 概览只展示可读字段：优先最近一条含用量/延迟数据的成功记录。若最近的成功请求没有 usage，
    // 整组指标会被显示成“未记录”而掩盖更早的真实用量；全部缺数据时再退回最近的成功记录。
    let latest: DetailRow | undefined, hasUsage = false
    for (const row of this.attempts.values()) {
      if (row.status !== 'success' || row.serviceUsage ||
        (scope?.sessionId !== undefined && row.sessionId !== scope.sessionId) ||
        (scope?.model !== undefined && row.model !== scope.model) || !sameProviderFamily(scope?.provider, row.provider)) continue
      const available = displaysUsage(row)
      if (latest && (available !== hasUsage ? !available :
        row.timestamp < latest.timestamp || (row.timestamp === latest.timestamp && row.id.localeCompare(latest.id) <= 0))) continue
      latest = row
      hasUsage = available
    }
    return latest
  }
}
/** 概览快照是否至少含一项可展示数据：tokens 或延迟任一存在即可。 */
function displaysUsage(row: DetailRow): boolean {
  return row.inputTokens !== undefined || row.outputTokens !== undefined || row.cacheReadTokens !== undefined
    || row.firstMs !== undefined || row.totalMs !== undefined
}
function validAttempt(v: DetailRow): boolean {
  return v != null && typeof v.id === 'string' && typeof v.sessionId === 'string' && typeof v.provider === 'string' && typeof v.model === 'string'
    && Number.isFinite(v.timestamp) && v.timestamp >= 0 && v.timestamp <= 8.64e15 && ['success', 'error', 'cancelled'].includes(v.status)
    && [v.startedAt, v.endedAt, v.firstMs, v.totalMs, v.cost, v.inputTokens, v.outputTokens, v.cacheReadTokens, v.cacheWriteTokens, v.reasoningTokens].every(n => n === undefined || (typeof n === 'number' && Number.isFinite(n) && n >= 0))
    && (v.reasoningEffort === undefined || (typeof v.reasoningEffort === 'string' && v.reasoningEffort.length > 0 && v.reasoningEffort.length <= 80))
    && [v.startedAt, v.endedAt].every(n => n === undefined || n <= 8.64e15)
    && (v.sourceEventSeq === undefined || (Number.isSafeInteger(v.sourceEventSeq) && v.sourceEventSeq >= 0))
    && (v.peak === undefined || typeof v.peak === 'boolean')
    && (v.billingStatus === undefined || ['priced', 'unpriced', 'disabled'].includes(v.billingStatus))
    && (v.billingRuleVersion === undefined || (Number.isSafeInteger(v.billingRuleVersion) && v.billingRuleVersion >= 0))
    && (v.modelMultiplier === undefined || (Number.isFinite(v.modelMultiplier) && v.modelMultiplier > 0))
    && (v.httpStatus === undefined || (Number.isInteger(v.httpStatus) && v.httpStatus >= 100 && v.httpStatus <= 599))
}
/** Select only product-visible fields from durable rows, excluding unknown historical fields. */
export function publicAttempt(v: DetailRow): DetailRow {
  const usage = v.serviceUsage
  const serviceUsage = usage && Object.hasOwn(serviceUnits, usage.kind) && usage.source === 'observed'
    && Array.isArray(usage.references) ? { kind: usage.kind, source: 'observed' as const,
    references: usage.references.filter(id => typeof id === 'string' && /^[A-Za-z0-9_.:-]{1,96}$/.test(id)).slice(0, 3),
    ...(typeof usage.quantity === 'number' && Number.isSafeInteger(usage.quantity) && usage.quantity >= 0 ? { quantity: usage.quantity } : {}) } : undefined
  const requestedServices = Array.isArray(v.requestedServices) ? [...new Set(v.requestedServices.filter(name => ['web_search','web_fetch'].includes(name)))] : []
  const errorType = v.errorType ?? (serviceUsage && v.status === 'error' ? classifyFailure('', v.httpStatus) : undefined)
  return { ...(serviceUsage ? { serviceUsage } : {}), ...(requestedServices?.length ? { requestedServices } : {}), id: v.id, sessionId: v.sessionId, sourceEventSeq: v.sourceEventSeq, timestamp: v.timestamp, provider: v.provider, model: v.model, status: v.status, startedAt: v.startedAt, endedAt: v.endedAt, firstMs: v.firstMs, totalMs: v.totalMs, inputTokens: v.inputTokens, outputTokens: v.outputTokens, cacheReadTokens: v.cacheReadTokens, cacheWriteTokens: v.cacheWriteTokens, cost: v.cost, peak: v.peak, billingStatus: v.billingStatus, billingRuleVersion: v.billingRuleVersion, modelMultiplier: v.modelMultiplier, reasoningTokens: v.reasoningTokens, reasoningEffort: v.reasoningEffort, httpStatus: v.httpStatus, errorType: errorType === undefined ? undefined : ['rate_limit', 'authentication', 'server', 'timeout', 'network', 'unknown'].includes(errorType) ? errorType : 'unknown' }
}
export function attachDetails(ctx: Context, store: DetailStore, _table: PricingTable) {
  const active = new WeakMap<Session, { at: number; turn: number; step: number; provider?: string; model?: string; reasoningEffort?: string }>()
  const remember = (s: Session, title?: string) => store.remember({ id: s.id, title: title ?? store.sessions.get(s.id)?.title ?? s.id, project: s.header.cwd ?? '', child: s.header.origin === 'subagent', parent: s.header.origin === 'subagent' ? s.header.parentSession : undefined })
  for (const s of ctx.sessions.list()) remember(s)
  ctx.on('session/created', s => remember(s))
  ctx.on('agent/assistant-stream', ({ agent, frame }) => {
    if (frame.type === 'start') {
      // The loop commits request/header before start and settles before end.
      const config = agent.session.requestHeader()?.config
      active.set(agent.session, { at: Date.now(), turn: frame.turn, step: frame.step, ...config === undefined ? {} : { provider: config.provider, model: config.model, ...config.reasoningEffort === undefined ? {} : { reasoningEffort: config.reasoningEffort } } })
    } else if (frame.type === 'end') active.delete(agent.session)
  })
  const calls = new WeakMap<Session, Map<string,string>>()
  ctx.on('session/event', (s, event) => {
    if (event.seq < s.firstLiveSeq) return
    if (event.type === 'tool/result') {
      const data = event.data
      const key = data.turn + ':' + data.step + ':' + data.message.toolCallId
      const parent = calls.get(s)?.get(key)
      if (!parent || data.message.isError || !data.meta || typeof data.meta !== 'object' || Array.isArray(data.meta)) return
      const meta = data.meta as Record<string,unknown>
      const ids = [meta.request_id, meta.id, meta['x-ds-trace-id']].filter((id): id is string => typeof id === 'string' && /^[A-Za-z0-9_.:-]{1,96}$/.test(id))
      if (ids.length) for (const row of store.serviceAttempts.values()) {
        if (row.serviceUsage?.references.some(id => ids.includes(id))) store.linkService(row.id,parent)
      }
      calls.get(s)?.delete(key)
      return
    }
    if (event.type === 'session/title') { remember(s, event.data.title.slice(0, 300)); return }
    if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return
    remember(s)
    const messageSource = event.type === 'assistant/message' ? event.data.message.source : undefined
    if (messageSource && messageSource.kind !== 'model') return
    const candidate = active.get(s)
    const live = candidate?.turn === event.data.turn && candidate.step === event.data.step ? candidate : undefined
    const source = messageSource?.kind === 'model' ? messageSource : live
    if (!source?.provider || !source.model) return
    const stream = event.data.stream ?? [], finish = lastAssistantStreamChunk(stream, 'finish')?.reason, failure = finish?.kind === 'error' || finish?.kind === 'aborted' ? finish.failure : undefined
    const usage = event.type === 'assistant/message' ? event.data.usage : lastAssistantStreamChunk(stream, 'usage')?.usage
    // Fees come exclusively from the frozen ledger when queries merge these rows.
    const startedAt = live?.at, endedAt = startedAt === undefined ? undefined : Date.now(), first = assistantStreamFirstTokenTime(stream)
    if (event.type === 'assistant/message') {
      for (const block of event.data.message.content ?? []) if (block.type === 'tool-call') {
        const owners = calls.get(s) ?? new Map<string,string>()
        calls.set(s, owners)
        if (owners.size >= 256) owners.delete(owners.keys().next().value!)
        owners.set(event.data.turn + ':' + event.data.step + ':' + block.id, s.id + ':' + event.seq)
      }
    }
    const requestedServices = event.type === 'assistant/message' ? [...new Set((event.data.message.content ?? [])
      .flatMap(block => block.type === 'tool-call' && ['web_search','web_fetch'].includes(block.name) ? [block.name] : []))] : []
    store.add({ requestedServices, id: `${s.id}:${event.seq}`, sessionId: s.id, sourceEventSeq: event.seq, timestamp: event.time, provider: source.provider, model: source.model, status: finish?.kind === 'aborted' || (event.type === 'assistant/message' && event.data.interrupted) ? 'cancelled' : event.type === 'assistant/attempt' || finish?.kind === 'error' ? 'error' : 'success', startedAt, endedAt, firstMs: startedAt !== undefined && first !== undefined && first >= startedAt ? first - startedAt : undefined, totalMs: startedAt !== undefined && endedAt !== undefined && endedAt >= startedAt ? endedAt - startedAt : undefined, reasoningEffort: live?.provider === source.provider && live.model === source.model ? live.reasoningEffort : undefined, reasoningTokens: usage?.reasoningTokens, cacheWriteTokens: usage?.cacheWriteTokens, inputTokens: usage?.inputTokens, outputTokens: usage?.outputTokens, cacheReadTokens: usage ? usage.cacheReadTokens ?? 0 : undefined, errorType: failure ? classifyFailure(failure.code, failure.status) : undefined, httpStatus: failure?.status })
  })
}
/** Register the details endpoint for the lifetime of the web plugin. */
export function registerDetailsRoute(ctx: Context, queries: DetailQueries, prepare: () => Promise<void> = async () => {}) {
  ctx.effect(() => registerProtectedRoute(ctx, { kind: 'exact', path: '/api/token-monitor/details', handler: async (req,res) => {
   if (req.method !== 'GET') { res.writeHead(405); res.end(); return }
  try { const params = new URL(req.url ?? '/', 'http://localhost').searchParams; if (!params.get('snapshot')) await prepare(); const result=queries.query(params); res.writeHead(200, {'Content-Type':'application/json','Cache-Control':'no-store'}); res.end(JSON.stringify(result)) }
  catch (error) { const code=error instanceof Error && ['INVALID_QUERY','INVALID_TIME','SNAPSHOT_EXPIRED'].includes(error.message) ? error.message : 'DETAILS_UNAVAILABLE'; res.writeHead(code === 'SNAPSHOT_EXPIRED' ? 409 : 400, {'Content-Type':'application/json','Cache-Control':'no-store'}); res.end(JSON.stringify({error:code})) }
 } }), 'dsh-token-monitor: details')
}

/** Register the lightweight latest-request snapshot used by the balance widget. */
export function registerOverviewRoute(ctx: Context, store: DetailStore, prepare: () => Promise<void> = async () => {}) {
  const handler = async (req: IncomingMessage, res: ServerResponse) => {
   if (req.method !== 'GET') { res.writeHead(405); res.end(); return }
  await prepare()
  const params = new URL(req.url ?? '/', 'http://localhost').searchParams
  const sessionId = params.get('sessionId') || undefined
  const provider = params.get('provider') || undefined
  const model = params.get('model') || undefined
  const scoped = sessionId !== undefined || provider !== undefined || model !== undefined
  const row = store.latestSuccessful(scoped ? {
    ...(sessionId === undefined ? {} : { sessionId }),
    ...(provider === undefined ? {} : { provider }),
    ...(model === undefined ? {} : { model }),
  } : undefined)
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(row === undefined ? null : { timestamp: row.timestamp, sessionId: row.sessionId, provider: row.provider, inputTokens: row.inputTokens ?? null, outputTokens: row.outputTokens ?? null, cacheReadTokens: row.cacheReadTokens ?? null, firstMs: row.firstMs ?? null, totalMs: row.totalMs ?? null, model: row.model }))
 }
  ctx.effect(() => registerProtectedRoute(ctx, { kind: 'exact', path: '/api/token-monitor/overview', handler }), 'dsh-token-monitor: overview')
  return handler
}
