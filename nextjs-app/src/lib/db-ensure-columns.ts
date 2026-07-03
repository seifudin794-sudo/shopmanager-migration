/**
 * db-ensure-columns.ts
 *
 * Runs once on first call to guarantee that columns added after the
 * initial migration exist in the PostgreSQL database.
 *
 * This is a safety-net for deployments where `prisma db push` in the
 * Dockerfile CMD may fail silently (swallowed by `|| true`).
 *
 * Uses its own PrismaClient to avoid circular imports with db.ts.
 */

import { PrismaClient } from '@prisma/client'

let _ensured = false
let _client: PrismaClient | null = null

function getClient(): PrismaClient {
  if (!_client) {
    _client = new PrismaClient()
  }
  return _client
}

export async function ensureColumns(): Promise<void> {
  if (_ensured) return
  _ensured = true

  try {
    const client = getClient()
    await client.$executeRawUnsafe(`
      -- CreditSale: deposit-related columns
      ALTER TABLE "CreditSale" ADD COLUMN IF NOT EXISTS "depositPaymentMode" TEXT NOT NULL DEFAULT 'cash';

      -- DeletedItem: permanent deletion tracking
      ALTER TABLE "DeletedItem" ADD COLUMN IF NOT EXISTS "permanentlyDeleted" BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE "DeletedItem" ADD COLUMN IF NOT EXISTS "permanentlyDeletedAt" TIMESTAMP(3);
      ALTER TABLE "DeletedItem" ADD COLUMN IF NOT EXISTS "permanentlyDeletedBy" TEXT NOT NULL DEFAULT '';
      ALTER TABLE "DeletedItem" ADD COLUMN IF NOT EXISTS "permanentlyDeletedByName" TEXT NOT NULL DEFAULT '';

      -- User: login tracking
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "lastLoginAt" TIMESTAMP(3);
    `)
    console.log('[db-ensure-columns] All required columns verified.')
  } catch (err) {
    console.error('[db-ensure-columns] Error ensuring columns:', err)
    // Do NOT throw — allow the app to continue
  }
}