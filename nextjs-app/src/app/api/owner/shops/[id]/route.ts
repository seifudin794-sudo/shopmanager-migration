import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner } from '@/lib/api-auth'
import { SUBSCRIPTION_PLANS, SHOP_MODULES, getPermissionsForModules } from '@/lib/auth'

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { error, user: ownerUser } = await requireOwner(request)
  if (error || !ownerUser) return error

  try {
    const { id } = await params
    const body = await request.json()
    const { action } = body

    const shop = await db.shop.findUnique({
      where: { id },
      include: { shopModules: true },
    })
    if (!shop) {
      return NextResponse.json({ success: false, error: 'Shop not found' }, { status: 404 })
    }

    // Edit shop details
    if (!action || action === 'edit') {
      const { name, country, city, location, subLocation, category, phone, email, currency, modules } = body
      const updateData: Record<string, unknown> = {}
      if (name !== undefined) updateData.name = name
      if (country !== undefined) updateData.country = country
      if (city !== undefined) updateData.city = city
      if (location !== undefined) updateData.location = location
      if (subLocation !== undefined) updateData.subLocation = subLocation
      if (category !== undefined) updateData.category = category
      if (phone !== undefined) updateData.phone = phone
      if (email !== undefined) updateData.email = email
      if (currency !== undefined) updateData.currency = currency

      const updated = await db.shop.update({
        where: { id },
        data: updateData,
      })

      // Update ShopModule entries if modules array is provided
      if (modules && Array.isArray(modules)) {
        const validModuleNames = SHOP_MODULES.map((m) => m.id)
        const validModules = modules.filter((m: string) => validModuleNames.includes(m))

        // Delete existing modules and recreate
        await db.shopModule.deleteMany({ where: { shopId: id } })
        await db.shopModule.createMany({
          data: validModules.map((moduleName: string) => ({
            shopId: id,
            moduleName,
            enabled: true,
          })),
        })

        // Re-sync permissions for ALL non-owner users of this shop
        // so they only have permissions for the newly-enabled modules
        const shopUsers = await db.shopUser.findMany({
          where: { shopId: id },
          include: { user: { select: { id: true, role: true } } },
        })
        for (const su of shopUsers) {
          const userRole = su.user.role as 'superadmin' | 'admin' | 'subadmin' | 'owner'
          if (userRole === 'owner') continue
          const newPerms = getPermissionsForModules(validModules, userRole)
          await db.user.update({
            where: { id: su.userId },
            data: { permissions: JSON.stringify(newPerms) },
          })
        }
      }

      await db.activityLog.create({
        data: {
          shopId: id,
          userId: ownerUser.id,
          action: 'update',
          details: `Shop "${updated.name}" details updated`,
        },
      })

      // Fetch updated shop with modules
      const shopWithModules = await db.shop.findUnique({
        where: { id },
        include: { shopModules: true, plan: true },
      })

      return NextResponse.json({
        success: true,
        data: {
          id: shopWithModules!.id,
          name: shopWithModules!.name,
          country: shopWithModules!.country,
          city: shopWithModules!.city,
          location: shopWithModules!.location,
          subLocation: shopWithModules!.subLocation,
          category: shopWithModules!.category,
          phone: shopWithModules!.phone,
          email: shopWithModules!.email,
          currency: shopWithModules!.currency,
          status: shopWithModules!.status,
          customPrice: shopWithModules!.customPrice || 0,
          subscriptionEnd: shopWithModules!.subscriptionEnd?.toISOString() || null,
          subscriptionStart: shopWithModules!.subscriptionStart?.toISOString() || null,
          subscriptionGraceEnd: shopWithModules!.subscriptionGraceEnd?.toISOString() || null,
          plan: shopWithModules!.plan ? { name: shopWithModules!.plan.name, durationDays: shopWithModules!.plan.durationDays } : null,
          modules: shopWithModules!.shopModules.map((m) => ({ moduleName: m.moduleName, enabled: m.enabled })),
        },
      })
    }

    // Suspend shop
    if (action === 'suspend') {
      const updated = await db.shop.update({
        where: { id },
        data: { status: 'suspended' },
      })

      // Also suspend all users in the shop
      await db.user.updateMany({
        where: { shopId: id },
        data: { suspended: true },
      })

      await db.activityLog.create({
        data: {
          shopId: id,
          userId: ownerUser.id,
          action: 'suspend',
          details: `Shop "${shop.name}" suspended (all users also suspended)`,
        },
      })

      return NextResponse.json({ success: true, data: { id: updated.id, name: updated.name, status: updated.status } })
    }

    // Unsuspend shop (activate)
    if (action === 'unsuspend' || action === 'activate') {
      const updated = await db.shop.update({
        where: { id },
        data: { status: 'active' },
      })

      // Unsuspend users in the shop
      await db.user.updateMany({
        where: { shopId: id },
        data: { suspended: false },
      })

      await db.activityLog.create({
        data: {
          shopId: id,
          userId: ownerUser.id,
          action: 'update',
          details: `Shop "${shop.name}" activated (users also unsuspended)`,
        },
      })

      return NextResponse.json({ success: true, data: { id: updated.id, name: updated.name, status: updated.status } })
    }

    // Renew subscription
    if (action === 'renew') {
      const { planName, startDate, customPrice } = body
      if (!planName) {
        return NextResponse.json({ success: false, error: 'Plan name is required' }, { status: 400 })
      }

      let plan = await db.subscriptionPlan.findFirst({ where: { name: planName } })
      if (!plan) {
        const planData = SUBSCRIPTION_PLANS.find((p) => p.name === planName)
        if (!planData) {
          return NextResponse.json({ success: false, error: 'Invalid plan' }, { status: 400 })
        }
        plan = await db.subscriptionPlan.create({
          data: { name: planData.name, durationDays: planData.durationDays, price: 0 },
        })
      }

      // Calculate subscription dates
      // If shop has an active subscription, start from current end date; otherwise from now or provided startDate
      const now = new Date()
      let start: Date
      if (startDate) {
        start = new Date(startDate)
      } else if (shop.subscriptionEnd && new Date(shop.subscriptionEnd) > now) {
        // Current subscription hasn't expired yet, extend from current end
        start = new Date(shop.subscriptionEnd)
      } else {
        // Subscription expired or no subscription, start from now
        start = now
      }

      const end = new Date(start.getTime() + plan.durationDays * 24 * 60 * 60 * 1000)
      const graceEnd = new Date(end.getTime() + 10 * 24 * 60 * 60 * 1000)

      const updated = await db.shop.update({
        where: { id },
        data: {
          subscriptionPlanId: plan.id,
          subscriptionStart: start,
          subscriptionEnd: end,
          subscriptionGraceEnd: graceEnd,
          customPrice: customPrice !== undefined ? customPrice : shop.customPrice || 0,
          status: 'active',
        },
      })

      // Unsuspend shop and users if currently suspended
      if (shop.status === 'suspended') {
        await db.user.updateMany({
          where: { shopId: id },
          data: { suspended: false },
        })
      }

      await db.activityLog.create({
        data: {
          shopId: id,
          userId: ownerUser.id,
          action: 'update',
          details: `Shop "${shop.name}" subscription renewed with ${plan.name} plan at ${customPrice || 0} (valid until ${end.toISOString().split('T')[0]})`,
        },
      })

      return NextResponse.json({
        success: true,
        data: {
          id: updated.id,
          name: updated.name,
          status: updated.status,
          customPrice: updated.customPrice || 0,
          subscriptionStart: updated.subscriptionStart?.toISOString() || null,
          subscriptionEnd: updated.subscriptionEnd?.toISOString() || null,
          subscriptionGraceEnd: updated.subscriptionGraceEnd?.toISOString() || null,
          plan: { name: plan.name, durationDays: plan.durationDays },
        },
      })
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 })
  } catch (err) {
    console.error('Update shop error:', err)
    return NextResponse.json({ success: false, error: 'Failed to update shop' }, { status: 500 })
  }
}
