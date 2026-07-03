// @ts-nocheck
'use client'

import * as React from 'react'
import { Calendar as CalendarIcon, CalendarDays, ChevronLeft, ChevronRight, ChevronDown, X, Check, ArrowRight } from 'lucide-react'
import { DayPicker, DateRange } from 'react-day-picker'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

/* ═══════════════════════════════════════════════════════════════════════
   DateRangePicker — Unified date filter
   Layout: [Presets] | [FROM → TO cards] [+ Compact Calendar in Custom mode]
   ═══════════════════════════════════════════════════════════════════════ */

/* ─── Types ─── */

export interface DatePresetOption {
  key: string
  label: string
  getDateRange: () => { from: Date; to: Date }
}

export interface DateRangePickerValue {
  period: string
  from?: Date
  to?: Date
}

export interface DateRangePickerProps {
  value: DateRangePickerValue
  onChange: (value: DateRangePickerValue) => void
  presets?: DatePresetOption[]
  mode?: 'range' | 'single'
  accentColor?: 'blue' | 'indigo' | 'emerald' | 'red' | 'purple' | 'orange' | 'amber' | 'sky' | 'gray' | 'slate'
  className?: string
  align?: 'start' | 'center' | 'end'
  triggerWidth?: string
  label?: string
  showIcon?: boolean
}

/* ─── Date Helpers ─── */

const sod = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

function startOfWeek(d: Date): Date {
  const day = d.getDay()
  const diff = d.getDate() - day + (day === 0 ? -6 : 1)
  return sod(new Date(d.getFullYear(), d.getMonth(), diff))
}

/* ─── Standard Presets ─── */

export const STANDARD_PERIOD_PRESETS: DatePresetOption[] = [
  { key: 'today', label: 'Today', getDateRange: () => { const n = new Date(); return { from: sod(n), to: sod(n) } } },
  { key: 'yesterday', label: 'Yesterday', getDateRange: () => { const n = new Date(); const y = new Date(sod(n).getTime() - 86400000); return { from: y, to: y } } },
  { key: 'this_week', label: 'This Week', getDateRange: () => { const n = new Date(); const s = startOfWeek(n); return { from: s, to: new Date(s.getTime() + 6 * 86400000) } } },
  { key: 'last_week', label: 'Last Week', getDateRange: () => { const n = new Date(); const s = startOfWeek(n); return { from: new Date(s.getTime() - 7 * 86400000), to: new Date(s.getTime() - 86400000) } } },
  { key: 'this_month', label: 'This Month', getDateRange: () => { const n = new Date(); return { from: new Date(n.getFullYear(), n.getMonth(), 1), to: new Date(n.getFullYear(), n.getMonth() + 1, 0) } } },
  { key: 'last_month', label: 'Last Month', getDateRange: () => { const n = new Date(); return { from: new Date(n.getFullYear(), n.getMonth() - 1, 1), to: new Date(n.getFullYear(), n.getMonth(), 0) } } },
  { key: 'this_year', label: 'This Year', getDateRange: () => { const n = new Date(); return { from: new Date(n.getFullYear(), 0, 1), to: new Date(n.getFullYear(), 11, 31) } } },
  { key: 'last_year', label: 'Last Year', getDateRange: () => { const n = new Date(); return { from: new Date(n.getFullYear() - 1, 0, 1), to: new Date(n.getFullYear() - 1, 11, 31) } } },
  { key: 'all_time', label: 'All Time', getDateRange: () => ({ from: new Date(2000, 0, 1), to: new Date(2100, 0, 1) }) },
]

