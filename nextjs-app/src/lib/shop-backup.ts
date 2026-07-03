import { db } from '@/lib/db'
import { existsSync, mkdirSync } from 'fs'
import { join } from 'path'
import { writeFile, unlink } from 'fs/promises'

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface ShopBackupData {
  version: string
  shopId: string
  shopName: string
  exportedAt: string
  type: 'manual' | 'auto'
  shop: Record<string, unknown>
  shopModules: Record<string, unknown>[]
  users: Record<string, unknown>[]
  shopUsers: Record<string, unknown>[]
  stock: Record<string, unknown>[]
  sales: Record<string, unknown>[]
  saleEditHistory: Record<string, unknown>[]
  creditSales: Record<string, unknown>[]
  creditPayments: Record<string, unknown>[]
  creditSaleEditHistory: Record<string, unknown>[]
  cashCredits: Record<string, unknown>[]
  cashPayments: Record<string, unknown>[]
  cashCreditEditHistory: Record<string, unknown>[]
  suppliers: Record<string, unknown>[]
  supplierPayments: Record<string, unknown>[]
  stockPurchases: Record<string, unknown>[]
  stockPurchasePayments: Record<string, unknown>[]
  stockPurchaseEditHistory: Record<string, unknown>[]
  expenses: Record<string, unknown>[]
  usualExpenses: Record<string, unknown>[]
  stockHistory: Record<string, unknown>[]
  activityLog: Record<string, unknown>[]
  accountBalance: Record<string, unknown> | null
  accountTransactions: Record<string, unknown>[]
  paymentSummaryCorrections: Record<string, unknown>[]
  deletedItems: Record<string, unknown>[]
  stats: {
    totalSales: number
    totalStock: number
    totalCreditSales: number
    totalCashCredits: number
    totalSuppliers: number
    totalExpenses: number
    totalStockPurchases: number
    totalRecords: number
  }
}

export interface ExportResult {
  filename: string
  fileSize: string
  data: ShopBackupData
}

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

const BACKUP_VERSION = '1.0.0'

/** Lazy-evaluated so Turbopack doesn't trace process.cwd() at build time. */
function getBackupJsonDir(): string {
  return join(process.cwd(), 'backups', 'json')
}

// ─────────────────────────────────────────────────────────────────────────────
// Internal helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Ensure the JSON backup directory exists. */
function ensureBackupDir(): void {
  const dir = getBackupJsonDir()
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true })
  }
}

/** Format a Date as YYYY-MM-DD_HHmmss (local time). */
function formatTimestamp(date: Date): string {
  const y = date.getFullYear()
  const mo = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const h = String(date.getHours()).padStart(2, '0')
  const mi = String(date.getMinutes()).padStart(2, '0')
  const s = String(date.getSeconds()).padStart(2, '0')
  return `${y}-${mo}-${d}_${h}${mi}${s}`
}

/**
 * Detect whether a string looks like an ISO 8601 date produced by
 * `Date.prototype.toISOString()` (e.g. "2024-06-15T10:30:00.000Z").
 */
function isISODateString(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value)
}

/**
 * Recursively walk a plain object and convert every `Date` instance to an
 * ISO-8601 string so the result is JSON-serialisable.
 */
function serializeDates(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(obj)) {
    if (value instanceof Date) {
      result[key] = value.toISOString()
    } else if (Array.isArray(value)) {
      result[key] = value
    } else if (typeof value === 'object' && value !== null) {
      result[key] = serializeDates(value as Record<string, unknown>)
    } else {
      result[key] = value
    }
  }
  return result
}

/**
 * Recursively walk a plain object and convert ISO-8601 date strings back
 * to `Date` instances so Prisma can store them correctly.
 */
function deserializeDates(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === 'string' && isISODateString(value)) {
      result[key] = new Date(value)
    } else if (Array.isArray(value)) {
      result[key] = value
    } else if (typeof value === 'object' && value !== null) {
      result[key] = deserializeDates(value as Record<string, unknown>)
    } else {
      result[key] = value
    }
  }
  return result
}

/** Serialise an array of records, converting every Date to an ISO string. */
function serializeRecordArray(records: unknown[]): Record<string, unknown>[] {
  return (records as Record<string, unknown>[]).map((r) => serializeDates(r))
}

/** Deserialise an array of records, converting ISO strings back to Dates.
 *  Returns `any[]` because Prisma `createMany` expects specific input types
 *  that don't overlap with `Record<string, unknown>`.  The data was originally
 *  serialized from the same Prisma models, so the runtime shape is correct. */
function deserializeRecordArray(
  records: Record<string, unknown>[],
): any[] {
  return records.map((r) => deserializeDates(r))
}

