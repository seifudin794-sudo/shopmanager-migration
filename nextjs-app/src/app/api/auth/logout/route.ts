import { NextRequest, NextResponse } from 'next/server'
import { authenticate, getTokenFromRequest } from '@/lib/api-auth'
import { db } from '@/lib/db'
import { jwtVerify } from 'jose'
import { verifyJWT } from '@/lib/jwt'

const AUTH_COOKIE_NAME = 'sm_auth'

function getSecret(): Uint8Array {
  if (!process.env.AUTH_SECRET) throw new Error('AUTH_SECRET environment variable is not set')
  return new TextEncoder().encode(process.env.AUTH_SECRET)
}

export async function POST(req: NextRequest) {
  try {
    const user = await authenticate(req)

    // Always clear the cookie, even if user is not authenticated
    // This handles edge cases where the token expired but the cookie is still present
    const response = NextResponse.json({ success: true, message: 'Logged out' })

    // Clear the httpOnly auth cookie
    response.cookies.set(AUTH_COOKIE_NAME, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    })

    if (!user) {
      return response
    }

    // Extract the token to get its iat for revocation
    const token = getTokenFromRequest(req)
    if (!token) return response

    try {
      // Use verifyJWT which already checks revocation
      const payload = await verifyJWT(token)
      if (payload?.iat) {
        // Store revocation in DB — invalidates this specific token
        await db.tokenRevocation.create({
          data: {
            userId: user.id,
            tokenIat: payload.iat,
            reason: 'logout',
          },
        })
      }
    } catch {
      // Token was already invalid — still return success since cookie is cleared
    }

    return response
  } catch (error) {
    console.error('Logout error:', error)
    return NextResponse.json({ success: false, error: 'Logout failed' }, { status: 500 })
  }
}