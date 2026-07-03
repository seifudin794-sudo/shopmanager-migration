import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { verifyPassword, hashPassword } from '@/lib/auth'
import { authenticate } from '@/lib/api-auth'

export async function PUT(request: Request) {
  const user = await authenticate(request)

  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await request.json()
    const { action } = body

    // Update profile info
    if (!action || action === 'edit') {
      const { fullName, email, phone } = body
      const updateData: Record<string, unknown> = {}
      if (fullName !== undefined) updateData.fullName = fullName
      if (email !== undefined) updateData.email = email
      if (phone !== undefined) updateData.phone = phone

      const updated = await db.user.update({
        where: { id: user.id },
        data: updateData,
      })

      return NextResponse.json({
        success: true,
        data: {
          user: {
            id: updated.id,
            username: updated.username,
            fullName: updated.fullName,
            role: updated.role,
            email: updated.email,
            phone: updated.phone,
          },
        },
      })
    }

    // Change password
    if (action === 'changePassword') {
      const { currentPassword, newPassword } = body

      if (!currentPassword || !newPassword) {
        return NextResponse.json({ success: false, error: 'Current and new passwords are required' }, { status: 400 })
      }

      // Fetch passwordHash separately (not included in authenticate select)
      const dbUser = await db.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } })
      if (!dbUser) {
        return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
      }

      const valid = await verifyPassword(currentPassword, dbUser.passwordHash)
      if (!valid) {
        return NextResponse.json({ success: false, error: 'Current password is incorrect' }, { status: 401 })
      }

      if (newPassword.length < 6) {
        return NextResponse.json({ success: false, error: 'Password must be at least 6 characters' }, { status: 400 })
      }

      const newHash = await hashPassword(newPassword)
      await db.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash },
      })

      // Revoke all existing tokens for this user
      try {
        await db.tokenRevocation.create({
          data: {
            userId: user.id,
            tokenIat: 0, // Special value: revoke ALL tokens (iat=0 won't match any real token's iat)
            reason: 'password_change',
          },
        })
      } catch { /* TokenRevocation table may not exist yet */ }

      await db.activityLog.create({
        data: {
          userId: user.id,
          action: 'update',
          details: 'Password changed',
        },
      })

      return NextResponse.json({ success: true, data: { message: 'Password changed successfully' } })
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 })
  } catch (err) {
    console.error('Profile update error:', err)
    return NextResponse.json({ success: false, error: 'Failed to update profile' }, { status: 500 })
  }
}
