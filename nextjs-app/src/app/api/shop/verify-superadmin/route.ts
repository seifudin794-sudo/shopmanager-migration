import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { verifyPassword } from '@/lib/auth'
import { authenticate } from '@/lib/api-auth'

// POST /api/shop/verify-superadmin — verify superadmin password before sensitive operations
export async function POST(req: NextRequest) {
  try {
    const user = await authenticate(req)
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const { password, shopId } = await req.json()
    if (!password) return NextResponse.json({ success: false, error: 'Password is required' }, { status: 400 })

    // Find the superadmin user for this shop
    const superadmin = await db.user.findFirst({
      where: {
        shopId: shopId || user.shopId,
        role: 'superadmin',
      },
    })

    if (!superadmin) {
      return NextResponse.json({ success: false, error: 'No superadmin found for this shop' }, { status: 404 })
    }

    const valid = await verifyPassword(password, superadmin.passwordHash)
    if (!valid) return NextResponse.json({ success: false, error: 'Incorrect superadmin password' }, { status: 401 })

    return NextResponse.json({ success: true, message: 'Superadmin password verified' })
  } catch (error) {
    console.error('Verify superadmin password error:', error)
    return NextResponse.json({ success: false, error: 'Verification failed' }, { status: 500 })
  }
}
