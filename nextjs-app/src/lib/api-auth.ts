import { db } from '@/lib/db'
import { ensureColumns } from '@/lib/db-ensure-columns'
import { NextRequest } from 'next/server'
import { verifyJWT } from '@/lib/jwt'

const AUTH_COOKIE_NAME = 'sm_auth'

// ── In-memory auth cache: token → { user, expiresAt } ──
// Caches the authenticated user for 2 minutes per JWT token.
// This eliminates the DB lookup on every single API call.
const authCache = new Map<string, { user: Record<string, unknown>; expiresAt: number }>()
const AUTH_CACHE_TTL = 120_000 // 2 minutes

// Clean up expired entries every 2 minutes
setInterval(() => {
  const now = Date.now()
  for (const [key, val] of authCache) {
    if (val.expiresAt < now) authCache.delete(key)
  }
}, 2 * 60 * 1000)

// Ensure all required DB columns exist on first auth call (non-blocking)
ensureColumns()

/**
 * getTokenFromRequest — Extract JWT from httpOnly cookie.
 * Falls back to Authorization header for backward compatibility during migration.
 */
export function getTokenFromRequest(request: Request): string | null {
  // Primary: httpOnly cookie
  const cookieHeader = request.headers.get('cookie') || ''
  const cookies = parseCookies(cookieHeader)
  if (cookies[AUTH_COOKIE_NAME]) {
    return cookies[AUTH_COOKIE_NAME]
  }

  // Fallback: Authorization header (will be removed after full migration)
  const auth = request.headers.get('Authorization')
  if (auth?.startsWith('Bearer ')) {
    return auth.substring(7)
  }

  return null
}

/**
 * parseCookies — Simple cookie string parser.
 */
function parseCookies(cookieHeader: string): Record<string, string> {
  const cookies: Record<string, string> = {}
  if (!cookieHeader) return cookies
  cookieHeader.split(';').forEach((pair) => {
    const [key, ...rest] = pair.trim().split('=')
    if (key) {
      cookies[key] = rest.join('=')
    }
  })
  return cookies
}

/**
 * verifyToken — Verify JWT token and return payload.
 * Returns null if invalid/expired.
 */
export async function verifyToken(token: string | null): Promise<{ id: string; username: string; role: string; shopId?: string | null; ownerType?: string | null } | null> {
  if (!token) return null
  return verifyJWT(token)
}

/**
 * authenticate — Full authentication: verify JWT + lookup user in DB + check suspension.
 * Reads token from httpOnly cookie (or Authorization header as fallback).
 * Results are cached in-memory by JWT token for 2 minutes.
 * Returns full user object or null.
 */
export async function authenticate(request: NextRequest | Request) {
  const token = getTokenFromRequest(request)
  if (!token) return null

  // Check auth cache first
  const cached = authCache.get(token)
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user as any
  }

  const userData = await verifyToken(token)
  if (!userData) return null
  const user = await db.user.findUnique({
    where: { id: userData.id },
    select: {
      id: true, username: true, fullName: true, role: true, ownerType: true,
      permissions: true, shopId: true, suspended: true, profilePhoto: true,
      email: true, phone: true,
    },
  })
  if (!user || user.suspended) return null

  // Cache the result
  authCache.set(token, { user, expiresAt: Date.now() + AUTH_CACHE_TTL })
  return user
}

/**
 * invalidateAuthCache — Clear cached auth for a specific token or all tokens.
 * Call after password changes, suspension, or permission updates.
 */
export function invalidateAuthCache(token?: string) {
  if (token) {
    authCache.delete(token)
  } else {
    authCache.clear()
  }
}

/**
 * requireOwner — authenticates and ensures the user has role "owner".
 * Returns the full user object (including ownerType) so callers can
 * implement data isolation for sub-owners.
 */
export async function requireOwner(request: Request) {
  const token = getTokenFromRequest(request)
  const userData = await verifyToken(token)

  if (!userData) {
    return { error: Response.json({ error: 'Unauthorized' }, { status: 401 }), user: null }
  }

  const user = await db.user.findUnique({
    where: { id: userData.id },
    select: {
      id: true,
      username: true,
      role: true,
      ownerType: true,
      suspended: true,
      shopId: true,
      fullName: true,
    },
  })

  if (!user || user.suspended || user.role !== 'owner') {
    return { error: Response.json({ error: 'Forbidden: Owner access required' }, { status: 403 }), user: null }
  }

  return { error: null, user }
}

/**
 * getOwnerShopIds — returns the shop IDs that an owner (full or sub) is allowed to access.
 * Full owners get ALL shop IDs.
 * Sub owners get only the shops linked to them via ShopUser.
 */
export async function getOwnerShopIds(userId: string, ownerType: string): Promise<string[]> {
  if (ownerType === 'full') {
    const allShops = await db.shop.findMany({ select: { id: true } })
    return allShops.map((s) => s.id)
  }

  // Sub owner — only shops linked via ShopUser
  const links = await db.shopUser.findMany({
    where: { userId },
    select: { shopId: true },
  })
  return links.map((l) => l.shopId)
}

// ── In-memory cache for user shop access (avoids DB hit on every API call) ──
const shopAccessCache = new Map<string, { shopIds: Set<string>; expires: number }>()
const CACHE_TTL = 60_000 // 60 seconds

function cleanCache() {
  const now = Date.now()
  for (const [key, val] of shopAccessCache) {
    if (val.expires < now) shopAccessCache.delete(key)
  }
}

/**
 * getUserShopIds — Get all shop IDs a user has access to.
 * Checks: user.shopId + ShopUser links.
 * Results cached for 60s per user.
 */
export async function getUserShopIds(userId: string): Promise<string[]> {
  cleanCache()

  const cached = shopAccessCache.get(userId)
  if (cached && cached.expires > Date.now()) {
    return [...cached.shopIds]
  }

  const links = await db.shopUser.findMany({
    where: { userId },
    select: { shopId: true },
  })

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { shopId: true },
  })

  const shopIds = new Set<string>(links.map((l) => l.shopId))
  if (user?.shopId) shopIds.add(user.shopId) // Always include default shop

  shopAccessCache.set(userId, { shopIds, expires: Date.now() + CACHE_TTL })
  return [...shopIds] as string[]
}

/**
 * userHasShopAccess — Check if a user has access to a specific shop.
 * Owners always have access. Others need ShopUser link or matching shopId.
 * Uses cached shop IDs for performance.
 */
export async function userHasShopAccess(
  user: { id: string; role: string; shopId: string | null; ownerType?: string | null },
  shopId: string
): Promise<boolean> {
  // Owners and full-owner-type users always have access to all shops
  if (user.role === 'owner' && user.ownerType === 'full') return true

  // Check via cached ShopUser links
  const accessibleShopIds = await getUserShopIds(user.id)
  return accessibleShopIds.includes(shopId)
}

/**
 * invalidateShopAccessCache — Clear the shop access cache for a user
 * (call after linking/unlinking shops).
 */
export function invalidateShopAccessCache(userId?: string) {
  if (userId) {
    shopAccessCache.delete(userId)
  } else {
    shopAccessCache.clear()
  }
}