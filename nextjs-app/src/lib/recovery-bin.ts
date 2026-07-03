import { db } from '@/lib/db'

/**
 * Snapshots a record (plus optional children) into the DeletedItem table before a hard delete.
 * Call this BEFORE db.xxx.delete() in every delete handler.
 */
export async function snapshotForRecovery(params: {
  shopId: string
  recordType: 'sale' | 'stock' | 'expense' | 'stock_purchase' | 'credit_sale' | 'cash_credit'
  recordId: string
  recordData: Record<string, unknown>
  deletedBy: string
  deletedByName: string
}) {
  const { shopId, recordType, recordId, recordData, deletedBy, deletedByName } = params
  await db.deletedItem.create({
    data: {
      shopId,
      recordType,
      recordId,
      recordData: JSON.stringify(recordData),
      deletedBy,
      deletedByName,
    },
  })
}
