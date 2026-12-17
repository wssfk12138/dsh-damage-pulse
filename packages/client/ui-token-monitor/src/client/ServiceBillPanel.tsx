import { DateInput } from './DetailPicker.tsx'
import { tokenMonitorUrl } from './monitorUrl.ts'
import { useEffect, useState } from 'react'
import { serviceUnits, type ServiceBillLine } from '@deepseek-ai/dsh-token-monitor-contract/src/service-bill.ts'
import type { DetailTranslate } from './detail-locales.ts'
import styles from './UsageOverview.module.css'

export const serviceNames = { search: 'billSearch', fetch: 'billFetch', ocr: 'billOcr', fileParsing: 'billFileParsing', tts: 'billTts', asr: 'billAsr' } as const
const rates = { search: 'billSearchRate', fetch: 'billSearchRate', ocr: 'billPageRate', fileParsing: 'billPageRate', tts: 'billTtsRate', asr: 'billAsrRate' } as const
const billUrl = () => tokenMonitorUrl('/api/token-monitor/service-bill')
function blank() {
  return { reference: '', date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' }),
    service: 'search' as ServiceBillLine['service'], quantity: '1', amount: '' }
}
function cny(value: bigint) {
  const whole = value / 1000000n
  const fraction = (value % 1000000n).toString().padStart(6, '0').replace(/0+$/, '')
  return whole.toString() + (fraction ? '.' + fraction : '')
}

export function ServiceBillPanel({ t, onSaved }: { t: DetailTranslate; onSaved: () => void }) {
  const [rows, setRows] = useState<ServiceBillLine[]>()
  const [draft, setDraft] = useState(blank)
  const [previous, setPrevious] = useState<ServiceBillLine>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<'billSaved' | 'billDuplicate' | 'billConflict' | 'billError' | 'billInvalid'>()
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const response = await fetch(billUrl(), { signal: controller.signal, cache: 'no-store' })
      if (!response.ok) throw Error()
      const data: ServiceBillLine[] = await response.json()
      if (!controller.signal.aborted) setRows(data)
    }
    void load().catch(() => { if (!controller.signal.aborted) { setRows(undefined); setNotice('billError') } })
    return () => controller.abort()
  }, [refresh])
  const change = (name: 'reference' | 'date' | 'quantity' | 'amount', value: string) => setDraft({ ...draft, [name]: value })
  async function save() {
    if (!/^\d{1,10}(?:\.\d{1,6})?$/.test(draft.amount)) { setNotice('billInvalid'); return }
    const [yuan, fraction = ''] = draft.amount.split('.')
    const line = { reference: draft.reference.trim(), date: draft.date, service: draft.service,
      quantity: Number(draft.quantity), microCny: Number(yuan) * 1000000 + Number(fraction.padEnd(6, '0')) }
    setBusy(true)
    try {
      const response = await fetch(billUrl(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ line, previous }) })
      if (response.status === 409) { setNotice('billConflict'); setRefresh(n => n + 1); return }
      if (response.status === 400) { setNotice('billInvalid'); return }
      if (!response.ok) throw Error()
      const saved = await response.json()
      setNotice(saved.result === 'duplicate' ? 'billDuplicate' : 'billSaved')
      setDraft(blank()); setPrevious(undefined); setRefresh(n => n + 1); onSaved()
    } catch { setNotice('billError') } finally { setBusy(false) }
  }
  function edit(row: ServiceBillLine) {
    setPrevious(row); setNotice(undefined)
    setDraft({ ...row, quantity: String(row.quantity), amount: cny(BigInt(row.microCny)) })
  }
  return <section className={styles.bill} aria-label={t('billTab')}>
    <p>{t('billScope')}</p>
    <form onSubmit={event => { event.preventDefault(); if (!busy) void save() }}>
      <label>{t('billReference')}<input required maxLength={96} value={draft.reference} disabled={!!previous}
        onChange={e => change('reference', e.target.value)} /></label>
      <label>{t('billDate')}<DateInput t={t} label={t('billDate')} dayOnly value={draft.date} change={date => change('date', date)} /></label>
      <label>{t('billService')}<select value={draft.service} onChange={e => setDraft({ ...draft, service: e.target.value as ServiceBillLine['service'] })}>
        {(Object.keys(serviceUnits) as ServiceBillLine['service'][]).map(s => <option key={s} value={s}>{t(serviceNames[s])}</option>)}</select></label>
      <label>{t(serviceUnits[draft.service])}<input required type="number" min="1" step="1" value={draft.quantity} onChange={e => change('quantity', e.target.value)} /></label>
      <small>{t(rates[draft.service])}</small>
      <label>{t('billActual')}<input required type="number" min="0" step="0.000001" value={draft.amount} onChange={e => change('amount', e.target.value)} /></label>
      <button type="submit" disabled={busy || rows === undefined}>{t('billSave')}</button>
      {previous && <button type="button" onClick={() => { setPrevious(undefined); setDraft(blank()) }}>{t('billCancel')}</button>}
    </form>
    {notice && <div role="status">{t(notice)}</div>}
    <button type="button" onClick={() => { setNotice(undefined); setRefresh(n => n + 1) }}>{t('billRefresh')}</button>
    {rows && rows.length > 0 && <label>{t('billEdit')}<select aria-label={t('billEdit')} value={previous?.reference ?? ''}
      onChange={e => { const row = rows.find(item => item.reference === e.target.value); if (row) edit(row); else { setPrevious(undefined); setDraft(blank()) } }}>
      <option value="">—</option>{rows.map(row => <option key={row.reference} value={row.reference}>{row.date} · {row.reference}</option>)}
    </select></label>}
  </section>
}
