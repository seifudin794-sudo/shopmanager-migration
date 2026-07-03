import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate } from '@/lib/api-auth'
import { hashPassword, verifyPassword } from '@/lib/auth'

// PUT /api/shop/profile — update user profile (name, email, phone)
export async function PUT(req: NextRequest) {
  try {
    const user = await authenticate(req)
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const { fullName, email, phone } = body

    const updateData: Record<string, string> = {}
    if (fullName !== undefined) updateData.fullName = fullName
    if (email !== undefined) updateData.email = email
    if (phone !== undefined) updateData.phone = phone

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ success: false, error: 'No changes provided' }, { status: 400 })
    }

    const updatedUser = await db.user.update({
      where: { id: user.id },
      data: updateData,
      select: { id: true, username: true, fullName: true, email: true, phone: true },
    })

    return NextResponse.json({
      success: true,
      data: updatedUser,
    })
  } catch (error) {
    console.error('Update profile error:', error)
    return NextResponse.json({ success: false, error: 'Failed to update profile' }, { status: 500 })
  }
}
