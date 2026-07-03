import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate } from '@/lib/api-auth'

export async function GET(request: Request) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    let shops

    // Full owners and superadmins get ALL shops in the system
    if (user.role === 'owner' && user.ownerType === 'full') {
      shops = await db.shop.findMany({
        include: { shopModules: true, plan: true },
        orderBy: { createdAt: 'asc' },
      })
    } else if (user.role === 'owner' && user.ownerType === 'sub') {
      // Sub owner — only shops linked via ShopUser
      const shopUsers = await db.shopUser.findMany({
        where: { userId: user.id },
        include: {
          shop: { include: { shopModules: true, plan: true } },
        },
        orderBy: { createdAt: 'asc' },
      })
      shops = shopUsers.map((su) => su.shop)
    } else {
      // Non-owner (admin, superadmin, subadmin, staff):
      // Get shops linked via ShopUser, BUT ALWAYS include user.shopId
      const shopUsers = await db.shopUser.findMany({
        where: { userId: user.id },
        include: {
          shop: { include: { shopModules: true, plan: true } },
        },
        orderBy: { createdAt: 'asc' },
      })
      shops = shopUsers.map((su) => su.shop)

      // Include the user's default shopId if not already in the list
      if (user.shopId && !shops.some((s) => s.id === user.shopId)) {
        const defaultShop = await db.shop.findUnique({
          where: { id: user.shopId },
          include: { shopModules: true, plan: true },
        })
        if (defaultShop) {
          shops.unshift(defaultShop) // Put default shop first
        }
      }
    }

    const mappedShops = shops.map((shop) => ({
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
      status: shop.status,
      subscriptionEnd: shop.subscriptionEnd?.toISOString() || null,
      shopModules: shop.shopModules.map((m) => ({
        id: m.moduleName,
        moduleName: m.moduleName,
        enabled: m.enabled,
      })),
      plan: shop.plan ? { name: shop.plan.name, durationDays: shop.plan.durationDays } : null,
    }))

    return NextResponse.json({
      success: true,
      data: mappedShops,
    })
  } catch (err) {
    console.error('Fetch my shops error:', err)
    return NextResponse.json({ success: false, error: 'Failed to fetch shops' }, { status: 500 })
  }
}
