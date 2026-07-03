import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { authenticate } from '@/lib/api-auth'
import { verifyPassword, hashPassword } from '@/lib/auth'

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(6, 'Password must be at least 6 characters').max(200),
})

// PUT /api/shop/profile/password — change user password
export async function PUT(req: NextRequest) {
  try {
    const user = await authenticate(req)
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const parsed = passwordSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.issues[0].message }, { status: 400 })
    }
    const { currentPassword, newPassword } = parsed.data

    // Verify current password
    const dbUser = await db.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } })
    if (!dbUser) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })
    }

    const valid = await verifyPassword(currentPassword, dbUser.passwordHash)
    if (!valid) {
      return NextResponse.json({ success: false, error: 'Current password is incorrect' }, { status: 401 })
    }

    // Update password
    await db.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(newPassword) },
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
        shopId: user.shopId || '',
        userId: user.id,
        action: 'change_password',
        details: 'Changed account password',
      },
    })

    return NextResponse.json({
      success: true,
      data: { message: 'Password changed successfully' },
    })
  } catch (error) {
    console.error('Change password error:', error)
    return NextResponse.json({ success: false, error: 'Failed to change password' }, { status: 500 })
  }
}
