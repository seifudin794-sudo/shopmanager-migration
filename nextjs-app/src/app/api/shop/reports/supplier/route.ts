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

    // ─── Cache check ───
    const ck = cacheKey(shopId, 'reports-supplier', dateFrom || 'all', dateTo || 'all')
    const cached = getCached(ck)
    if (cached) {
      return NextResponse.json({ success: true, data: cached })
    }

    const now = new Date()

    // ─── Timezone-aware date filter ───
    const utcOffsetMinutes = parseInt(searchParams.get('utcOffset') || '0')
    const offsetMs = utcOffsetMinutes * 60 * 1000

    const purchaseWhere: Record<string, unknown> = { shopId }
    if (dateFrom || dateTo) {
      const pDateFilter: Record<string, Date> = {}
      if (dateFrom) pDateFilter.gte = new Date(new Date(dateFrom + 'T00:00:00.000Z').getTime() - offsetMs)
      if (dateTo) pDateFilter.lte = new Date(new Date(dateTo + 'T23:59:59.999Z').getTime() - offsetMs)
      purchaseWhere.purchaseDate = pDateFilter
    }

    // ══════════════════════════════════════════════
    // STOCK PURCHASES ONLY
    // ══════════════════════════════════════════════
    const stockPurchases = await db.stockPurchase.findMany({
      where: purchaseWhere,
      orderBy: { purchaseDate: 'desc' },
      take: 50000,
      include: { payments: { orderBy: { date: 'desc' } } },
    })

    // ══════════════════════════════════════════════
    // SEPARATE TOTALS: Items vs Shipping
    // ══════════════════════════════════════════════
    const itemsTotalPurchased = stockPurchases.reduce((s, p) => s + p.itemsTotalAmount, 0)
    const itemsTotalPaid = stockPurchases.reduce((s, p) => s + p.itemsAmountPaid, 0)
    const itemsTotalBalance = stockPurchases.reduce((s, p) => s + p.itemsBalance, 0)
    const itemsRecords = stockPurchases.filter(p => p.itemsTotalAmount > 0).length

    const shippingTotalPurchased = stockPurchases.reduce((s, p) => s + p.shippingCostAmount, 0)
    const shippingTotalPaid = stockPurchases.reduce((s, p) => s + p.shippingCostAmountPaid, 0)
    const shippingTotalBalance = stockPurchases.reduce((s, p) => s + p.shippingCostBalance, 0)
    const shippingRecords = stockPurchases.filter(p => p.shippingCostAmount > 0).length

    // ══════════════════════════════════════════════
    // AGING CALCULATION (combined items + shipping balance per purchase)
    // ══════════════════════════════════════════════
    interface AgingItem { balance: number; daysAgo: number }
    const agingItems: AgingItem[] = []

    for (const sp of stockPurchases) {
      const bal = sp.itemsBalance + sp.shippingCostBalance
      if (bal > 0) {
        const daysAgo = Math.floor((now.getTime() - sp.purchaseDate.getTime()) / (1000 * 60 * 60 * 24))
        agingItems.push({ balance: bal, daysAgo })
      }
    }

    const aging = {
      current: { count: 0, amount: 0 },     // 0-30 days
      aging: { count: 0, amount: 0 },       // 31-60 days
      old: { count: 0, amount: 0 },         // 61-90 days
      critical: { count: 0, amount: 0 },    // 90+ days
    }

    for (const item of agingItems) {
      if (item.daysAgo <= 30) {
        aging.current.count++
        aging.current.amount += item.balance
      } else if (item.daysAgo <= 60) {
        aging.aging.count++
        aging.aging.amount += item.balance
      } else if (item.daysAgo <= 90) {
        aging.old.count++
        aging.old.amount += item.balance
      } else {
        aging.critical.count++
        aging.critical.amount += item.balance
      }
    }

    // ══════════════════════════════════════════════
    // GROUP ITEMS SUPPLIERS (by supplierName — items only)
    // ══════════════════════════════════════════════
    interface SupplierGroup { name: string; totalPurchased: number; totalPaid: number; balance: number; recordCount: number }
    const itemsSupplierMap: Record<string, SupplierGroup> = {}

    for (const sp of stockPurchases) {
      if (sp.itemsTotalAmount <= 0) continue // skip purchases with no items
      const name = sp.supplierName.trim() || 'Unknown Supplier'
      if (!itemsSupplierMap[name]) {
        itemsSupplierMap[name] = { name, totalPurchased: 0, totalPaid: 0, balance: 0, recordCount: 0 }
      }
      itemsSupplierMap[name].totalPurchased += sp.itemsTotalAmount
      itemsSupplierMap[name].totalPaid += sp.itemsAmountPaid
      itemsSupplierMap[name].balance += sp.itemsBalance
      itemsSupplierMap[name].recordCount++
    }

    const itemsSuppliers = Object.values(itemsSupplierMap)
      .sort((a, b) => b.balance - a.balance)

    // ══════════════════════════════════════════════
    // GROUP SHIPPING SUPPLIERS (by shippingCostName — shipping only)
    // ══════════════════════════════════════════════
    const shippingSupplierMap: Record<string, SupplierGroup> = {}

    for (const sp of stockPurchases) {
      if (sp.shippingCostAmount <= 0) continue // skip purchases with no shipping
      const name = sp.shippingCostName.trim() || 'Unknown Shipping Supplier'
      if (!shippingSupplierMap[name]) {
        shippingSupplierMap[name] = { name, totalPurchased: 0, totalPaid: 0, balance: 0, recordCount: 0 }
      }
      shippingSupplierMap[name].totalPurchased += sp.shippingCostAmount
      shippingSupplierMap[name].totalPaid += sp.shippingCostAmountPaid
      shippingSupplierMap[name].balance += sp.shippingCostBalance
      shippingSupplierMap[name].recordCount++
    }

    const shippingSuppliers = Object.values(shippingSupplierMap)
      .sort((a, b) => b.balance - a.balance)

    const data = {
      stockPurchases: stockPurchases.map(sp => ({
        id: sp.id,
        supplierName: sp.supplierName,
        purchaseDate: sp.purchaseDate.toISOString(),
        deadline: sp.deadline?.toISOString() || null,
        items: sp.items,
        itemsTotalAmount: sp.itemsTotalAmount,
        itemsPaid: sp.itemsAmountPaid,
        itemsBalance: sp.itemsBalance,
        itemsPaymentStatus: sp.itemsPaymentStatus,
        shippingCostName: sp.shippingCostName,
        shippingCostAmount: sp.shippingCostAmount,
        shippingPaid: sp.shippingCostAmountPaid,
        shippingBalance: sp.shippingCostBalance,
        shippingPaymentStatus: sp.shippingPaymentStatus,
        grandTotal: sp.itemsTotalAmount + sp.shippingCostAmount,
        grandPaid: sp.itemsAmountPaid + sp.shippingCostAmountPaid,
        grandBalance: sp.itemsBalance + sp.shippingCostBalance,
        status: (sp.itemsBalance + sp.shippingCostBalance) <= 0 ? 'paid' :
          (sp.itemsAmountPaid + sp.shippingCostAmountPaid) > 0 ? 'partial' : 'unpaid',
        payments: sp.payments.map(p => ({
          id: p.id,
          paymentType: p.paymentType,
          amount: p.amount,
          paymentMode: p.paymentMode,
          date: p.date.toISOString(),
        })),
      })),
      itemsSuppliers,
      shippingSuppliers,
      aging,
      itemsTotals: {
        totalPurchased: itemsTotalPurchased,
        totalPaid: itemsTotalPaid,
        totalBalance: itemsTotalBalance,
        recordCount: itemsRecords,
        supplierCount: Object.keys(itemsSupplierMap).length,
      },
      shippingTotals: {
        totalPurchased: shippingTotalPurchased,
        totalPaid: shippingTotalPaid,
        totalBalance: shippingTotalBalance,
        recordCount: shippingRecords,
        supplierCount: Object.keys(shippingSupplierMap).length,
      },
    }

    setCache(ck, data, 60_000)

    return NextResponse.json({ success: true, data })
  } catch (error) {
    console.error('Supplier report error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
