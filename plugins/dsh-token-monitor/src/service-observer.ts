/** Read-only Node fetch diagnostics. Only successful official endpoint responses produce estimates. */
import { channel } from 'node:diagnostics_channel'
import { randomUUID } from 'node:crypto'
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib'
import type { DetailRow } from '@deepseek-ai/dsh-token-monitor-contract'
import { classifyFailure } from './request-failure.ts'
import { UploadPurpose, isParsingPurpose, uploadContentType } from './upload-purpose.ts'
import { serviceModel, type ServiceKind } from './service-usage.ts'

const paths = new Map<string, ServiceKind>([
  ['/v1/tools/search','search'], ['/v1/tools/fetch','fetch'], ['/v1/tools/ocr','ocr'],
  ['/v1/tools/asr','asr'], ['/v1/tools/tts','tts'], ['/files','fileParsing'], ['/v1/files','fileParsing'],
])
const defaultBodyLimit = 512 * 1024
// OCR may return long multi-page text. Outside this bound we cannot verify the JSON result.
const ocrBodyLimit = 4 * 1024 * 1024
type Request = { origin: string; method: string; path: string; contentType?: string; headers?: unknown }
interface Message { request: Request; error?: unknown; chunk?: Uint8Array; response?: { statusCode: number; headers: Buffer[] } }
interface Pending { limit: number; upload?: UploadPurpose | undefined; kind: ServiceKind; start: number; status?: number; trace?: string; encoding?: string; type?: string
  bytes: number; body: Buffer[]; textBytes: number; text: Buffer[] }

function safeId(id: unknown): id is string { return typeof id === 'string' && /^[A-Za-z0-9_.:-]{1,96}$/.test(id) }
function jsonBody(p: Pending) {
  if (!p.bytes || p.bytes > p.limit) return undefined
  const bytes = Buffer.concat(p.body)
  const decoder = { gzip: gunzipSync, br: brotliDecompressSync, deflate: inflateSync }[p.encoding ?? '']
  try { return JSON.parse((decoder ? decoder(bytes, { maxOutputLength: p.limit }) : bytes).toString('utf8')) } catch { return undefined }
}
function measured(p: Pending, payload: Record<string, unknown> | undefined): number | undefined {
  if (p.status !== 200) return undefined
  if (p.kind === 'tts') {
    if (!p.bytes || !p.type?.match(/^(audio\/|application\/octet-stream)/) || !p.textBytes || p.textBytes > 65536) return undefined
    try {
      const input = JSON.parse(Buffer.concat(p.text).toString('utf8'))
      if (typeof input.text !== 'string' || input.filter_markdown !== false) return undefined
      return [...input.text].reduce((n,c) => n + (/\p{Script=Han}/u.test(c) ? 2 : 1), 0)
    } catch { return undefined }
  }
  if (!payload) return undefined
  if (p.kind === 'search') return Array.isArray(payload.results) ? Number(payload.results.length > 0) : undefined
  if (p.kind === 'fetch') return typeof payload.content === 'string' ? Number(Boolean(payload.content.trim())) : undefined
  if (p.kind === 'asr') return typeof payload.text === 'string' && typeof payload.duration_ms === 'number' && Number.isFinite(payload.duration_ms) && payload.duration_ms > 0 ? Math.ceil(payload.duration_ms / 1000) : undefined
  if (p.kind === 'fileParsing' && !isParsingPurpose(payload.purpose)) return undefined
  return typeof payload.page_count === 'number' && Number.isSafeInteger(payload.page_count) && payload.page_count > 0 ? payload.page_count : undefined
}

