import { channel } from 'node:diagnostics_channel'
import { gzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import type { DetailRow } from '@deepseek-ai/dsh-token-monitor-contract'
import { observeServices } from '../src/service-observer.ts'

interface Sample {
  path: string
  response?: string
  status?: number
  error?: unknown
  gzip?: boolean
  upload?: Uint8Array
}
function observe(sample: Sample): DetailRow[] {
  const rows: DetailRow[] = []
  const request = { method: 'POST', origin: 'https://api.deepseek.com', path: sample.path,
    headers: ['content-type', 'multipart/form-data; boundary=example'] }
  const emit = (event: string, fields = {}) => channel('undici:request:' + event).publish({ request, ...fields })
  const stop = observeServices(row => rows.push(row), () => { throw Error('observer failed') })
  try {
    emit('create')
    if (sample.upload) for (let i = 0; i < sample.upload.length; i += 11) {
      emit('bodyChunkSent', { chunk: sample.upload.subarray(i, i + 11) })
    }
    if (sample.status !== undefined || !sample.error) {
      emit('headers', { response: { statusCode: sample.status ?? 200,
        headers: sample.gzip ? [Buffer.from('content-encoding'), Buffer.from('gzip')] : [] } })
    }
    if (sample.response) {
      const body = sample.gzip ? gzipSync(sample.response) : Buffer.from(sample.response)
      for (let i = 0; i < body.length; i += 8192) emit('bodyChunkReceived', { chunk: body.subarray(i, i + 8192) })
    }
    if (sample.error) emit('error', { error: sample.error })
    else emit('trailers')
  } finally { stop() }
  return rows
}

const ocrPath = '/v1/tools/ocr'
it.each([false,true])('reads a complete large OCR result or timeout (gzip=%s)', gzip => {
  const success = JSON.stringify({ pages: [{ text: 'a'.repeat(800000) }], page_count: 1 })
  const timeout = ' \n'.repeat(300000) + JSON.stringify({ error: { code: 'gateway_timeout_error' } })
  expect(observe({ path: ocrPath, gzip, response: success })).toMatchObject([
    { status: 'success', cost: .0015, serviceUsage: { quantity: 1 } },
  ])
  const rows = observe({ path: ocrPath, gzip, response: timeout })
  expect(rows).toMatchObject([{ status: 'error', errorType: 'timeout', httpStatus: 200 }])
  expect(rows[0]?.cost).toBeUndefined()
})

it.each(['', '{}', '{"page_count":5,', '{"page_count":-1}', '{"page_count":0}',
  JSON.stringify({ pages: ['x'.repeat(5 * 1024 * 1024)], page_count: 1 })])(
  'omits an unconfirmed OCR result %#', response => {
    expect(observe({ path: ocrPath, response })).toEqual([])
  })

it.each([
  [{ code: 'UND_ERR_HEADERS_TIMEOUT' }, 'timeout'],
  [{ cause: { code: 'UND_ERR_BODY_TIMEOUT' } }, 'timeout'],
  [{ code: 'UND_ERR_CONNECT_TIMEOUT' }, 'timeout'],
  [{ name: 'TimeoutError' }, 'timeout'],
  [{ code: 'ECONNRESET', message: 'not a timeout signal' }, 'network'],
])('classifies transport signals %# without inventing headers', (error, errorType) => {
  const rows = observe({ path: '/v1/tools/asr', error })
  expect(rows).toMatchObject([{ status: 'error', errorType }])
  expect(rows[0]?.httpStatus).toBeUndefined()
})
const field = (name: string, value: string) =>
  '--example\r\nContent-Disposition: form-data; name="' + name + '"\r\n\r\n' + value + '\r\n'
const file = '--example\r\nContent-Disposition: form-data; name="file"; filename="example.txt"\r\n\r\n'
it.each([
  [field('purpose','text_recognition') + file, true],
  [field('option','test') + field('purpose','rich_layout_recognition') + file, true],
  [field('purpose','user_data') + file, false],
  [file + field('purpose','text_recognition'), false],
  [field('purpose','text_recognition') + field('purpose','user_data') + file, false],
  ['', false],
])('requires a complete purpose field before the file for a failed upload %#', (body, expected) => {
  const rows = observe({ path: '/files', upload: Buffer.from(body), status: 401 })
  if (expected) expect(rows).toMatchObject([{ status: 'error', errorType: 'authentication', model: 'File parsing' }])
  else expect(rows).toEqual([])
})

it('requires consistent purpose evidence from the response and the request', () => {
  const upload = Buffer.from(field('purpose','user_data') + file)
  expect(observe({ path: '/v1/files', upload, response: '{"purpose":"text_recognition","page_count":2}' })).toEqual([])
})
