CREATE TABLE IF NOT EXISTS "ReceiptCounter" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shopId" TEXT NOT NULL,
    "prefix" TEXT NOT NULL DEFAULT '',
    "counter" INTEGER NOT NULL DEFAULT 0,
    "lastReset" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE IF NOT EXISTS "TokenRevocation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "tokenIat" INTEGER NOT NULL,
    "reason" TEXT NOT NULL DEFAULT 'logout',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "LoginAttempt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL,
    "shopId" TEXT NOT NULL DEFAULT '',
    "ipAddress" TEXT NOT NULL DEFAULT '',
    "success" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS "ReceiptCounter_shopId_key" ON "ReceiptCounter"("shopId");
CREATE INDEX IF NOT EXISTS "TokenRevocation_userId_tokenIat_idx" ON "TokenRevocation"("userId", "tokenIat");
CREATE INDEX IF NOT EXISTS "LoginAttempt_username_createdAt_idx" ON "LoginAttempt"("username", "createdAt");

ALTER TABLE "ReceiptCounter" ADD CONSTRAINT "ReceiptCounter_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;