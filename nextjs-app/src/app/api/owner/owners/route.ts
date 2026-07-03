import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireOwner, getOwnerShopIds } from '@/lib/api-auth'
import { hashPassword, DEFAULT_PERMISSIONS } from '@/lib/auth'

const createOwnerSchema = z.object({
  username: z.string().min(1).max(50),
  password: z.string().min(6, 'Password must be at least 6 characters').max(200),
  fullName: z.string().min(1).max(100),
  email: z.string().max(100).optional(),
  phone: z.string().max(20).optional(),
  ownerType: z.enum(['full', 'sub']),
  shopIds: z.array(z.string()).optional(),
})

/**
 * GET /api/owner/owners — List all owners (full & sub).
 * Only full owners can access this endpoint.
 */
export async function GET(request: Request) {
  const { error, user } = await requireOwner(request)
  if (error || !user) return error

  // Only full owners can list/manage other owners
  if (user.ownerType !== 'full') {
    return Response.json({ success: false, error: 'Forbidden: Only full owners can manage owners' }, { status: 403 })
  }

  try {
    const owners = await db.user.findMany({
      where: { role: 'owner' },
      include: {
        shopUsers: {
          include: {
            shop: { select: { id: true, name: true, status: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json({
      success: true,
      data: owners.map((o) => ({
        id: o.id,
        username: o.username,
        fullName: o.fullName,
        email: o.email,
        phone: o.phone,
        ownerType: o.ownerType || 'full',
        suspended: o.suspended,
        shopId: o.shopId,
        shopCount: o.shopUsers.length,
        shops: o.shopUsers.map((su) => ({ id: su.shop.id, name: su.shop.name, status: su.shop.status })),
        createdAt: o.createdAt.toISOString(),
      })),
    })
  } catch (err) {
    console.error('Fetch owners error:', err)
    return NextResponse.json({ success: false, error: 'Failed to fetch owners' }, { status: 500 })
  }
}

/**
 * POST /api/owner/owners — Create a new owner (full or sub).
 * Only full owners can create other owners.
 */
export async function POST(request: Request) {
  const { error, user: actingUser } = await requireOwner(request)
  if (error || !actingUser) return error

  // Only full owners can create other owners
  if (actingUser.ownerType !== 'full') {
    return Response.json({ success: false, error: 'Forbidden: Only full owners can create owners' }, { status: 403 })
  }

  try {
    const body = await request.json()
    const parsed = createOwnerSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.issues[0].message }, { status: 400 })
    }
    const { username: rawUsername, password, fullName, email, phone, ownerType, shopIds } = parsed.data
    const username = rawUsername.toLowerCase().trim()

    // Check if username already exists
    const existingUser = await db.user.findUnique({ where: { username } })
    if (existingUser) {
      return NextResponse.json({ success: false, error: 'Username already exists' }, { status: 409 })
    }

    // Validate shopIds if provided (for assigning shops to sub-owner)
    let validatedShopIds: string[] = []
    if (shopIds && Array.isArray(shopIds) && shopIds.length > 0) {
      if (ownerType !== 'sub') {
        return NextResponse.json({ success: false, error: 'Shop assignment is only available for sub owners' }, { status: 400 })
      }
      const shops = await db.shop.findMany({
        where: { id: { in: shopIds } },
        select: { id: true },
      })
      validatedShopIds = shops.map((s) => s.id)
    }

    const hashedPassword = await hashPassword(password)
    const newUser = await db.user.create({
      data: {
        username,
        passwordHash: hashedPassword,
        fullName,
        email: email || '',
        phone: phone || '',
        role: 'owner',
        ownerType,
        permissions: JSON.stringify(DEFAULT_PERMISSIONS.owner),
      },
    })

    // Assign shops to sub owner via ShopUser links
    if (validatedShopIds.length > 0) {
      await db.shopUser.createMany({
        data: validatedShopIds.map((shopId) => ({ userId: newUser.id, shopId })),
      })

      // Set primary shop to first assigned
      await db.user.update({
        where: { id: newUser.id },
        data: { shopId: validatedShopIds[0] },
      })
    }

    // Log activity
    await db.activityLog.create({
      data: {
        userId: actingUser.id,
        action: 'create_owner',
        details: `Created ${ownerType} owner "${username}" (${fullName}) with ${validatedShopIds.length} shop(s) assigned`,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        id: newUser.id,
        username: newUser.username,
        fullName: newUser.fullName,
        email: newUser.email,
        phone: newUser.phone,
        ownerType: newUser.ownerType,
        shopCount: validatedShopIds.length,
      },
    }, { status: 201 })
  } catch (err) {
    console.error('Create owner error:', err)
    return NextResponse.json({ success: false, error: 'Failed to create owner' }, { status: 500 })
  }
}
