import type { DetailRow } from '@deepseek-ai/dsh-token-monitor-contract'
import { serviceUnits, type ServiceBillLine } from '@deepseek-ai/dsh-token-monitor-contract/src/service-bill.ts'

export type ServiceKind = keyof typeof serviceUnits
export const serviceModel: Record<ServiceKind, string> = {
  search: 'Search', fetch: 'Fetch', ocr: 'OCR', fileParsing: 'File parsing', tts: 'TTS', asr: 'ASR',
}

/** Match a statement only to an exact response identifier for the same service. */
export function serviceUsageRows(observed: Iterable<DetailRow>, bills: readonly ServiceBillLine[]): DetailRow[] {
  const rows = [...observed]
  const references = new Map<string, number>()
  rows.forEach((row, index) => {
    if (!row.serviceUsage || row.status !== 'success') return
    for (const ref of new Set(row.serviceUsage.references)) {
      const key = row.serviceUsage.kind + ':' + ref
      references.set(key, references.has(key) ? -1 : index)
    }
  })
  for (const bill of bills) {
    const index = references.get(bill.service + ':' + bill.reference)
    const existing = index !== undefined && index >= 0 ? rows[index] : undefined
    const serviceUsage: NonNullable<DetailRow['serviceUsage']> = {
      kind: bill.service, quantity: bill.quantity, references: [bill.reference], source: 'statement',
    }
    if (existing && index !== undefined) {
      // A statement can reference either provider ID. Both aliases describe a single request.
      if (existing.serviceUsage?.source === 'statement') continue
      rows[index] = { ...existing, cost: bill.microCny / 1e6, serviceUsage }
    } else {
      rows.push({ id: 'bill:' + bill.reference, sessionId: '', timestamp: Date.parse(bill.date + 'T00:00:00+08:00'),
        provider: 'deepseek-official', model: serviceModel[bill.service], status: 'success', cost: bill.microCny / 1e6,
        serviceUsage: { ...serviceUsage, dateOnly: true } })
    }
  }
  return rows
}

/** A standalone statement may aggregate multiple calls. Only count known requests. */
export function serviceRequests(row: DetailRow): number {
  const info = row.serviceUsage
  if (!info || row.status !== 'success') return 0
  if (!info.dateOnly) return 1
  return info.kind === 'search' || info.kind === 'fetch' ? info.quantity ?? 0 : 0
}
