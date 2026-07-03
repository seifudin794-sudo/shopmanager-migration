import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner, getOwnerShopIds } from '@/lib/api-auth'

export async function GET(request: Request) {
  const { error, user } = await requireOwner(request)
  if (error || !user) return error

  try {
    const { searchParams } = new URL(request.url)
    const shopId = searchParams.get('shopId')
    const userId = searchParams.get('userId')
    const actionType = searchParams.get('actionType')
    const dateFrom = searchParams.get('dateFrom')
    const dateTo = searchParams.get('dateTo')

    const isSubOwner = user.ownerType === 'sub'
    const allowedShopIds = isSubOwner
      ? await getOwnerShopIds(user.id, 'sub')
      : []

    const where: Record<string, unknown> = {}

    // Sub-owners can only see activity for their shops
    if (isSubOwner && allowedShopIds.length > 0) {
      where.shopId = { in: allowedShopIds }
    }

    if (shopId && shopId !== 'all') {
      if (isSubOwner && !allowedShopIds.includes(shopId)) {
        // Sub-owner trying to access shop they don't own — ignore
      } else {
        where.shopId = shopId
      }
    }
    if (userId && userId !== 'all') where.userId = userId
    if (actionType && actionType !== 'all') where.action = { contains: actionType }

    if (dateFrom || dateTo) {
      const dateFilter: Record<string, Date> = {}
      if (dateFrom) dateFilter.gte = new Date(dateFrom)
      if (dateTo) {
        const d = new Date(dateTo)
        dateFilter.lte = isNaN(d.getTime()) ? new Date() : d
      }
      where.date = dateFilter
    }

    const entries = await db.activityLog.findMany({
      where,
      include: {
        user: { select: { username: true, fullName: true } },
        shop: { select: { name: true } },
      },
      orderBy: { date: 'desc' },
      take: 200,
    })

    // Get filter options — sub-owners see only their shops
    const shops = isSubOwner
      ? await db.shop.findMany({
          where: { id: { in: allowedShopIds } },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        })
      : await db.shop.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } })

    const users = isSubOwner
      ? await db.user.findMany({
          where: { role: { not: 'owner' }, shopId: { in: allowedShopIds } },
          select: { id: true, username: true, fullName: true },
          orderBy: { username: 'asc' },
        })
      : await db.user.findMany({
          where: { role: { not: 'owner' } },
          select: { id: true, username: true, fullName: true },
          orderBy: { username: 'asc' },
        })

    const actionTypes = [...new Set(entries.map((e) => e.action))].sort()

    return NextResponse.json({
      success: true,
      data: {
        entries: entries.map((e) => ({
          id: e.id,
          date: e.date.toISOString(),
          userName: e.user?.fullName || e.user?.username || 'System',
          shopName: e.shop?.name || '-',
          action: e.action,
          details: e.details,
        })),
        filters: { shops, users, actionTypes },
      },
    })
  } catch (err) {
    console.error('Activity log error:', err)
    return NextResponse.json({ success: false, error: 'Failed to fetch activity log' }, { status: 500 })
  }
}
