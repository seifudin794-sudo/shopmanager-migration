import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'

function getBackupDirs(): string[] {
  return [
    join(process.cwd(), 'backups'),
    join(process.cwd(), 'backups', 'json'),
  ]
}

// GET /api/shop/management/backup/download?shopId=xxx&backupId=xxx — download a backup file
export async function GET(req: NextRequest) {
  try {
    const user = await authenticate(req)
    if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    const shopId = req.nextUrl.searchParams.get('shopId')
    if (!shopId) return NextResponse.json({ success: false, error: 'shopId required' }, { status: 400 })

    if (!await userHasShopAccess(user, shopId)) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const backupId = req.nextUrl.searchParams.get('backupId')
    if (!backupId) return NextResponse.json({ success: false, error: 'backupId required' }, { status: 400 })

    // Find the backup record
    const backup = await db.backup.findUnique({ where: { id: backupId } })
    if (!backup) {
      return NextResponse.json({ success: false, error: 'Backup not found' }, { status: 404 })
    }

    if (backup.shopId !== shopId) {
      return NextResponse.json({ success: false, error: 'Backup does not belong to this shop' }, { status: 403 })
    }

    // Find the backup file (check both directories)
    let backupFilePath = ''
    for (const dir of getBackupDirs()) {
      const p = join(dir, backup.filename)
      if (existsSync(p)) {
        backupFilePath = p
        break
      }
    }

    if (!backupFilePath) {
      return NextResponse.json({ success: false, error: 'Backup file not found on disk' }, { status: 404 })
    }

    // Read the JSON file
    const fileBuffer = readFileSync(backupFilePath)

    // Fetch full user name
    let performedByName = user.username || ''
    try {
      const dbUser = await db.user.findUnique({ where: { id: user.id } })
      if (dbUser) performedByName = dbUser.fullName || dbUser.username || ''
    } catch { /* non-critical */ }

    // Record the download activity
    await db.backupActivity.create({
      data: {
        shopId,
        backupId: backup.id,
        action: 'download',
        performedBy: user.id || '',
        performedByName,
        date: new Date(),
      },
    })

    // Log to activity log
    try {
      await db.activityLog.create({
        data: {
          shopId,
          userId: user.id || '',
          action: 'backup_downloaded',
          details: `Downloaded backup: ${backup.filename}`,
        },
      })
    } catch {
      // Non-critical
    }

    // Return the file as a JSON download
    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': `attachment; filename="${backup.filename}"`,
        'Content-Length': fileBuffer.length.toString(),
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    console.error('Download backup error:', error)
    return NextResponse.json({ success: false, error: 'Failed to download backup' }, { status: 500 })
  }
}