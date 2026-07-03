-- Add missing columns to existing tables
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "lastLoginAt" TIMESTAMP(3);

ALTER TABLE "CreditSale" ADD COLUMN IF NOT EXISTS "deposit" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "CreditSale" ADD COLUMN IF NOT EXISTS "depositPaymentMode" TEXT NOT NULL DEFAULT 'cash';

ALTER TABLE "DeletedItem" ADD COLUMN IF NOT EXISTS "permanentlyDeleted" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DeletedItem" ADD COLUMN IF NOT EXISTS "permanentlyDeletedAt" TIMESTAMP(3);
ALTER TABLE "DeletedItem" ADD COLUMN IF NOT EXISTS "permanentlyDeletedBy" TEXT NOT NULL DEFAULT '';
ALTER TABLE "DeletedItem" ADD COLUMN IF NOT EXISTS "permanentlyDeletedByName" TEXT NOT NULL DEFAULT '';

-- CreateTable: ReceiptCounter (per-shop, prefix-based sequential numbering)
CREATE TABLE IF NOT EXISTS "ReceiptCounter" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "prefix" TEXT NOT NULL DEFAULT '',
    "counter" INTEGER NOT NULL DEFAULT 0,
    "lastReset" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReceiptCounter_pkey" PRIMARY KEY ("id")
);

-- CreateTable: TokenRevocation (logout + password change invalidation)
CREATE TABLE IF NOT EXISTS "TokenRevocation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenIat" INTEGER NOT NULL,
    "reason" TEXT NOT NULL DEFAULT 'logout',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TokenRevocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable: LoginAttempt (DB-backed rate limiting)
CREATE TABLE IF NOT EXISTS "LoginAttempt" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "shopId" TEXT NOT NULL DEFAULT '',
    "ipAddress" TEXT NOT NULL DEFAULT '',
    "success" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex (IF NOT EXISTS for safety on re-runs)
CREATE UNIQUE INDEX IF NOT EXISTS "ReceiptCounter_shopId_key" ON "ReceiptCounter"("shopId");
CREATE INDEX IF NOT EXISTS "TokenRevocation_userId_tokenIat_idx" ON "TokenRevocation"("userId", "tokenIat");
CREATE INDEX IF NOT EXISTS "LoginAttempt_username_createdAt_idx" ON "LoginAttempt"("username", "createdAt");

-- AddForeignKey
ALTER TABLE "ReceiptCounter" ADD CONSTRAINT "ReceiptCounter_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;