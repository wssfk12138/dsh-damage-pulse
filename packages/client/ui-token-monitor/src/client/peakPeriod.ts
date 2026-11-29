import { CHINA_STATUTORY_HOLIDAYS } from '@deepseek-ai/dsh-token-monitor-contract/src/holiday-calendar.ts'
export { CHINA_STATUTORY_HOLIDAYS }

/** 工作日高峰时段（北京时间，半开区间 [start, end)）。 */
export const PEAK_HOURS: Array<[number, number]> = [[9, 12], [14, 18]]



/**
 * 节假日并入空闲时段的生效时刻：官方 2026-09-25 起执行（北京时间当天 00:00），
 * 与 plugins/dsh-token-monitor/src/pricing.ts 的 STATUTORY_HOLIDAY_PRICING_START 保持一致。
 */
export const STATUTORY_HOLIDAY_PRICING_START = Date.UTC(2026, 8, 24, 16, 0, 0)

/** 取北京时间日期（YYYY-MM-DD）；解析失败返回空串。 */
function beijingDate(ts: number): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(ts))
  const pick = (type: string) => parts.find(part => part.type === type)?.value
  const year = pick('year'); const month = pick('month'); const day = pick('day')
  return year === undefined || month === undefined || day === undefined ? '' : `${year}-${month}-${day}`
}

/**
 * 判断时间戳是否处于北京时间高峰；周末与中国法定节假日全天返回低谷。
 * @param ts - Epoch timestamp in milliseconds.
 * @param peakHours - Beijing-time weekday hour ranges treated as peak periods.
 * @param holidays - Beijing-time statutory holiday dates treated as all-day off-peak.
 * @returns True during a configured weekday peak range.
 */
export function isPeakPeriod(
  ts: number,
  peakHours: Array<[number, number]> = PEAK_HOURS,
  holidays: ReadonlySet<string> = CHINA_STATUTORY_HOLIDAYS,
): boolean {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    hour12: false,
    weekday: 'short',
  }).formatToParts(new Date(ts))
  const weekday = parts.find(part => part.type === 'weekday')?.value
  if (weekday === 'Sat' || weekday === 'Sun') return false
  const holiday = beijingDate(ts)
  if (ts >= STATUTORY_HOLIDAY_PRICING_START && holiday !== '' && holidays.has(holiday)) return false
  const hour = Number(parts.find(part => part.type === 'hour')?.value ?? -1)
  return peakHours.some(([start, end]) => hour >= start && hour < end)
}
