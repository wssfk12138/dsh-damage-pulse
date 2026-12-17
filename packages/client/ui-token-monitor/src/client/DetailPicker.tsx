import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { DetailTranslate } from './detail-locales.ts'
import { beijingDateTime } from './detail-model.ts'
import { overlayTopMargin } from './window-frame.tsx'
import { useEscapeDismiss } from './useEscapeDismiss.ts'
import css from './DetailPicker.module.css'

/** Only the popup is portaled. The host field retains its label, editing, and form validation. */
function Popup({ anchor, label, id, close, children, calendar = false }: {
  anchor: HTMLInputElement; label: string; id: string; close: () => void; children: ReactNode; calendar?: boolean
}) {
  const panel = useRef<HTMLDivElement>(null)
  useEscapeDismiss(true, () => { close(); anchor.focus({ preventScroll: true }) },
    { zIndex: 1410, element: () => panel.current })
  useLayoutEffect(() => {
    const box = panel.current!
    const position = () => {
      const r = (anchor.closest('span') ?? anchor).getBoundingClientRect()
      const top = overlayTopMargin(8)
      if (!anchor.isConnected || (r.width && (r.bottom < top || r.top > innerHeight))) { close(); return }
      if (!calendar) box.style.minWidth = Math.min(r.width, innerWidth - 16) + 'px'
      const above = r.top - top - 4, below = innerHeight - r.bottom - 12
      const up = below < Math.min(330, box.scrollHeight + 2) && above > below
      box.style.maxHeight = Math.min(330, innerHeight - top - 8, Math.max(120, up ? above : below)) + 'px'
      box.style.left = Math.max(8, Math.min(r.left, innerWidth - box.offsetWidth - 8)) + 'px'
      box.style.top = Math.max(top, Math.min(innerHeight - box.offsetHeight - 8, up ? r.top - box.offsetHeight - 4 : r.bottom + 4)) + 'px'
    }
    const outside = (e: Event) => {
      if (e.target instanceof Node && !box.contains(e.target) && e.target !== anchor) close()
    }
    const scroll = (e: Event) => { if (e.target instanceof Element && e.target.contains(anchor)) close() }
    position()
    window.addEventListener('resize', position)
    document.addEventListener('scroll', scroll, true)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    window.addEventListener('blur', close)
    return () => {
      window.removeEventListener('resize', position)
      document.removeEventListener('scroll', scroll, true)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
      window.removeEventListener('blur', close)
    }
  }, [anchor, calendar, children, close])
  return createPortal(<div id={id} ref={panel} role={calendar ? 'dialog' : 'listbox'} aria-label={label}
    data-token-monitor-layer="picker" className={css.popup}
    onPointerDown={event => event.stopPropagation()} onContextMenu={event => event.stopPropagation()}
    onMouseDown={e => {
      if (document.activeElement === anchor && (e.target as Element).closest('button,[role=option]')) e.preventDefault()
    }}
    onKeyDown={e => {
      if (e.key !== 'Tab') return
      const focusable = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input, select')].filter(el => el.tabIndex >= 0)
      if (e.target === (e.shiftKey ? focusable[0] : focusable.at(-1))) {
        e.preventDefault()
        anchor.focus({ preventScroll: true })
        close()
      }
    }}>{children}</div>, document.body)
}

