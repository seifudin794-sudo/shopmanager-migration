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

    // Verify user has access to this shop
    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    // Check cache first
    const cacheKeyStr = cacheKey(shopId, 'dashboard')
    const cached = getCached<{ success: boolean; data: unknown }>(cacheKeyStr)
    if (cached) {
      return NextResponse.json(cached)
    }

    // Get today's date range
    const today = new Date()
    const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate())
    const endOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)

    // Fetch today's sales
    const todaySales = await db.sale.findMany({
      where: {
        shopId,
        date: { gte: startOfDay, lt: endOfDay },
      },
      take: 50000,
    })

    // Fetch today's expenses
    const todayExpenses = await db.expense.findMany({
      where: {
        shopId,
        date: { gte: startOfDay, lt: endOfDay },
      },
      take: 50000,
    })

    // Fetch credit items (unpaid/partial)
    const creditItems = await db.creditSale.findMany({
      where: {
        shopId,
        status: { in: ['unpaid', 'partial'] },
      },
      take: 50000,
    })

    // Fetch cash credits (unpaid/partial)
    const cashCredits = await db.cashCredit.findMany({
      where: {
        shopId,
        status: { in: ['unpaid', 'partial'] },
      },
      take: 50000,
    })

    // Fetch low stock items
    const lowStockItems = await db.stock.findMany({
      where: {
        shopId,
        quantity: { lte: db.stock.fields.threshold ? 5 : 5 },
      },
      take: 50000,
    })

    // Get shop's low stock threshold
    const shop = await db.shop.findUnique({ where: { id: shopId } })
    const threshold = shop?.lowStockThreshold ?? 5

    const lowStock = await db.stock.findMany({
      where: {
        shopId,
        quantity: { lte: threshold },
      },
      take: 50000,
    })

    // Fetch recent sales (last 10)
    const recentSales = await db.sale.findMany({
      where: { shopId },
      orderBy: { date: 'desc' },
      take: 10,
    })

    // Calculate totals
    const todaySalesTotal = todaySales.reduce((sum, s) => sum + s.totalPrice, 0)
    const cashSales = todaySales.filter((s) => s.paymentMode === 'cash').reduce((sum, s) => sum + s.totalPrice, 0)
    const mpesaSales = todaySales.filter((s) => s.paymentMode === 'mpesa').reduce((sum, s) => sum + s.totalPrice, 0)
    const bankSales = todaySales.filter((s) => s.paymentMode === 'bank').reduce((sum, s) => sum + s.totalPrice, 0)
    const totalExpenses = todayExpenses.reduce((sum, e) => sum + e.amount, 0)
    const netSales = todaySalesTotal - totalExpenses
    const creditItemsCount = creditItems.length
    const creditCashTotal = cashCredits.reduce((sum, c) => sum + c.balance, 0)
    const lowStockCount = lowStock.length

    // Fetch account balances
    let accountBalance = await db.accountBalance.findUnique({ where: { shopId } })
    if (!accountBalance) {
      accountBalance = await db.accountBalance.create({
        data: { shopId, cashBalance: 0, mpesaBalance: 0, bankBalance: 0 }
      })
    }

    // Fetch total credit outstanding
    const itemCreditTotal = creditItems.reduce((sum, c) => sum + c.balance, 0)

    const result = {
      success: true,
      data: {
        today_sales: todaySalesTotal,
        cash_sales: cashSales,
        mpesa_sales: mpesaSales,
        bank_sales: bankSales,
        total_expenses: totalExpenses,
        net_sales: netSales,
        credit_items: creditItemsCount,
        credit_cash: creditCashTotal,
        item_credit_total: itemCreditTotal,
        low_stock_count: lowStockCount,
        account_balance: {
          cash: accountBalance.cashBalance,
          mpesa: accountBalance.mpesaBalance,
          bank: accountBalance.bankBalance,
        },
        recent_sales: recentSales.map((s) => ({
          id: s.id,
          itemName: s.itemName,
          quantity: s.quantity,
          totalPrice: s.totalPrice,
          paymentMode: s.paymentMode,
          soldByName: s.soldByName,
          receiptNo: s.receiptNo,
          date: s.date.toISOString(),
        })),
      },
    }

    // Cache for 30 seconds
    setCache(cacheKeyStr, result, 30_000)

    return NextResponse.json(result)
  } catch (error) {
    console.error('Dashboard error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}