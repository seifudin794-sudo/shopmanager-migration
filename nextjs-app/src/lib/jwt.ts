import { SignJWT, jwtVerify } from 'jose'

// ─── Production startup check ───
if (process.env.NODE_ENV === 'production' && process.env.AUTH_SECRET === 'your-secret-key-here-change-in-production') {
  throw new Error('CRITICAL: AUTH_SECRET is still set to the default placeholder. Change it in .env before deploying to production.')
}

// ─── Types ───
interface JWTPayload {
  id: string
  username: string
  role: string
  shopId?: string | null
  ownerType?: string | null
}

// Secret key — required from env, no fallback
function getSecret(): Uint8Array {
  if (!process.env.AUTH_SECRET) throw new Error('AUTH_SECRET environment variable is not set')
  return new TextEncoder().encode(process.env.AUTH_SECRET)
}

// Token expiry: 24 hours
const TOKEN_EXPIRY = '24h'

/**
 * Create a signed JWT token for an authenticated user.
 * This replaces the insecure base64-encoded token.
 */
export async function createToken(payload: {
  id: string
  username: string
  role: string
  shopId?: string | null
  ownerType?: string | null
}): Promise<string> {
  const secret = getSecret()
  const jti = crypto.randomUUID()
  const token = await new SignJWT({
    jti,
    id: payload.id,
    username: payload.username,
    role: payload.role,
    shopId: payload.shopId || null,
    ownerType: payload.ownerType || null,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(TOKEN_EXPIRY)
    .sign(secret)
  return token
}

/**
 * Verify a JWT token and return the payload.
 * Returns null if token is invalid, expired, or revoked.
 */
export async function verifyJWT(token: string): Promise<{
  id: string
  username: string
  role: string
  shopId?: string | null
  ownerType?: string | null
  jti?: string
  iat?: number
  exp?: number
} | null> {
  try {
    const secret = getSecret()
    const { payload } = await jwtVerify(token, secret)

    // Check if ALL tokens were revoked (password change, security event)
    try {
      const { db } = await import('@/lib/db')
      const globalRevocation = await db.tokenRevocation.findFirst({
        where: {
          userId: payload.id as string,
          tokenIat: 0,
          createdAt: { gte: new Date((payload.iat as number) * 1000) },
        },
      })
      if (globalRevocation) return null

      // Check if this specific token was revoked (logout)
      const specificRevocation = await db.tokenRevocation.findFirst({
        where: {
          userId: payload.id as string,
          tokenIat: payload.iat as number,
        },
      })
      if (specificRevocation) return null
    } catch {
      // If DB check fails, allow the token (fail open for availability)
    }

    return payload as unknown as JWTPayload & { jti?: string; iat?: number; exp?: number }
  } catch {
    return null
  }
}