export const OWNER_PERIOD_PRESETS: DatePresetOption[] = [
  { key: 'last7', label: 'Last 7 Days', getDateRange: () => { const n = new Date(); return { from: new Date(sod(n).getTime() - 6 * 86400000), to: sod(n) } } },
  { key: 'last30', label: 'Last 30 Days', getDateRange: () => { const n = new Date(); return { from: new Date(sod(n).getTime() - 29 * 86400000), to: sod(n) } } },
  { key: 'last90', label: 'Last 90 Days', getDateRange: () => { const n = new Date(); return { from: new Date(sod(n).getTime() - 89 * 86400000), to: sod(n) } } },
  { key: 'thisMonth', label: 'This Month', getDateRange: () => { const n = new Date(); return { from: new Date(n.getFullYear(), n.getMonth(), 1), to: new Date(n.getFullYear(), n.getMonth() + 1, 0) } } },
  { key: 'lastMonth', label: 'Last Month', getDateRange: () => { const n = new Date(); return { from: new Date(n.getFullYear(), n.getMonth() - 1, 1), to: new Date(n.getFullYear(), n.getMonth(), 0) } } },
]

export const SUMMARY_PERIOD_PRESETS: DatePresetOption[] = [
  { key: 'today', label: 'Today', getDateRange: () => { const n = new Date(); return { from: sod(n), to: sod(n) } } },
  { key: 'yesterday', label: 'Yesterday', getDateRange: () => { const n = new Date(); const y = new Date(sod(n).getTime() - 86400000); return { from: y, to: y } } },
  { key: '2_days_ago', label: '2 Days Ago', getDateRange: () => { const n = new Date(); const d = new Date(sod(n).getTime() - 2 * 86400000); return { from: d, to: d } } },
  { key: '3_days_ago', label: '3 Days Ago', getDateRange: () => { const n = new Date(); const d = new Date(sod(n).getTime() - 3 * 86400000); return { from: d, to: d } } },
  { key: 'last_week', label: 'Last Week', getDateRange: () => { const n = new Date(); const s = startOfWeek(n); return { from: new Date(s.getTime() - 7 * 86400000), to: new Date(s.getTime() - 86400000) } } },
  { key: 'this_month', label: 'This Month', getDateRange: () => { const n = new Date(); return { from: new Date(n.getFullYear(), n.getMonth(), 1), to: new Date(n.getFullYear(), n.getMonth() + 1, 0) } } },
]

/* ─── Accent Colors ─── */

const ACCENT: Record<string, {
  border: string; bg: string; text: string; hover: string; label: string; ring: string
  sel: string; selText: string; cardAccent: string
}> = {
  blue:    { border: 'border-blue-400',    bg: 'bg-blue-50/70',    text: 'text-blue-900',    hover: 'hover:bg-blue-100/70',    label: 'text-blue-700',    ring: 'focus:ring-blue-200',    sel: 'bg-blue-600',    selText: 'text-white', cardAccent: 'bg-blue-600' },
  indigo:  { border: 'border-indigo-400',  bg: 'bg-indigo-50/70',  text: 'text-indigo-900',  hover: 'hover:bg-indigo-100/70',  label: 'text-indigo-700',    ring: 'focus:ring-indigo-200', sel: 'bg-indigo-600',    selText: 'text-white', cardAccent: 'bg-indigo-600' },
  emerald: { border: 'border-emerald-400', bg: 'bg-emerald-50/70', text: 'text-emerald-900', hover: 'hover:bg-emerald-100/70', label: 'text-emerald-700', ring: 'focus:ring-emerald-200', sel: 'bg-emerald-600', selText: 'text-white', cardAccent: 'bg-emerald-600' },
  red:     { border: 'border-red-400',     bg: 'bg-red-50/70',     text: 'text-red-900',     hover: 'hover:bg-red-100/70',     label: 'text-red-700',     ring: 'focus:ring-red-200',    sel: 'bg-red-600',    selText: 'text-white', cardAccent: 'bg-red-600' },
  purple:  { border: 'border-purple-400',  bg: 'bg-purple-50/70',  text: 'text-purple-900',  hover: 'hover:bg-purple-100/70',  label: 'text-purple-700',   ring: 'focus:ring-purple-200',  sel: 'bg-purple-600', selText: 'text-white', cardAccent: 'bg-purple-600' },
  orange:  { border: 'border-orange-400',  bg: 'bg-orange-50/70',  text: 'text-orange-900',  hover: 'hover:bg-orange-100/70',  label: 'text-orange-700',   ring: 'focus:ring-orange-200',  sel: 'bg-orange-600', selText: 'text-white', cardAccent: 'bg-orange-600' },
  amber:   { border: 'border-amber-400',   bg: 'bg-amber-50/70',   text: 'text-amber-900',   hover: 'hover:bg-amber-100/70',   label: 'text-amber-700',    ring: 'focus:ring-amber-200', sel: 'bg-amber-600', selText: 'text-white', cardAccent: 'bg-amber-600' },
  sky:     { border: 'border-sky-400',     bg: 'bg-sky-50/70',     text: 'text-sky-900',     hover: 'hover:bg-sky-100/70',     label: 'text-sky-700',     ring: 'focus:ring-sky-200',    sel: 'bg-sky-600',    selText: 'text-white', cardAccent: 'bg-sky-600' },
  gray:    { border: 'border-gray-300',    bg: 'bg-gray-50/70',    text: 'text-gray-900',    hover: 'hover:bg-gray-100/70',    label: 'text-gray-600',    ring: 'focus:ring-gray-200',    sel: 'bg-gray-600',    selText: 'text-white', cardAccent: 'bg-gray-500' },
  slate:   { border: 'border-slate-300',   bg: 'bg-slate-50/70',   text: 'text-slate-900',   hover: 'hover:bg-slate-100/70',   label: 'text-slate-600',    ring: 'focus:ring-slate-200',   sel: 'bg-slate-600', selText: 'text-white', cardAccent: 'bg-slate-500' },
}

