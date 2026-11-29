/** Stable categories shared by model and official-service request history. */
export function classifyFailure(code: string, status?: number): string {
  if (status === 429) return 'rate_limit'
  if (status === 401 || status === 403) return 'authentication'
  if (status !== undefined && status >= 500) return 'server'
  if (/timeout/i.test(code)) return 'timeout'
  if (/connect|network/i.test(code)) return 'network'
  return 'unknown'
}
