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
    const type = searchParams.get('type') // credit | cash | supplier

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    // Pagination
    const page = parseInt(searchParams.get('page') || '1')
    const limit = Math.min(parseInt(searchParams.get('limit') || '500'), 1000)
    const skip = (page - 1) * limit

    const result: Record<string, unknown[]> = {}

    if (!type || type === 'credit') {
      const creditPayments = await db.creditPayment.findMany({
        where: { shopId },
        orderBy: { date: 'desc' },
        take: limit,
        skip,
        include: { creditSale: { select: { creditorName: true, itemName: true } } },
      })
      result.credit = creditPayments.map((p) => ({
        id: p.id,
        creditSaleId: p.creditSaleId,
        creditorName: p.creditSale.creditorName,
        itemName: p.creditSale.itemName,
        amount: p.amount,
        date: p.date.toISOString(),
      }))
    }

    if (!type || type === 'cash') {
      const cashPayments = await db.cashPayment.findMany({
        where: { shopId },
        orderBy: { date: 'desc' },
        take: limit,
        skip,
        include: { cashCredit: { select: { creditorName: true } } },
      })
      result.cash = cashPayments.map((p) => ({
        id: p.id,
        cashCreditId: p.cashCreditId,
        creditorName: p.cashCredit.creditorName,
        amount: p.amount,
        date: p.date.toISOString(),
      }))
    }

    if (!type || type === 'supplier') {
      const supplierPayments = await db.supplierPayment.findMany({
        where: { shopId },
        orderBy: { date: 'desc' },
        take: limit,
        skip,
        include: { supplier: { select: { supplierName: true, itemName: true } } },
      })
      result.supplier = supplierPayments.map((p) => ({
        id: p.id,
        supplierId: p.supplierId,
        supplierName: p.supplier.supplierName,
        itemName: p.supplier.itemName,
        amount: p.amount,
        deductFromSales: p.deductFromSales,
        date: p.date.toISOString(),
      }))
    }

    return NextResponse.json({ success: true, data: result })
  } catch (error) {
    console.error('Get payments error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
