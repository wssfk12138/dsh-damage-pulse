import type { Context } from '@deepseek-ai/cordis'
import { readFileSync, statSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { isServiceBillLine, sameServiceBillLine, type ServiceBillLine } from '@deepseek-ai/dsh-token-monitor-contract/src/service-bill.ts'
import { ModuleWork } from './module-work.ts'
import { serviceBillFile } from './module-cleanup.ts'
import { registerProtectedRoute } from './http-trust.ts'
import { readJsonBody, RequestBodyError, sendJson } from './settings.ts'

/** Separate from estimated model usage. A reference identifies one line of the account statement. */
export class ServiceBillLedger {
  constructor(private readonly directory: string) {}
  private get path() { return join(this.directory, serviceBillFile) }

  private cache?: { revision: string; rows: ServiceBillLine[] }
  /** Undefined means the statement is unavailable. Edits always use the strict reader below. */
  readCurrent(): ServiceBillLine[] | undefined {
    try {
      const stat = statSync(this.path, { bigint: true })
      const revision = [stat.ino, stat.mtimeNs, stat.size].join('/')
      if (revision !== this.cache?.revision) this.cache = { revision, rows: this.decode(readFileSync(this.path, 'utf8')) }
      return this.cache!.rows
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      return undefined
    }
  }

  async read(): Promise<ServiceBillLine[]> {
    let raw: string
    try { raw = await readFile(this.path, 'utf8') } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }
    return this.decode(raw)
  }

  private decode(raw: string): ServiceBillLine[] {
    const rows: unknown = JSON.parse(raw)
    if (!Array.isArray(rows) || !rows.every(isServiceBillLine)
      || new Set(rows.map(row => row.reference)).size !== rows.length) throw Error('Invalid stored service bill')
    return rows
  }

  async save(line: ServiceBillLine, previous?: ServiceBillLine): Promise<'saved' | 'duplicate' | 'conflict'> {
    await mkdir(this.directory, { recursive: true })
    return withFileLock(this.path, async () => {
      const rows = await this.read()
      const index = rows.findIndex(row => row.reference === line.reference)
      const stored = rows[index]
      if (stored && sameServiceBillLine(stored, line)) return 'duplicate' as const
      if (previous ? !stored || !sameServiceBillLine(stored, previous) : stored !== undefined) return 'conflict' as const
      if (index === -1) rows.push(line)
      else rows[index] = line
      await writeFileAtomic(this.path, JSON.stringify(rows) + '\n', { mode: 0o600, dirMode: 0o700 })
      return 'saved' as const
    })
  }
}

export function registerServiceBill(ctx: Context, directory: string): void {
  const ledger = new ServiceBillLedger(directory)
  const writes = new ModuleWork()
  ctx.effect(() => () => writes.stop(), 'token-monitor: drain service statement writes')
  ctx.effect(() => registerProtectedRoute(ctx, {
    kind: 'exact', path: '/api/token-monitor/service-bill',
    handler: async (request, response) => {
      try {
        if (request.method === 'GET') { sendJson(response, 200, await ledger.read()); return }
        if (request.method !== 'POST') { sendJson(response, 405, {}, false, { Allow: 'GET, POST' }); return }
        if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
          sendJson(response, 415, {}); return
        }
        const body = await readJsonBody(request) as { line?: unknown; previous?: unknown } | null
        if (!isServiceBillLine(body?.line) || (body?.previous !== undefined && (!isServiceBillLine(body.previous)
          || body.previous.reference !== body.line.reference))) { sendJson(response, 400, {}); return }
        const { line, previous } = body
        const result = await writes.run(() => ledger.save(line, previous))
        sendJson(response, result === 'conflict' ? 409 : 200, { result })
      } catch (error) {
        const status = error instanceof RequestBodyError ? (error.code === 'PAYLOAD_TOO_LARGE' ? 413 : 400) : 500
        sendJson(response, (error as NodeJS.ErrnoException)?.code === 'UNSUPPORTED' ? 503 : status, {})
      }
    },
  }), 'token-monitor: independent service bill')
}
