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
    const dateFrom = searchParams.get('dateFrom') || ''
    const dateTo = searchParams.get('dateTo') || ''
    const paymentTab = searchParams.get('tab') || 'supplier' // supplier, credit, cash_credit

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'Missing shopId' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // ─── Cache check (per tab) ───
    const ck = cacheKey(shopId, 'reports-payments', dateFrom || 'all', dateTo || 'all', paymentTab)
    const cached = getCached(ck)
    if (cached) {
      return NextResponse.json({ success: true, data: cached })
    }

    // ─── Timezone-aware date filter ───
    const utcOffsetMinutes = parseInt(searchParams.get('utcOffset') || '0')
    const offsetMs = utcOffsetMinutes * 60 * 1000

    const dateFilter: Record<string, Date> = {}
    if (dateFrom) {
      dateFilter.gte = new Date(new Date(dateFrom + 'T00:00:00.000Z').getTime() - offsetMs)
    }
    if (dateTo) {
      dateFilter.lte = new Date(new Date(dateTo + 'T23:59:59.999Z').getTime() - offsetMs)
    }

    const whereDate = Object.keys(dateFilter).length > 0 ? { date: dateFilter } : {}

    // ─── SUPPLIER PAYMENTS ───
    if (paymentTab === 'supplier') {
      // Get StockPurchasePayment records within date range
      const stockPurchasePayments = await db.stockPurchasePayment.findMany({
        where: { shopId, ...whereDate },
        include: { stockPurchase: true },
        orderBy: { date: 'desc' },
        take: 50000,
      })

      // Build payment rows from StockPurchasePayment records only
      const rows: {
        id: string
        type: 'stock_purchase'
        date: string
        entityName: string
        description: string
        amount: number
        paymentMode: string
        paymentType: string
        recordedByName: string
      }[] = []

      for (const p of stockPurchasePayments) {
        const sp = p.stockPurchase
        rows.push({
          id: p.id,
          type: 'stock_purchase',
          date: p.date.toISOString(),
          entityName: p.paymentType === 'shipping'
            ? (sp?.shippingCostName || 'Unknown Shipping')
            : (sp?.supplierName || 'Unknown'),
          description: p.paymentType === 'shipping'
            ? `Shipping cost payment`
            : `Items payment`,
          amount: p.amount,
          paymentMode: p.paymentMode,
          paymentType: p.paymentType,
          recordedByName: p.recordedByName,
        })
      }

      const itemsRows = rows.filter(r => r.paymentType === 'items')
      const shippingRows = rows.filter(r => r.paymentType === 'shipping')

      const summary = {
        totalPaid: rows.reduce((s, r) => s + r.amount, 0),
        totalPayments: rows.length,
        itemsTotalPaid: itemsRows.reduce((s, r) => s + r.amount, 0),
        itemsPaymentCount: itemsRows.length,
        itemsCashTotal: itemsRows.filter(r => r.paymentMode === 'cash').reduce((s, r) => s + r.amount, 0),
        itemsMpesaTotal: itemsRows.filter(r => r.paymentMode === 'mpesa').reduce((s, r) => s + r.amount, 0),
        itemsBankTotal: itemsRows.filter(r => r.paymentMode === 'bank').reduce((s, r) => s + r.amount, 0),
        shippingTotalPaid: shippingRows.reduce((s, r) => s + r.amount, 0),
        shippingPaymentCount: shippingRows.length,
        shippingCashTotal: shippingRows.filter(r => r.paymentMode === 'cash').reduce((s, r) => s + r.amount, 0),
        shippingMpesaTotal: shippingRows.filter(r => r.paymentMode === 'mpesa').reduce((s, r) => s + r.amount, 0),
        shippingBankTotal: shippingRows.filter(r => r.paymentMode === 'bank').reduce((s, r) => s + r.amount, 0),
      }

      const data = { payments: rows, summary }
      setCache(ck, data, 60_000)
      return NextResponse.json({ success: true, data })
    }

    // ─── CREDIT PAYMENTS (CreditPayment) ───
    if (paymentTab === 'credit') {
      const creditPayments = await db.creditPayment.findMany({
        where: { shopId, ...whereDate },
        include: { creditSale: true },
        orderBy: { date: 'desc' },
        take: 50000,
      })

      const rows = creditPayments.map((p) => {
        // Parse extra charges from the linked credit sale
        let extraChargesList: Array<{ description?: string; amount?: number; chargeType?: string }> = []
        let extraChargesServiceTotal = 0
        let extraChargesCashTotal = 0
        try {
          const charges = JSON.parse(p.creditSale?.extraCharges || '[]') as Array<{ description?: string; amount?: number; chargeType?: string }>
          extraChargesList = charges
          extraChargesServiceTotal = charges.filter(c => c.chargeType === 'service').reduce((sum, c) => sum + (c.amount || 0), 0)
          extraChargesCashTotal = charges.filter(c => c.chargeType === 'cash').reduce((sum, c) => sum + (c.amount || 0), 0)
        } catch { /* ignore */ }

        return {
          id: p.id,
          date: p.date.toISOString(),
          creditorName: p.creditSale?.creditorName || 'Unknown',
          itemName: p.creditSale?.itemName || '-',
          amount: p.amount,
          paymentMode: p.paymentMode,
          recordedByName: p.recordedByName,
          extraCharges: extraChargesList,
          extraChargesServiceTotal,
          extraChargesCashTotal,
        }
      })

      const summary = {
        totalCollected: rows.reduce((s, r) => s + r.amount, 0),
        totalPayments: rows.length,
        cashTotal: rows.filter(r => r.paymentMode === 'cash').reduce((s, r) => s + r.amount, 0),
        mpesaTotal: rows.filter(r => r.paymentMode === 'mpesa').reduce((s, r) => s + r.amount, 0),
        bankTotal: rows.filter(r => r.paymentMode === 'bank').reduce((s, r) => s + r.amount, 0),
      }

      const data = { payments: rows, summary }
      setCache(ck, data, 60_000)
      return NextResponse.json({ success: true, data })
    }

    // ─── CASH CREDIT PAYMENTS (CashPayment) ───
    if (paymentTab === 'cash_credit') {
      const cashPayments = await db.cashPayment.findMany({
        where: { shopId, ...whereDate },
        include: { cashCredit: true },
        orderBy: { date: 'desc' },
        take: 50000,
      })

      const rows = cashPayments.map((p) => ({
        id: p.id,
        date: p.date.toISOString(),
        creditorName: p.cashCredit?.creditorName || 'Unknown',
        reason: p.cashCredit?.reason || '-',
        amount: p.amount,
        paymentMode: p.paymentMode,
        recordedByName: p.recordedByName,
      }))

      const summary = {
        totalCollected: rows.reduce((s, r) => s + r.amount, 0),
        totalPayments: rows.length,
        cashTotal: rows.filter(r => r.paymentMode === 'cash').reduce((s, r) => s + r.amount, 0),
        mpesaTotal: rows.filter(r => r.paymentMode === 'mpesa').reduce((s, r) => s + r.amount, 0),
        bankTotal: rows.filter(r => r.paymentMode === 'bank').reduce((s, r) => s + r.amount, 0),
      }

      const data = { payments: rows, summary }
      setCache(ck, data, 60_000)
      return NextResponse.json({ success: true, data })
    }

    return NextResponse.json({ success: false, error: 'Invalid tab' }, { status: 400 })
  } catch (error) {
    console.error('Payment history report error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
