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

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // Check cache first (key includes date range to avoid stale data across dates)
    const dateFromParam = searchParams.get('dateFrom')
    const dateToParam = searchParams.get('dateTo')
    const dateParam = searchParams.get('date')
    const cacheDatePart = dateFromParam && dateToParam ? `${dateFromParam}_${dateToParam}` : (dateParam || 'today')
    const cacheKeyStr = cacheKey(shopId, 'daily-summary', cacheDatePart)
    const cached = getCached<{ success: boolean; data: unknown }>(cacheKeyStr)
    if (cached) {
      return NextResponse.json(cached)
    }

    // ─── Compute date boundaries ───
    // We accept YYYY-MM-DD strings from the frontend (local dates)
    // and convert them to UTC ranges that cover the full local day
    // using the timezone offset sent from the client.
    // E.g., for UTC+3 user selecting 2026-06-04:
    //   Local midnight  = 2026-06-04T00:00:00+03:00 = 2026-06-03T21:00:00Z
    //   Local end-of-day = 2026-06-04T23:59:59+03:00 = 2026-06-04T20:59:59Z

    const utcOffsetMinutes = parseInt(searchParams.get('utcOffset') || '0')
    const offsetMs = utcOffsetMinutes * 60 * 1000

    let queryDateFrom: Date
    let queryDateTo: Date

    if (dateFromParam && dateToParam) {
      queryDateFrom = new Date(new Date(dateFromParam + 'T00:00:00.000Z').getTime() - offsetMs)
      queryDateTo = new Date(new Date(dateToParam + 'T23:59:59.999Z').getTime() - offsetMs)
    } else if (dateParam) {
      queryDateFrom = new Date(new Date(dateParam + 'T00:00:00.000Z').getTime() - offsetMs)
      queryDateTo = new Date(new Date(dateParam + 'T23:59:59.999Z').getTime() - offsetMs)
    } else {
      return NextResponse.json({ success: false, error: 'date or dateFrom/dateTo is required' }, { status: 400 })
    }

    // Extend the end boundary to include everything up to the start of the next day
    const dayEndExclusive = new Date(queryDateTo.getTime() + 1)

    // ─── 1. Payment Summary (with corrections) ───
    const correction = await db.paymentSummaryCorrection.findFirst({
      where: { shopId, dateFrom: queryDateFrom, dateTo: queryDateTo },
    })

    let cashTotal = 0, mpesaTotal = 0, bankTotal = 0

    if (correction) {
      cashTotal = correction.cashTotal as number
      mpesaTotal = correction.mpesaTotal as number
      bankTotal = correction.bankTotal as number
    } else {
      const sales = await db.sale.findMany({
        where: { shopId, date: { gte: queryDateFrom, lt: dayEndExclusive } },
        take: 50000,
      })
      cashTotal = sales.filter(s => s.paymentMode === 'cash').reduce((sum, s) => sum + s.totalPrice, 0)
      mpesaTotal = sales.filter(s => s.paymentMode === 'mpesa').reduce((sum, s) => sum + s.totalPrice, 0)
      bankTotal = sales.filter(s => s.paymentMode === 'bank').reduce((sum, s) => sum + s.totalPrice, 0)
    }

    const totalSales = cashTotal + mpesaTotal + bankTotal

    // ─── 2. Deductions from Daily Sales ───
    // Expenses paid from daily_sales
    const expenses = await db.expense.findMany({
      where: { shopId, paidFrom: 'daily_sales', date: { gte: queryDateFrom, lte: queryDateTo } },
      take: 50000,
    })
    const expenseTotal = expenses.reduce((sum, e) => sum + e.amount, 0)

    // Cash credits deducted from sales
    const cashCredits = await db.cashCredit.findMany({
      where: { shopId, deductFromSales: true, date: { gte: queryDateFrom, lte: queryDateTo } },
      take: 50000,
    })
    const cashCreditTotal = cashCredits.reduce((sum, c) => sum + c.amount, 0)

    // Supplier payments deducted from sales
    const supplierPayments = await db.supplierPayment.findMany({
      where: { shopId, deductFromSales: true, date: { gte: queryDateFrom, lte: queryDateTo } },
      take: 50000,
    })
    const supplierTotal = supplierPayments.reduce((sum, s) => sum + s.amount, 0)

    // Credit sale extra charges deducted from daily sales
    const creditSales = await db.creditSale.findMany({
      where: { shopId, date: { gte: queryDateFrom, lte: queryDateTo } },
      take: 50000,
    })
    let creditExtraTotal = 0
    for (const cs of creditSales) {
      try {
        const charges: { amount: number; deductFrom: string }[] = JSON.parse(cs.extraCharges || '[]')
        creditExtraTotal += charges.filter(c => c.deductFrom === 'daily_sales').reduce((sum, c) => sum + c.amount, 0)
      } catch { /* ignore parse errors */ }
    }

    const totalDeductions = expenseTotal + cashCreditTotal + supplierTotal + creditExtraTotal
    const netSales = totalSales - totalDeductions

    // ─── 3. Low Stock Items (qty > 0 but <= threshold) ───
    const allStock = await db.stock.findMany({
      where: { shopId },
      take: 50000,
    })
    const now = new Date()
    const twoWeeksFromNow = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000)

    const lowStock = allStock
      .filter(s => s.quantity > 0 && s.quantity <= s.threshold)
      .map(s => ({ name: s.name, quantity: s.quantity }))
      .sort((a, b) => a.quantity - b.quantity)

    // ─── 4. Expiring Soon (within 2 weeks) ───
    const expiringSoon = allStock
      .filter(s => {
        if (!s.expiryDate) return false
        const expDate = new Date(s.expiryDate)
        return expDate >= now && expDate <= twoWeeksFromNow
      })
      .map(s => {
        const expDate = new Date(s.expiryDate!)
        const daysLeft = Math.ceil((expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
        return { name: s.name, daysLeft }
      })
      .sort((a, b) => a.daysLeft - b.daysLeft)

    const result = {
      success: true,
      data: {
        sales: { cashTotal, mpesaTotal, bankTotal, total: totalSales },
        deductions: {
          expense: expenseTotal,
          cashCredit: cashCreditTotal,
          supplier: supplierTotal,
          creditExtra: creditExtraTotal,
          total: totalDeductions,
        },
        netSales,
        lowStock,
        expiringSoon,
      },
    }

    // Cache for 30 seconds
    setCache(cacheKeyStr, result, 30_000)

    return NextResponse.json(result)
  } catch (error) {
    console.error('Daily summary error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
