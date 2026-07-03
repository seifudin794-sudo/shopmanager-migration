/**
 * Startup script: syncs missing DB columns/tables before the app starts.
 * Uses Prisma Client $executeRawUnsafe so no extra dependencies are needed.
 * Each statement uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS for safety.
 */
const { PrismaClient } = require('@prisma/client')

const SQL_STATEMENTS = [
  // User table
  `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "lastLoginAt" TIMESTAMP(3)`,

  // CreditSale table (fixes Reminders page)
  `ALTER TABLE "CreditSale" ADD COLUMN IF NOT EXISTS "deposit" DOUBLE PRECISION NOT NULL DEFAULT 0`,
  `ALTER TABLE "CreditSale" ADD COLUMN IF NOT EXISTS "depositPaymentMode" TEXT NOT NULL DEFAULT 'cash'`,

  // DeletedItem table (fixes Recovery Bin + Deleted History)
  `ALTER TABLE "DeletedItem" ADD COLUMN IF NOT EXISTS "permanentlyDeleted" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "DeletedItem" ADD COLUMN IF NOT EXISTS "permanentlyDeletedAt" TIMESTAMP(3)`,
  `ALTER TABLE "DeletedItem" ADD COLUMN IF NOT EXISTS "permanentlyDeletedBy" TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE "DeletedItem" ADD COLUMN IF NOT EXISTS "permanentlyDeletedByName" TEXT NOT NULL DEFAULT ''`,

  // Tables that might be missing entirely
  `CREATE TABLE IF NOT EXISTS "TokenRevocation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "tokenIat" INTEGER NOT NULL,
    "reason" TEXT NOT NULL DEFAULT 'logout',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,

  `CREATE TABLE IF NOT EXISTS "LoginAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL,
    "shopId" TEXT NOT NULL DEFAULT '',
    "ipAddress" TEXT NOT NULL DEFAULT '',
    "success" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,

  `CREATE TABLE IF NOT EXISTS "ReceiptCounter" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shopId" TEXT NOT NULL,
    "prefix" TEXT NOT NULL DEFAULT '',
    "counter" INTEGER NOT NULL DEFAULT 0,
    "lastReset" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,

  // Indexes
  `CREATE UNIQUE INDEX IF NOT EXISTS "ReceiptCounter_shopId_key" ON "ReceiptCounter"("shopId")`,
  `CREATE INDEX IF NOT EXISTS "TokenRevocation_userId_tokenIat_idx" ON "TokenRevocation"("userId", "tokenIat")`,
  `CREATE INDEX IF NOT EXISTS "LoginAttempt_username_createdAt_idx" ON "LoginAttempt"("username", "createdAt")`,

  // Foreign keys (safe to run — adds constraint only if it doesn't exist; errors are caught)
  `ALTER TABLE "ReceiptCounter" ADD CONSTRAINT "ReceiptCounter_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE`,
]

async function main() {
  const client = new PrismaClient()
  let ok = 0
  let skipped = 0

  try {
    console.log('[sync-schema] Starting DB schema sync...')

    for (const sql of SQL_STATEMENTS) {
      try {
        await client.$executeRawUnsafe(sql)
        ok++
      } catch (err) {
        // Expected: "already exists", "duplicate column", etc.
        const msg = err?.message || String(err)
        if (
          msg.includes('already exists') ||
          msg.includes('duplicate') ||
          msg.includes('relation') ||
          msg.includes('multiple primary')
        ) {
          skipped++
        } else {
          console.warn(`[sync-schema] Skipping (error): ${msg.slice(0, 120)}`)
          skipped++
        }
      }
    }

    console.log(`[sync-schema] Done. ${ok} applied, ${skipped} skipped.`)
  } finally {
    await client.$disconnect()
  }
}

main().catch((err) => {
  console.error('[sync-schema] Fatal error:', err?.message || err)
  process.exit(1)
})