/* ─── Formatters ─── */

function fmtShort(d: Date) { return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) }
function fmtISO(d: Date) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/* ─── Neat Date Card ─── */

function DateCard({ date, accentBg, tag }: { date: Date; accentBg: string; tag: string }) {
  return (
    <div className="flex flex-col items-center rounded-lg border-2 border-gray-100 bg-white shadow-sm min-w-[66px] overflow-hidden">
      <div className={cn('w-full py-[3px] text-center', accentBg)}>
        <span className="text-[8px] font-extrabold uppercase tracking-[0.15em] text-white">{tag}</span>
      </div>
      <div className="px-2 py-1.5 flex flex-col items-center">
        <span className="text-[9px] font-semibold text-gray-400 uppercase leading-none">
          {date.toLocaleDateString('en-US', { weekday: 'short' })}
        </span>
        <span className="text-lg font-extrabold text-gray-900 leading-tight mt-px">{date.getDate()}</span>
        <span className="text-[9px] font-medium text-gray-400 leading-none">
          {date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}
        </span>
      </div>
    </div>
  )
}

/* ─── Compact Calendar ClassNames ─── */

const COMPACT_CAL: Record<string, string> = {
  root: 'w-fit',
  months: 'flex flex-col',
  month: 'flex flex-col gap-0.5',
  nav: 'flex items-center w-full justify-between px-0.5 h-6',
  button_previous: 'inline-flex items-center justify-center size-6 rounded hover:bg-gray-100 transition-colors',
  button_next: 'inline-flex items-center justify-center size-6 rounded hover:bg-gray-100 transition-colors',
  month_caption: 'flex items-center justify-center h-6 w-full',
  caption_label: 'text-xs font-semibold text-gray-700',
  table: 'w-full border-collapse',
  weekdays: 'flex',
  weekday: 'text-gray-400 rounded w-7 font-medium text-[10px] text-center',
  week: 'flex w-full mt-px',
  day: 'relative w-7 h-7 p-0 text-center flex items-center justify-center text-[11px]',
  today: 'ring-1.5 ring-gray-300 ring-inset font-bold',
  outside: 'text-gray-300',
  disabled: 'text-gray-300',
  hidden: 'invisible',
}

