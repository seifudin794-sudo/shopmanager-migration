import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner, getOwnerShopIds } from '@/lib/api-auth'
import { hashPassword, SUBSCRIPTION_PLANS, SHOP_MODULES, getPermissionsForModules } from '@/lib/auth'

export async function GET(request: Request) {
  const { error, user } = await requireOwner(request)
  if (error || !user) return error

  try {
    const url = new URL(request.url)
    const includeSuperadmins = url.searchParams.get('includeSuperadmins') === 'true'
    const isSubOwner = user.ownerType === 'sub'

    // Sub-owner: only their shops
    const allowedShopIds = isSubOwner
      ? await getOwnerShopIds(user.id, user.ownerType || 'full')
      : []

    const shopFilter = isSubOwner
      ? { id: { in: allowedShopIds } }
      : {}

    const shops = await db.shop.findMany({
      where: shopFilter,
      include: {
        plan: true,
        shopModules: true,
        shopUsers: {
          include: {
            user: {
              select: { id: true, username: true, fullName: true, email: true, phone: true, role: true, suspended: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    // Helper: map shop with ALL assigned users (with role info)
    const mapShopWithUsers = (shop: typeof shops[0]) => ({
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
      status: shop.status,
      customPrice: shop.customPrice || 0,
      subscriptionEnd: shop.subscriptionEnd?.toISOString() || null,
      subscriptionStart: shop.subscriptionStart?.toISOString() || null,
      subscriptionGraceEnd: shop.subscriptionGraceEnd?.toISOString() || null,
      plan: shop.plan ? { name: shop.plan.name, durationDays: shop.plan.durationDays } : null,
      modules: shop.shopModules.map((m) => ({ moduleName: m.moduleName, enabled: m.enabled })),
      assignedUsers: shop.shopUsers
        .filter((su) => su.user && su.user.id)
        .map((su) => ({
          id: su.user.id,
          username: su.user.username,
          fullName: su.user.fullName,
          email: su.user.email,
          phone: su.user.phone,
          role: su.user.role,
          suspended: su.user.suspended,
        })),
      createdAt: shop.createdAt.toISOString(),
    })

    if (includeSuperadmins && !isSubOwner) {
      const superadmins = await db.user.findMany({
        where: { role: 'superadmin' },
        include: {
          _count: { select: { shopUsers: true } },
          shopUsers: {
            include: { shop: { select: { id: true, name: true } } },
          },
        },
        orderBy: { createdAt: 'desc' },
      })

      return NextResponse.json({
        success: true,
        data: shops.map(mapShopWithUsers),
        superadmins: superadmins.map((sa) => ({
          id: sa.id,
          username: sa.username,
          fullName: sa.fullName,
          email: sa.email,
          phone: sa.phone,
          suspended: sa.suspended,
          shopCount: sa._count.shopUsers,
          shops: sa.shopUsers.map((su) => ({ id: su.shop.id, name: su.shop.name })),
        })),
      })
    }

    return NextResponse.json({
      success: true,
      data: shops.map(mapShopWithUsers),
    })
  } catch (err) {
    console.error('Fetch shops error:', err)
    return NextResponse.json({ success: false, error: 'Failed to fetch shops' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { error, user: ownerUser } = await requireOwner(request)
  if (error || !ownerUser) return error

  const isSubOwner = ownerUser.ownerType === 'sub'

  try {
    const body = await request.json()
    const {
      name,
      country,
      city,
      location,
      subLocation,
      category,
      phone,
      email,
      currency,
      planName,
      customPrice,
      modules,
      superAdminUsername: rawSaUsername,
      superAdminPassword,
      superAdminFullName,
      adminUsername: rawAdminUsername,
      adminPassword,
      adminFullName,
      subAdminUsername: rawSubAdminUsername,
      subAdminPassword,
      subAdminFullName,
      assignToUserId,
    } = body

    // Normalize usernames to lowercase for consistent login
    const superAdminUsername = rawSaUsername?.toLowerCase().trim()
    const adminUsername = rawAdminUsername?.toLowerCase().trim()
    const subAdminUsername = rawSubAdminUsername?.toLowerCase().trim()

    // ─── SUB-OWNER: Auto-assign shop to themselves, can also create superadmin for their shop ───
    if (isSubOwner) {
      if (!name || !planName) {
        return NextResponse.json({ success: false, error: 'Missing required fields: name, planName' }, { status: 400 })
      }

      // Find or create the subscription plan
      let plan = await db.subscriptionPlan.findFirst({ where: { name: planName } })
      if (!plan) {
        const planData = SUBSCRIPTION_PLANS.find((p) => p.name === planName)
        if (!planData) {
          return NextResponse.json({ success: false, error: 'Invalid subscription plan' }, { status: 400 })
        }
        plan = await db.subscriptionPlan.create({
          data: { name: planData.name, durationDays: planData.durationDays, price: 0 },
        })
      }

      // Create shop
      const now = new Date()
      const subscriptionEnd = new Date(now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000)

      const shop = await db.shop.create({
        data: {
          name,
          country: country || 'Kenya',
          city: city || '',
          location: location || '',
          subLocation: subLocation || '',
          category: category || 'general',
          phone: phone || '',
          email: email || '',
          currency: currency || 'KSh',
          subscriptionPlanId: plan.id,
          customPrice: customPrice || 0,
          subscriptionStart: now,
          subscriptionEnd,
          status: 'active',
        },
      })

      // Create shop modules
      const selectedModules = modules && Array.isArray(modules) && modules.length > 0
        ? modules
        : SHOP_MODULES.filter((m) => m.defaultEnabled).map((m) => m.id)

      const validModuleNames = SHOP_MODULES.map((m) => m.id)
      const validModules = selectedModules.filter((m: string) => validModuleNames.includes(m))

      await db.shopModule.createMany({
        data: validModules.map((moduleName: string) => ({
          shopId: shop.id,
          moduleName,
          enabled: true,
        })),
      })

      // Auto-assign shop to sub-owner via ShopUser
      await db.shopUser.create({
        data: { userId: ownerUser.id, shopId: shop.id },
      })

      // Update sub-owner's primary shop if they don't have one
      if (!ownerUser.shopId) {
        await db.user.update({
          where: { id: ownerUser.id },
          data: { shopId: shop.id },
        })
      }

      // Sub-owner can also create a superadmin for this shop
      if (superAdminUsername && superAdminPassword && superAdminFullName) {
        const existingSa = await db.user.findUnique({ where: { username: superAdminUsername } })
        if (!existingSa) {
          const saHashed = await hashPassword(superAdminPassword)
          const newSA = await db.user.create({
            data: {
              username: superAdminUsername,
              passwordHash: saHashed,
              fullName: superAdminFullName,
              role: 'superadmin',
              permissions: JSON.stringify(getPermissionsForModules(validModules, 'superadmin')),
              shopId: shop.id,
            },
          })
          await db.shopUser.create({
            data: { userId: newSA.id, shopId: shop.id },
          })
        }
      }

      // Log activity
      await db.activityLog.create({
        data: {
          shopId: shop.id,
          userId: ownerUser.id,
          action: 'create',
          details: `Sub-owner registered shop "${name}" with ${plan.name} plan, modules: ${validModules.join(', ')}`,
        },
      })

      return NextResponse.json({ success: true, data: { shopId: shop.id, name: shop.name }, message: 'Shop registered successfully' }, { status: 201 })
    }

    // ─── FULL OWNER FLOW ───

    // ─── ASSIGN TO EXISTING SUPERADMIN ───
    if (assignToUserId) {
      if (!name || !planName) {
        return NextResponse.json({ success: false, error: 'Missing required fields: name, planName' }, { status: 400 })
      }

      const existingUser = await db.user.findUnique({ where: { id: assignToUserId }, select: { id: true, role: true, username: true, shopId: true } })
      if (!existingUser) {
        return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
      }
      if (existingUser.role !== 'superadmin') {
        return NextResponse.json({ success: false, error: 'Can only assign to superadmin users' }, { status: 400 })
      }

      // Find or create the subscription plan
      let plan = await db.subscriptionPlan.findFirst({ where: { name: planName } })
      if (!plan) {
        const planData = SUBSCRIPTION_PLANS.find((p) => p.name === planName)
        if (!planData) {
          return NextResponse.json({ success: false, error: 'Invalid subscription plan' }, { status: 400 })
        }
        plan = await db.subscriptionPlan.create({
          data: { name: planData.name, durationDays: planData.durationDays, price: 0 },
        })
      }

      // Create shop
      const now = new Date()
      const subscriptionEnd = new Date(now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000)

      const shop = await db.shop.create({
        data: {
          name,
          country: country || 'Kenya',
          city: city || '',
          location: location || '',
          subLocation: subLocation || '',
          category: category || 'general',
          phone: phone || '',
          email: email || '',
          currency: currency || 'KSh',
          subscriptionPlanId: plan.id,
          customPrice: customPrice || 0,
          subscriptionStart: now,
          subscriptionEnd,
          status: 'active',
        },
      })

      // Create shop modules
      const selectedModules = modules && Array.isArray(modules) && modules.length > 0
        ? modules
        : SHOP_MODULES.filter((m) => m.defaultEnabled).map((m) => m.id)

      const validModuleNames = SHOP_MODULES.map((m) => m.id)
      const validModules = selectedModules.filter((m: string) => validModuleNames.includes(m))

      await db.shopModule.createMany({
        data: validModules.map((moduleName: string) => ({
          shopId: shop.id,
          moduleName,
          enabled: true,
        })),
      })

      // Link existing user to this shop via ShopUser
      await db.shopUser.create({
        data: { userId: existingUser.id, shopId: shop.id },
      })

      // Update user's primary shop only if they don't have one
      if (!existingUser.shopId) {
        await db.user.update({
          where: { id: existingUser.id },
          data: { shopId: shop.id },
        })
      }

      // Create optional admin
      if (adminUsername && adminPassword && adminFullName) {
        const adminExisting = await db.user.findUnique({ where: { username: adminUsername } })
        if (!adminExisting) {
          const adminHashed = await hashPassword(adminPassword)
          const newAdmin = await db.user.create({
            data: {
              username: adminUsername,
              passwordHash: adminHashed,
              fullName: adminFullName,
              role: 'admin',
              permissions: JSON.stringify(getPermissionsForModules(validModules, 'admin')),
              shopId: shop.id,
            },
          })
          await db.shopUser.create({
            data: { userId: newAdmin.id, shopId: shop.id },
          })
        }
      }

      // Create optional sub-admin
      if (subAdminUsername && subAdminPassword && subAdminFullName) {
        const subAdminExisting = await db.user.findUnique({ where: { username: subAdminUsername } })
        if (!subAdminExisting) {
          const subAdminHashed = await hashPassword(subAdminPassword)
          const newSubAdmin = await db.user.create({
            data: {
              username: subAdminUsername,
              passwordHash: subAdminHashed,
              fullName: subAdminFullName,
              role: 'subadmin',
              permissions: JSON.stringify(getPermissionsForModules(validModules, 'subadmin')),
              shopId: shop.id,
            },
          })
          await db.shopUser.create({
            data: { userId: newSubAdmin.id, shopId: shop.id },
          })
        }
      }

      // Log activity
      await db.activityLog.create({
        data: {
          shopId: shop.id,
          userId: ownerUser.id,
          action: 'create',
          details: `Shop assigned to existing superadmin ${existingUser.username} — "${name}" registered with ${plan.name} plan at ${customPrice || 0}, modules: ${validModules.join(', ')}`,
        },
      })

      return NextResponse.json({ success: true, data: { shopId: shop.id, name: shop.name }, message: 'Shop assigned to superadmin successfully' }, { status: 201 })
    }

    // ─── EXISTING BEHAVIOR: Create new superadmin ───
    if (!name || !planName || !superAdminUsername || !superAdminPassword || !superAdminFullName) {
      return NextResponse.json({ success: false, error: 'Missing required fields: name, planName, superAdminUsername, superAdminPassword, superAdminFullName' }, { status: 400 })
    }

    // Check if username already exists
    const existingUser = await db.user.findUnique({ where: { username: superAdminUsername } })
    if (existingUser) {
      return NextResponse.json({ success: false, error: 'Username already exists' }, { status: 409 })
    }

    // Find or create the subscription plan (no price needed)
    let plan = await db.subscriptionPlan.findFirst({ where: { name: planName } })
    if (!plan) {
      const planData = SUBSCRIPTION_PLANS.find((p) => p.name === planName)
      if (!planData) {
        return NextResponse.json({ success: false, error: 'Invalid subscription plan' }, { status: 400 })
      }
      plan = await db.subscriptionPlan.create({
        data: { name: planData.name, durationDays: planData.durationDays, price: 0 },
      })
    }

    // Create shop with custom price
    const now = new Date()
    const subscriptionEnd = new Date(now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000)

    const shop = await db.shop.create({
      data: {
        name,
        country: country || 'Kenya',
        city: city || '',
        location: location || '',
        subLocation: subLocation || '',
        category: category || 'general',
        phone: phone || '',
        email: email || '',
        currency: currency || 'KSh',
        subscriptionPlanId: plan.id,
        customPrice: customPrice || 0,
        subscriptionStart: now,
        subscriptionEnd,
        status: 'active',
      },
    })

    // Create shop modules based on owner selection, or default to all enabled
    const selectedModules = modules && Array.isArray(modules) && modules.length > 0
      ? modules
      : SHOP_MODULES.filter((m) => m.defaultEnabled).map((m) => m.id)

    // Validate module names
    const validModuleNames = SHOP_MODULES.map((m) => m.id)
    const validModules = selectedModules.filter((m: string) => validModuleNames.includes(m))

    await db.shopModule.createMany({
      data: validModules.map((moduleName: string) => ({
        shopId: shop.id,
        moduleName,
        enabled: true,
      })),
    })

    // Create super admin with module-aware permissions
    const hashedPassword = await hashPassword(superAdminPassword)
    const newUser = await db.user.create({
      data: {
        username: superAdminUsername,
        passwordHash: hashedPassword,
        fullName: superAdminFullName,
        role: 'superadmin',
        permissions: JSON.stringify(getPermissionsForModules(validModules, 'superadmin')),
        shopId: shop.id,
      },
    })

    // Create ShopUser link for the new superadmin
    await db.shopUser.create({
      data: { userId: newUser.id, shopId: shop.id },
    })

    // Create optional admin
    if (adminUsername && adminPassword && adminFullName) {
      const adminExisting = await db.user.findUnique({ where: { username: adminUsername } })
      if (!adminExisting) {
        const adminHashed = await hashPassword(adminPassword)
        const newAdmin = await db.user.create({
          data: {
            username: adminUsername,
            passwordHash: adminHashed,
            fullName: adminFullName,
            role: 'admin',
            permissions: JSON.stringify(getPermissionsForModules(validModules, 'admin')),
            shopId: shop.id,
          },
        })
        await db.shopUser.create({
          data: { userId: newAdmin.id, shopId: shop.id },
        })
      }
    }

    // Create optional sub-admin
    if (subAdminUsername && subAdminPassword && subAdminFullName) {
      const subAdminExisting = await db.user.findUnique({ where: { username: subAdminUsername } })
      if (!subAdminExisting) {
        const subAdminHashed = await hashPassword(subAdminPassword)
        const newSubAdmin = await db.user.create({
          data: {
            username: subAdminUsername,
            passwordHash: subAdminHashed,
            fullName: subAdminFullName,
            role: 'subadmin',
            permissions: JSON.stringify(getPermissionsForModules(validModules, 'subadmin')),
            shopId: shop.id,
          },
        })
        await db.shopUser.create({
          data: { userId: newSubAdmin.id, shopId: shop.id },
        })
      }
    }

    // Log activity
    await db.activityLog.create({
      data: {
        shopId: shop.id,
        userId: ownerUser.id,
        action: 'create',
        details: `Shop "${name}" registered with ${plan.name} plan at ${customPrice || 0}, modules: ${validModules.join(', ')}`,
      },
    })

    return NextResponse.json({ success: true, data: { shopId: shop.id, name: shop.name }, message: 'Shop registered successfully' }, { status: 201 })
  } catch (err) {
    console.error('Register shop error:', err)
    return NextResponse.json({ success: false, error: 'Failed to register shop' }, { status: 500 })
  }
}
