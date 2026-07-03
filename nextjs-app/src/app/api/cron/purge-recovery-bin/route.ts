import { NextResponse } from 'next/server'
import { purgeExpiredDeletedItems } from '@/lib/recovery-purge'

/**
 * Cron endpoint to purge expired Recovery Bin items (> 7 days old).
 * Call with: GET /api/cron/purge-recovery-bin
 * Can be triggered by external cron service or Vercel Cron.
 */
export async function GET(request: Request) {
  const secret = request.headers.get('x-cron-secret')
  if (secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const result = await purgeExpiredDeletedItems()
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    console.error('Cron purge-recovery-bin error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
