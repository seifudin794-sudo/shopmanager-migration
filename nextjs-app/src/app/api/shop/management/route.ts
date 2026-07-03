import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'
import { getCached, setCache, cacheKey, invalidateCache } from '@/lib/response-cache'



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

    // Check shop access via ShopUser links + user.shopId
    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    // ── Cache check (shop settings change rarely — 5 min TTL) ──
    const ck = cacheKey(shopId, 'management')
    const cached = getCached<unknown>(ck)
    if (cached) return NextResponse.json({ success: true, data: cached })

    const shop = await db.shop.findUnique({
      where: { id: shopId },
      include: { plan: true, shopModules: true },
    })

    if (!shop) {
      return NextResponse.json({ success: false, error: 'Shop not found' }, { status: 404 })
    }

    // Fetch receipt counter separately — table may not exist yet on fresh deploys
    let receiptCounter: { prefix: string; counter: number } | null = null
    try {
      const rc = await db.receiptCounter.findUnique({ where: { shopId } })
      if (rc) receiptCounter = { prefix: rc.prefix, counter: rc.counter }
    } catch { /* ReceiptCounter table may not exist yet */ }

    const data = {
      id: shop.id,
      name: shop.name,
      country: shop.country,
      city: shop.city,
      location: shop.location,
      subLocation: shop.subLocation,
      category: shop.category,
      phone: shop.phone,
      email: shop.email,
      currency: shop.currency,
      receiptFooter: shop.receiptFooter,
      receiptFormat: shop.receiptFormat,
      receiptHeader: shop.receiptHeader,
      receiptMessage: shop.receiptMessage,
      showPhoneOnReceipt: shop.showPhoneOnReceipt,
      showEmailOnReceipt: shop.showEmailOnReceipt,
      logoUrl: shop.logoUrl,
      lowStockThreshold: shop.lowStockThreshold,
      status: shop.status,
      subscriptionPlanId: shop.subscriptionPlanId,
      subscriptionStart: shop.subscriptionStart?.toISOString() || null,
      subscriptionEnd: shop.subscriptionEnd?.toISOString() || null,
      subscriptionGraceEnd: shop.subscriptionGraceEnd?.toISOString() || null,
      plan: shop.plan ? { name: shop.plan.name, durationDays: shop.plan.durationDays } : null,
      modules: shop.shopModules.map((m) => ({ id: m.id, moduleName: m.moduleName, enabled: m.enabled })),
      createdAt: shop.createdAt.toISOString(),
      updatedAt: shop.updatedAt.toISOString(),
      receiptPrefix: receiptCounter?.prefix || '',
      receiptCounter: receiptCounter?.counter || 0,
    }

    setCache(ck, data, 300_000) // 5 minute TTL
    return NextResponse.json({ success: true, data })
  } catch (error) {
    console.error('Get shop error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // Check permission: change_shop_details
    if (!hasPermission(user, 'change_shop_details') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to change shop details' }, { status: 403 })
    }

    const body = await request.json()
    const { shopId, name, country, city, location, subLocation, category, phone, email, currency, receiptFooter, receiptFormat, receiptHeader, receiptMessage, showPhoneOnReceipt, showEmailOnReceipt, logoUrl, lowStockThreshold, receiptPrefix } = body

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }

    // Check shop access via ShopUser links + user.shopId
    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    const existingShop = await db.shop.findUnique({ where: { id: shopId } })
    if (!existingShop) {
      return NextResponse.json({ success: false, error: 'Shop not found' }, { status: 404 })
    }

    const updateData: Record<string, unknown> = {}
    if (name !== undefined) updateData.name = name
    if (country !== undefined) updateData.country = country
    if (city !== undefined) updateData.city = city
    if (location !== undefined) updateData.location = location
    if (subLocation !== undefined) updateData.subLocation = subLocation
    if (category !== undefined) updateData.category = category
    if (phone !== undefined) updateData.phone = phone
    if (email !== undefined) updateData.email = email
    if (currency !== undefined) {
      // Check permission: change_currency
      if (!hasPermission(user, 'change_currency') && user.role !== 'owner') {
        return NextResponse.json({ success: false, error: 'No permission to change currency' }, { status: 403 })
      }
      updateData.currency = currency
    }
    if (receiptFooter !== undefined) {
      // Check permission: customize_receipt
      if (!hasPermission(user, 'customize_receipt') && user.role !== 'owner') {
        return NextResponse.json({ success: false, error: 'No permission to customize receipt' }, { status: 403 })
      }
      updateData.receiptFooter = receiptFooter
    }
    if (receiptFormat !== undefined) {
      if (!hasPermission(user, 'customize_receipt') && user.role !== 'owner') {
        return NextResponse.json({ success: false, error: 'No permission to customize receipt' }, { status: 403 })
      }
      updateData.receiptFormat = receiptFormat
    }
    if (lowStockThreshold !== undefined) {
      // Check permission: set_low_stock_threshold
      if (!hasPermission(user, 'set_low_stock_threshold') && user.role !== 'owner') {
        return NextResponse.json({ success: false, error: 'No permission to set low stock threshold' }, { status: 403 })
      }
      updateData.lowStockThreshold = Number(lowStockThreshold)
    }
    if (logoUrl !== undefined) {
      updateData.logoUrl = logoUrl
    }
    if (receiptHeader !== undefined) {
      if (!hasPermission(user, 'customize_receipt') && user.role !== 'owner') {
        return NextResponse.json({ success: false, error: 'No permission to customize receipt' }, { status: 403 })
      }
      updateData.receiptHeader = receiptHeader
    }
    if (receiptMessage !== undefined) {
      if (!hasPermission(user, 'customize_receipt') && user.role !== 'owner') {
        return NextResponse.json({ success: false, error: 'No permission to customize receipt' }, { status: 403 })
      }
      updateData.receiptMessage = receiptMessage
    }
    if (showPhoneOnReceipt !== undefined) {
      updateData.showPhoneOnReceipt = Boolean(showPhoneOnReceipt)
    }
    if (showEmailOnReceipt !== undefined) {
      updateData.showEmailOnReceipt = Boolean(showEmailOnReceipt)
    }

    // Save receipt prefix to ReceiptCounter
    if (receiptPrefix !== undefined) {
      try {
        await db.receiptCounter.upsert({
          where: { shopId },
          create: { shopId, prefix: String(receiptPrefix) },
          update: { prefix: String(receiptPrefix) },
        })
      } catch { /* ReceiptCounter table may not exist yet */ }
    }

    // Invalidate management cache on settings update
    invalidateCache(shopId + ':management')

    const shop = await db.shop.update({
      where: { id: shopId },
      data: updateData,
    })

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'change_shop_details',
        details: `Updated shop details: ${Object.keys(updateData).join(', ')}`,
      },
    })

    invalidateCache(shopId + ':management')

    return NextResponse.json({
      success: true,
      data: {
        id: shop.id,
        name: shop.name,
        country: shop.country,
        city: shop.city,
        location: shop.location,
        subLocation: shop.subLocation,
        category: shop.category,
        phone: shop.phone,
        email: shop.email,
        currency: shop.currency,
        receiptFooter: shop.receiptFooter,
        receiptFormat: shop.receiptFormat,
        receiptHeader: shop.receiptHeader,
        receiptMessage: shop.receiptMessage,
        showPhoneOnReceipt: shop.showPhoneOnReceipt,
        showEmailOnReceipt: shop.showEmailOnReceipt,
        logoUrl: shop.logoUrl,
        lowStockThreshold: shop.lowStockThreshold,
        status: shop.status,
        updatedAt: shop.updatedAt.toISOString(),
      },
    })
  } catch (error) {
    console.error('Update shop error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

// PATCH — Reset receipt counter to 0
export async function PATCH(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await request.json()
    const { shopId } = body

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }

    if (!hasPermission(user, 'change_shop_details') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission' }, { status: 403 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    let counter: { prefix: string; counter: number } = { prefix: '', counter: 0 }
    try {
      const rc = await db.receiptCounter.upsert({
        where: { shopId },
        create: { shopId, counter: 0, lastReset: new Date() },
        update: { counter: 0, lastReset: new Date() },
      })
      counter = { prefix: rc.prefix, counter: rc.counter }
    } catch { /* ReceiptCounter table may not exist yet */ }

    return NextResponse.json({
      success: true,
      data: counter,
    })
  } catch (error) {
    console.error('Reset counter error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
