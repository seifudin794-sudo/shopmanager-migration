import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner, getOwnerShopIds } from '@/lib/api-auth'

export async function GET(request: Request) {
  const { error, user } = await requireOwner(request)
  if (error || !user) return error

  try {
    // Get the shop IDs this owner can see
    const allowedShopIds = await getOwnerShopIds(user.id, user.ownerType || 'full')
    const isSubOwner = user.ownerType === 'sub'

    const now = new Date()
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)

    // Build shop filter for sub-owners
    const shopFilter = isSubOwner
      ? { id: { in: allowedShopIds } }
      : {}

    const [
      totalShops,
      activeShops,
      suspendedShops,
      expiringSoon,
      inGracePeriod,
      addedThisMonth,
      totalUsers,
      suspendedUsers,
      shops,
      allShops,
    ] = await Promise.all([
      db.shop.count({ where: shopFilter }),
      db.shop.count({ where: { ...shopFilter, status: 'active' } }),
      db.shop.count({ where: { ...shopFilter, status: 'suspended' } }),
      db.shop.count({ where: { ...shopFilter, status: 'expiring' } }),
      db.shop.count({ where: { ...shopFilter, status: 'grace' } }),
      db.shop.count({ where: { ...shopFilter, createdAt: { gte: startOfMonth } } }),
      // Users: for sub-owners, count only users in their shops
      isSubOwner
        ? db.user.count({
            where: {
              role: { not: 'owner' },
              shopId: { in: allowedShopIds },
            },
          })
        : db.user.count({ where: { role: { not: 'owner' } } }),
      isSubOwner
        ? db.user.count({
            where: {
              role: { not: 'owner' },
              suspended: true,
              shopId: { in: allowedShopIds },
            },
          })
        : db.user.count({ where: { role: { not: 'owner' }, suspended: true } }),
      db.shop.findMany({
        where: shopFilter,
        select: { customPrice: true },
      }),
      db.shop.findMany({
        where: shopFilter,
        select: { category: true, status: true },
      }),
    ])

    const totalRevenue = shops.reduce((sum, shop) => sum + (shop.customPrice || 0), 0)

    // Category breakdown
    const categoryBreakdown: Record<string, { total: number; active: number; suspended: number; expiring: number }> = {}
    for (const shop of allShops) {
      const cat = shop.category || 'general'
      if (!categoryBreakdown[cat]) {
        categoryBreakdown[cat] = { total: 0, active: 0, suspended: 0, expiring: 0 }
      }
      categoryBreakdown[cat].total++
      if (shop.status === 'active') categoryBreakdown[cat].active++
      if (shop.status === 'suspended') categoryBreakdown[cat].suspended++
      if (shop.status === 'expiring' || shop.status === 'grace') categoryBreakdown[cat].expiring++
    }

    // Role breakdown for users
    const usersByRole = isSubOwner
      ? await db.user.groupBy({
          by: ['role'],
          where: { role: { not: 'owner' }, shopId: { in: allowedShopIds } },
          _count: { role: true },
        })
      : await db.user.groupBy({
          by: ['role'],
          where: { role: { not: 'owner' } },
          _count: { role: true },
        })

    return NextResponse.json({
      success: true,
      data: {
        totalShops,
        activeShops,
        suspendedShops,
        expiringSoon,
        inGracePeriod,
        addedThisMonth,
        totalUsers,
        suspendedUsers,
        totalRevenue,
        categoryBreakdown,
        usersByRole: usersByRole.map((r) => ({ role: r.role, count: r._count.role })),
      },
    })
  } catch (err) {
    console.error('Dashboard error:', err)
    return NextResponse.json({ success: false, error: 'Failed to fetch dashboard data' }, { status: 500 })
  }
}
