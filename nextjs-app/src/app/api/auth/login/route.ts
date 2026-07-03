import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { verifyPassword } from '@/lib/auth'
import { createToken } from '@/lib/jwt'

const loginSchema = z.object({
  username: z.string().min(1, 'Username is required').max(50),
  password: z.string().min(1, 'Password is required').max(200),
  loginContext: z.string().optional(),
})

const AUTH_COOKIE_NAME = 'sm_auth'
const COOKIE_MAX_AGE = 24 * 60 * 60 // 24 hours in seconds

function getClientIp(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || req.headers.get('x-real-ip')
    || 'unknown'
}

/** Non-blocking: record a login attempt. Never throws. */
async function recordLoginAttempt(data: { username: string; shopId: string; ipAddress: string; success: boolean }) {
  try { await db.loginAttempt.create({ data }) } catch { /* table may not exist yet */ }
}

/** Non-blocking: count recent failed attempts. Returns 0 on any error. */
async function countRecentFailedAttempts(username: string, windowStart: Date): Promise<number> {
  try {
    return await db.loginAttempt.count({
      where: { username, success: false, createdAt: { gte: windowStart } },
    })
  } catch {
    return 0
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const parsed = loginSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.issues[0].message }, { status: 400 })
    }
    const { username, password, loginContext } = parsed.data

    const normalizedUsername = username.toLowerCase().trim()

    const user = await db.user.findUnique({
      where: { username: normalizedUsername },
      select: {
        id: true, username: true, passwordHash: true, fullName: true,
        role: true, ownerType: true, permissions: true, shopId: true,
        suspended: true, profilePhoto: true, email: true, phone: true,
      },
    })

    // Check rate limit (gracefully degrades if LoginAttempt table doesn't exist)
    const WINDOW_MINUTES = 15
    const windowStart = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000)

    let maxAttempts = 5
    if (user) {
      maxAttempts = (user.role === 'owner' || user.role === 'admin' || user.role === 'superadmin') ? 10 : 5
    }

    const recentAttempts = await countRecentFailedAttempts(normalizedUsername, windowStart)

    if (recentAttempts >= maxAttempts) {
      return NextResponse.json(
        { success: false, error: `Too many failed attempts. Please try again after ${WINDOW_MINUTES} minutes.` },
        { status: 429 }
      )
    }

    if (!user) {
      await recordLoginAttempt({ username: normalizedUsername, shopId: '', ipAddress: getClientIp(request), success: false })
      return NextResponse.json({ success: false, error: 'Invalid credentials' }, { status: 401 })
    }

    // Block owners from logging in via normal shop login
    if (user.role === 'owner' && loginContext !== 'owner') {
      return NextResponse.json({ success: false, error: 'Owners must use /ownerrx to login' }, { status: 403 })
    }

    // Block non-owners from using the owner login route
    if (user.role !== 'owner' && loginContext === 'owner') {
      return NextResponse.json({ success: false, error: 'This login page is for owners only' }, { status: 403 })
    }

    if (user.suspended) {
      return NextResponse.json({ success: false, error: 'Account suspended' }, { status: 403 })
    }

    const valid = await verifyPassword(password, user.passwordHash)
    if (!valid) {
      await recordLoginAttempt({ username: normalizedUsername, shopId: '', ipAddress: getClientIp(request), success: false })
      return NextResponse.json({ success: false, error: 'Invalid credentials' }, { status: 401 })
    }

    // Record successful login
    await recordLoginAttempt({ username: normalizedUsername, shopId: user.shopId || '', ipAddress: getClientIp(request), success: true })

    // Update lastLoginAt
    try {
      await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
    } catch { /* non-critical */ }

    // Log the login activity (non-blocking)
    try {
      await db.activityLog.create({
        data: {
          userId: user.id,
          shopId: user.shopId,
          action: 'user_login',
          details: `User ${user.fullName || user.username} logged in`,
        },
      })
    } catch {
      // Activity log is non-critical
    }

    // Generate a proper signed JWT token
    const token = await createToken({
      id: user.id,
      username: user.username,
      role: user.role,
      shopId: user.shopId,
      ownerType: user.ownerType,
    })

    const permissions = typeof user.permissions === 'string' ? JSON.parse(user.permissions) : user.permissions

    // Set token as httpOnly cookie — NOT returned in response body
    const response = NextResponse.json({
      success: true,
      data: {
        user: {
          id: user.id,
          username: user.username,
          fullName: user.fullName,
          role: user.role,
          ownerType: user.ownerType || 'full',
          permissions,
          shopId: user.shopId,
          suspended: user.suspended,
          profilePhoto: user.profilePhoto,
          email: user.email,
          phone: user.phone,
        },
      },
    })

    // Set httpOnly, Secure, SameSite=Lax cookie
    response.cookies.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: COOKIE_MAX_AGE,
    })

    return response
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    const stack = error instanceof Error ? error.stack : ''
    console.error('Login error:', msg, '\n', stack)
    return NextResponse.json({ success: false, error: `Server error: ${msg}` }, { status: 500 })
  }
}