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

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    // Check cache first
    const ck = cacheKey(shopId, 'reports-summary', dateFrom || 'all', dateTo || 'all')
    const cached = getCached<unknown>(ck)
    if (cached) {
      return NextResponse.json({ success: true, data: cached })
    }

    // Timezone-aware date range filtering
    const utcOffsetMinutes = parseInt(searchParams.get('utcOffset') || '0')
    const offsetMs = utcOffsetMinutes * 60 * 1000

    const dateFilter: Record<string, Date> = {}
    if (dateFrom) dateFilter.gte = new Date(new Date(dateFrom + 'T00:00:00.000Z').getTime() - offsetMs)
    if (dateTo) dateFilter.lte = new Date(new Date(dateTo + 'T23:59:59.999Z').getTime() - offsetMs)
    const hasDateFilter = dateFrom || dateTo

    const saleWhere: Record<string, unknown> = { shopId }
    if (hasDateFilter) saleWhere.date = dateFilter

    const expenseWhere: Record<string, unknown> = { shopId }
    if (hasDateFilter) expenseWhere.date = dateFilter

    // Sales summary, expenses, and credit queries (all independent)
    const [sales, expenses, creditSales, cashCredits] = await Promise.all([
      db.sale.findMany({ where: saleWhere, take: 50000 }),
      db.expense.findMany({ where: expenseWhere, take: 50000 }),
      db.creditSale.findMany({ where: { shopId }, take: 50000 }),
      db.cashCredit.findMany({ where: { shopId }, take: 50000 }),
    ])

    const totalSales = sales.reduce((sum, s) => sum + s.totalPrice, 0)
    const cashTotal = sales.filter((s) => s.paymentMode === 'cash').reduce((sum, s) => sum + s.totalPrice, 0)
    const mpesaTotal = sales.filter((s) => s.paymentMode === 'mpesa').reduce((sum, s) => sum + s.totalPrice, 0)
    const bankTotal = sales.filter((s) => s.paymentMode === 'bank').reduce((sum, s) => sum + s.totalPrice, 0)

    // Expenses summary
    const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0)

    // Credit outstanding
    const totalCreditOutstanding = creditSales.reduce((sum, c) => sum + c.balance, 0) + cashCredits.reduce((sum, c) => sum + c.balance, 0)

    // Low stock items
    const shop = await db.shop.findUnique({ where: { id: shopId } })
    const threshold = shop?.lowStockThreshold ?? 5

    const lowStockItems = await db.stock.findMany({
      where: { shopId, quantity: { lte: threshold } },
      orderBy: { quantity: 'asc' },
      take: 50000,
    })

    // Best selling items (by total quantity)
    const itemSalesMap: Record<string, { itemName: string; totalQuantity: number; totalRevenue: number }> = {}
    for (const sale of sales) {
      if (!itemSalesMap[sale.itemName]) {
        itemSalesMap[sale.itemName] = { itemName: sale.itemName, totalQuantity: 0, totalRevenue: 0 }
      }
      itemSalesMap[sale.itemName].totalQuantity += sale.quantity
      itemSalesMap[sale.itemName].totalRevenue += sale.totalPrice
    }

    const bestSellingItems = Object.values(itemSalesMap)
      .sort((a, b) => b.totalQuantity - a.totalQuantity)
      .slice(0, 10)

    // Sales by date for chart data (using local dates)
    const salesByDate: Record<string, { date: string; sales: number; expenses: number }> = {}
    for (const sale of sales) {
      const localDate = new Date(sale.date.getTime() + offsetMs)
      const dateKey = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, '0')}-${String(localDate.getDate()).padStart(2, '0')}`
      if (!salesByDate[dateKey]) salesByDate[dateKey] = { date: dateKey, sales: 0, expenses: 0 }
      salesByDate[dateKey].sales += sale.totalPrice
    }
    for (const expense of expenses) {
      const localDate = new Date(expense.date.getTime() + offsetMs)
      const dateKey = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, '0')}-${String(localDate.getDate()).padStart(2, '0')}`
      if (!salesByDate[dateKey]) salesByDate[dateKey] = { date: dateKey, sales: 0, expenses: 0 }
      salesByDate[dateKey].expenses += expense.amount
    }
    const salesVsExpensesChart = Object.values(salesByDate).sort((a, b) => a.date.localeCompare(b.date))

    const data = {
      todaySalesSummary: {
        totalSales,
        totalTransactions: sales.length,
        cashTotal,
        mpesaTotal,
        bankTotal,
      },
      paymentModeBreakdown: [
        { mode: 'Cash', amount: cashTotal, count: sales.filter((s) => s.paymentMode === 'cash').length },
        { mode: 'M-Pesa', amount: mpesaTotal, count: sales.filter((s) => s.paymentMode === 'mpesa').length },
        { mode: 'Bank', amount: bankTotal, count: sales.filter((s) => s.paymentMode === 'bank').length },
      ],
      lowStockItems: lowStockItems.map((s) => ({
        id: s.id,
        name: s.name,
        quantity: s.quantity,
        threshold: s.threshold,
        sellingPrice: s.sellingPrice,
      })),
      bestSellingItems,
      totalExpenses,
      totalCreditOutstanding,
      salesVsExpensesChart,
    }
    setCache(ck, data, 60_000)
    return NextResponse.json({ success: true, data })
  } catch (error) {
    console.error('Report summary error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
