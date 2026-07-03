import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hashPassword, DEFAULT_PERMISSIONS, getPermissionsForModules } from '@/lib/auth'

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { id } = await params
    const body = await request.json()
    const { suspended, resetPassword, newPassword } = body

    const targetUser = await db.user.findUnique({ where: { id } })
    if (!targetUser) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    }

    // Verify the target user belongs to an accessible shop
    if (targetUser.shopId && !(await userHasShopAccess(user, targetUser.shopId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // Only admins/superadmins can patch accounts
    if (user.role !== 'admin' && user.role !== 'superadmin' && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'Insufficient permissions' }, { status: 403 })
    }

    const updateData: Record<string, unknown> = {}

    // Handle reset password
    if (resetPassword && newPassword) {
      if (!newPassword || newPassword.length < 6) {
        return NextResponse.json({ success: false, error: 'Password must be at least 6 characters' }, { status: 400 })
      }
      updateData.passwordHash = await hashPassword(newPassword)
    }

    // Handle suspend toggle
    if (suspended !== undefined) {
      updateData.suspended = suspended
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ success: false, error: 'No changes provided' }, { status: 400 })
    }

    const updatedUser = await db.user.update({
      where: { id },
      data: updateData,
    })

    await db.activityLog.create({
      data: {
        shopId: targetUser.shopId,
        userId: user.id,
        action: resetPassword ? 'reset_password' : suspended ? 'suspend_user' : 'unsuspend_user',
        details: resetPassword
          ? `Reset password for: ${updatedUser.username}`
          : suspended
          ? `Suspended user: ${updatedUser.username}`
          : `Unsuspended user: ${updatedUser.username}`,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        id: updatedUser.id,
        username: updatedUser.username,
        fullName: updatedUser.fullName,
        role: updatedUser.role,
        permissions: JSON.parse(updatedUser.permissions),
        suspended: updatedUser.suspended,
      },
    })
  } catch (error) {
    console.error('Patch account error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { id } = await params
    const body = await request.json()
    const { username, fullName, email, phone, role, permissions, password, suspended } = body

    const targetUser = await db.user.findUnique({ where: { id } })
    if (!targetUser) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    }

    // Verify the target user belongs to an accessible shop
    if (targetUser.shopId && !(await userHasShopAccess(user, targetUser.shopId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // Only admins/superadmins can edit accounts
    if (user.role !== 'admin' && user.role !== 'superadmin' && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'Insufficient permissions to edit accounts' }, { status: 403 })
    }

    const updateData: Record<string, unknown> = {}
    if (username !== undefined) updateData.username = username
    if (fullName !== undefined) updateData.fullName = fullName
    if (email !== undefined) updateData.email = email
    if (phone !== undefined) updateData.phone = phone
    if (role !== undefined) {
      updateData.role = role
      // Update permissions based on new role if not explicitly provided (module-aware)
      if (permissions === undefined) {
        const shopModules = await db.shopModule.findMany({ where: { shopId: targetUser.shopId || '', enabled: true } })
        const enabledModuleNames = shopModules.map(m => m.moduleName)
        updateData.permissions = JSON.stringify(getPermissionsForModules(enabledModuleNames, role as 'superadmin' | 'admin' | 'subadmin'))
      }
    }
    if (permissions !== undefined) updateData.permissions = JSON.stringify(permissions)
    if (suspended !== undefined) updateData.suspended = suspended
    if (password) updateData.passwordHash = await hashPassword(password)

    const updatedUser = await db.user.update({
      where: { id },
      data: updateData,
    })

    await db.activityLog.create({
      data: {
        shopId: targetUser.shopId,
        userId: user.id,
        action: suspended ? 'suspend_user' : 'edit_sub_admin',
        details: `Updated account: ${updatedUser.username}`,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        id: updatedUser.id,
        username: updatedUser.username,
        fullName: updatedUser.fullName,
        email: updatedUser.email,
        phone: updatedUser.phone,
        role: updatedUser.role,
        permissions: JSON.parse(updatedUser.permissions),
        suspended: updatedUser.suspended,
        shopId: updatedUser.shopId,
        updatedAt: updatedUser.updatedAt.toISOString(),
      },
    })
  } catch (error) {
    console.error('Update account error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { id } = await params

    const targetUser = await db.user.findUnique({ where: { id } })
    if (!targetUser) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    }

    // Verify the target user belongs to an accessible shop
    if (targetUser.shopId && !(await userHasShopAccess(user, targetUser.shopId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // Only admins/superadmins can delete accounts
    if (user.role !== 'admin' && user.role !== 'superadmin' && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'Insufficient permissions to delete accounts' }, { status: 403 })
    }

    // Cannot delete yourself
    if (user.id === id) {
      return NextResponse.json({ success: false, error: 'Cannot delete your own account' }, { status: 400 })
    }

    // Cannot delete owner accounts
    if (targetUser.role === 'owner') {
      return NextResponse.json({ success: false, error: 'Cannot delete owner accounts' }, { status: 400 })
    }

    await db.user.delete({ where: { id } })

    await db.activityLog.create({
      data: {
        shopId: targetUser.shopId,
        userId: user.id,
        action: targetUser.role === 'admin' ? 'delete_admin' : 'delete_sub_admin',
        details: `Deleted account: ${targetUser.username}`,
      },
    })

    return NextResponse.json({ success: true, data: { message: 'User deleted successfully' } })
  } catch (error) {
    console.error('Delete account error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
