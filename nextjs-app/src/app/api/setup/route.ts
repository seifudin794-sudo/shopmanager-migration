import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { hashPassword } from '@/lib/auth'
import { createToken } from '@/lib/jwt'

const setupSchema = z.object({
  username: z.string().min(3, 'Username must be at least 3 characters').max(50),
  password: z.string().min(6, 'Password must be at least 6 characters').max(200),
  fullName: z.string().min(1, 'Full name is required').max(100),
})

const AUTH_COOKIE_NAME = 'sm_auth'
const COOKIE_MAX_AGE = 24 * 60 * 60

/**
 * POST /api/setup — First-time owner account creation.
 * Only works when there are ZERO users in the database.
 * Creates the owner account and logs them in via httpOnly cookie.
 */
export async function POST(request: NextRequest) {
  try {
    // Security: only allow setup when no users exist
    const userCount = await db.user.count()
    if (userCount > 0) {
      return NextResponse.json(
        { success: false, error: 'Setup is already complete. Use the login page.' },
        { status: 403 }
      )
    }

    const body = await request.json()
    const parsed = setupSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.issues[0].message }, { status: 400 })
    }

    const { username, password, fullName } = parsed.data
    const normalizedUsername = username.toLowerCase().trim()

    const passwordHash = await hashPassword(password)

    const user = await db.user.create({
      data: {
        username: normalizedUsername,
        passwordHash,
        fullName,
        role: 'owner',
        ownerType: 'full',
        permissions: '{}',
      },
    })

    // Create default subscription plans (non-critical, skip if they exist)
    try {
      await db.subscriptionPlan.createMany({
        data: [
          { name: 'One Month', durationDays: 30, price: 0 },
          { name: 'Three Months', durationDays: 90, price: 0 },
          { name: 'Four Months', durationDays: 120, price: 0 },
          { name: 'Six Months', durationDays: 180, price: 0 },
          { name: 'One Year', durationDays: 365, price: 0 },
        ],
      })
    } catch {
      // Plans may already exist — that's fine
    }

    // Generate token and set httpOnly cookie
    const token = await createToken({
      id: user.id,
      username: user.username,
      role: user.role,
      ownerType: user.ownerType,
    })

    const response = NextResponse.json({
      success: true,
      data: {
        user: {
          id: user.id,
          username: user.username,
          fullName: user.fullName,
          role: user.role,
          ownerType: user.ownerType,
          permissions: {},
          shopId: null,
          suspended: false,
          profilePhoto: '',
          email: '',
          phone: '',
        },
      },
    })

    response.cookies.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: COOKIE_MAX_AGE,
    })

    // Log the setup activity
    try {
      await db.activityLog.create({
        data: {
          userId: user.id,
          action: 'owner_setup',
          details: `Owner account created via setup`,
        },
      })
    } catch {
      // Non-critical
    }

    return response
  } catch (error) {
    console.error('Setup error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

/**
 * GET /api/setup — Check if setup is needed (no users exist).
 */
export async function GET() {
  try {
    const userCount = await db.user.count()
    return NextResponse.json({ needsSetup: userCount === 0 })
  } catch (error) {
    return NextResponse.json({ needsSetup: true })
  }
}