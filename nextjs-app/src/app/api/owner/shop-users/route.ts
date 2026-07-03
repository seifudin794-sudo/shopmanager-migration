import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner, getOwnerShopIds, invalidateShopAccessCache } from '@/lib/api-auth'

/**
 * GET /api/owner/shop-users?shopId=xxx — Get all users assigned to a specific shop
 * GET /api/owner/shop-users?userId=xxx — Get all shops assigned to a specific user
 */
export async function GET(request: Request) {
  const { error, user } = await requireOwner(request)
  if (error || !user) return error

  try {
    const url = new URL(request.url)
    const shopId = url.searchParams.get('shopId')
    const userId = url.searchParams.get('userId')

    if (shopId) {
      // Verify shop access for sub-owners
      const isSubOwner = user.ownerType === 'sub'
      if (isSubOwner) {
        const allowedShopIds = await getOwnerShopIds(user.id, 'sub')
        if (!allowedShopIds.includes(shopId)) {
          return NextResponse.json({ success: false, error: 'Forbidden: You do not manage this shop' }, { status: 403 })
        }
      }

      const links = await db.shopUser.findMany({
        where: { shopId },
        include: {
          user: {
            select: { id: true, username: true, fullName: true, role: true, suspended: true, email: true, phone: true },
          },
        },
        orderBy: { createdAt: 'asc' },
      })

      return NextResponse.json({
        success: true,
        data: links
          .filter((l) => l.user)
          .map((l) => ({
            id: l.id,
            userId: l.user.id,
            username: l.user.username,
            fullName: l.user.fullName,
            role: l.user.role,
            suspended: l.user.suspended,
            email: l.user.email,
            phone: l.user.phone,
          })),
      })
    }

    if (userId) {
      const links = await db.shopUser.findMany({
        where: { userId },
        include: {
          shop: {
            select: { id: true, name: true, category: true, status: true, city: true },
          },
        },
        orderBy: { createdAt: 'asc' },
      })

      return NextResponse.json({
        success: true,
        data: links
          .filter((l) => l.shop)
          .map((l) => ({
            id: l.id,
            shopId: l.shop.id,
            shopName: l.shop.name,
            category: l.shop.category,
            status: l.shop.status,
            city: l.shop.city,
          })),
      })
    }

    return NextResponse.json({ success: false, error: 'Missing query parameter: shopId or userId is required' }, { status: 400 })
  } catch (err) {
    console.error('Fetch shop-users error:', err)
    return NextResponse.json({ success: false, error: 'Failed to fetch shop user assignments' }, { status: 500 })
  }
}

/**
 * POST /api/owner/shop-users — Assign a user to a shop
 * Body: { userId, shopId }
 */
export async function POST(request: Request) {
  const { error, user: ownerUser } = await requireOwner(request)
  if (error || !ownerUser) return error

  try {
    const body = await request.json()
    const { userId, shopId } = body

    if (!userId || !shopId) {
      return NextResponse.json({ success: false, error: 'Missing required fields: userId, shopId' }, { status: 400 })
    }

    // Verify shop access for sub-owners
    const isSubOwner = ownerUser.ownerType === 'sub'
    if (isSubOwner) {
      const allowedShopIds = await getOwnerShopIds(ownerUser.id, 'sub')
      if (!allowedShopIds.includes(shopId)) {
        return NextResponse.json({ success: false, error: 'Cannot assign user to a shop you do not manage' }, { status: 403 })
      }
    }

    // Verify user exists
    const targetUser = await db.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, role: true, shopId: true, fullName: true, suspended: true, permissions: true, email: true, phone: true, ownerType: true, profilePhoto: true },
    })
    if (!targetUser) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    }

    // Verify shop exists
    const targetShop = await db.shop.findUnique({ where: { id: shopId } })
    if (!targetShop) {
      return NextResponse.json({ success: false, error: 'Shop not found' }, { status: 404 })
    }

    // Check if already assigned
    const existing = await db.shopUser.findUnique({
      where: { userId_shopId: { userId, shopId } },
    })
    if (existing) {
      return NextResponse.json({ success: false, error: 'User is already assigned to this shop' }, { status: 409 })
    }

    // Create the link
    const link = await db.shopUser.create({
      data: { userId, shopId },
      include: {
        user: { select: { username: true, fullName: true, role: true } },
        shop: { select: { name: true } },
      },
    })

    // Update user's primary shop if they don't have one
    if (!targetUser.shopId) {
      await db.user.update({
        where: { id: userId },
        data: { shopId },
      })
    }

    // Invalidate cache for the assigned user
    invalidateShopAccessCache(userId)

    // Log activity
    await db.activityLog.create({
      data: {
        shopId,
        userId: ownerUser.id,
        action: 'assign_user',
        details: `Assigned ${link.user.fullName} (${link.user.role}) to shop "${link.shop.name}"`,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        id: link.id,
        userId: link.user.username,
        fullName: link.user.fullName,
        role: link.user.role,
        shopName: link.shop.name,
      },
      message: `${link.user.fullName} assigned to ${link.shop.name}`,
    }, { status: 201 })
  } catch (err) {
    console.error('Assign user to shop error:', err)
    return NextResponse.json({ success: false, error: 'Failed to assign user to shop' }, { status: 500 })
  }
}

