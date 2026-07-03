#!/bin/sh
echo ">>> Running prisma db push..."
npx prisma db push --skip-generate --accept-data-loss 2>&1 || echo ">>> Warning: prisma db push issue, tables may already exist"
echo ">>> Starting Next.js server..."
exec node .next/standalone/server.js