export function FilterInput({ placeholder, options, value, change }: {
  placeholder: string; options: string[]; value: string; change: (value: string) => void
}) {
  const id = useId()
  const [anchor, setAnchor] = useState<HTMLInputElement>()
  const [all, setAll] = useState(true)
  const [index, setIndex] = useState(-1)
  const choices = all ? options : options.filter(item => item.toLowerCase().includes(value.trim().toLowerCase()))
  const open = !!anchor && choices.length > 0
  const active = open && choices[index] !== undefined ? id + '-' + index : undefined
  const close = () => { setAnchor(undefined); setIndex(-1) }
  const select = (choice: string) => { change(choice); close(); anchor?.focus({ preventScroll: true }) }
  useLayoutEffect(() => {
    if (active) document.getElementById(active)?.scrollIntoView?.({ block: 'nearest' })
  }, [active])
  return <>
    <Input role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={open}
      aria-controls={open ? id : undefined} aria-activedescendant={active} placeholder={placeholder}
      value={value} onClick={e => {
        if (open) close()
        else { setAll(true); setIndex(options.indexOf(value)); setAnchor(e.currentTarget) }
      }}
      onChange={e => {
        change(e.currentTarget.value)
        setIndex(-1); setAll(false)
        if (!(e.nativeEvent as InputEvent).isComposing) setAnchor(e.currentTarget)
      }}
      onBlur={() => { if (!open) close() }}
      onCompositionStart={close} onCompositionEnd={event => setAnchor(event.currentTarget)}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return
        const { key } = event
        if (key === 'Tab') { close(); return }
        if (key === 'Enter' && active) { event.preventDefault(); select(choices[index]!); return }
        if ((key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'F4') || !options.length) return
        event.preventDefault()
        if (!open) { setAll(true); setAnchor(event.currentTarget) }
        const count = open ? choices.length : options.length
        setIndex(index < 0 || !open ? (key === 'ArrowUp' ? count - 1 : 0) : (index + (key === 'ArrowUp' ? -1 : 1) + count) % count)
      }}/>
    {open && <Popup anchor={anchor} id={id} label={placeholder} close={close}>
      {choices.map((item, i) => <div className={css.option} key={item} id={id + '-' + i} role="option"
        aria-selected={index === i} onClick={() => select(item)}>{item}</div>)}
    </Popup>}
  </>
}

const iso = (date: Date) => date.toISOString().slice(0, 10)
const pad = (n: number) => String(n).padStart(2, '0')
const dateAt = (value: string) => new Date(value + 'T00:00:00Z')
const valid = (d: Date) => d.getUTCFullYear() > 0 && d.getUTCFullYear() <= 9999

/** The ledger uses Beijing calendar days. Treat typed times as wall-clock
 * components here, leaving UTC conversion and range checks to the caller. */
