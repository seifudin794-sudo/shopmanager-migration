import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner, getOwnerShopIds } from '@/lib/api-auth'
import { hashPassword, DEFAULT_PERMISSIONS, getPermissionsForModules } from '@/lib/auth'

export async function GET(request: Request) {
  const { error, user } = await requireOwner(request)
  if (error || !user) return error

  try {
    const isSubOwner = user.ownerType === 'sub'
    const allowedShopIds = isSubOwner
      ? await getOwnerShopIds(user.id, user.ownerType || 'full')
      : []

    // Include only NON-OWNER users (SuperAdmin, Admin, SubAdmin) — owners are managed separately via "Add Owner"
    const users = isSubOwner
      ? await db.user.findMany({
          where: {
            role: { not: 'owner' },
            OR: [
              { shopId: { in: allowedShopIds } },
              // Also include users linked via ShopUser to sub-owner's shops
              { shopUsers: { some: { shopId: { in: allowedShopIds } } } },
            ],
          },
          include: {
            shop: { select: { id: true, name: true, category: true, status: true } },
            shopUsers: {
              include: { shop: { select: { id: true, name: true } } },
            },
          },
          orderBy: { createdAt: 'desc' },
        })
      : await db.user.findMany({
          where: {
            role: { not: 'owner' },
          },
          include: {
            shop: { select: { id: true, name: true, category: true, status: true } },
            shopUsers: {
              include: { shop: { select: { id: true, name: true } } },
            },
          },
          orderBy: { createdAt: 'desc' },
        })

    // Shops list: sub-owners see only their shops
    const shops = isSubOwner
      ? await db.shop.findMany({
          where: { id: { in: allowedShopIds } },
          select: { id: true, name: true, category: true },
          orderBy: { name: 'asc' },
        })
      : await db.shop.findMany({
          select: { id: true, name: true, category: true },
          orderBy: { name: 'asc' },
        })

    return NextResponse.json({
      success: true,
      data: {
        users: users.map((u) => ({
          id: u.id,
          username: u.username,
          fullName: u.fullName,
          email: u.email,
          phone: u.phone,
          role: u.role,
          ownerType: u.role === 'owner' ? (u.ownerType || 'full') : undefined,
          shopId: u.shopId,
          suspended: u.suspended,
          permissions: typeof u.permissions === 'string' ? JSON.parse(u.permissions) : u.permissions,
          shop: u.shop ? { id: u.shop.id, name: u.shop.name, category: u.shop.category, status: u.shop.status } : null,
          // All shops linked via ShopUser (multi-shop support)
          assignedShops: u.shopUsers.map((su) => ({ id: su.shop.id, name: su.shop.name })),
          createdAt: u.createdAt.toISOString(),
        })),
        shops,
        isSubOwner,
      },
    })
  } catch (err) {
    console.error('Fetch users error:', err)
    return NextResponse.json({ success: false, error: 'Failed to fetch users' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { error, user: ownerUser } = await requireOwner(request)
  if (error || !ownerUser) return error

  // Sub owners CANNOT create other owners
  const body = await request.json()
  const { role } = body
  if (ownerUser.ownerType === 'sub' && role === 'owner') {
    return NextResponse.json({ success: false, error: 'Sub owners cannot create other owners' }, { status: 403 })
  }

  try {
    const { password, fullName, email, phone, role, shopId, permissions } = body
    const username = (body.username || '').toLowerCase().trim()

    if (!username || !password || !fullName || !role) {
      return NextResponse.json({ success: false, error: 'Missing required fields: username, password, fullName, role' }, { status: 400 })
    }

    // Sub owners can only create superadmin, admin, subadmin (not owner)
    const validRoles = ownerUser.ownerType === 'sub'
      ? ['superadmin', 'admin', 'subadmin']
      : ['owner', 'superadmin', 'admin', 'subadmin']

    if (!validRoles.includes(role)) {
      return NextResponse.json({ success: false, error: `Invalid role. Must be: ${validRoles.join(', ')}` }, { status: 400 })
    }

    // For non-owner roles, shopId is required
    if (role !== 'owner' && !shopId) {
      return NextResponse.json({ success: false, error: 'Missing required field: shopId (required for non-owner roles)' }, { status: 400 })
    }

    // Sub owners: verify the shop belongs to them
    if (ownerUser.ownerType === 'sub' && shopId) {
      const allowedShopIds = await getOwnerShopIds(ownerUser.id, 'sub')
      if (!allowedShopIds.includes(shopId)) {
        return NextResponse.json({ success: false, error: 'Cannot assign user to a shop you do not manage' }, { status: 403 })
      }
    }

    // Check if username already exists
    const existingUser = await db.user.findUnique({ where: { username } })
    if (existingUser) {
      return NextResponse.json({ success: false, error: 'Username already exists' }, { status: 409 })
    }

    // Verify shop exists (for non-owner roles)
    if (role !== 'owner' && shopId) {
      const shop = await db.shop.findUnique({ where: { id: shopId } })
      if (!shop) {
        return NextResponse.json({ success: false, error: 'Shop not found' }, { status: 404 })
      }
    }

    // Use provided permissions or default for the role (module-aware)
    let userPermissions: string
    if (permissions) {
      userPermissions = typeof permissions === 'string' ? permissions : JSON.stringify(permissions)
    } else if (shopId) {
      // Fetch shop's enabled modules for module-aware default permissions
      const shopModules = await db.shopModule.findMany({ where: { shopId, enabled: true } })
      const enabledModuleNames = shopModules.map(m => m.moduleName)
      userPermissions = JSON.stringify(getPermissionsForModules(enabledModuleNames, role as 'superadmin' | 'admin' | 'subadmin'))
    } else {
      userPermissions = JSON.stringify(DEFAULT_PERMISSIONS[role] || DEFAULT_PERMISSIONS.subadmin)
    }

    const hashedPassword = await hashPassword(password)
    const newUser = await db.user.create({
      data: {
        username,
        passwordHash: hashedPassword,
        fullName,
        email: email || '',
        phone: phone || '',
        role,
        permissions: userPermissions,
        shopId: role === 'owner' ? null : shopId,
      },
    })

    // Link the user to the shop via ShopUser
    if (role !== 'owner' && shopId) {
      await db.shopUser.create({
        data: { userId: newUser.id, shopId },
      })
    }

    // Log activity
    await db.activityLog.create({
      data: {
        userId: ownerUser.id,
        action: 'create_user',
        details: `Owner user "${username}" created with role ${role}`,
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
        role: newUser.role,
        shopId: newUser.shopId,
        suspended: newUser.suspended,
        permissions: typeof newUser.permissions === 'string' ? JSON.parse(newUser.permissions) : newUser.permissions,
      },
    }, { status: 201 })
  } catch (err) {
    console.error('Create user error:', err)
    return NextResponse.json({ success: false, error: 'Failed to create user' }, { status: 500 })
  }
}