// ─────────────────────────────────────────────────────────────────────────────
// EXPORT
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Export every record belonging to `shopId` as a single JSON blob.
 *
 * Returns the filename (written to disk), the human-readable file size,
 * and the full in-memory backup data object.
 */
export async function exportShopBackup(
  shopId: string,
  type: 'manual' | 'auto',
): Promise<ExportResult> {
  // ── Fetch shop ──────────────────────────────────────────────────────────
  const shop = await db.shop.findUniqueOrThrow({ where: { id: shopId } })

  // ── Parallel data fetches ──────────────────────────────────────────────
  const [
    shopModules,
    stock,
    sales,
    saleEditHistory,
    creditSales,
    creditPayments,
    creditSaleEditHistory,
    cashCredits,
    cashPayments,
    cashCreditEditHistory,
    suppliers,
    supplierPayments,
    stockPurchases,
    stockPurchasePayments,
    stockPurchaseEditHistory,
    expenses,
    usualExpenses,
    stockHistory,
    activityLog,
    accountBalance,
    accountTransactions,
    paymentSummaryCorrections,
    deletedItems,
    shopUserLinks,
  ] = await Promise.all([
    db.shopModule.findMany({ where: { shopId } }),
    db.stock.findMany({ where: { shopId } }),
    db.sale.findMany({ where: { shopId } }),
    db.saleEditHistory.findMany({
      where: { sale: { shopId } },
    }),
    db.creditSale.findMany({ where: { shopId } }),
    db.creditPayment.findMany({ where: { shopId } }),
    db.creditSaleEditHistory.findMany({
      where: { creditSale: { shopId } },
    }),
    db.cashCredit.findMany({ where: { shopId } }),
    db.cashPayment.findMany({ where: { shopId } }),
    db.cashCreditEditHistory.findMany({
      where: { cashCredit: { shopId } },
    }),
    db.supplier.findMany({ where: { shopId } }),
    db.supplierPayment.findMany({ where: { shopId } }),
    db.stockPurchase.findMany({ where: { shopId } }),
    db.stockPurchasePayment.findMany({ where: { shopId } }),
    db.stockPurchaseEditHistory.findMany({ where: { shopId } }),
    db.expense.findMany({ where: { shopId } }),
    db.usualExpense.findMany({ where: { shopId } }),
    db.stockHistory.findMany({ where: { shopId } }),
    db.activityLog.findMany({ where: { shopId } }),
    db.accountBalance.findUnique({ where: { shopId } }),
    db.accountTransaction.findMany({ where: { shopId } }),
    db.paymentSummaryCorrection.findMany({ where: { shopId } }),
    db.deletedItem.findMany({ where: { shopId } }),
    db.shopUser.findMany({ where: { shopId } }),
  ])

  // ── Users: merge direct + linked, deduplicate by id ────────────────────
  const directUsers = await db.user.findMany({ where: { shopId } })
  const linkedUserIds = shopUserLinks.map((l) => l.userId)
  const linkedUsers =
    linkedUserIds.length > 0
      ? await db.user.findMany({
          where: { id: { in: linkedUserIds } },
        })
      : []

  const userMap = new Map<string, Record<string, unknown>>()
  for (const u of [...directUsers, ...linkedUsers]) {
    userMap.set(u.id, serializeDates(u as unknown as Record<string, unknown>))
  }
  const users = Array.from(userMap.values())

  // ── Build stats ────────────────────────────────────────────────────────
  const totalSales = sales.length
  const totalStock = stock.length
  const totalCreditSales = creditSales.length
  const totalCashCredits = cashCredits.length
  const totalSuppliers = suppliers.length
  const totalExpenses = expenses.length
  const totalStockPurchases = stockPurchases.length
  const totalRecords =
    totalSales +
    totalStock +
    totalCreditSales +
    totalCashCredits +
    totalSuppliers +
    totalExpenses +
    totalStockPurchases +
    shopModules.length +
    users.length +
    shopUserLinks.length +
    saleEditHistory.length +
    creditPayments.length +
    creditSaleEditHistory.length +
    cashPayments.length +
    cashCreditEditHistory.length +
    supplierPayments.length +
    stockPurchasePayments.length +
    stockPurchaseEditHistory.length +
    usualExpenses.length +
    stockHistory.length +
    activityLog.length +
    accountTransactions.length +
    paymentSummaryCorrections.length +
    deletedItems.length +
    (accountBalance ? 1 : 0)

  // ── Assemble the backup object ─────────────────────────────────────────
  const now = new Date()
  const data: ShopBackupData = {
    version: BACKUP_VERSION,
    shopId,
    shopName: shop.name,
    exportedAt: now.toISOString(),
    type,
    shop: serializeDates(shop as unknown as Record<string, unknown>),
    shopModules: serializeRecordArray(shopModules),
    users,
    shopUsers: serializeRecordArray(shopUserLinks),
    stock: serializeRecordArray(stock),
    sales: serializeRecordArray(sales),
    saleEditHistory: serializeRecordArray(saleEditHistory),
    creditSales: serializeRecordArray(creditSales),
    creditPayments: serializeRecordArray(creditPayments),
    creditSaleEditHistory: serializeRecordArray(creditSaleEditHistory),
    cashCredits: serializeRecordArray(cashCredits),
    cashPayments: serializeRecordArray(cashPayments),
    cashCreditEditHistory: serializeRecordArray(cashCreditEditHistory),
    suppliers: serializeRecordArray(suppliers),
    supplierPayments: serializeRecordArray(supplierPayments),
    stockPurchases: serializeRecordArray(stockPurchases),
    stockPurchasePayments: serializeRecordArray(stockPurchasePayments),
    stockPurchaseEditHistory: serializeRecordArray(stockPurchaseEditHistory),
    expenses: serializeRecordArray(expenses),
    usualExpenses: serializeRecordArray(usualExpenses),
    stockHistory: serializeRecordArray(stockHistory),
    activityLog: serializeRecordArray(activityLog),
    accountBalance: accountBalance
      ? serializeDates(accountBalance as unknown as Record<string, unknown>)
      : null,
    accountTransactions: serializeRecordArray(accountTransactions),
    paymentSummaryCorrections: serializeRecordArray(paymentSummaryCorrections),
    deletedItems: serializeRecordArray(deletedItems),
    stats: {
      totalSales,
      totalStock,
      totalCreditSales,
      totalCashCredits,
      totalSuppliers,
      totalExpenses,
      totalStockPurchases,
      totalRecords,
    },
  }

  // ── Write JSON to disk ─────────────────────────────────────────────────
  const filename = `${shopId}_${formatTimestamp(now)}.json`
  ensureBackupDir()
  const filePath = join(getBackupJsonDir(), filename)
  const jsonBytes = Buffer.byteLength(JSON.stringify(data), 'utf-8')
  const fileSize = `${(jsonBytes / 1024).toFixed(1)} KB`

  await writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8')

  return { filename, fileSize, data }
}

