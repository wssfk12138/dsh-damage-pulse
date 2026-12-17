/** Balance network work and billing registrations share one disposable context. */
import type { Context } from '@deepseek-ai/cordis'
import type { ModuleServices } from '../module-services.ts'
import { BalanceScriptConfig } from '../balance-config.ts'
import { builtInBalanceAdapter } from '../balance-adapters.ts'
import { BalanceRegistry } from '../balance-registry.ts'
import { attachAccountBalance } from '../balance-account.ts'
import { resolveBalanceIdentity } from '../balance-provider.ts'
import { requestBalanceJson } from '../balance-network.ts'
import { registerBalanceApi, registerBalanceTools } from '../balance-api.ts'
import { PlanQuotaRegistry, registerPlanQuotaApi } from '../plan-quota.ts'
import { registerBillingTools } from '../billing-tools.ts'
import { observeServices } from '../service-observer.ts'
import { serviceUsageRows, serviceRequests } from '../service-usage.ts'
import { beijingDateKey } from '../todaySpend.ts'
import { ServiceBillLedger, registerServiceBill } from '../service-bill.ts'
import { registerBudgetRoutes } from '../budget-routes.ts'
import { registerChargeEventsRoute } from '../charge-route.ts'
import { registerProtectedRoute } from '../http-trust.ts'
import { registerBillingSettingsRoutes, readBillingSnapshot } from '../settings.ts'
import { billUsage } from '../billing.ts'
import { priceUsage } from '../pricing.ts'
import { recordCharge, resetCharges } from '../charge.ts'
import { migrateBalanceEndpointPolicy } from '../balance-migration.ts'

export function apply(ctx: Context, services: ModuleServices): void {
  const statements = new ServiceBillLedger(services.storage.dataDir)
  const serviceUsage = () => {
    const bills = statements.readCurrent()
    return { rows: serviceUsageRows(services.details.serviceAttempts.values(), bills ?? []), statementUnavailable: bills === undefined }
  }
  ctx.effect(() => {
    services.serviceUsage = serviceUsage
    services.storage.serviceSpend = date => {
      let cost = 0, calls = 0
      const { rows, statementUnavailable } = serviceUsage()
      for (const row of rows) if (row.status === 'success' && beijingDateKey(row.timestamp) === date) {
        cost += row.cost ?? 0; calls += serviceRequests(row)
      }
      return { cost, calls, statementUnavailable }
    }
    const stop = observeServices(row => {
      services.details.add(row)
    }, () => ctx.logger.warn('Service usage observation unavailable'))
    return () => { stop(); delete services.serviceUsage; delete services.storage.serviceSpend }
  }, 'token-monitor: official service usage')
  const billing: NonNullable<ModuleServices['billing']> = {
    readSnapshot: () => readBillingSnapshot(services.store, services.settings),
    priceRecord: (record, frozen) => {
      const { inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens } = record
      const decision = frozen ? billUsage(frozen, { inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens }, record.provider, record.model, record.timestamp) : undefined
      const cost = decision ?? priceUsage(record.inputTokens, record.cacheReadTokens, record.cacheWriteTokens, record.outputTokens, record.provider, record.model, record.timestamp, services.priceTable())
      return cost ? { ...record, ...cost, billingStatus: 'priced', ...decision } : record
    },
    onPersistedRecord: (record, kind) => {
      if (record.billingStatus !== 'priced') return
      recordCharge(record.cost, record.timestamp, kind, {
        cacheHit: { tokens: record.cacheReadTokens, cost: record.costCacheRead },
        cacheMiss: { tokens: record.inputTokens + record.cacheWriteTokens, cost: record.costInput + record.costCacheWrite },
        output: { tokens: record.outputTokens, cost: record.costOutput },
      }, { sessionId: record.sessionId, sourceEventSeq: record.sourceEventSeq!, ...(record.billingRule?.currency ? { currency: record.billingRule.currency } : {}), provider: record.provider, model: record.model })
    },
  }
  ctx.effect(() => {
    services.billing = billing
    return () => { if (services.billing === billing) delete services.billing; resetCharges() }
  }, 'token-monitor: live billing provider')
  ctx.inject(['settings'], async settingsCtx => {
    await migrateBalanceEndpointPolicy(services.store)
    registerBillingTools(settingsCtx, services.store, services.settings)
    settingsCtx.inject(['webServer', 'connection'], web => registerBillingSettingsRoutes(web, services.store, services.settings))
    settingsCtx.inject(['llm'], balanceCtx => {
      const scripts = new BalanceScriptConfig(services.store, async provider => {
        if (provider === 'deepseek-account') return undefined
        const identity = await resolveBalanceIdentity(balanceCtx, provider, services.store.get().balanceProviders?.[provider])
        return identity === undefined ? undefined : builtInBalanceAdapter(identity.baseURL)
      })
      const registry = new BalanceRegistry({ readScript: provider => scripts.read(provider),
        resolveIdentity: provider => resolveBalanceIdentity(balanceCtx, provider, services.store.get().balanceProviders?.[provider]), request: requestBalanceJson,
        // Fixed-message diagnostics only; host, path, address and credentials never reach the log.
        warn: message => balanceCtx.logger.warn(message) })
      attachAccountBalance(balanceCtx, source => registry.setAccountSource(source))
      balanceCtx.effect(() => () => registry.stop(), 'token-monitor: balance requests')
      balanceCtx.inject(['webServer', 'connection'], web => registerBalanceApi(web, scripts, registry))
      balanceCtx.inject(['tools'], tools => registerBalanceTools(tools, scripts, registry))
      // Plan 额度走宿主内置的 keyless 适配器，不经过用户的余额查询脚本。
      const planQuotas = new PlanQuotaRegistry({
        listProviders: () => balanceCtx.llm.listConfigurableProviders().map(item => item.provider),
        resolveIdentity: provider => resolveBalanceIdentity(balanceCtx, provider, services.store.get().balanceProviders?.[provider]),
        request: requestBalanceJson,
        // Fixed-message diagnostics only; host, path, address and credentials never reach the log.
        warn: message => balanceCtx.logger.warn(message) })
      balanceCtx.effect(() => () => planQuotas.stop(), 'token-monitor: plan quota requests')
      balanceCtx.inject(['webServer', 'connection'], web => registerPlanQuotaApi(web, planQuotas))
    })
  })
  ctx.inject(['webServer', 'connection'], web => {
    web.effect(() => registerProtectedRoute(web, { kind: 'exact', path: '/api/token-monitor/today-spend', handler: (req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(services.storage.todaySpend()))
    } }), 'token-monitor: today spend route')
    registerServiceBill(web, services.storage.dataDir)
    registerBudgetRoutes(web, services.storage, () => services.settings.user().dailyBudgetCny, services.priceTable())
    registerChargeEventsRoute(web)
  })
}