/**
 * DELETE /api/owner/shop-users — Remove a user from a shop
 * Body: { userId, shopId } or query params
 */
export async function DELETE(request: Request) {
  const { error, user: ownerUser } = await requireOwner(request)
  if (error || !ownerUser) return error

  try {
    const url = new URL(request.url)
    let userId = url.searchParams.get('userId')
    let shopId = url.searchParams.get('shopId')

    // Also accept JSON body for DELETE
    if (!userId || !shopId) {
      try {
        const body = await request.json()
        userId = userId || body.userId
        shopId = shopId || body.shopId
      } catch {
        // no body
      }
    }

    if (!userId || !shopId) {
      return NextResponse.json({ success: false, error: 'Missing required fields: userId, shopId' }, { status: 400 })
    }

    // Verify shop access for sub-owners
    const isSubOwner = ownerUser.ownerType === 'sub'
    if (isSubOwner) {
      const allowedShopIds = await getOwnerShopIds(ownerUser.id, 'sub')
      if (!allowedShopIds.includes(shopId)) {
        return NextResponse.json({ success: false, error: 'Cannot remove user from a shop you do not manage' }, { status: 403 })
      }
    }

    // Check if link exists
    const existing = await db.shopUser.findUnique({
      where: { userId_shopId: { userId, shopId } },
      include: {
        user: { select: { username: true, fullName: true } },
        shop: { select: { name: true } },
      },
    })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'User is not assigned to this shop' }, { status: 404 })
    }

    // Delete the link
    await db.shopUser.delete({
      where: { userId_shopId: { userId, shopId } },
    })

    // Update user's primary shop if it matches the removed shop
    const targetUser = await db.user.findUnique({ where: { id: userId }, select: { shopId: true } })
    if (targetUser?.shopId === shopId) {
      // Find next available shop for the user
      const remainingLinks = await db.shopUser.findMany({
        where: { userId },
        select: { shopId: true },
        orderBy: { createdAt: 'asc' },
      })
      await db.user.update({
        where: { id: userId },
        data: { shopId: remainingLinks.length > 0 ? remainingLinks[0].shopId : null },
      })
    }

    // Invalidate cache
    invalidateShopAccessCache(userId)

    // Log activity
    await db.activityLog.create({
      data: {
        shopId,
        userId: ownerUser.id,
        action: 'unassign_user',
        details: `Removed ${existing.user.fullName} from shop "${existing.shop.name}"`,
      },
    })

    return NextResponse.json({
      success: true,
      message: `${existing.user.fullName} removed from ${existing.shop.name}`,
    })
  } catch (err) {
    console.error('Remove user from shop error:', err)
    return NextResponse.json({ success: false, error: 'Failed to remove user from shop' }, { status: 500 })
  }
}
