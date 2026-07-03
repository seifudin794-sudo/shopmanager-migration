import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { verifyPassword } from '@/lib/auth'
import { authenticate } from '@/lib/api-auth'

// POST /api/shop/verify-password — verify user password before sensitive operations
export async function POST(req: NextRequest) {
  try {
    const user = await authenticate(req)
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const { password } = await req.json()
    if (!password) return NextResponse.json({ success: false, error: 'Password is required' }, { status: 400 })

    const dbUser = await db.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } })
    if (!dbUser) return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 })

    const valid = await verifyPassword(password, dbUser.passwordHash)
    if (!valid) return NextResponse.json({ success: false, error: 'Incorrect password' }, { status: 401 })

    return NextResponse.json({ success: true, message: 'Password verified' })
  } catch (error) {
    console.error('Verify password error:', error)
    return NextResponse.json({ success: false, error: 'Verification failed' }, { status: 500 })
  }
}