const RANGE_CAL = {
  ...COMPACT_CAL,
  range_start: 'rounded-l-full',
  range_end: 'rounded-r-full',
  range_middle: 'rounded-none',
  selected: 'bg-primary text-primary-foreground rounded-full font-medium [&:not([data-range-end])]:rounded-r-full [&:not([data-range-start])]:rounded-l-full',
}

const SINGLE_CAL = {
  ...COMPACT_CAL,
  selected: 'bg-primary text-primary-foreground rounded-full font-medium',
}

/* ═══════════════════════════════════════════════════════════════════════
   Main Component
   ═══════════════════════════════════════════════════════════════════════ */

export function DateRangePicker({
  value,
  onChange,
  presets = STANDARD_PERIOD_PRESETS,
  mode = 'range',
  accentColor = 'blue',
  className,
  align = 'end',
  triggerWidth,
  label,
  showIcon = true,
}: DateRangePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [tempFrom, setTempFrom] = React.useState<Date | undefined>(value.from)
  const [tempTo, setTempTo] = React.useState<Date | undefined>(value.to)
  const [tempPeriod, setTempPeriod] = React.useState(value.period)
  const [isCustom, setIsCustom] = React.useState(false)
  // Calendar displayed month — always fresh today when popover opens
  const [calMonth, setCalMonth] = React.useState<Date>(new Date())

  const c = ACCENT[accentColor] || ACCENT.blue

  /* ── Derived ── */
  const preset = presets.find(p => p.key === value.period)
  const triggerLabel = preset
    ? preset.label
    : value.from && value.to
      ? `${fmtShort(value.from)} – ${fmtShort(value.to)}`
      : 'Select Period'

  /* ── Sync on open: always reset calendar to today ── */
  React.useEffect(() => {
    if (open) {
      const today = new Date()
      setTempFrom(value.from ?? today)
      setTempTo(value.to ?? today)
      setTempPeriod(value.period)
      setCalMonth(today) // Always show today's month
      setIsCustom(!preset)
    }
  }, [open])

  /* ── Preset click: close first, update parent after paint ── */
  const handlePresetClick = React.useCallback((p: DatePresetOption) => {
    const r = p.getDateRange()
    setTempFrom(r.from)
    setTempTo(r.to)
    setTempPeriod(p.key)
    setIsCustom(false)
    setOpen(false)
    // Defer onChange so popover closes smoothly without visual jank
    const v = { period: p.key, from: r.from, to: r.to }
    setTimeout(() => onChange(v), 0)
  }, [onChange])

  /* ── Custom mode ── */
  const handleCustomClick = React.useCallback(() => {
    setIsCustom(true)
    setTempPeriod('custom')
    if (!tempFrom) {
      const t = new Date()
      setTempFrom(t)
      setTempTo(t)
    }
  }, [tempFrom])

  const handleRangeSelect = React.useCallback((range: DateRange | undefined) => {
    if (!range) return
    setTempFrom(range.from)
    setTempTo(range.to)
  }, [])

  const handleSingleSelect = React.useCallback((date: Date | undefined) => {
    if (!date) return
    setTempFrom(date)
    setTempTo(date)
  }, [])

  /* ── Apply custom ── */
  const handleApply = React.useCallback(() => {
    if (tempFrom) {
      const v = { period: 'custom', from: tempFrom, to: tempTo || tempFrom }
      setOpen(false)
      setTimeout(() => onChange(v), 0)
    }
  }, [tempFrom, tempTo, onChange])

  /* ── Reset ── */
  const handleClear = React.useCallback(() => {
    const p = presets[0]
    const r = p.getDateRange()
    setTempFrom(r.from)
    setTempTo(r.to)
    setTempPeriod(p.key)
    setIsCustom(false)
    setOpen(false)
    const v = { period: p.key, from: r.from, to: r.to }
    setTimeout(() => onChange(v), 0)
  }, [onChange, presets])

  /* ── Chevron ── */
  const Chev = React.useCallback(({ orientation }: { orientation: 'left' | 'right' }) =>
    orientation === 'left' ? <ChevronLeft className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />, [])

  /* ── Cards visibility ── */
  const hasDates = !!tempFrom
  const showCards = hasDates

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      {label && (
        <label className={cn('text-[11px] font-bold flex items-center gap-1', c.label)}>
          {showIcon && <CalendarDays className="h-3 w-3" />}
          {label}
        </label>
      )}

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              'flex items-center justify-between rounded-lg border-2 px-3 py-[7px] text-sm font-semibold transition-all duration-150 outline-none',
              c.border, c.bg, c.text, c.hover, c.ring,
              'focus:ring-2 focus:ring-offset-0',
              triggerWidth ? '' : 'w-full'
            )}
            style={triggerWidth ? { width: triggerWidth } : undefined}
          >
            <span className="truncate flex items-center gap-1.5">
              {showIcon && <CalendarIcon className="h-3.5 w-3.5 shrink-0 opacity-60" />}
              {triggerLabel}
            </span>
            <ChevronDown className={cn('h-3.5 w-3.5 opacity-40 shrink-0 ml-1 transition-transform duration-200', open && 'rotate-180')} />
          </button>
        </PopoverTrigger>

        <PopoverContent align={align} side="top" sideOffset={6} className="w-auto p-0 shadow-xl rounded-xl overflow-hidden">
          <div className="flex rounded-xl overflow-hidden border border-gray-200/70 bg-white">

            {/* ═══ LEFT: Presets ═══ */}
            <div className="w-[126px] bg-gray-50/60 border-r border-gray-100 flex flex-col">
              <div className="px-2.5 py-2 border-b border-gray-100">
                <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-gray-400">Quick Select</p>
              </div>
              <div className="p-1 flex-1 overflow-y-auto space-y-px">
                {presets.map(p => {
                  const active = tempPeriod === p.key && !isCustom
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => handlePresetClick(p)}
                      className={cn(
                        'w-full text-left px-2 py-[6px] text-[11px] font-medium rounded-md transition-colors duration-75',
                        active ? cn(c.sel, c.selText, 'shadow-sm') : 'text-gray-600 hover:bg-white hover:text-gray-900'
                      )}
                    >
                      <span className="flex items-center gap-1.5">
                        {active ? <Check className="h-2.5 w-2.5 shrink-0" /> : <span className="w-2.5 shrink-0" />}
                        {p.label}
                      </span>
                    </button>
                  )
                })}

                <div className="border-t border-gray-100 mt-1 pt-1">
                  <button
                    type="button"
                    onClick={handleCustomClick}
                    className={cn(
                      'w-full text-left px-2 py-[6px] text-[11px] font-medium rounded-md transition-colors duration-75',
                      isCustom ? cn(c.sel, c.selText, 'shadow-sm') : 'text-gray-600 hover:bg-white hover:text-gray-900'
                    )}
                  >
                    <span className="flex items-center gap-1.5">
                      {isCustom ? <Check className="h-2.5 w-2.5 shrink-0" /> : <CalendarIcon className="h-2.5 w-2.5 shrink-0" />}
                      Custom
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* ═══ RIGHT: Cards + Calendar ═══ */}
            <div className="flex flex-col min-w-[260px]">

              {/* FROM → TO Cards */}
              {showCards && (
                <div className="px-2.5 pt-2.5 pb-1.5">
                  <div className="flex items-center gap-1.5">
                    <DateCard date={tempFrom!} accentBg={c.cardAccent} tag="FROM" />
                    {mode === 'range' && (
                      <>
                        <ArrowRight className="h-3 w-3 text-gray-300 shrink-0" />
                        <DateCard date={tempTo || tempFrom!} accentBg={c.cardAccent} tag="TO" />
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Compact Calendar (Custom only) */}
              {isCustom && (
                <div className="px-1.5 pb-1">
                  {mode === 'range' ? (
                    <DayPicker
                      mode="range"
                      selected={tempFrom && tempTo ? { from: tempFrom, to: tempTo } : undefined}
                      onSelect={handleRangeSelect}
                      month={calMonth}
                      onMonthChange={setCalMonth}
                      numberOfMonths={1}
                      showOutsideDays
                      fixedWeeks
                      classNames={RANGE_CAL}
                      components={{ Chevron: Chev }}
                    />
                  ) : (
                    <DayPicker
                      mode="single"
                      selected={tempFrom}
                      onSelect={handleSingleSelect}
                      month={calMonth}
                      onMonthChange={setCalMonth}
                      numberOfMonths={1}
                      showOutsideDays
                      fixedWeeks
                      classNames={SINGLE_CAL}
                      components={{ Chevron: Chev }}
                    />
                  )}
                </div>
              )}

              {/* Footer */}
              <div className="border-t border-gray-100 px-2.5 py-1.5 bg-gray-50/40 flex items-center justify-between gap-2 mt-auto">
                <span className="text-[10px] text-gray-400 truncate max-w-[160px]">
                  {tempFrom ? (
                    <span className="font-medium text-gray-500">
                      {tempFrom === tempTo ? fmtShort(tempFrom) : `${fmtShort(tempFrom)} – ${fmtShort(tempTo || tempFrom)}`}
                    </span>
                  ) : <span className="italic">Pick a date</span>}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleClear}
                    className="h-6 px-1.5 text-[10px] font-medium text-gray-400 hover:text-gray-600 rounded transition-colors"
                  >
                    Reset
                  </button>
                  {isCustom && (
                    <button
                      type="button"
                      onClick={handleApply}
                      disabled={!tempFrom}
                      className={cn(
                        'h-6 px-2.5 text-[10px] font-semibold text-white rounded-md shadow-sm transition-all duration-100 disabled:opacity-40',
                        c.sel, 'hover:opacity-90'
                      )}
                    >
                      Apply
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}

/* ─── Utility ─── */

export function getISODateRange(value: DateRangePickerValue): { dateFrom: string; dateTo: string } {
  const from = value.from ? fmtISO(value.from) : ''
  const to = value.to
    ? value.from === value.to
      ? fmtISO(new Date(value.to.getTime() + 86400000))
      : fmtISO(new Date(value.to.getTime() + 86400000))
    : ''
  return { dateFrom: from, dateTo: to }
}

export function getPresetLabel(presets: DatePresetOption[], key: string): string {
  return presets.find(p => p.key === key)?.label || key
}

export function NeatDateCardStandalone({ date, className }: { date: Date; className?: string }) {
  return (
    <div className={cn('inline-flex flex-col items-center justify-center rounded-lg border-2 border-gray-200 bg-white shadow-sm px-3 py-2 min-w-[64px]', className)}>
      <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{date.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()}</span>
      <span className="text-2xl font-extrabold text-gray-900 leading-tight">{date.getDate()}</span>
      <span className="text-xs font-semibold text-gray-500">{date.toLocaleDateString('en-US', { month: 'short' })}</span>
    </div>
  )
}

export function DateRangeDisplay({ value, presets, className }: { value: DateRangePickerValue; presets?: DatePresetOption[]; className?: string }) {
  const l = presets?.find(p => p.key === value.period)?.label
  if (!value.from) return null
  return (
    <div className={cn('flex items-center gap-2', className)}>
      {l && value.period !== 'custom' ? (
        <span className="text-sm font-semibold text-gray-700">{l}</span>
      ) : (
        <>
          <NeatDateCardStandalone date={value.from} />
          {value.to && value.from !== value.to && <><span className="text-gray-300">→</span><NeatDateCardStandalone date={value.to} /></>}
        </>
      )}
    </div>
  )
}

export default DateRangePicker
