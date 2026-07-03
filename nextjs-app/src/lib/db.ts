import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

function createPrismaClient() {
  const url = process.env.DATABASE_URL || ''

  // Append connection pool limits for PostgreSQL
  const poolUrl = url.includes('postgresql')
    ? url + (url.includes('?') ? '&' : '?') + 'connection_limit=5&pool_timeout=10'
    : url

  return new PrismaClient({
    datasourceUrl: poolUrl || undefined,
    // log: ['query'], // Disabled to prevent query spam in console
  })
}

/**
 * Lazy-initializing Prisma client.
 * Defers PrismaClient construction to the first real property access
 * so that Next.js build-time analysis (which has no DATABASE_URL) never
 * triggers the constructor.
 */
let _db: PrismaClient | null = null

function getDb(): PrismaClient {
  if (!_db) {
    _db = globalForPrisma.prisma ?? createPrismaClient()
    if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = _db
  }
  return _db
}

export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    const instance = getDb()
    const value = (Reflect.get as any)(instance, prop, receiver)
    if (typeof value === 'function') return value.bind(instance)
    return value
  },
})