export function DateInput({ t, label, value, change, dayOnly = false }: {
  t: DetailTranslate; label: string; value: string; change: (value: string) => void; dayOnly?: boolean
}) {
  const [anchor, setAnchor] = useState<HTMLInputElement>()
  const [cursor, setCursor] = useState('')
  const id = useId()
  const today = beijingDateTime(Date.now()).slice(0, 10)
  const [date, clock] = value.split('T')
  const parts = (clock || '00:00:00').split(':')
  const time = [0, 1, 2].map(i => parts[i] || '00')
  const active = cursor || date || today
  const view = dateAt(active)
  const year = view.getUTCFullYear(), month = view.getUTCMonth()
  const first = dateAt(active)
  first.setUTCDate(1)
  first.setUTCDate(1 - (first.getUTCDay() + 6) % 7)
  const close = () => setAnchor(undefined)
  const open = (input: HTMLInputElement) => { input.focus({ preventScroll: true }); setCursor(date || today); setAnchor(input) }
  const move = (nextMonth: number, nextYear = year) => {
    const next = dateAt(active)
    next.setUTCFullYear(nextYear, nextMonth, 1)
    if (valid(next)) setCursor(iso(next))
  }
  const choose = (day: string, at = time.join(':')) => {
    change(dayOnly || !day ? day : day + 'T' + at)
    close(); anchor?.focus({ preventScroll: true })
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'F4' || (event.altKey && event.key === 'ArrowDown')) {
      event.preventDefault(); open(event.currentTarget); return
    }
    if (!anchor) return
    if (event.key === 'Tab') {
      if (event.shiftKey) { close(); return }
      event.preventDefault(); document.getElementById(id)?.querySelector('input')?.focus(); return
    }
    const offsets: Record<string, number> = { ArrowUp: -7, ArrowDown: 7, ArrowLeft: -1, ArrowRight: 1 }
    if (event.key === 'Enter') choose(active)
    else if (event.key === 'PageUp' || event.key === 'PageDown') move(month + (event.key === 'PageUp' ? -1 : 1))
    else if (Object.hasOwn(offsets, event.key)) {
      const next = new Date(view.getTime() + offsets[event.key]! * 86400000)
      if (valid(next)) setCursor(iso(next))
    } else return
    event.preventDefault()
  }
  const props = {
    value, onKeyDown, 'aria-haspopup': 'dialog' as const, 'aria-expanded': !!anchor, 'aria-controls': anchor ? id : undefined,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => { close(); change(event.currentTarget.value) },
    onPointerDown: (event: React.PointerEvent<HTMLInputElement>) => {
      if (event.button !== 0) return
      if (event.currentTarget.getBoundingClientRect().right - event.clientX > 29) { close(); return }
      event.preventDefault()
      if (anchor) close()
      else open(event.currentTarget)
    },
  }
  const input = dayOnly ? <input {...props} type="date" required /> : <Input {...props} type="datetime-local" step={1} />
  if (!anchor) return input
  const units = [t('pickerHour'), t('pickerMinute'), t('pickerSecond')]
  return <>{input}<Popup calendar anchor={anchor} id={id} label={label} close={close}>
    <div className={css.calendar}>
      <div className={css.days}>
        <div className={css.nav}>
          <input type="number" aria-label={t('pickerYear')} min={1} max={9999} key={year} defaultValue={year}
            onBlur={e => {
              const n = e.currentTarget.valueAsNumber
              if (n === year) return
              if (e.currentTarget.validity.valid && Number.isInteger(n)) move(month, n)
              else e.currentTarget.value = String(year)
            }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
          <select value={month} aria-label={t('pickerMonth')} onChange={e => move(Number(e.currentTarget.value))}>
            {Array.from({ length: 12 }, (_, n) => <option key={n} value={n}>{n + 1} {t('pickerMonthSuffix')}</option>)}
          </select>
          <button type="button" aria-label={t('pickerPrev')} onClick={() => move(month - 1)}>‹</button>
          <button type="button" aria-label={t('pickerNext')} onClick={() => move(month + 1)}>›</button>
        </div>
        <div className={css.grid}>
          {t('pickerDays').split(' ').map(day => <span key={day}>{day}</span>)}
          {Array.from({ length: 42 }, (_, i) => {
            const d = new Date(first.getTime() + i * 86400000), stamp = iso(d)
            return <button key={stamp} type="button" aria-label={stamp} aria-pressed={stamp === date}
              tabIndex={stamp === active ? 0 : -1} aria-current={stamp === today ? 'date' : undefined}
              disabled={!valid(d)} data-outside={d.getUTCMonth() !== month} data-active={stamp === active}
              onClick={() => choose(stamp)}>{d.getUTCDate()}</button>
          })}
        </div>
        <div className={css.foot}>
          <button type="button" onClick={() => choose('')}>{t('pickerClear')}</button>
          {!dayOnly && <>
            <button type="button" onClick={() => choose(date || today, '00:00:00')}>00:00</button>
            <button type="button" onClick={() => choose(date || today, '23:59:59')}>23:59:59</button>
          </>}
          <button type="button" onClick={() => choose(today)}>{t('today')}</button>
        </div>
      </div>
      {!dayOnly && <div className={css.clock}>
        <div className={css.units} aria-hidden="true">{units.map(unit => <span key={unit}>{unit}</span>)}</div>
        {time.map((part, i) => <div key={i} role="listbox" aria-label={units[i]} ref={el => {
          const chosen = el?.querySelector<HTMLElement>('[aria-selected=true]')
          if (el && chosen) el.scrollTop = chosen.offsetTop - el.clientHeight / 2 + chosen.offsetHeight / 2
        }}>
          {Array.from({ length: i ? 60 : 24 }, (_, n) =>
            <button key={n} type="button" role="option" aria-selected={pad(n) === part} tabIndex={pad(n) === part ? 0 : -1}
              onKeyDown={e => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
                e.preventDefault()
                const next = e.key === 'ArrowUp' ? e.currentTarget.previousElementSibling : e.currentTarget.nextElementSibling
                if (next instanceof HTMLButtonElement) { next.focus(); next.click() }
              }} onClick={() => {
                const next = [...time]
                next[i] = pad(n)
                change((date || today) + 'T' + next.join(':'))
              }}>{pad(n)}</button>)}
        </div>)}
        <button type="button" onClick={() => {
          const now = beijingDateTime(Date.now())
          choose(now.slice(0, 10), now.slice(11))
        }}>{t('pickerNow')}</button>
      </div>}
    </div>
  </Popup></>
}
