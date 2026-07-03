import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'
import { invalidateShopData } from '@/lib/response-cache'

export async function GET(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { searchParams } = new URL(request.url)
    const shopId = searchParams.get('shopId')
    const search = searchParams.get('search')

    // Pagination
    const page = parseInt(searchParams.get('page') || '1')
    const limit = Math.min(parseInt(searchParams.get('limit') || '500'), 1000)
    const skip = (page - 1) * limit

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    const where: Record<string, unknown> = { shopId }

    if (search) {
      where.name = { contains: search }
    }

    const stock = await db.stock.findMany({
      where,
      orderBy: { dateAdded: 'desc' },
      take: limit,
      skip,
    })

    return NextResponse.json({
      success: true,
      data: stock.map((s) => ({
        id: s.id,
        shopId: s.shopId,
        name: s.name,
        buyingPrice: s.buyingPrice,
        sellingPrice: s.sellingPrice,
        quantity: s.quantity,
        threshold: s.threshold,
        expiryDate: s.expiryDate ? s.expiryDate.toISOString() : null,
        expiryReminder: s.expiryReminder || '',
        expiryReminderDate: s.expiryReminderDate ? s.expiryReminderDate.toISOString() : null,
        dateAdded: s.dateAdded.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
      })),
    })
  } catch (error) {
    console.error('Get stock error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await request.json()
    const { shopId, name, buyingPrice, sellingPrice, quantity, threshold, expiryDate, expiryReminder, expiryReminderDate } = body

    if (!shopId || !name || buyingPrice === undefined || sellingPrice === undefined || quantity === undefined) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    if (!hasPermission(user, 'add_product') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'Permission denied' }, { status: 403 })
    }

    // Calculate expiry reminder date from expiry date and reminder setting
    let computedReminderDate: Date | null = null
    if (expiryDate && expiryReminder) {
      const expDate = new Date(expiryDate)
      const reminderMs: Record<string, number> = {
        '1_week': 7 * 24 * 60 * 60 * 1000,
        '2_weeks': 14 * 24 * 60 * 60 * 1000,
        '3_weeks': 21 * 24 * 60 * 60 * 1000,
        '1_month': 30 * 24 * 60 * 60 * 1000,
        '3_months': 90 * 24 * 60 * 60 * 1000,
      }
      if (expiryReminder === 'custom' && expiryReminderDate) {
        computedReminderDate = new Date(expiryReminderDate)
      } else if (reminderMs[expiryReminder]) {
        computedReminderDate = new Date(expDate.getTime() - reminderMs[expiryReminder])
      }
    }

    const stockItem = await db.stock.create({
      data: {
        shopId,
        name,
        buyingPrice: Number(buyingPrice),
        sellingPrice: Number(sellingPrice),
        quantity: Number(quantity),
        threshold: threshold ?? 5,
        expiryDate: expiryDate ? new Date(expiryDate) : null,
        expiryReminder: expiryReminder || '',
        expiryReminderDate: computedReminderDate,
      },
    })

    // Create stock history "addition" entry
    await db.stockHistory.create({
      data: {
        shopId,
        stockId: stockItem.id,
        action: 'addition',
        quantity: Number(quantity),
        previousValues: '',
        details: `Added ${quantity} units of ${name} at buying price ${buyingPrice}${expiryDate ? `, expires: ${new Date(expiryDate).toLocaleDateString()}` : ''}`,
      },
    })

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'add_product',
        details: `Added stock item: ${name} (qty: ${quantity})`,
      },
    })

    invalidateShopData(shopId)

    return NextResponse.json({
      success: true,
      data: {
        id: stockItem.id,
        shopId: stockItem.shopId,
        name: stockItem.name,
        buyingPrice: stockItem.buyingPrice,
        sellingPrice: stockItem.sellingPrice,
        quantity: stockItem.quantity,
        threshold: stockItem.threshold,
        expiryDate: stockItem.expiryDate ? stockItem.expiryDate.toISOString() : null,
        expiryReminder: stockItem.expiryReminder,
        expiryReminderDate: stockItem.expiryReminderDate ? stockItem.expiryReminderDate.toISOString() : null,
        dateAdded: stockItem.dateAdded.toISOString(),
      },
    }, { status: 201 })
  } catch (error) {
    console.error('Create stock error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
