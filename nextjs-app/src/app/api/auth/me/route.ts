import { NextResponse } from 'next/server'
import { authenticate } from '@/lib/api-auth'

export async function GET(request: Request) {
  try {
    const user = await authenticate(request)

    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const permissions = typeof user.permissions === 'string' ? JSON.parse(user.permissions) : user.permissions

    return NextResponse.json({
      success: true,
      data: {
        user: {
          id: user.id,
          username: user.username,
          fullName: user.fullName,
          role: user.role,
          ownerType: user.ownerType,
          permissions,
          shopId: user.shopId,
          suspended: user.suspended,
          profilePhoto: user.profilePhoto,
          email: user.email,
          phone: user.phone,
        },
      },
    })
  } catch (error) {
    console.error('Auth /me error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