const timeoutCodes = new Set(['UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'UND_ERR_CONNECT_TIMEOUT', 'ETIMEDOUT', 'ERR_SOCKET_CONNECTION_TIMEOUT'])
function transportFailure(error: unknown): 'timeout' | 'network' {
  // Fetch can wrap a transport error as its cause. Never inspect or store free-text error messages.
  for (let depth = 0; depth < 3 && error && typeof error === 'object'; depth++) {
    const { code, name, cause } = error as { code?: unknown; name?: unknown; cause?: unknown }
    if (name === 'TimeoutError' || typeof code === 'string' && timeoutCodes.has(code)) return 'timeout'
    error = cause
  }
  return 'network'
}

/** Transient inputs are bounded. Only whitelisted request metadata is passed to the ledger. */
export function observeServices(record: (row: DetailRow) => void, warn: () => void): () => void {
  const pending = new WeakMap<Request, Pending>()
  const off: (() => void)[] = []
  const listen = (name: string, action: (m: Message) => void) => {
    const source = channel('undici:request:' + name)
    const handler = (value: unknown) => { try { action(value as Message) } catch { warn() } }
    source.subscribe(handler); off.push(() => { source.unsubscribe(handler) })
  }
  listen('create', ({ request }) => {
    if (request.method !== 'POST' || String(request.origin) !== 'https://api.deepseek.com') return
    const kind = paths.get(request.path.split('?')[0]!)
    if (kind) pending.set(request, { kind, limit: kind === 'ocr' ? ocrBodyLimit : defaultBodyLimit,
      upload: kind === 'fileParsing' ? UploadPurpose.from(request.contentType ?? uploadContentType(request.headers)) : undefined, start: Date.now(), bytes: 0, body: [], textBytes: 0, text: [] })
  })
  listen('headers', ({request,response}) => {
    const p = pending.get(request)
    if (!p || !response) return
    p.status = response.statusCode
    for (let i=0; i<response.headers.length; i+=2) {
      const name = String(response.headers[i]).toLowerCase(), value = String(response.headers[i+1])
      if (name === 'x-ds-trace-id' && safeId(value)) p.trace = value
      if (name === 'content-encoding') p.encoding = value
      if (name === 'content-type') p.type = value
    }
  })
  listen('bodyChunkSent', ({request,chunk}) => {
    const p = pending.get(request)
    if (!p || !chunk) return
    if (p.upload) p.upload.feed(chunk)
    if (p.kind !== 'tts') return
    p.textBytes += chunk.byteLength
    if (p.textBytes <= 65536) p.text.push(Buffer.from(chunk)); else p.text.length = 0
  })
  listen('bodyChunkReceived', ({request,chunk}) => {
    const p = pending.get(request)
    if (!p || !chunk || p.status !== 200) return
    // HTTP OCR keepalives are leading JSON whitespace and can arrive across many chunks.
    if (p.kind === 'ocr' && !p.bytes && (!p.encoding || p.encoding === 'identity')) {
      let offset = 0
      while (offset < chunk.byteLength && [9, 10, 13, 32].includes(chunk[offset]!)) offset++
      chunk = chunk.subarray(offset)
      if (!chunk.byteLength) return
    }
    p.bytes += chunk.byteLength
    if (p.kind === 'tts') return
    if (p.bytes <= p.limit) p.body.push(Buffer.from(chunk)); else p.body.length = 0
  })
  function finish(request: Request, transport?: 'timeout' | 'network') {
    const p = pending.get(request)
    if (!p) return
    pending.delete(request)
    const received = transport === undefined && p.status === 200
    const payload = received && p.kind !== 'tts' ? jsonBody(p) : undefined
    // OCR starts streaming before recognition completes. Its final JSON can report an error under HTTP 200.
    const failure = p.kind === 'ocr' ? payload?.error : undefined
    const quantity = received && failure == null ? measured(p, payload) : undefined
    // There is no indeterminate status in the history contract. Omit an unverifiable response.
    if (p.kind === 'ocr' && received && failure == null && quantity === undefined) return
    const ok = received && failure == null
    const code = [failure?.type, failure?.code].filter(value => typeof value === 'string').join(' ')
    if (p.kind === 'fileParsing') {
      if (received && !payload?.purpose) return
      const responsePurpose = payload?.purpose
      if (responsePurpose !== undefined && p.upload?.value !== undefined && responsePurpose !== p.upload.value) return
      if (!isParsingPurpose(responsePurpose ?? p.upload?.value)) return
    }
    const ids = [...new Set([p.trace, payload?.request_id, payload?.id].filter(safeId))]
    const rates = { search: .005, fetch: .005, ocr: .0015, fileParsing: .0015, tts: .00015, asr: .39 / 3600 }
    const endedAt = Date.now()
    record({ id: 'service:' + p.kind + ':' + (ids[0] ?? randomUUID()), timestamp: p.start, sessionId: '',
      provider: 'deepseek-official', model: serviceModel[p.kind], status: ok ? 'success' : 'error',
      ...(ok ? {} : { errorType: transport === 'timeout' ? 'timeout' : classifyFailure(code || transport || '', p.status) }),
      httpStatus: p.status, startedAt: p.start, endedAt, totalMs: Math.max(0, endedAt-p.start),
      cost: quantity === undefined ? undefined : quantity * rates[p.kind],
      serviceUsage: { kind: p.kind, references: ids, source: 'observed', ...(quantity === undefined ? {} : { quantity }) } })
  }
  listen('trailers', ({request}) => finish(request))
  listen('error', ({request,error}) => finish(request, transportFailure(error)))
  return () => off.forEach(dispose => dispose())
}
