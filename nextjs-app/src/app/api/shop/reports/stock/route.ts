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
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    // Check cache first
    const ck = cacheKey(shopId, 'reports-stock')
    const cached = getCached<unknown>(ck)
    if (cached) {
      return NextResponse.json({ success: true, data: cached })
    }

    // ─── Fetch stock items and sales (independent queries) ───
    const [stockItems, salesByStock] = await Promise.all([
      db.stock.findMany({
        where: { shopId },
        orderBy: { dateAdded: 'desc' },
        take: 50000,
      }),
      db.sale.groupBy({
        by: ['stockId'],
        where: { shopId },
        _sum: { quantity: true },
      }),
    ])
    const salesMap: Record<string, number> = {}
    for (const s of salesByStock) {
      if (s.stockId) salesMap[s.stockId] = s._sum.quantity || 0
    }

    // ─── Summary ───
    const totalItems = stockItems.length
    const totalQuantity = stockItems.reduce((sum, s) => sum + s.quantity, 0)
    const totalStockValue = stockItems.reduce((sum, s) => sum + s.quantity * s.buyingPrice, 0)
    const totalSaleValue = stockItems.reduce((sum, s) => sum + s.quantity * s.sellingPrice, 0)
    const profitEstimate = totalSaleValue - totalStockValue
    const lowStockCount = stockItems.filter((s) => s.quantity > 0 && s.quantity <= s.threshold).length

    // ─── Old Stock (dead slow) calculation ───
    const now = new Date()
    const oldStockItems = stockItems
      .map((item) => {
        const totalSold = salesMap[item.id] || 0
        const totalOriginally = item.quantity + totalSold
        const sellRate = totalOriginally > 0 ? totalSold / totalOriginally : 0
        const daysSinceAdded = Math.floor(
          (now.getTime() - item.dateAdded.getTime()) / (1000 * 60 * 60 * 24)
        )

        let category: 'critical' | 'slow' | null = null
        if (daysSinceAdded > 180 && sellRate <= 0.8) {
          category = 'critical' // 6+ months and sold less than 80%
        } else if (daysSinceAdded > 90 && sellRate <= 0.4) {
          category = 'slow' // 3+ months and sold less than 33-40%
        }

        return {
          id: item.id,
          name: item.name,
          buyingPrice: item.buyingPrice,
          sellingPrice: item.sellingPrice,
          quantity: item.quantity,
          threshold: item.threshold,
          dateAdded: item.dateAdded.toISOString(),
          totalSold,
          totalOriginally,
          sellRate: Math.round(sellRate * 100),
          daysSinceAdded,
          category,
        }
      })
      .filter((item) => item.category !== null)

    const data = {
      stockDistribution: stockItems.map((s) => ({
        id: s.id,
        name: s.name,
        quantity: s.quantity,
        buyingPrice: s.buyingPrice,
        sellingPrice: s.sellingPrice,
        threshold: s.threshold,
        dateAdded: s.dateAdded.toISOString(),
        expiryDate: s.expiryDate?.toISOString() || null,
        stockValue: s.quantity * s.buyingPrice,
        retailValue: s.quantity * s.sellingPrice,
        totalSold: salesMap[s.id] || 0,
      })),
      summary: {
        totalItems,
        totalQuantity,
        totalStockValue,
        totalSaleValue,
        profitEstimate,
        lowStockCount,
      },
      oldStockItems,
    }
    setCache(ck, data, 60_000)
    return NextResponse.json({ success: true, data })
  } catch (error) {
    console.error('Stock report error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