// ─────────────────────────────────────────────────────────────────────────────
// IMPORT (restore)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Restore (import) a full shop backup.
 *
 * 1. Deletes every existing record belonging to `shopId` in reverse
 *    dependency order (children first, parents last).
 * 2. Re-inserts all records from the backup data in forward order.
 *
 * The Shop record itself is updated (never deleted) to preserve the row.
 * Users are updated in-place (never deleted) to preserve auth sessions.
 * AccountBalance uses upsert.
 * ShopUser links are deleted + recreated.
 */
export async function importShopBackup(
  shopId: string,
  data: ShopBackupData,
): Promise<void> {
  // ── Phase 1: DELETE in reverse dependency order ───────────────────────
  //    Children (leaf nodes) first, then parents.

  // Edit-histories & payments that don't have a direct shopId column —
  // we must look up the parent IDs first so we can target them.
  const [saleIds, creditSaleIds, cashCreditIds] = await Promise.all([
    db.sale
      .findMany({ where: { shopId }, select: { id: true } })
      .then((rows) => rows.map((r) => r.id)),
    db.creditSale
      .findMany({ where: { shopId }, select: { id: true } })
      .then((rows) => rows.map((r) => r.id)),
    db.cashCredit
      .findMany({ where: { shopId }, select: { id: true } })
      .then((rows) => rows.map((r) => r.id)),
  ])

  // Leaf-level children (no further children of their own)
  await Promise.all([
    // Edit histories (no shopId — delete by parent ID)
    ...(saleIds.length > 0
      ? [db.saleEditHistory.deleteMany({ where: { saleId: { in: saleIds } } })]
      : []),
    ...(creditSaleIds.length > 0
      ? [
          db.creditSaleEditHistory.deleteMany({
            where: { creditSaleId: { in: creditSaleIds } },
          }),
        ]
      : []),
    ...(cashCreditIds.length > 0
      ? [
          db.cashCreditEditHistory.deleteMany({
            where: { cashCreditId: { in: cashCreditIds } },
          }),
        ]
      : []),

    // Payment children that DO have shopId
    db.creditPayment.deleteMany({ where: { shopId } }),
    db.cashPayment.deleteMany({ where: { shopId } }),
    db.supplierPayment.deleteMany({ where: { shopId } }),
    db.stockPurchasePayment.deleteMany({ where: { shopId } }),

    // Other leaf-level records with shopId
    db.stockPurchaseEditHistory.deleteMany({ where: { shopId } }),
    db.stockHistory.deleteMany({ where: { shopId } }),
    db.accountTransaction.deleteMany({ where: { shopId } }),
    db.activityLog.deleteMany({ where: { shopId } }),
    db.paymentSummaryCorrection.deleteMany({ where: { shopId } }),
    db.deletedItem.deleteMany({ where: { shopId } }),
  ])

  // Mid-level records (have children that were just deleted)
  await Promise.all([
    db.sale.deleteMany({ where: { shopId } }),
    db.creditSale.deleteMany({ where: { shopId } }),
    db.cashCredit.deleteMany({ where: { shopId } }),
    db.stockPurchase.deleteMany({ where: { shopId } }),
    db.expense.deleteMany({ where: { shopId } }),
    db.usualExpense.deleteMany({ where: { shopId } }),
    db.supplier.deleteMany({ where: { shopId } }),
    db.stock.deleteMany({ where: { shopId } }),
  ])

  // Top-level shop-adjacent records
  await Promise.all([
    db.shopModule.deleteMany({ where: { shopId } }),
    db.shopUser.deleteMany({ where: { shopId } }),
    db.accountBalance.deleteMany({ where: { shopId } }),
  ])

  // ── Phase 2: INSERT in forward dependency order ───────────────────────
  //    Parents first, then children.

  // 1. Shop itself — update, never delete
  const shopData = deserializeDates(data.shop)
  // Remove auto-generated fields that shouldn't be overwritten
  const { id: _shopId, createdAt: _sc, updatedAt: _su, ...shopFields } = shopData
  void _shopId
  void _sc
  void _su
  await db.shop.update({
    where: { id: shopId },
    data: shopFields as Record<string, unknown>,
  })

  // 2. Shop modules
  if (data.shopModules.length > 0) {
    const modules = deserializeRecordArray(data.shopModules)
    await db.shopModule.createMany({ data: modules })
  }

  // 3. ShopUser links
  if (data.shopUsers.length > 0) {
    const links = deserializeRecordArray(data.shopUsers)
    await db.shopUser.createMany({ data: links })
  }

  // 4. Users — update existing, create missing (preserve auth / sessions)
  if (data.users.length > 0) {
    const users = deserializeRecordArray(data.users)
    for (const user of users) {
      const { id, createdAt: _uc, updatedAt: _uu, ...fields } = user
      void _uc
      void _uu

      const existing = await db.user.findUnique({ where: { id: id as string }, select: { id: true } })
      if (existing) {
        // Update shop-related fields; keep passwordHash from backup (full restore)
        await db.user.update({
          where: { id: id as string },
          data: fields,
        })
      } else {
        await db.user.create({
          data: { ...fields, id: id as string },
        })
      }
    }
  }

  // 5. Stock (parent of Sale, StockHistory)
  if (data.stock.length > 0) {
    const records = deserializeRecordArray(data.stock)
    await db.stock.createMany({ data: records })
  }

  // 6. Sales
  if (data.sales.length > 0) {
    const records = deserializeRecordArray(data.sales)
    await db.sale.createMany({ data: records })
  }

  // 7. Sale edit history
  if (data.saleEditHistory.length > 0) {
    const records = deserializeRecordArray(data.saleEditHistory)
    await db.saleEditHistory.createMany({ data: records })
  }

  // 8. Credit sales
  if (data.creditSales.length > 0) {
    const records = deserializeRecordArray(data.creditSales)
    await db.creditSale.createMany({ data: records })
  }

  // 9. Credit sale edit history
  if (data.creditSaleEditHistory.length > 0) {
    const records = deserializeRecordArray(data.creditSaleEditHistory)
    await db.creditSaleEditHistory.createMany({ data: records })
  }

  // 10. Credit payments
  if (data.creditPayments.length > 0) {
    const records = deserializeRecordArray(data.creditPayments)
    await db.creditPayment.createMany({ data: records })
  }

  // 11. Cash credits
  if (data.cashCredits.length > 0) {
    const records = deserializeRecordArray(data.cashCredits)
    await db.cashCredit.createMany({ data: records })
  }

  // 12. Cash credit edit history
  if (data.cashCreditEditHistory.length > 0) {
    const records = deserializeRecordArray(data.cashCreditEditHistory)
    await db.cashCreditEditHistory.createMany({ data: records })
  }

  // 13. Cash payments
  if (data.cashPayments.length > 0) {
    const records = deserializeRecordArray(data.cashPayments)
    await db.cashPayment.createMany({ data: records })
  }

  // 14. Suppliers
  if (data.suppliers.length > 0) {
    const records = deserializeRecordArray(data.suppliers)
    await db.supplier.createMany({ data: records })
  }

  // 15. Supplier payments
  if (data.supplierPayments.length > 0) {
    const records = deserializeRecordArray(data.supplierPayments)
    await db.supplierPayment.createMany({ data: records })
  }

  // 16. Stock purchases
  if (data.stockPurchases.length > 0) {
    const records = deserializeRecordArray(data.stockPurchases)
    await db.stockPurchase.createMany({ data: records })
  }

  // 17. Stock purchase edit history
  if (data.stockPurchaseEditHistory.length > 0) {
    const records = deserializeRecordArray(data.stockPurchaseEditHistory)
    await db.stockPurchaseEditHistory.createMany({ data: records })
  }

  // 18. Stock purchase payments
  if (data.stockPurchasePayments.length > 0) {
    const records = deserializeRecordArray(data.stockPurchasePayments)
    await db.stockPurchasePayment.createMany({ data: records })
  }

  // 19. Stock history
  if (data.stockHistory.length > 0) {
    const records = deserializeRecordArray(data.stockHistory)
    await db.stockHistory.createMany({ data: records })
  }

  // 20. Expenses
  if (data.expenses.length > 0) {
    const records = deserializeRecordArray(data.expenses)
    await db.expense.createMany({ data: records })
  }

  // 21. Usual expenses
  if (data.usualExpenses.length > 0) {
    const records = deserializeRecordArray(data.usualExpenses)
    await db.usualExpense.createMany({ data: records })
  }

  // 22. Activity log
  if (data.activityLog.length > 0) {
    const records = deserializeRecordArray(data.activityLog)
    await db.activityLog.createMany({ data: records })
  }

  // 23. Account balance — upsert (create or update)
  if (data.accountBalance) {
    const abData = deserializeDates(data.accountBalance)
    const { id: _abId, updatedAt: _abu, ...abFields } = abData
    void _abId
    void _abu
    await db.accountBalance.upsert({
      where: { shopId },
      update: abFields as Record<string, unknown>,
      create: {
        ...(abFields as Record<string, unknown>),
        shopId,
      },
    })
  }

  // 24. Account transactions
  if (data.accountTransactions.length > 0) {
    const records = deserializeRecordArray(data.accountTransactions)
    await db.accountTransaction.createMany({ data: records })
  }

  // 25. Payment summary corrections
  if (data.paymentSummaryCorrections.length > 0) {
    const records = deserializeRecordArray(data.paymentSummaryCorrections)
    await db.paymentSummaryCorrection.createMany({ data: records })
  }

  // 26. Deleted items (recovery bin)
  if (data.deletedItems.length > 0) {
    const records = deserializeRecordArray(data.deletedItems)
    await db.deletedItem.createMany({ data: records })
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CLEANUP
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Delete Backup records (and their associated files on disk) that are older
 * than `daysToKeep` days for the given shop.
 *
 * Also removes orphaned BackupActivity rows that reference the deleted
 * backups.
 *
 * @returns The number of Backup records deleted.
 */
export async function deleteOldBackups(
  shopId: string,
  daysToKeep: number = 7,
): Promise<number> {
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - daysToKeep)

  // 1. Find old backup records
  const oldBackups = await db.backup.findMany({
    where: { shopId, date: { lt: cutoff } },
  })

  if (oldBackups.length === 0) return 0

  const backupIds = oldBackups.map((b) => b.id)

  // 2. Delete associated BackupActivity records first (children)
  await db.backupActivity.deleteMany({
    where: { backupId: { in: backupIds } },
  })

  // 3. Delete files from disk (both old-style .db and new-style .json)
  const baseBackupDir = join(process.cwd(), 'backups')
  const jsonDir = getBackupJsonDir()
  const deleteFileOps = oldBackups.map(async (backup) => {
    // Try the standard backup dir (for .db files)
    const dbPath = join(baseBackupDir, backup.filename)
    if (existsSync(dbPath)) {
      await unlink(dbPath).catch(() => {})
    }
    // Try the JSON sub-dir (for .json exports)
    const jsonPath = join(jsonDir, backup.filename)
    if (existsSync(jsonPath)) {
      await unlink(jsonPath).catch(() => {})
    }
  })
  await Promise.all(deleteFileOps)

  // 4. Delete the Backup records themselves
  const result = await db.backup.deleteMany({
    where: { id: { in: backupIds } },
  })

  return result.count
}