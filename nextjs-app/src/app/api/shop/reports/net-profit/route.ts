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
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // ─── Cache check ───
    const ck = cacheKey(shopId, 'reports-net-profit', dateFrom || 'all', dateTo || 'all')
    const cached = getCached(ck)
    if (cached) {
      return NextResponse.json({ success: true, data: cached })
    }

    // Timezone-aware date filter
    // Client sends utcOffset in minutes (e.g. -180 for UTC+3 = Kenya)
    const utcOffsetMinutes = parseInt(searchParams.get('utcOffset') || '0')
    const offsetMs = utcOffsetMinutes * 60 * 1000

    const dateFilter: Record<string, Date> = {}
    if (dateFrom) dateFilter.gte = new Date(new Date(dateFrom + 'T00:00:00.000Z').getTime() - offsetMs)
    if (dateTo) dateFilter.lte = new Date(new Date(dateTo + 'T23:59:59.999Z').getTime() - offsetMs)
    const hasDateFilter = dateFrom || dateTo
    const whereDate = hasDateFilter ? { date: dateFilter } : {}

    // ─── Parallel fetch: sale, creditSale, cashCredit, expense ───
    const [cashSales, creditSales, cashCredits, expenses] = await Promise.all([
      // ─── 1. CASH SALE PROFIT ───
      db.sale.findMany({
        where: { shopId, ...whereDate },
        take: 50000,
      }),
      // ─── 2. ITEM CREDIT ───
      db.creditSale.findMany({
        where: { shopId, ...whereDate },
        take: 50000,
        include: { payments: true },
      }),
      // ─── 3. CASH CREDIT ───
      db.cashCredit.findMany({
        where: { shopId, ...whereDate },
        take: 50000,
        include: { payments: true },
      }),
      // ─── 4. EXPENSES ───
      db.expense.findMany({
        where: { shopId, ...whereDate },
        take: 50000,
      }),
    ])

    // ─── Batch-fetch all stock items to avoid N+1 queries ───
    const allStockIds = [
      ...cashSales.map(s => s.stockId).filter(Boolean) as string[],
      ...creditSales.map(c => c.stockId).filter(Boolean) as string[],
    ]
    const uniqueStockIds = [...new Set(allStockIds)]
    const stockItems = uniqueStockIds.length > 0
      ? await db.stock.findMany({
          where: { id: { in: uniqueStockIds } },
          select: { id: true, buyingPrice: true },
        })
      : []
    const stockMap = new Map(stockItems.map(s => [s.id, s.buyingPrice]))

    let cashOnlyProfit = 0
    let cashSaleRevenue = 0
    for (const sale of cashSales) {
      const buyingPrice = sale.stockId ? (stockMap.get(sale.stockId) ?? 0) : 0
      const profit = (Number(sale.unitPrice) - Number(buyingPrice)) * Number(sale.quantity)
      cashOnlyProfit += profit
      cashSaleRevenue += sale.totalPrice
    }
    const cashSaleCostOfGoods = cashSaleRevenue - cashOnlyProfit
    const cashSaleCount = cashSales.length

    let fullyPaidCreditProfit = 0
    let allCreditProfit = 0

    // Outstanding (unpaid/partial) item credit stats
    let outstandingTotal = 0
    let outstandingCollected = 0
    let outstandingBalance = 0
    let outstandingProfit = 0
    let outstandingExtraCharges = 0
    let outstandingServiceCharges = 0
    let outstandingCashGiven = 0
    let outstandingDeductedCharges = 0 // Extra charges deducted from cash/mpesa/daily_sales/bank (at risk)
    let fullyPaidServiceCharges = 0
    let fullyPaidCashGiven = 0
    let fullyPaidCount = 0
    let unpaidCount = 0
    let partialCount = 0

    for (const cs of creditSales) {
      const buyingPrice = cs.stockId ? (stockMap.get(cs.stockId) ?? 0) : 0

      // Parse extra charges — split by type
      let extraChargeAmount = 0
      let serviceChargeAmount = 0
      let cashGivenAmount = 0
      let deductedChargeAmount = 0 // Charges deducted from cash/mpesa/daily_sales/bank
      try {
        const charges = JSON.parse(cs.extraCharges || '[]') as Array<{ amount?: number; chargeType?: string; deductFrom?: string }>
        extraChargeAmount = charges.reduce((sum, c) => sum + (c.amount || 0), 0)
        serviceChargeAmount = charges.filter(c => c.chargeType === 'service').reduce((sum, c) => sum + (c.amount || 0), 0)
        cashGivenAmount = charges.filter(c => c.chargeType === 'cash').reduce((sum, c) => sum + (c.amount || 0), 0)
        // Any extra charge deducted from cash/mpesa/daily_sales/bank is money at risk
        deductedChargeAmount = charges.filter(c => c.deductFrom && c.deductFrom !== '').reduce((sum, c) => sum + (c.amount || 0), 0)
      } catch { /* ignore parse errors */ }

      // Item profit = (selling - buying) × qty + extra charges
      const itemProfit = (Number(cs.eachUnit) - Number(buyingPrice)) * Number(cs.quantity) + extraChargeAmount
      allCreditProfit += itemProfit

      // Calculate total payments for this credit sale
      const totalPayments = cs.payments.reduce((sum, p) => sum + p.amount, 0)

      if (cs.status === 'paid') {
        // Fully paid → profit is realized, add to Cash Sale Profit
        fullyPaidCreditProfit += itemProfit
        fullyPaidServiceCharges += serviceChargeAmount
        fullyPaidCashGiven += cashGivenAmount
        fullyPaidCount++
      } else {
        // Unpaid or partial → outstanding
        outstandingTotal += cs.total
        outstandingCollected += totalPayments
        outstandingBalance += cs.balance
        outstandingProfit += itemProfit
        outstandingExtraCharges += extraChargeAmount
        outstandingServiceCharges += serviceChargeAmount
        outstandingCashGiven += cashGivenAmount
        outstandingDeductedCharges += deductedChargeAmount
        if (cs.status === 'unpaid') unpaidCount++
        else partialCount++
      }
    }

    // Total Cash Sale Profit = cash sales + fully paid credit sales
    const cashSaleProfit = cashOnlyProfit + fullyPaidCreditProfit

    // Outstanding (unpaid/partial) cash credit stats
    let ccTotalLent = 0
    let ccCollected = 0
    let ccBalance = 0
    let ccFullyPaidCount = 0
    let ccUnpaidCount = 0
    let ccPartialCount = 0

    for (const cc of cashCredits) {
      const totalPayments = cc.payments.reduce((sum, p) => sum + p.amount, 0)

      if (cc.status === 'paid') {
        // Fully paid → this was user's own money returned, NOT new profit
        ccFullyPaidCount++
      } else {
        // Unpaid or partial → outstanding
        ccTotalLent += cc.amount
        ccCollected += totalPayments
        ccBalance += cc.balance
        if (cc.status === 'unpaid') ccUnpaidCount++
        else ccPartialCount++
      }
    }

    const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0)
    const expenseCount = expenses.length

    // ─── CALCULATIONS ───
    // Money at Risk = remaining balances from unpaid/partial credit sales + ALL unpaid extra charges + cash credits
    const moneyAtRisk = outstandingBalance + outstandingExtraCharges + ccBalance

    // Expected Profit = if ALL outstanding credit pays back the profit portion
    // = Cash Sale Profit + outstanding credit profit - Expenses
    const expectedProfit = cashSaleProfit + outstandingProfit - totalExpenses

    // Real Profit = Expected Profit - Money at Risk
    const realProfit = expectedProfit - moneyAtRisk

    const data = {
      cashSale: {
        profit: cashSaleProfit,
        cashOnlyProfit,
        paidCreditProfit: fullyPaidCreditProfit,
        paidServiceCharges: fullyPaidServiceCharges,
        paidCashGiven: fullyPaidCashGiven,
        revenue: cashSaleRevenue,
        costOfGoods: cashSaleCostOfGoods,
        count: cashSaleCount,
        fullyPaidCreditCount: fullyPaidCount,
      },
      itemCredit: {
        profit: allCreditProfit,
        outstandingProfit,
        total: outstandingTotal,
        grandTotal: outstandingTotal + outstandingExtraCharges,
        collected: outstandingCollected,
        balance: outstandingBalance,
        extraCharges: outstandingExtraCharges,
        serviceCharges: outstandingServiceCharges,
        cashGiven: outstandingCashGiven,
        deductedCharges: outstandingDeductedCharges,
        fullyPaidCount,
        unpaidCount,
        partialCount,
        totalCount: creditSales.length,
      },
      cashCredit: {
        totalLent: ccTotalLent,
        collected: ccCollected,
        balance: ccBalance,
        fullyPaidCount: ccFullyPaidCount,
        unpaidCount: ccUnpaidCount,
        partialCount: ccPartialCount,
        totalCount: cashCredits.length,
      },
      expenses: {
        total: totalExpenses,
        count: expenseCount,
      },
      moneyAtRisk,
      expectedProfit,
      realProfit,
    }

    setCache(ck, data, 60_000)

    return NextResponse.json({ success: true, data })
  } catch (error) {
    console.error('Net profit report error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
