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
    const stockId = searchParams.get('stockId')
    const shopId = searchParams.get('shopId')
    const dateFrom = searchParams.get('dateFrom')
    const dateTo = searchParams.get('dateTo')

    if (!shopId && !stockId) {
      return NextResponse.json({ success: false, error: 'shopId or stockId is required' }, { status: 400 })
    }

    // Verify access
    if (shopId) {
      const hasAccess = await userHasShopAccess(user, shopId)
      if (!hasAccess) {
        return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
      }
    }

    const where: Record<string, unknown> = {}

    if (stockId) {
      // Verify stock belongs to user's shop
      const stockItem = await db.stock.findUnique({ where: { id: stockId } })
      if (!stockItem) {
        return NextResponse.json({ success: false, error: 'Stock item not found' }, { status: 404 })
      }
      if (!(await userHasShopAccess(user, stockItem.shopId))) {
        return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
      }
      where.stockId = stockId
    }

    if (shopId) where.shopId = shopId

    // Pagination
    const page = parseInt(searchParams.get('page') || '1')
    const limit = Math.min(parseInt(searchParams.get('limit') || '500'), 1000)
    const skip = (page - 1) * limit

    if (dateFrom || dateTo) {
      const dateFilter: Record<string, Date> = {}
      if (dateFrom) dateFilter.gte = new Date(dateFrom)
      if (dateTo) dateFilter.lte = new Date(dateTo)
      where.date = dateFilter
    }

    const history = await db.stockHistory.findMany({
      where,
      orderBy: { date: 'desc' },
      take: limit,
      skip,
    })

    return NextResponse.json({
      success: true,
      data: history.map((h) => ({
        id: h.id,
        shopId: h.shopId,
        stockId: h.stockId,
        action: h.action,
        quantity: h.quantity,
        previousValues: h.previousValues || '',
        details: h.details,
        editedBy: h.editedBy || '',
        editedByName: h.editedByName || '',
        date: h.date.toISOString(),
      })),
    })
  } catch (error) {
    console.error('Get stock history error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
