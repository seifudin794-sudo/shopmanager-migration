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

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    // Check cache first
    const ck = cacheKey(shopId, 'reports-sales', dateFrom || 'all', dateTo || 'all')
    const cached = getCached<unknown>(ck)
    if (cached) {
      return NextResponse.json({ success: true, data: cached })
    }

    // ─── Timezone-aware date boundaries ───
    const utcOffsetMinutes = parseInt(utcOffsetStr)
    const offsetMs = utcOffsetMinutes * 60 * 1000

    const where: Record<string, unknown> = { shopId }

    if (dateFrom || dateTo) {
      const dateFilter: Record<string, Date> = {}
      if (dateFrom) {
        dateFilter.gte = new Date(new Date(dateFrom + 'T00:00:00.000Z').getTime() - offsetMs)
      }
      if (dateTo) {
        const endOfDay = new Date(new Date(dateTo + 'T23:59:59.999Z').getTime() - offsetMs)
        dateFilter.lte = endOfDay
      }
      where.date = dateFilter
    }

    // ─── Build credit where clause ───
    const creditWhere: Record<string, unknown> = { shopId }
    if (dateFrom || dateTo) {
      const creditDateFilter: Record<string, Date> = {}
      if (dateFrom) {
        creditDateFilter.gte = new Date(new Date(dateFrom + 'T00:00:00.000Z').getTime() - offsetMs)
      }
      if (dateTo) {
        creditDateFilter.lte = new Date(new Date(dateTo + 'T23:59:59.999Z').getTime() - offsetMs)
      }
      creditWhere.date = creditDateFilter
    }

    // ─── Parallel independent queries ───
    const [sales, creditSales, stocks] = await Promise.all([
      db.sale.findMany({
        where,
        orderBy: { date: 'desc' },
        take: 50000,
      }),
      db.creditSale.findMany({
        where: creditWhere,
        take: 50000,
      }),
      db.stock.findMany({
        where: { shopId },
        select: { id: true, name: true, quantity: true },
        take: 50000,
      }),
    ])
    const creditTotal = creditSales.reduce((sum, cs) => sum + cs.total, 0)

    const stockByStockId: Record<string, number> = {}
    const stockByName: Record<string, number> = {}
    for (const s of stocks) {
      stockByStockId[s.id] = s.quantity
      stockByName[s.name] = s.quantity
    }

    // ─── 1. Payment mode breakdown ───
    const cashTotal = sales.filter((s) => s.paymentMode === 'cash').reduce((sum, s) => sum + s.totalPrice, 0)
    const mpesaTotal = sales.filter((s) => s.paymentMode === 'mpesa').reduce((sum, s) => sum + s.totalPrice, 0)
    const bankTotal = sales.filter((s) => s.paymentMode === 'bank').reduce((sum, s) => sum + s.totalPrice, 0)
    const cashSaleTotal = cashTotal + mpesaTotal + bankTotal
    const totalRevenue = cashSaleTotal + creditTotal

    // ─── 2. Calculate number of days in the range ───
    const dayStart = dateFrom
      ? new Date(new Date(dateFrom + 'T00:00:00.000Z').getTime() - offsetMs)
      : sales.length > 0
        ? new Date(Math.min(...sales.map(s => s.date.getTime())))
        : new Date()
    const dayEnd = dateTo
      ? new Date(new Date(dateTo + 'T23:59:59.999Z').getTime() - offsetMs)
      : sales.length > 0
        ? new Date(Math.max(...sales.map(s => s.date.getTime())))
        : new Date()
    const daysInRange = Math.max(1, Math.ceil((dayEnd.getTime() - dayStart.getTime()) / (1000 * 60 * 60 * 24)) + 1)

    // ─── 3. Best selling items (by quantity, descending) ───
    const itemSalesMap: Record<string, { name: string; stockId?: string; quantity: number; revenue: number }> = {}
    for (const sale of sales) {
      if (!itemSalesMap[sale.itemName]) {
        itemSalesMap[sale.itemName] = { name: sale.itemName, stockId: sale.stockId || undefined, quantity: 0, revenue: 0 }
      }
      itemSalesMap[sale.itemName].quantity += sale.quantity
      itemSalesMap[sale.itemName].revenue += sale.totalPrice
    }
    const bestSellingItems = Object.values(itemSalesMap)
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 10)
      .map(item => ({
        ...item,
        stockRemaining: item.stockId ? (stockByStockId[item.stockId] ?? stockByName[item.name] ?? 0) : (stockByName[item.name] ?? 0),
      }))

    // ─── 4. Worst selling items (by quantity, ascending) ───
    const worstSellingItems = Object.values(itemSalesMap)
      .filter(item => item.quantity > 0)
      .sort((a, b) => a.quantity - b.quantity)
      .slice(0, 10)
      .map(item => ({
        ...item,
        stockRemaining: item.stockId ? (stockByStockId[item.stockId] ?? stockByName[item.name] ?? 0) : (stockByName[item.name] ?? 0),
      }))

    // ─── 5. Sales trend chart data (by date) ───
    const salesByDate: Record<string, { date: string; total: number; count: number }> = {}
    for (const sale of sales) {
      const localDate = new Date(sale.date.getTime() + offsetMs)
      const dateKey = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, '0')}-${String(localDate.getDate()).padStart(2, '0')}`
      if (!salesByDate[dateKey]) {
        salesByDate[dateKey] = { date: dateKey, total: 0, count: 0 }
      }
      salesByDate[dateKey].total += sale.totalPrice
      salesByDate[dateKey].count += 1
    }
    const salesTrendChartData = Object.values(salesByDate).sort((a, b) => a.date.localeCompare(b.date))

    // ─── 6. Aggregated sales by date + itemName (one row per item per day) ───
    const aggregatedMap: Record<string, {
      date: string
      itemName: string
      stockId?: string
      totalQty: number
      avgUnitPrice: number
      totalRevenue: number
      paymentModes: string[]
      stockRemaining?: number
    }> = {}
    for (const sale of sales) {
      const localDate = new Date(sale.date.getTime() + offsetMs)
      const dateKey = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, '0')}-${String(localDate.getDate()).padStart(2, '0')}`
      const key = `${dateKey}|||${sale.itemName}`
      if (!aggregatedMap[key]) {
        aggregatedMap[key] = {
          date: dateKey,
          itemName: sale.itemName,
          stockId: sale.stockId || undefined,
          totalQty: 0,
          avgUnitPrice: 0,
          totalRevenue: 0,
          paymentModes: [],
        }
      }
      aggregatedMap[key].totalQty += sale.quantity
      aggregatedMap[key].totalRevenue += sale.totalPrice
      if (!aggregatedMap[key].paymentModes.includes(sale.paymentMode)) {
        aggregatedMap[key].paymentModes.push(sale.paymentMode)
      }
    }
    for (const key of Object.keys(aggregatedMap)) {
      const row = aggregatedMap[key]
      row.avgUnitPrice = row.totalQty > 0 ? row.totalRevenue / row.totalQty : 0
      row.stockRemaining = row.stockId ? (stockByStockId[row.stockId] ?? stockByName[row.itemName] ?? 0) : (stockByName[row.itemName] ?? 0)
    }
    const aggregatedSales = Object.values(aggregatedMap).sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date)
      return b.totalRevenue - a.totalRevenue
    })

    const data = {
      summary: {
        totalRevenue,
        totalTransactions: sales.length,
        cashTotal,
        mpesaTotal,
        bankTotal,
        daysInRange,
        cashSaleTotal,
        creditTotal,
        averagePerDay: cashSaleTotal / daysInRange,
      },
      bestSellingItems,
      worstSellingItems,
      salesTrendChartData,
      aggregatedSales,
    }
    setCache(ck, data, 60_000)
    return NextResponse.json({ success: true, data })
  } catch (error) {
    console.error('Sales report error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
