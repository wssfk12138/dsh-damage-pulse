import { channel } from 'node:diagnostics_channel'
import { gzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import type { DetailRow } from '@deepseek-ai/dsh-token-monitor-contract'
import { observeServices } from '../src/service-observer.ts'
import { serviceUsageRows, serviceRequests } from '../src/service-usage.ts'
import { summarizeUsage } from '../src/usage-summary.ts'

it('observes only concrete official exchanges and reconciles a matching statement once', () => {
  const rows: DetailRow[] = []
  const stop = observeServices(row => rows.push(row), () => { throw Error('observer failed') })
  function response(path: string, result: unknown, origin = 'https://api.deepseek.com', status = 200) {
    const request = { method:'POST', origin, path }
    const emit = (name: string, data = {}) => channel('undici:request:' + name).publish({request, ...data})
    emit('create')
    emit('headers', { response: { statusCode: status, headers: [Buffer.from('content-encoding'), Buffer.from('gzip')] } })
    emit('bodyChunkReceived', { chunk: gzipSync(JSON.stringify(result)) })
    emit('trailers')
  }
  try {
    response('/v1/tools/ocr',{id:'ocr-1',page_count:3,pages:[{text:'private document'}]})
    response('/v1/tools/search',{results:[]})
    response('/v1/tools/fetch',{content:'private webpage'})
    response('/v1/tools/asr',{request_id:'speech-1',text:'private speech',duration_ms:1480})
    response('/files',{id:'file-1',purpose:'text_recognition'})
    response('/files',{purpose:'user_data'})
    response('/v1/tools/search',{results:[{}]},'https://example.org')
    response('/v1/tools/search',{},undefined,429)
    response('/v1/tools/ocr', { error: { type: 'gateway_timeout_error', message: 'private reason' } })
    response('/v1/chat/completions',{usage:{}})
    expect(rows.map(row=>[row.model,row.serviceUsage?.quantity,row.status])).toEqual([
      ['OCR',3,'success'],['Search',0,'success'],['Fetch',1,'success'],['ASR',2,'success'],['File parsing',undefined,'success'],['Search',undefined,'error'],['OCR',undefined,'error'],
    ])
    expect(rows[5]?.errorType).toBe('rate_limit')
    expect(rows[6]).toMatchObject({ httpStatus: 200, errorType: 'timeout' })
    expect(rows[6]?.cost).toBeUndefined()
    expect(JSON.stringify(rows)).not.toContain('private')
    const combined = serviceUsageRows(rows,[{reference:'ocr-1',service:'ocr',date:'2026-11-29',quantity:3,microCny:4000}])
    expect(combined).toHaveLength(7)
    expect(combined[0]?.cost).toBe(.004)
    expect(combined[0]?.serviceUsage?.source).toBe('statement')
    expect(serviceRequests(combined[0]!)).toBe(1)
    const summary = summarizeUsage([], 'all', Date.now(), 'deepseek-account', undefined, combined)
    expect(summary?.requestCount).toBe(5)
    expect(summary?.costPer100mTokensCny).toBeNull()
    expect(summary?.spendCny).toBeCloseTo(.009216667,6)
    expect(summarizeUsage([], 'all', Date.now(), 'other', undefined, combined)?.requestCount).toBe(0)
  } finally { stop() }
  response('/v1/tools/ocr',{page_count:1})
  expect(rows).toHaveLength(7)
})
