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
    const ck = cacheKey(shopId, 'reports-credit', dateFrom || 'all', dateTo || 'all')
    const cached = getCached(ck)
    if (cached) {
      return NextResponse.json({ success: true, data: cached })
    }

    // ─── Timezone-aware date filter ───
    const utcOffsetMinutes = parseInt(searchParams.get('utcOffset') || '0')
    const offsetMs = utcOffsetMinutes * 60 * 1000

    const dateFilter: Record<string, Date> = {}
    if (dateFrom) dateFilter.gte = new Date(new Date(dateFrom + 'T00:00:00.000Z').getTime() - offsetMs)
    if (dateTo) dateFilter.lte = new Date(new Date(dateTo + 'T23:59:59.999Z').getTime() - offsetMs)

    const where = Object.keys(dateFilter).length > 0 ? { shopId, date: dateFilter } : { shopId }

    // ─── Parallel fetch: creditSale + cashCredit ───
    const [creditSales, cashCredits] = await Promise.all([
      db.creditSale.findMany({
        where,
        orderBy: { date: 'desc' },
        take: 50000,
        include: { payments: { orderBy: { date: 'desc' } } },
      }),
      db.cashCredit.findMany({
        where,
        orderBy: { date: 'desc' },
        take: 50000,
        include: { payments: { orderBy: { date: 'desc' } } },
      }),
    ])

    const now = new Date()

    // ─── Parse extra charges helper ───
    const parseExtraCharges = (extraChargesJson: string | null) => {
      try {
        const charges = JSON.parse(extraChargesJson || '[]') as Array<{ description?: string; amount?: number; chargeType?: string; deductFrom?: string }>
        return {
          list: charges,
          total: charges.reduce((sum, c) => sum + (c.amount || 0), 0),
          serviceTotal: charges.filter(c => c.chargeType === 'service').reduce((sum, c) => sum + (c.amount || 0), 0),
          cashTotal: charges.filter(c => c.chargeType === 'cash').reduce((sum, c) => sum + (c.amount || 0), 0),
          deductedTotal: charges.filter(c => c.deductFrom && c.deductFrom !== '').reduce((sum, c) => sum + (c.amount || 0), 0),
        }
      } catch {
        return { list: [], total: 0, serviceTotal: 0, cashTotal: 0, deductedTotal: 0 }
      }
    }

    // ─── Item Credit Stats (include extra charges in totals) ───
    let itemCreditGrandTotal = 0
    let itemCreditGrandBalance = 0
    let itemCreditTotal = 0
    let itemCreditPaid = 0
    let itemCreditBalance = 0
    let itemCreditExtraChargesTotal = 0
    let itemCreditDeductedChargesTotal = 0

    for (const c of creditSales) {
      const ec = parseExtraCharges(c.extraCharges)
      const paid = c.total - c.balance
      const grandTotal = c.total + ec.total
      const grandBalance = ec.total + c.balance // Extra charges are fully outstanding until paid

      itemCreditTotal += c.total
      itemCreditPaid += paid
      itemCreditBalance += c.balance
      itemCreditGrandTotal += grandTotal
      itemCreditGrandBalance += grandBalance
      itemCreditExtraChargesTotal += ec.total
      itemCreditDeductedChargesTotal += (c.status !== 'paid' ? ec.deductedTotal : 0)
    }
    const itemUnpaid = creditSales.filter(c => c.status === 'unpaid').length
    const itemPartial = creditSales.filter(c => c.status === 'partial').length
    const itemPaid = creditSales.filter(c => c.status === 'paid').length

    // Overdue item credits (past deadline and still unpaid/partial)
    const itemOverdue = creditSales.filter(c => {
      if (c.status === 'paid') return false
      if (!c.deadline) return false
      return new Date(c.deadline) < now
    }).length

    // ─── Cash Credit Stats ───
    const cashCreditTotal = cashCredits.reduce((sum, c) => sum + c.amount, 0)
    const cashCreditPaid = cashCredits.reduce((sum, c) => sum + c.amount - c.balance, 0)
    const cashCreditBalance = cashCredits.reduce((sum, c) => sum + c.balance, 0)
    const cashUnpaid = cashCredits.filter(c => c.status === 'unpaid').length
    const cashPartial = cashCredits.filter(c => c.status === 'partial').length
    const cashPaid = cashCredits.filter(c => c.status === 'paid').length

    const cashOverdue = cashCredits.filter(c => {
      if (c.status === 'paid') return false
      if (!c.deadline) return false
      return new Date(c.deadline) < now
    }).length

    const data = {
      creditSales: creditSales.map(c => {
        const isOverdue = c.status !== 'paid' && c.deadline && new Date(c.deadline) < now
        const ec = parseExtraCharges(c.extraCharges)
        const paid = c.total - c.balance
        const grandTotal = c.total + ec.total
        const grandBalance = ec.total + c.balance // Extra charges fully outstanding until status=paid
        return {
          id: c.id,
          creditorName: c.creditorName,
          itemSource: c.itemSource,
          itemName: c.itemName,
          quantity: c.quantity,
          total: c.total,
          eachUnit: c.eachUnit,
          grandTotal,
          grandBalance,
          paid,
          balance: c.balance,
          status: c.status,
          deadline: c.deadline?.toISOString() || null,
          date: c.date.toISOString(),
          isOverdue,
          extraCharges: ec.list,
          extraChargesTotal: ec.total,
          extraChargesServiceTotal: ec.serviceTotal,
          extraChargesCashTotal: ec.cashTotal,
          extraChargesDeductedTotal: ec.deductedTotal,
          payments: c.payments.map(p => ({
            id: p.id,
            amount: p.amount,
            date: p.date.toISOString(),
          })),
        }
      }),
      cashCredits: cashCredits.map(c => {
        const isOverdue = c.status !== 'paid' && c.deadline && new Date(c.deadline) < now
        return {
          id: c.id,
          creditorName: c.creditorName,
          amount: c.amount,
          balance: c.balance,
          status: c.status,
          deadline: c.deadline?.toISOString() || null,
          date: c.date.toISOString(),
          deductFromSales: c.deductFromSales,
          reason: c.reason,
          isOverdue,
          payments: c.payments.map(p => ({
            id: p.id,
            amount: p.amount,
            date: p.date.toISOString(),
          })),
        }
      }),
      totals: {
        totalOutstanding: itemCreditGrandBalance + cashCreditBalance,
        totalPaid: itemCreditPaid + cashCreditPaid,
        totalRecords: creditSales.length + cashCredits.length,
        // Item Credit breakdown
        itemCreditTotal,
        itemCreditGrandTotal,
        itemCreditPaid,
        itemCreditBalance,
        itemCreditGrandBalance,
        itemCreditExtraChargesTotal,
        itemCreditDeductedChargesTotal,
        itemUnpaid,
        itemPartial,
        itemPaid,
        itemOverdue,
        // Cash Credit breakdown
        cashCreditTotal,
        cashCreditPaid,
        cashCreditBalance,
        cashUnpaid,
        cashPartial,
        cashPaid,
        cashOverdue,
      },
    }

    setCache(ck, data, 60_000)

    return NextResponse.json({ success: true, data })
  } catch (error) {
    console.error('Credit report error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
