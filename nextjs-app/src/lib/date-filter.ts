/**
 * Shared timezone-aware date filter utility for API routes.
 *
 * Converts frontend date strings (YYYY-MM-DD) into proper UTC Date objects
 * that respect the user's local timezone offset.
 *
 * Usage:
 *   const filter = buildDateFilter(dateFrom, dateTo, utcOffset)
 *   if (filter) where.date = filter
 *
 * @param dateFrom - ISO date string "YYYY-MM-DD" (start of range, inclusive)
 * @param dateTo   - ISO date string "YYYY-MM-DD" (end of range, exclusive — frontend adds +1 day)
 * @param utcOffset - Client timezone offset in minutes (negative for UTC+).
 *                   Frontend should send: String(-new Date().getTimezoneOffset())
 *                   e.g. Kenya (UTC+3) → -180, London (UTC+0 in winter) → 0
 *
 * The getISODateRange() helper in date-range-picker already adds 1 day to `to`,
 * so dateTo is always the "next day" boundary.
 *
 * Example (user in UTC+3, dateFrom="2026-06-18", dateTo="2026-06-19"):
 *   gte = 2026-06-17T21:00:00.000Z  (local midnight start of June 18)
 *   lte = 2026-06-18T21:00:00.000Z  (local midnight start of June 19 = end of June 18)
 */

export function buildDateFilter(
  dateFrom?: string | null,
  dateTo?: string | null,
  utcOffset?: string | null,
): Record<string, Date> | undefined {
  if (!dateFrom && !dateTo) return undefined

  const offsetMinutes = parseInt(utcOffset || '0')
  const offsetMs = offsetMinutes * 60 * 1000

  const filter: Record<string, Date> = {}

  if (dateFrom) {
    // Start of day in user's local timezone → UTC timestamp
    filter.gte = new Date(new Date(dateFrom + 'T00:00:00.000Z').getTime() - offsetMs)
  }

  if (dateTo) {
    // End of range boundary (next day midnight in user's local timezone)
    // dateTo from frontend already includes +1 day, so we use T00:00:00.000Z
    filter.lte = new Date(new Date(dateTo + 'T00:00:00.000Z').getTime() - offsetMs)
  }

  return filter
}

/**
 * For APIs that receive a single dateTo with T23:59:59.999Z semantics
 * (e.g. payment-summary route that uses parseDateEnd helper).
 */
export function buildDateFilterFullDay(
  dateFrom?: string | null,
  dateTo?: string | null,
  utcOffset?: string | null,
): Record<string, Date> | undefined {
  if (!dateFrom && !dateTo) return undefined

  const offsetMinutes = parseInt(utcOffset || '0')
  const offsetMs = offsetMinutes * 60 * 1000

  const filter: Record<string, Date> = {}

  if (dateFrom) {
    filter.gte = new Date(new Date(dateFrom + 'T00:00:00.000Z').getTime() - offsetMs)
  }

  if (dateTo) {
    // Full last day: T23:59:59.999Z of the actual end date
    filter.lte = new Date(new Date(dateTo + 'T23:59:59.999Z').getTime() - offsetMs)
  }

  return filter
}
