import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hashPassword, DEFAULT_PERMISSIONS, getPermissionsForModules } from '@/lib/auth'
import { invalidateShopData } from '@/lib/response-cache'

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

    const users = await db.user.findMany({
      where: { shopId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        username: true,
        fullName: true,
        email: true,
        phone: true,
        role: true,
        permissions: true,
        suspended: true,
        profilePhoto: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
      },
    })

    return NextResponse.json({
      success: true,
      data: users.map((u) => ({
        ...u,
        permissions: typeof u.permissions === 'string' ? JSON.parse(u.permissions) : u.permissions,
        lastLoginAt: u.lastLoginAt?.toISOString() || null,
        createdAt: u.createdAt.toISOString(),
        updatedAt: u.updatedAt.toISOString(),
      })),
    })
  } catch (error) {
    console.error('Get accounts error:', error)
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
    const { shopId, shopIds, password, fullName, role, permissions } = body
    const username = (body.username || '').toLowerCase().trim()

    if (!shopId || !username || !password || !fullName || !role) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
    }

    if (password.length < 6) {
      return NextResponse.json({ success: false, error: 'Password must be at least 6 characters' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    // Only admins/superadmins can create accounts
    if (user.role !== 'admin' && user.role !== 'superadmin' && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'Insufficient permissions to create accounts' }, { status: 403 })
    }

    // Admin cannot create admin — only superadmin (or owner) can create admin
    if (role === 'admin' && user.role === 'admin') {
      return NextResponse.json({ success: false, error: 'Admin cannot create Admin accounts. Only SuperAdmin can.' }, { status: 403 })
    }

    // Check if username already exists
    const existingUser = await db.user.findUnique({ where: { username } })
    if (existingUser) {
      return NextResponse.json({ success: false, error: 'Username already exists' }, { status: 409 })
    }

    // Validate shopIds if provided (multi-shop assignment)
    const additionalShopIds = Array.isArray(shopIds)
      ? shopIds.filter((id: string) => id !== shopId)
      : []

    // Verify access to all additional shops
    for (const additionalId of additionalShopIds) {
      const access = await userHasShopAccess(user, additionalId)
      if (!access) {
        return NextResponse.json({ success: false, error: `Access denied to shop ${additionalId}` }, { status: 403 })
      }
    }

    // Hash password
    const passwordHash = await hashPassword(password)

    // Set default permissions based on role (module-aware)
    let defaultPerms: Record<string, number>
    const shopModules = await db.shopModule.findMany({ where: { shopId, enabled: true } })
    const enabledModuleNames = shopModules.map(m => m.moduleName)
    defaultPerms = getPermissionsForModules(enabledModuleNames, role as 'superadmin' | 'admin' | 'subadmin')
    const userPermissions = permissions || defaultPerms

    const newUser = await db.user.create({
      data: {
        username,
        passwordHash,
        fullName,
        role,
        permissions: JSON.stringify(userPermissions),
        shopId,
      },
    })

    // Create ShopUser links for primary shop + additional shops
    const allShopIds = [shopId, ...additionalShopIds]
    for (const sid of allShopIds) {
      await db.shopUser.create({
        data: { userId: newUser.id, shopId: sid },
      }).catch(() => {
        // Ignore duplicate links
      })
    }

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: role === 'admin' ? 'create_admin' : 'create_sub_admin',
        details: `Created ${role} account: ${username}${allShopIds.length > 1 ? ` (assigned to ${allShopIds.length} shops)` : ''}`,
      },
    })

    invalidateShopData(shopId)

    return NextResponse.json({
      success: true,
      data: {
        id: newUser.id,
        username: newUser.username,
        fullName: newUser.fullName,
        role: newUser.role,
        permissions: JSON.parse(newUser.permissions),
        shopId: newUser.shopId,
        shopIds: allShopIds,
        suspended: newUser.suspended,
        createdAt: newUser.createdAt.toISOString(),
      },
    }, { status: 201 })
  } catch (error) {
    console.error('Create account error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
