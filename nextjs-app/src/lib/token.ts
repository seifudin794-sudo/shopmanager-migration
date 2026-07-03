import crypto from 'crypto'

/**
 * Token utility for creating and verifying signed tokens.
 *
 * Uses HMAC-SHA256 to prevent token forgery. Even though the payload
 * is base64-encoded (not a proper JWT), the HMAC signature ensures
 * the token cannot be tampered with.
 *
 * Token format: base64(payload).base64(signature)
 *   - payload: { id, username, role, ownerType, exp }
 *   - signature: HMAC-SHA256(payload, SECRET)
 */

const TOKEN_SECRET = process.env.TOKEN_SECRET || 'sm_token_secret_change_in_production_v1'
const TOKEN_EXPIRY_MS = 24 * 60 * 60 * 1000 // 24 hours

export interface TokenPayload {
  id: string
  username: string
  role: string
  ownerType?: string
  exp: number
}

/**
 * Create a signed token from user data.
 */
export function createToken(payload: Omit<TokenPayload, 'exp'>): string {
  const tokenPayload: TokenPayload = {
    ...payload,
    exp: Date.now() + TOKEN_EXPIRY_MS,
  }

  const payloadStr = JSON.stringify(tokenPayload)
  const payloadB64 = Buffer.from(payloadStr).toString('base64url')
  const signature = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(payloadB64)
    .digest('base64url')

  return `${payloadB64}.${signature}`
}

/**
 * Verify a signed token. Returns null if invalid, expired, or tampered.
 */
export function verifySignedToken(token: string | null): TokenPayload | null {
  if (!token) return null

  try {
    const dotIndex = token.indexOf('.')
    if (dotIndex === -1) {
      // Legacy unsigned token — reject for security
      return null
    }

    const payloadB64 = token.substring(0, dotIndex)
    const signatureB64 = token.substring(dotIndex + 1)

    // Verify HMAC signature
    const expectedSig = crypto
      .createHmac('sha256', TOKEN_SECRET)
      .update(payloadB64)
      .digest('base64url')

    // Constant-time comparison to prevent timing attacks
    if (!crypto.timingSafeEqual(Buffer.from(signatureB64), Buffer.from(expectedSig))) {
      return null
    }

    // Decode payload
    const payloadStr = Buffer.from(payloadB64, 'base64').toString()
    const payload: TokenPayload = JSON.parse(payloadStr)

    // Check expiration
    if (payload.exp && payload.exp < Date.now()) {
      return null
    }

    return payload
  } catch {
    return null
  }
}
