export type PeriodOption = 'today' | 'yesterday' | 'this_week' | 'last_week' | 'this_month' | 'last_month' | 'this_year' | 'last_year' | 'all_time' | 'custom'

export const periodLabels: Record<PeriodOption, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  this_week: 'This Week',
  last_week: 'Last Week',
  this_month: 'This Month',
  last_month: 'Last Month',
  this_year: 'This Year',
  last_year: 'Last Year',
  all_time: 'All Time',
  custom: 'Custom',
}

export const periodOptions: PeriodOption[] = [
  'today', 'yesterday', 'this_week', 'last_week',
  'this_month', 'last_month', 'this_year', 'last_year',
  'all_time', 'custom',
]

export const periodOptionItems: { label: string; value: PeriodOption }[] = [
  { label: 'Today', value: 'today' },
  { label: 'Yesterday', value: 'yesterday' },
  { label: 'This Week', value: 'this_week' },
  { label: 'Last Week', value: 'last_week' },
  { label: 'This Month', value: 'this_month' },
  { label: 'Last Month', value: 'last_month' },
  { label: 'This Year', value: 'this_year' },
  { label: 'Last Year', value: 'last_year' },
  { label: 'All Time', value: 'all_time' },
  { label: 'Custom', value: 'custom' },
]

/** Start of day (midnight) */
export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** Start of week (Monday) */
export function startOfWeek(d: Date): Date {
  const day = d.getDay()
  const diff = d.getDate() - day + (day === 0 ? -6 : 1)
  return startOfDay(new Date(d.getFullYear(), d.getMonth(), diff))
}

/** Convert Date to YYYY-MM-DD string */
export function toDateStr(d: Date): string {
  return d.toISOString().slice(0, 10)
}

/** Get today as YYYY-MM-DD */
export function todayStr(): string {
  return toDateStr(new Date())
}

/**
 * Get date range from a period option.
 * Returns { dateFrom: string, dateTo: string } as ISO strings (for API queries).
 */
export function getDateRange(period: PeriodOption, customFrom?: string, customTo?: string): { dateFrom: string; dateTo: string } {
  const now = new Date()
  const sod = startOfDay
  const sow = startOfWeek
  switch (period) {
    case 'today':
      return { dateFrom: sod(now).toISOString(), dateTo: new Date(sod(now).getTime() + 86400000).toISOString() }
    case 'yesterday':
      return { dateFrom: new Date(sod(now).getTime() - 86400000).toISOString(), dateTo: sod(now).toISOString() }
    case 'this_week': {
      const m = sow(now)
      return { dateFrom: m.toISOString(), dateTo: new Date(m.getTime() + 7 * 86400000).toISOString() }
    }
    case 'last_week': {
      const m = sow(now)
      return { dateFrom: new Date(m.getTime() - 7 * 86400000).toISOString(), dateTo: m.toISOString() }
    }
    case 'this_month':
      return { dateFrom: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(), dateTo: new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString() }
    case 'last_month':
      return { dateFrom: new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString(), dateTo: new Date(now.getFullYear(), now.getMonth(), 1).toISOString() }
    case 'this_year':
      return { dateFrom: new Date(now.getFullYear(), 0, 1).toISOString(), dateTo: new Date(now.getFullYear() + 1, 0, 1).toISOString() }
    case 'last_year':
      return { dateFrom: new Date(now.getFullYear() - 1, 0, 1).toISOString(), dateTo: new Date(now.getFullYear(), 0, 1).toISOString() }
    case 'all_time':
      return { dateFrom: '', dateTo: '' }
    case 'custom':
      return { dateFrom: customFrom || '', dateTo: customTo || '' }
    default:
      return { dateFrom: '', dateTo: '' }
  }
}

/**
 * Get date range as Date objects.
 * Returns { from: Date, to: Date }.
 */
export function getDateRangeDates(period: PeriodOption, customFrom?: Date, customTo?: Date): { from: Date; to: Date } {
  const now = new Date()
  const today = startOfDay(now)
  const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999)

  switch (period) {
    case 'today':
      return { from: today, to: endOfDay(now) }
    case 'yesterday': {
      const y = new Date(today)
      y.setDate(y.getDate() - 1)
      return { from: y, to: endOfDay(y) }
    }
    case 'this_week': {
      const monday = startOfWeek(now)
      return { from: monday, to: endOfDay(now) }
    }
    case 'last_week': {
      const thisMonday = startOfWeek(now)
      const lastMonday = new Date(thisMonday)
      lastMonday.setDate(lastMonday.getDate() - 7)
      const lastSunday = new Date(thisMonday)
      lastSunday.setDate(lastSunday.getDate() - 1)
      return { from: lastMonday, to: endOfDay(lastSunday) }
    }
    case 'this_month':
      return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: endOfDay(now) }
    case 'last_month': {
      const firstOfLast = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      const lastOfLast = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999)
      return { from: firstOfLast, to: lastOfLast }
    }
    case 'this_year':
      return { from: new Date(now.getFullYear(), 0, 1), to: endOfDay(now) }
    case 'last_year': {
      const firstOfLast = new Date(now.getFullYear() - 1, 0, 1)
      const lastOfLast = new Date(now.getFullYear(), 0, 0, 23, 59, 59, 999)
      return { from: firstOfLast, to: lastOfLast }
    }
    case 'all_time':
      return { from: new Date(2000, 0, 1), to: endOfDay(now) }
    case 'custom':
      return {
        from: customFrom ? startOfDay(customFrom) : today,
        to: customTo ? endOfDay(customTo) : endOfDay(now),
      }
    default:
      return { from: today, to: endOfDay(now) }
  }
}

/** Get UTC offset in minutes for timezone handling */
export function getUtcOffsetMinutes(): number {
  return new Date().getTimezoneOffset()
}
