import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'

// ═══════════════════════════════════════════════════════════════════════════
// GET — Fetch all reminders for a shop
// ═══════════════════════════════════════════════════════════════════════════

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

    const now = new Date()
    const oneWeekFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)

    // ─── 1. LOW STOCK: quantity <= threshold ───
    const lowStockItems = await db.stock.findMany({
      where: { shopId },
      orderBy: { name: 'asc' },
      take: 50000,
    })

    // Filter to only items where quantity is actually <= their individual threshold
    const lowStock = lowStockItems
      .filter((item) => item.quantity <= item.threshold)
      .map((item) => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        threshold: item.threshold,
        deficit: item.threshold - item.quantity,
        buyingPrice: item.buyingPrice,
        sellingPrice: item.sellingPrice,
      }))

    // ─── 2. EXPIRED STOCK: expiryDate < now ───
    const expiredStock = await db.stock.findMany({
      where: {
        shopId,
        expiryDate: { not: null },
        // Prisma can't directly compare with "less than now" using just lt in all cases,
        // so we fetch and filter
      },
      orderBy: { expiryDate: 'asc' },
      take: 50000,
    })

    const expired = expiredStock
      .filter((item) => item.expiryDate && new Date(item.expiryDate) < now)
      .map((item) => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        expiryDate: item.expiryDate!.toISOString(),
        daysExpired: Math.floor((now.getTime() - new Date(item.expiryDate!).getTime()) / (1000 * 60 * 60 * 24)),
        sellingPrice: item.sellingPrice,
      }))

    // ─── 3. EXPIRING SOON: expiryDate between now and oneWeekFromNow ───
    const expiringSoon = expiredStock
      .filter((item) => {
        if (!item.expiryDate) return false
        const exp = new Date(item.expiryDate)
        return exp >= now && exp <= oneWeekFromNow
      })
      .map((item) => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        expiryDate: item.expiryDate!.toISOString(),
        daysRemaining: Math.ceil((new Date(item.expiryDate!).getTime() - now.getTime()) / (1000 * 60 * 60 * 24)),
        sellingPrice: item.sellingPrice,
      }))

    // ─── 4. CUSTOMER CREDIT (CreditSale) near deadline ───
    const creditSales = await db.creditSale.findMany({
      where: {
        shopId,
        status: { in: ['unpaid', 'partial'] },
        deadline: { not: null },
      },
      orderBy: { deadline: 'asc' },
      take: 50000,
    })

    const customerCreditReminders = creditSales
      .filter((cs) => {
        if (!cs.deadline) return false
        const dl = new Date(cs.deadline)
        // Past deadline OR within one week
        return dl <= oneWeekFromNow
      })
      .map((cs) => {
        const dl = new Date(cs.deadline!)
        const daysLeft = Math.ceil((dl.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
        let urgency: 'overdue' | 'urgent' | 'soon' = 'soon'
        if (daysLeft < 0) urgency = 'overdue'
        else if (daysLeft <= 3) urgency = 'urgent'

        return {
          id: cs.id,
          type: 'credit_sale' as const,
          creditorName: cs.creditorName,
          creditorPhone: cs.creditorPhone,
          itemName: cs.itemName,
          quantity: cs.quantity,
          total: cs.total,
          balance: cs.balance,
          deadline: cs.deadline!.toISOString(),
          daysLeft,
          urgency,
          status: cs.status,
          date: cs.date.toISOString(),
        }
      })

    // ─── 5. CASH CREDITS near deadline ───
    const cashCredits = await db.cashCredit.findMany({
      where: {
        shopId,
        status: { in: ['unpaid', 'partial'] },
        deadline: { not: null },
      },
      orderBy: { deadline: 'asc' },
      take: 50000,
    })

    const cashCreditReminders = cashCredits
      .filter((cc) => {
        if (!cc.deadline) return false
        const dl = new Date(cc.deadline)
        return dl <= oneWeekFromNow
      })
      .map((cc) => {
        const dl = new Date(cc.deadline!)
        const daysLeft = Math.ceil((dl.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
        let urgency: 'overdue' | 'urgent' | 'soon' = 'soon'
        if (daysLeft < 0) urgency = 'overdue'
        else if (daysLeft <= 3) urgency = 'urgent'

        return {
          id: cc.id,
          type: 'cash_credit' as const,
          creditorName: cc.creditorName,
          creditorPhone: cc.creditorPhone,
          reason: cc.reason,
          amount: cc.amount,
          balance: cc.balance,
          deadline: cc.deadline!.toISOString(),
          daysLeft,
          urgency,
          status: cc.status,
          date: cc.date.toISOString(),
        }
      })

    // ─── 6. SUPPLIER CREDIT (StockPurchase) near deadline ───
    const stockPurchases = await db.stockPurchase.findMany({
      where: {
        shopId,
        deadline: { not: null },
        OR: [
          { itemsPaymentStatus: { in: ['unpaid', 'partial'] } },
          { shippingPaymentStatus: { in: ['unpaid', 'partial'] } },
        ],
      },
      orderBy: { deadline: 'asc' },
      take: 50000,
    })

    const supplierCreditReminders = stockPurchases
      .filter((sp) => {
        if (!sp.deadline) return false
        const dl = new Date(sp.deadline)
        return dl <= oneWeekFromNow
      })
      .map((sp) => {
        const dl = new Date(sp.deadline!)
        const daysLeft = Math.ceil((dl.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
        let urgency: 'overdue' | 'urgent' | 'soon' = 'soon'
        if (daysLeft < 0) urgency = 'overdue'
        else if (daysLeft <= 3) urgency = 'urgent'

        return {
          id: sp.id,
          type: 'supplier' as const,
          supplierName: sp.supplierName,
          itemsTotalAmount: sp.itemsTotalAmount,
          itemsAmountPaid: sp.itemsAmountPaid,
          itemsBalance: sp.itemsBalance,
          itemsPaymentStatus: sp.itemsPaymentStatus,
          shippingCostBalance: sp.shippingCostBalance,
          shippingPaymentStatus: sp.shippingPaymentStatus,
          deadline: sp.deadline!.toISOString(),
          daysLeft,
          urgency,
          purchaseDate: sp.purchaseDate.toISOString(),
        }
      })

    // ─── Combine all customer credits ───
    const allCustomerCredits = [...customerCreditReminders, ...cashCreditReminders].sort(
      (a, b) => a.daysLeft - b.daysLeft
    )

    // ─── 7. DEADLINE APPROACHING (7 days prior, not yet overdue) ───
    // CreditSale with deadline in 0-7 days, not paid
    const creditSaleApproaching = creditSales
      .filter((cs) => {
        if (!cs.deadline) return false
        const dl = new Date(cs.deadline)
        return dl > now && dl <= oneWeekFromNow && cs.status !== 'paid'
      })
      .map((cs) => {
        const dl = new Date(cs.deadline!)
        const daysLeft = Math.ceil((dl.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
        return {
          id: cs.id,
          type: 'Credit Sale' as const,
          name: cs.creditorName,
          amount: cs.balance,
          deadline: cs.deadline!.toISOString(),
          daysRemaining: daysLeft,
        }
      })

    // CashCredit with deadline in 0-7 days, not paid
    const cashCreditApproaching = cashCredits
      .filter((cc) => {
        if (!cc.deadline) return false
        const dl = new Date(cc.deadline)
        return dl > now && dl <= oneWeekFromNow && cc.status !== 'paid'
      })
      .map((cc) => {
        const dl = new Date(cc.deadline!)
        const daysLeft = Math.ceil((dl.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
        return {
          id: cc.id,
          type: 'Cash Credit' as const,
          name: cc.creditorName,
          amount: cc.balance,
          deadline: cc.deadline!.toISOString(),
          daysRemaining: daysLeft,
        }
      })

    // Supplier with outstanding balance (no deadline field, just show all with balance > 0)
    const suppliersWithBalance = await db.supplier.findMany({
      where: {
        shopId,
        balance: { gt: 0 },
      },
      orderBy: { date: 'asc' },
      take: 50000,
    })

    const supplierApproaching = suppliersWithBalance.map((s) => ({
      id: s.id,
      type: 'Supplier' as const,
      name: s.supplierName,
      amount: s.balance,
      deadline: null as string | null,
      daysRemaining: null as number | null,
    }))

    const deadlineApproaching = [...creditSaleApproaching, ...cashCreditApproaching, ...supplierApproaching].sort(
      (a, b) => {
        // Sort by daysRemaining ascending; items without deadline go last
        if (a.daysRemaining === null && b.daysRemaining === null) return 0
        if (a.daysRemaining === null) return 1
        if (b.daysRemaining === null) return -1
        return a.daysRemaining - b.daysRemaining
      }
    )

    return NextResponse.json({
      success: true,
      data: {
        lowStock,
        expired,
        expiringSoon,
        customerCredits: allCustomerCredits,
        supplierCredits: supplierCreditReminders,
        deadlineApproaching,
        summary: {
          lowStockCount: lowStock.length,
          expiredCount: expired.length,
          expiringSoonCount: expiringSoon.length,
          customerCreditCount: allCustomerCredits.length,
          supplierCreditCount: supplierCreditReminders.length,
          deadlineApproachingCount: deadlineApproaching.length,
          totalReminders:
            lowStock.length +
            expired.length +
            expiringSoon.length +
            allCustomerCredits.length +
            supplierCreditReminders.length +
            deadlineApproaching.length,
        },
      },
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    console.error('Reminders GET error:', error)
    return NextResponse.json({ success: false, error: `Failed to load reminders: ${msg}` }, { status: 500 })
  }
}
