import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner, getOwnerShopIds } from '@/lib/api-auth'

export async function GET(request: Request) {
  const { error, user } = await requireOwner(request)
  if (error || !user) return error

  try {
    const { searchParams } = new URL(request.url)
    const startDateParam = searchParams.get('startDate')
    const endDateParam = searchParams.get('endDate')

    const isSubOwner = user.ownerType === 'sub'
    const allowedShopIds = await getOwnerShopIds(user.id, user.ownerType || 'full')

    const shopFilter = isSubOwner ? { id: { in: allowedShopIds } } : {}

    // Date handling for sales: default to last 30 days if no dates provided
    const now = new Date()
    const defaultStart = new Date()
    defaultStart.setDate(now.getDate() - 30)
    defaultStart.setHours(0, 0, 0, 0)

    const salesStartDate = startDateParam
      ? new Date(startDateParam)
      : defaultStart
    const salesEndDate = endDateParam
      ? new Date(endDateParam)
      : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)

    const salesDateFilter = {
      date: {
        gte: salesStartDate,
        lte: salesEndDate,
      },
    }

    // Fetch all shops visible to this owner
    const shops = await db.shop.findMany({
      where: shopFilter,
      select: {
        id: true,
        name: true,
        currency: true,
      },
    })

    const totalShops = shops.length

    // Fetch per-shop data in parallel
    const shopBreakdown = await Promise.all(
      shops.map(async (shop) => {
        const stockItems = await db.stock.findMany({
          where: { shopId: shop.id },
          select: { name: true, quantity: true },
        })

        const uniqueItemNames = new Set(stockItems.map((s) => s.name))
        const itemCount = uniqueItemNames.size
        const totalQuantity = stockItems.reduce((sum, s) => sum + s.quantity, 0)

        const cashSales = await db.sale.findMany({
          where: {
            shopId: shop.id,
            paymentMode: 'cash',
            ...salesDateFilter,
          },
          select: { totalPrice: true },
        })

        const cashSalesTotal = cashSales.reduce((sum, s) => sum + s.totalPrice, 0)
        const cashSalesCount = cashSales.length

        return {
          shopId: shop.id,
          shopName: shop.name,
          itemCount,
          totalQuantity,
          cashSalesTotal,
          cashSalesCount,
        }
      })
    )

    // Aggregate totals
    const totalUniqueItems = shopBreakdown.reduce((sum, s) => sum + s.itemCount, 0)
    const totalStockQuantity = shopBreakdown.reduce((sum, s) => sum + s.totalQuantity, 0)
    const totalCashSales = shopBreakdown.reduce((sum, s) => sum + s.cashSalesTotal, 0)
    const totalSalesCount = shopBreakdown.reduce((sum, s) => sum + s.cashSalesCount, 0)

    return NextResponse.json({
      success: true,
      data: {
        totalShops,
        totalUniqueItems,
        totalStockQuantity,
        totalCashSales,
        totalSalesCount,
        shopBreakdown,
      },
    })
  } catch (err) {
    console.error('Shops Info error:', err)
    return NextResponse.json({ success: false, error: 'Failed to fetch shops info' }, { status: 500 })
  }
}
