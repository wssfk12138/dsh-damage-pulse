import { formatSessionCost } from './sessionCost.ts'
import type { InjectFace } from '@deepseek-ai/dsh-client-ui-slots'
import { zh, type DetailTranslate } from './detail-locales.ts'
import { moduleInstalled, type createModuleState } from './moduleApi.ts'
import { LEDGER_COST_TITLE, ledgerSessionEntry, useSessionLedger } from './sessionLedger.ts'
/**
 * 会话累计条：挂在输入区卡片下方的环境读数带（conversation.composer.dock），
 * 读自 tokenCost session projection（whole value，由 history 尾页 seed、
 * session/projection 帧更新），无 store、无事件监听。
 */
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { TokenCostProjection } from './types.ts'

type SessionStatsBarProps = { t?: DetailTranslate } & PropsRuntime<'conversation.composer.dock'> & Partial<InjectFace<{ hooks: { modules: ReturnType<typeof createModuleState> } }>>

const BAR: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'baseline',
  gap: 10,
  fontSize: 12,
  lineHeight: '16px',
  color: 'var(--dsh-color-text-secondary, #888)',
  fontVariantNumeric: 'tabular-nums',
}

const COST: React.CSSProperties = {
  fontWeight: 600,
  color: 'var(--dsh-color-accent, #4c8dff)',
}

function fmtTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}


export function SessionStatsBar({ useProjection, useModules, sessionId, t }: SessionStatsBarProps) {
  const billing = useModules?.(state => moduleInstalled(state, 'billing')) ?? true
  const projection = useProjection('tokenCost')
  const ledger = useSessionLedger()
  const fallback = ledgerSessionEntry(ledger, sessionId)
  if (fallback?.status === 'conflict') return (
    <div style={{ ...BAR, display: 'flex', flexWrap: 'wrap', minWidth: 0, overflowWrap: 'anywhere' }}
      data-token-monitor-stats="" data-dsh-token-monitor-stats-source="conflict"
      title={t?.('sessionIdentityConflictHint') ?? zh.sessionIdentityConflictHint}>
      <span>{t?.('sessionIdentityConflict') ?? zh.sessionIdentityConflict}</span>
    </div>
  )
  // undefined = 能力缺失或加载中；null 或 0 次调用 = 暂无数据。
  if (projection === undefined || projection === null) return null
  const p = projection as TokenCostProjection
  // 账本是消费的权威记录：日志折叠可能因事件缺失而少算甚至为零，因此金额更大的一方胜出。
  const ledgerWins = fallback !== undefined && (fallback.cost > p.cost || (fallback.costUsd ?? 0) > (p.costUsd ?? 0))
  if (!ledgerWins && p.calls === 0) return null
  const view = ledgerWins && fallback !== undefined
    ? {
      cost: fallback.cost,
      totalTokens: fallback.totalTokens,
      calls: fallback.calls,
      inputTokens: fallback.inputTokens,
      cacheWriteTokens: fallback.cacheWriteTokens,
      outputTokens: fallback.outputTokens,
      fromLedger: true,
    }
    : {
      cost: p.cost,
      totalTokens: p.totalTokens,
      calls: p.calls,
      inputTokens: p.inputTokens,
      cacheWriteTokens: p.cacheWriteTokens,
      outputTokens: p.outputTokens,
      fromLedger: false,
    }
  return (
    <div
      style={BAR}
      data-token-monitor-stats=""
      title={view.fromLedger ? LEDGER_COST_TITLE : undefined}
      {...(view.fromLedger ? { 'data-dsh-token-monitor-stats-source': 'ledger' } : {})}
    >
      <span>本次会话</span>
      {billing && <span style={COST}>{formatSessionCost(Math.max(p.cost, fallback?.cost ?? 0), Math.max(p.costUsd ?? 0, fallback?.costUsd ?? 0), true)}</span>}
      <span>{fmtTokens(view.totalTokens)} tokens</span>
      <span>{view.calls} 次调用</span>
      <span>↑ {fmtTokens(view.inputTokens + view.cacheWriteTokens)}</span>
      <span>↓ {fmtTokens(view.outputTokens)}</span>
    </div>
  )
}
