import { db } from '@/lib/db'

/**
 * Purge deleted items older than 7 days from the Recovery Bin.
 * Also purges permanently deleted items older than 7 days (by permanentlyDeletedAt).
 * Call this from a cron job or scheduled task.
 */
export async function purgeExpiredDeletedItems() {
  const sevenDaysAgo = new Date()
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)

  try {
    // Purge normal deleted items (not permanently deleted) older than 7 days by deletedAt
    const normalResult = await db.deletedItem.deleteMany({
      where: {
        permanentlyDeleted: false,
        deletedAt: {
          lt: sevenDaysAgo,
        },
      },
    })

    // Purge permanently deleted items older than 7 days by permanentlyDeletedAt
    const permDeletedResult = await db.deletedItem.deleteMany({
      where: {
        permanentlyDeleted: true,
        permanentlyDeletedAt: {
          lt: sevenDaysAgo,
        },
      },
    })

    return { purged: normalResult.count + permDeletedResult.count, normalPurged: normalResult.count, permanentlyDeletedPurged: permDeletedResult.count }
  } catch (error) {
    console.error('[Recovery Bin] Failed to purge expired items:', error)
    return { purged: 0, error: 'Failed to purge' }
  }
}
