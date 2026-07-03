import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner } from '@/lib/api-auth'
import { hashPassword, DEFAULT_PERMISSIONS, getPermissionsForModules } from '@/lib/auth'

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { error, user: ownerUser } = await requireOwner(request)
  if (error || !ownerUser) return error

  try {
    const { id } = await params
    const body = await request.json()
    const { action } = body

    const targetUser = await db.user.findUnique({ where: { id } })
    if (!targetUser) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    }

    // Prevent modifying the account that was used to create the system (first owner)
    // Allow modification of OTHER owner accounts, but not your own
    if (targetUser.id === ownerUser.id) {
      return NextResponse.json({ success: false, error: 'Cannot modify your own account through this panel. Use Profile settings.' }, { status: 403 })
    }

    // Edit user details and permissions
    if (!action || action === 'edit') {
      const { fullName, role, shopId, permissions, email, phone } = body
      const updateData: Record<string, unknown> = {}
      if (fullName !== undefined) updateData.fullName = fullName
      if (email !== undefined) updateData.email = email
      if (phone !== undefined) updateData.phone = phone
      if (role !== undefined) {
        // Validate role — includes owner
        const validRoles = ['owner', 'superadmin', 'admin', 'subadmin']
        if (!validRoles.includes(role)) {
          return NextResponse.json({ success: false, error: 'Invalid role' }, { status: 400 })
        }
        updateData.role = role
      }
      if (shopId !== undefined) {
        // If changing to owner role, clear shopId
        if (role === 'owner') {
          updateData.shopId = null
        } else {
          updateData.shopId = shopId || null
        }
      }
      if (permissions !== undefined) {
        updateData.permissions = typeof permissions === 'string' ? permissions : JSON.stringify(permissions)
      }

      const updated = await db.user.update({
        where: { id },
        data: updateData,
      })

      await db.activityLog.create({
        data: {
          userId: ownerUser.id,
          shopId: updated.shopId,
          action: 'update',
          details: `User "${targetUser.username}" updated (role: ${updated.role})`,
        },
      })

      return NextResponse.json({
        success: true,
        data: {
          id: updated.id,
          username: updated.username,
          fullName: updated.fullName,
          email: updated.email,
          phone: updated.phone,
          role: updated.role,
          shopId: updated.shopId,
          suspended: updated.suspended,
          permissions: typeof updated.permissions === 'string' ? JSON.parse(updated.permissions) : updated.permissions,
        },
      })
    }

    // Suspend user
    if (action === 'suspend') {
      const updated = await db.user.update({
        where: { id },
        data: { suspended: true },
      })

      await db.activityLog.create({
        data: {
          userId: ownerUser.id,
          shopId: updated.shopId,
          action: 'suspend',
          details: `User "${targetUser.username}" suspended`,
        },
      })

      return NextResponse.json({ success: true, data: { id: updated.id, username: updated.username, suspended: updated.suspended } })
    }

    // Activate (unsuspend) user
    if (action === 'activate' || action === 'unsuspend') {
      const updated = await db.user.update({
        where: { id },
        data: { suspended: false },
      })

      await db.activityLog.create({
        data: {
          userId: ownerUser.id,
          shopId: updated.shopId,
          action: 'update',
          details: `User "${targetUser.username}" activated`,
        },
      })

      return NextResponse.json({ success: true, data: { id: updated.id, username: updated.username, suspended: updated.suspended } })
    }

    // Reset password
    if (action === 'reset_password') {
      const { newPassword } = body
      if (!newPassword) {
        return NextResponse.json({ success: false, error: 'New password is required' }, { status: 400 })
      }

      const hashedPassword = await hashPassword(newPassword)
      await db.user.update({
        where: { id },
        data: { passwordHash: hashedPassword },
      })

      // Revoke all existing tokens for the target user
      try {
        await db.tokenRevocation.create({
          data: {
            userId: id,
            tokenIat: 0, // Special value: revoke ALL tokens (iat=0 won't match any real token's iat)
            reason: 'password_change',
          },
        })
      } catch { /* TokenRevocation table may not exist yet */ }

      await db.activityLog.create({
        data: {
          userId: ownerUser.id,
          shopId: targetUser.shopId,
          action: 'reset_password',
          details: `Password reset for user "${targetUser.username}"`,
        },
      })

      return NextResponse.json({ success: true, data: { message: 'Password reset successfully' } })
    }

    // Reset permissions to role defaults (module-aware)
    if (action === 'reset_permissions') {
      // Fetch shop's enabled modules for module-aware default permissions
      let defaultPerms: Record<string, number>
      if (targetUser.shopId) {
        const shopModules = await db.shopModule.findMany({ where: { shopId: targetUser.shopId, enabled: true } })
        const enabledModuleNames = shopModules.map(m => m.moduleName)
        defaultPerms = getPermissionsForModules(enabledModuleNames, targetUser.role as 'superadmin' | 'admin' | 'subadmin')
      } else {
        defaultPerms = DEFAULT_PERMISSIONS[targetUser.role] || DEFAULT_PERMISSIONS.subadmin
      }
      const updated = await db.user.update({
        where: { id },
        data: { permissions: JSON.stringify(defaultPerms) },
      })

      await db.activityLog.create({
        data: {
          userId: ownerUser.id,
          shopId: updated.shopId,
          action: 'update',
          details: `Permissions reset to defaults for user "${targetUser.username}"`,
        },
      })

      return NextResponse.json({
        success: true,
        data: {
          id: updated.id,
          username: updated.username,
          permissions: JSON.parse(updated.permissions as string),
        },
      })
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 })
  } catch (err) {
    console.error('Update user error:', err)
    return NextResponse.json({ success: false, error: 'Failed to update user' }, { status: 500 })
  }
}
