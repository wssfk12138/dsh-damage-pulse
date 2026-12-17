/** Removing this feature removes queries while the core keeps collecting usage. */
import type { Context } from '@deepseek-ai/cordis'
import type { ModuleServices } from '../module-services.ts'
import { createMetadataLoader, DetailQueries, registerDetailsRoute, registerOverviewRoute } from '../details.ts'
import { registerProtectedRoute } from '../http-trust.ts'
import { summarizeUsage, type UsageSummaryRange, type UsageSummaryWindow } from '../usage-summary.ts'

/** 自定义范围必须带有限且有序的毫秒边界，与使用记录列表保持同一窗口。 */
function readWindow(params: URLSearchParams): UsageSummaryWindow | undefined {
  if (!params.has('from') || !params.has('to')) return undefined
  const from = Number(params.get('from')), to = Number(params.get('to'))
  return Number.isFinite(from) && Number.isFinite(to) && from >= 0 && to >= from ? { from, to } : undefined
}

export function apply(ctx: Context, services: ModuleServices): void {
  const { storage, details } = services
  const queries = new DetailQueries(storage, details, services.priceTable(), () => services.serviceUsage?.().rows ?? [])
  const metadata = createMetadataLoader(ctx, details, () => {
    const ids = new Set(storage.list().map(row => row.sessionId))
    for (const row of details.attempts.values()) ids.add(row.sessionId)
    return [...ids]
  })
  ctx.inject(['webServer', 'connection'], web => {
    registerDetailsRoute(web, queries, metadata)
    const handler = registerOverviewRoute(web, details, metadata)
    web.effect(() => {
      services.overview = handler
      return () => { if (services.overview === handler) delete services.overview }
    }, 'token-monitor: overview lifecycle')
    web.effect(() => registerProtectedRoute(web, { kind: 'exact', path: '/api/token-monitor/usage', handler: (req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(storage.history(url.searchParams.get('sessionId') ?? undefined)))
    } }), 'token-monitor: usage route')
    web.effect(() => registerProtectedRoute(web, { kind: 'exact', path: '/api/token-monitor/usage-summary', handler: (req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const range = url.searchParams.get('range') ?? 'today'
      const window = readWindow(url.searchParams)
      const valid = ['all', '30d', '7d', 'yesterday', 'today', 'custom'].includes(range) && (range !== 'custom' || window !== undefined)
      const serviceUsage = valid ? services.serviceUsage?.() : undefined
      res.writeHead(valid ? 200 : 400, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(valid ? summarizeUsage(storage.history(), range as UsageSummaryRange, Date.now(), url.searchParams.get('provider') ?? undefined, window, serviceUsage?.rows, serviceUsage?.statementUnavailable) : { error: { code: range === 'custom' ? 'INVALID_TIME' : 'INVALID_RANGE' } }))
    } }), 'token-monitor: usage summary route')
  })
}
