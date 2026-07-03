import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { getCached, setCache, cacheKey } from '@/lib/response-cache'

export async function GET(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { searchParams } = new URL(request.url)
    const shopId = searchParams.get('shopId')
    const dateFrom = searchParams.get('dateFrom')
    const dateTo = searchParams.get('dateTo')
    const utcOffsetStr = searchParams.get('utcOffset') || '0'

    // Comparison params (optional)
    const cmpDateFrom1 = searchParams.get('cmpDateFrom1')
    const cmpDateTo1 = searchParams.get('cmpDateTo1')
    const cmpType1 = searchParams.get('cmpType1') || 'all'
    const cmpDateFrom2 = searchParams.get('cmpDateFrom2')
    const cmpDateTo2 = searchParams.get('cmpDateTo2')
    const cmpType2 = searchParams.get('cmpType2') || 'all'

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    // Check cache first
    const ck = cacheKey(shopId, 'reports-expenses', dateFrom || 'all', dateTo || 'all')
    const cached = getCached<unknown>(ck)
    if (cached) {
      return NextResponse.json({ success: true, data: cached })
    }

    // ─── Timezone-aware date boundaries ───
    const utcOffsetMinutes = parseInt(utcOffsetStr)
    const offsetMs = utcOffsetMinutes * 60 * 1000

    function buildDateFilter(from?: string | null, to?: string | null): Record<string, Date> | undefined {
      if (!from && !to) return undefined
      const filter: Record<string, Date> = {}
      if (from) filter.gte = new Date(new Date(from + 'T00:00:00.000Z').getTime() - offsetMs)
      if (to) filter.lte = new Date(new Date(to + 'T23:59:59.999Z').getTime() - offsetMs)
      return filter
    }

    function buildWhere(dateFilter?: Record<string, Date>, typeFilter?: string): Record<string, unknown> {
      const where: Record<string, unknown> = { shopId }
      if (dateFilter) where.date = dateFilter
      if (typeFilter && typeFilter !== 'all') where.expenseType = typeFilter
      return where
    }

    // ─── Main query ───
    const dateFilter = buildDateFilter(dateFrom, dateTo)
    const where = buildWhere(dateFilter)
    const expenses = await db.expense.findMany({ where, orderBy: { date: 'desc' }, take: 50000 })

    // ─── Summary ───
    const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0)
    const dailyTotal = expenses.filter(e => e.expenseType === 'daily').reduce((sum, e) => sum + e.amount, 0)
    const monthlyTotal = expenses.filter(e => e.expenseType === 'monthly').reduce((sum, e) => sum + e.amount, 0)
    const yearlyTotal = expenses.filter(e => e.expenseType === 'yearly').reduce((sum, e) => sum + e.amount, 0)
    const oneTimeTotal = expenses.filter(e => e.expenseType === 'one_time').reduce((sum, e) => sum + e.amount, 0)

    // ─── Expense type breakdown (for chart) ───
    const expenseTypeMap: Record<string, { type: string; total: number; count: number }> = {}
    for (const expense of expenses) {
      if (!expenseTypeMap[expense.expenseType]) {
        expenseTypeMap[expense.expenseType] = { type: expense.expenseType, total: 0, count: 0 }
      }
      expenseTypeMap[expense.expenseType].total += expense.amount
      expenseTypeMap[expense.expenseType].count += 1
    }

    // ─── Expenses by date (for chart) ───
    const expensesByDate: Record<string, { date: string; total: number; count: number }> = {}
    for (const expense of expenses) {
      const localDate = new Date(expense.date.getTime() + offsetMs)
      const dateKey = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, '0')}-${String(localDate.getDate()).padStart(2, '0')}`
      if (!expensesByDate[dateKey]) {
        expensesByDate[dateKey] = { date: dateKey, total: 0, count: 0 }
      }
      expensesByDate[dateKey].total += expense.amount
      expensesByDate[dateKey].count += 1
    }

    // ─── Comparison (if params provided) ───
    let comparison: {
      period1: { total: number; count: number; dailyTotal: number; monthlyTotal: number; yearlyTotal: number; oneTimeTotal: number }
      period2: { total: number; count: number; dailyTotal: number; monthlyTotal: number; yearlyTotal: number; oneTimeTotal: number }
      difference: number
      percentChange: number
    } | null = null

    if (cmpDateFrom1 && cmpDateTo1 && cmpDateFrom2 && cmpDateTo2) {
      const where1 = buildWhere(buildDateFilter(cmpDateFrom1, cmpDateTo1), cmpType1)
      const where2 = buildWhere(buildDateFilter(cmpDateFrom2, cmpDateTo2), cmpType2)

      const [expenses1, expenses2] = await Promise.all([
        db.expense.findMany({ where: where1, take: 50000 }),
        db.expense.findMany({ where: where2, take: 50000 }),
      ])

      const sumPeriod = (list: typeof expenses1) => {
        const total = list.reduce((s, e) => s + e.amount, 0)
        return {
          total,
          count: list.length,
          dailyTotal: list.filter(e => e.expenseType === 'daily').reduce((s, e) => s + e.amount, 0),
          monthlyTotal: list.filter(e => e.expenseType === 'monthly').reduce((s, e) => s + e.amount, 0),
          yearlyTotal: list.filter(e => e.expenseType === 'yearly').reduce((s, e) => s + e.amount, 0),
          oneTimeTotal: list.filter(e => e.expenseType === 'one_time').reduce((s, e) => s + e.amount, 0),
        }
      }

      const p1 = sumPeriod(expenses1)
      const p2 = sumPeriod(expenses2)
      const difference = p2.total - p1.total
      const percentChange = p1.total > 0 ? ((p2.total - p1.total) / p1.total) * 100 : 0

      comparison = { period1: p1, period2: p2, difference, percentChange }
    }

    const data = {
      expenses: expenses.map((e) => ({
        id: e.id,
        expenseType: e.expenseType,
        person: e.person,
        authorizedBy: e.authorizedBy,
        reason: e.reason,
        amount: e.amount,
        paidFrom: e.paidFrom || 'daily_sales',
        date: e.date.toISOString(),
        postedByName: e.postedByName,
      })),
      summary: {
        totalExpenses,
        totalEntries: expenses.length,
        dailyTotal,
        monthlyTotal,
        yearlyTotal,
        oneTimeTotal,
      },
      expenseTypeBreakdown: Object.values(expenseTypeMap),
      expenseTrendData: Object.values(expensesByDate).sort((a, b) => a.date.localeCompare(b.date)),
      comparison,
    }
    setCache(ck, data, 60_000)
    return NextResponse.json({ success: true, data })
  } catch (error) {
    console.error('Expenses report error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
