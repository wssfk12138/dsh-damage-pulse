/** Actual execution routes, retained through tool waits and cleared on idle. */
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import { currentRequestConfig, onAssistantBoundary } from './host-events.ts'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { registerProtectedRoute } from './http-trust.ts'

/** A route captured from the request header before streaming begins. */
export interface ExecutionRoute { provider: string; model: string }

/** Attach session-local execution routing without consulting next-request selectors. */
export function attachDisplayScope(ctx: Context): Map<string, ExecutionRoute> {
  const routes = new Map<string, ExecutionRoute>()
  onAssistantBoundary(ctx, (session, frame) => {
    if (frame.type !== 'start') return
    const config = currentRequestConfig(session)
    if (config) routes.set(session.id, { provider: config.provider, model: config.model })
    else routes.delete(session.id)
  })
  ctx.on('agent/status', ({ agent, status }) => {
    if (status === 'idle') routes.delete(agent.session.id)
  })
  ctx.effect(() => () => routes.clear(), 'token-monitor: execution routes')
  return routes
}

/** Expose only the requested session's active route; selectors remain Client-owned. */
export function registerDisplayScopeRoute(ctx: Context, routes: ReadonlyMap<string, ExecutionRoute>) {
  const handler = (req: IncomingMessage, res: ServerResponse) => {
      if (req.method !== 'GET') { res.writeHead(405); res.end(); return }
      const sessionId = new URL(req.url ?? '/', 'http://localhost').searchParams.get('sessionId')
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(sessionId === null ? null : routes.get(sessionId) ?? null))
  }
  ctx.effect(() => registerProtectedRoute(ctx, { kind: 'exact', path: '/api/token-monitor/display-scope', handler }), 'token-monitor: display scope route')
  return handler
}
