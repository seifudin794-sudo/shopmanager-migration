/**
 * Simple in-memory response cache with TTL.
 * Not persistent across deploys — suitable for single-instance deployment.
 */

interface CacheEntry<T> {
  data: T
  expiresAt: number
}

const cache = new Map<string, CacheEntry<unknown>>()

// Clean up expired entries every 5 minutes
setInterval(() => {
  const now = Date.now()
  for (const [key, entry] of cache) {
    if (entry.expiresAt < now) cache.delete(key)
  }
}, 5 * 60 * 1000)

export function getCached<T>(key: string): T | null {
  const entry = cache.get(key)
  if (!entry) return null
  if (entry.expiresAt < Date.now()) {
    cache.delete(key)
    return null
  }
  return entry.data as T
}

export function setCache<T>(key: string, data: T, ttlMs: number = 30_000): void {
  cache.set(key, { data, expiresAt: Date.now() + ttlMs })
}

export function invalidateCache(pattern?: string): void {
  if (!pattern) {
    cache.clear()
    return
  }
  for (const key of cache.keys()) {
    if (key.includes(pattern)) cache.delete(key)
  }
}

export function cacheKey(shopId: string, ...parts: string[]): string {
  return `${shopId}:${parts.join(':')}`
}

/**
 * invalidateShopData — Clear ALL cached data for a shop (reports, dashboard, management, etc.)
 * Call this after any data mutation (create, update, delete) for a shop.
 * Since all keys start with `shopId:`, passing the shopId as pattern clears everything for that shop.
 */
export function invalidateShopData(shopId: string): void {
  invalidateCache(shopId)
}