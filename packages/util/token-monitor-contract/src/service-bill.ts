/** Manual statement lines. Amounts use millionths of CNY to preserve sub-cent charges. */
export const serviceUnits = {
  search: 'billRequests', fetch: 'billRequests', ocr: 'billPagesBilled', fileParsing: 'billPagesBilled',
  tts: 'billCharacters', asr: 'billSeconds',
} as const

export interface ServiceBillLine {
  reference: string
  date: string
  service: keyof typeof serviceUnits
  quantity: number
  microCny: number
}

export function isServiceBillLine(value: unknown): value is ServiceBillLine {
  if (!value || typeof value !== 'object') return false
  const row = value as Partial<ServiceBillLine>
  if (typeof row.reference !== 'string' || !/^[\p{L}\p{N}_.:/-]{1,96}$/u.test(row.reference)
    || typeof row.service !== 'string' || !Object.hasOwn(serviceUnits, row.service)
    || typeof row.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) return false
  const time = Date.parse(row.date)
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(row.date)
    && Number.isSafeInteger(row.quantity) && row.quantity! > 0
    && Number.isSafeInteger(row.microCny) && row.microCny! >= 0
    && Object.keys(row).length === 5
}

export function sameServiceBillLine(a: ServiceBillLine, b: ServiceBillLine): boolean {
  return a.reference === b.reference && a.date === b.date && a.service === b.service
    && a.quantity === b.quantity && a.microCny === b.microCny
}
