import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'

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
    const type = searchParams.get('type') || 'all' // all, all_net, sales, expenses, stock, credit, supplier

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    // Timezone-aware date filter
    const utcOffsetMinutes = parseInt(searchParams.get('utcOffset') || '0')
    const offsetMs = utcOffsetMinutes * 60 * 1000

    const dateFilter: Record<string, Date> = {}
    if (dateFrom) dateFilter.gte = new Date(new Date(dateFrom + 'T00:00:00.000Z').getTime() - offsetMs)
    if (dateTo) dateFilter.lte = new Date(new Date(dateTo + 'T23:59:59.999Z').getTime() - offsetMs)
    const hasDateFilter = dateFrom || dateTo

    const result: Record<string, unknown> = {}

    const isAllType = type === 'all' || type === 'all_net'

    // Sales data
    if (isAllType || type === 'sales') {
      const salesWhere: Record<string, unknown> = { shopId }
      if (hasDateFilter) salesWhere.date = dateFilter

      const sales = await db.sale.findMany({ where: salesWhere, orderBy: { date: 'desc' }, take: 50000 })
      const totalRevenue = sales.reduce((sum, s) => sum + s.totalPrice, 0)
      const cashTotal = sales.filter((s) => s.paymentMode === 'cash').reduce((sum, s) => sum + s.totalPrice, 0)
      const mpesaTotal = sales.filter((s) => s.paymentMode === 'mpesa').reduce((sum, s) => sum + s.totalPrice, 0)
      const bankTotal = sales.filter((s) => s.paymentMode === 'bank').reduce((sum, s) => sum + s.totalPrice, 0)

      // Credit sales for this period
      const creditWhere: Record<string, unknown> = { shopId }
      if (hasDateFilter) creditWhere.date = dateFilter
      const creditSales = await db.creditSale.findMany({ where: creditWhere, take: 50000 })
      const creditSaleTotal = creditSales.reduce((sum, cs) => sum + cs.total, 0)

      // Best selling items
      const itemSalesMap: Record<string, { name: string; quantity: number; revenue: number }> = {}
      for (const sale of sales) {
        if (!itemSalesMap[sale.itemName]) {
          itemSalesMap[sale.itemName] = { name: sale.itemName, quantity: 0, revenue: 0 }
        }
        itemSalesMap[sale.itemName].quantity += sale.quantity
        itemSalesMap[sale.itemName].revenue += sale.totalPrice
      }

      result.sales = {
        totalRevenue: totalRevenue + creditSaleTotal,
        totalTransactions: sales.length + creditSales.length,
        cashTotal,
        mpesaTotal,
        bankTotal,
        creditSaleTotal,
        creditSaleCount: creditSales.length,
        bestSellingItems: Object.values(itemSalesMap).sort((a, b) => b.revenue - a.revenue).slice(0, 10),
        sales: sales.map((s) => ({
          id: s.id,
          itemName: s.itemName,
          quantity: s.quantity,
          unitPrice: s.unitPrice,
          totalPrice: s.totalPrice,
          paymentMode: s.paymentMode,
          receiptNo: s.receiptNo,
          soldByName: s.soldByName,
          date: s.date.toISOString(),
        })),
      }
    }

    // Expenses data
    if (isAllType || type === 'expenses') {
      const expensesWhere: Record<string, unknown> = { shopId }
      if (hasDateFilter) expensesWhere.date = dateFilter

      const expenses = await db.expense.findMany({ where: expensesWhere, orderBy: { date: 'desc' }, take: 50000 })
      const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0)

      const expenseTypeMap: Record<string, number> = {}
      for (const expense of expenses) {
        expenseTypeMap[expense.expenseType] = (expenseTypeMap[expense.expenseType] || 0) + expense.amount
      }

      result.expenses = {
        totalExpenses,
        totalEntries: expenses.length,
        expenseTypeBreakdown: Object.entries(expenseTypeMap).map(([type, total]) => ({ type, total })),
        expenses: expenses.map((e) => ({
          id: e.id,
          expenseType: e.expenseType,
          person: e.person,
          authorizedBy: e.authorizedBy,
          reason: e.reason,
          amount: e.amount,
          date: e.date.toISOString(),
        })),
      }
    }

    // Stock data
    if (isAllType || type === 'stock') {
      const stockItems = await db.stock.findMany({ where: { shopId }, orderBy: { quantity: 'desc' }, take: 50000 })
      const shop = await db.shop.findUnique({ where: { id: shopId } })
      const threshold = shop?.lowStockThreshold ?? 5

      result.stock = {
        totalItems: stockItems.length,
        totalQuantity: stockItems.reduce((sum, s) => sum + s.quantity, 0),
        totalStockValue: stockItems.reduce((sum, s) => sum + s.quantity * s.buyingPrice, 0),
        totalRetailValue: stockItems.reduce((sum, s) => sum + s.quantity * s.sellingPrice, 0),
        lowStockCount: stockItems.filter((s) => s.quantity <= threshold).length,
        lowStockItems: stockItems
          .filter((s) => s.quantity <= threshold)
          .map((s) => ({ id: s.id, name: s.name, quantity: s.quantity, threshold: s.threshold })),
        items: stockItems.map((s) => ({
          id: s.id,
          name: s.name,
          quantity: s.quantity,
          buyingPrice: s.buyingPrice,
          sellingPrice: s.sellingPrice,
          stockValue: s.quantity * s.buyingPrice,
        })),
      }
    }

    // Credit data
    if (isAllType || type === 'credit') {
      const creditWhere: Record<string, unknown> = { shopId }
      if (hasDateFilter) creditWhere.date = dateFilter
      const cashCreditWhere: Record<string, unknown> = { shopId }
      if (hasDateFilter) cashCreditWhere.date = dateFilter

      const creditSales = await db.creditSale.findMany({ where: creditWhere, orderBy: { date: 'desc' }, take: 50000 })
      const cashCredits = await db.cashCredit.findMany({ where: cashCreditWhere, orderBy: { date: 'desc' }, take: 50000 })

      // Helper to parse extra charges
      const parseExtraCharges = (json: string) => {
        try { return JSON.parse(json || '[]') as Array<{ description: string; amount: number; chargeType: string; deductFrom: string }> } catch { return [] }
      }

      // Aggregate totals with extra charges
      let creditSalesGrandTotal = 0
      let creditSalesGrandBalance = 0
      let creditSalesTotal = 0
      let creditSalesBalance = 0
      for (const cs of creditSales) {
        const ec = parseExtraCharges(cs.extraCharges)
        const ecTotal = ec.reduce((s, e) => s + e.amount, 0)
        creditSalesGrandTotal += cs.total + ecTotal
        creditSalesTotal += cs.total
        creditSalesBalance += cs.balance
        creditSalesGrandBalance += cs.balance + ecTotal
      }

      result.credit = {
        creditSales: {
          totalCredit: creditSalesTotal,
          totalWithExtra: creditSalesGrandTotal,
          totalBalance: creditSalesGrandBalance,
          unpaidCount: creditSales.filter((c) => c.status === 'unpaid').length,
          partialCount: creditSales.filter((c) => c.status === 'partial').length,
          paidCount: creditSales.filter((c) => c.status === 'paid').length,
          items: creditSales.map((c) => {
            const ec = parseExtraCharges(c.extraCharges)
            const ecTotal = ec.reduce((s, e) => s + e.amount, 0)
            return {
              id: c.id,
              creditorName: c.creditorName,
              itemName: c.itemName,
              total: c.total,
              extraCharges: ec,
              extraChargesTotal: ecTotal,
              grandTotal: c.total + ecTotal,
              balance: c.balance,
              status: c.status,
              date: c.date.toISOString(),
            }
          }),
        },
        cashCredits: {
          totalAmount: cashCredits.reduce((sum, c) => sum + c.amount, 0),
          totalBalance: cashCredits.reduce((sum, c) => sum + c.balance, 0),
          unpaidCount: cashCredits.filter((c) => c.status === 'unpaid').length,
          partialCount: cashCredits.filter((c) => c.status === 'partial').length,
          paidCount: cashCredits.filter((c) => c.status === 'paid').length,
          items: cashCredits.map((c) => ({
            id: c.id,
            creditorName: c.creditorName,
            amount: c.amount,
            balance: c.balance,
            status: c.status,
            date: c.date.toISOString(),
          })),
        },
      }
    }

    // Supplier data
    if (isAllType || type === 'supplier') {
      const supplierWhere: Record<string, unknown> = { shopId }
      if (hasDateFilter) supplierWhere.date = dateFilter
      const suppliers = await db.supplier.findMany({ where: supplierWhere, orderBy: { date: 'desc' }, take: 50000 })

      // Also fetch stock purchases for shipping vs items breakdown
      const spWhere: Record<string, unknown> = { shopId }
      if (hasDateFilter) {
        const startDate = new Date(dateFrom!)
        const endDate = new Date(dateTo!)
        endDate.setHours(23, 59, 59, 999)
        spWhere.purchaseDate = { gte: startDate, lte: endDate }
      }
      const stockPurchases = await db.stockPurchase.findMany({ where: spWhere, orderBy: { purchaseDate: 'desc' }, take: 50000 })

      const itemsTotalCost = stockPurchases.reduce((sum, sp) => sum + sp.itemsTotalAmount, 0)
      const itemsTotalPaid = stockPurchases.reduce((sum, sp) => sum + sp.itemsAmountPaid, 0)
      const itemsTotalBalance = stockPurchases.reduce((sum, sp) => sum + sp.itemsBalance, 0)
      const shippingTotalCost = stockPurchases.reduce((sum, sp) => sum + sp.shippingCostAmount, 0)
      const shippingTotalPaid = stockPurchases.reduce((sum, sp) => sum + sp.shippingCostAmountPaid, 0)
      const shippingTotalBalance = stockPurchases.reduce((sum, sp) => sum + sp.shippingCostBalance, 0)

      result.supplier = {
        totalCost: suppliers.reduce((sum, s) => sum + s.totalCost, 0),
        totalPaid: suppliers.reduce((sum, s) => sum + s.amountPaid, 0),
        totalBalance: suppliers.reduce((sum, s) => sum + s.balance, 0),
        totalRecords: suppliers.length,
        items: suppliers.map((s) => ({
          id: s.id,
          supplierName: s.supplierName,
          itemName: s.itemName,
          totalCost: s.totalCost,
          amountPaid: s.amountPaid,
          balance: s.balance,
          date: s.date.toISOString(),
        })),
        // Stock purchase breakdown: items vs shipping
        stockPurchasesItems: { totalCost: itemsTotalCost, totalPaid: itemsTotalPaid, balance: itemsTotalBalance, records: stockPurchases.length },
        stockPurchasesShipping: { totalCost: shippingTotalCost, totalPaid: shippingTotalPaid, balance: shippingTotalBalance },
      }
    }

    // Net profit calculation (if all types)
    if (isAllType) {
      const salesTotal = (result.sales as Record<string, unknown>)?.totalRevenue as number || 0
      const expensesTotal = (result.expenses as Record<string, unknown>)?.totalExpenses as number || 0
      const supplierBalance = (result.supplier as Record<string, unknown>)?.totalBalance as number || 0
      result.netProfit = salesTotal - expensesTotal
      result.outstandingBalances = {
        creditBalance: ((result.credit as Record<string, unknown>)?.creditSales as Record<string, unknown>)?.totalBalance as number || 0,
        cashCreditBalance: ((result.credit as Record<string, unknown>)?.cashCredits as Record<string, unknown>)?.totalBalance as number || 0,
        supplierBalance,
      }
    }

    return NextResponse.json({ success: true, data: result })
  } catch (error) {
    console.error('Generate report error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
