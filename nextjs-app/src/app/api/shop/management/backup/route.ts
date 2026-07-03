import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'
import { exportShopBackup, importShopBackup, deleteOldBackups, type ShopBackupData } from '@/lib/shop-backup'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'

// GET /api/shop/management/backup?shopId=xxx&all=true — list backups (last 7 days, or all)
export async function GET(req: NextRequest) {
  try {
    const user = await authenticate(req)
    if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    const shopId = req.nextUrl.searchParams.get('shopId')
    if (!shopId) return NextResponse.json({ success: false, error: 'shopId required' }, { status: 400 })

    if (!await userHasShopAccess(user, shopId)) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const includeAll = req.nextUrl.searchParams.get('all') === 'true'
    const mode = req.nextUrl.searchParams.get('mode') // 'activity' to fetch activity log

    // ── Fetch backup activity log (last 7 days) ──
    if (mode === 'activity') {
      const sevenDaysAgo = new Date()
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)

      const activities = await db.backupActivity.findMany({
        where: { shopId, date: { gte: sevenDaysAgo } },
        orderBy: { date: 'desc' },
        include: { backup: { select: { filename: true, fileSize: true, date: true, type: true } } },
      })

      const recentBackups = await db.backup.findMany({
        where: { shopId, date: { gte: sevenDaysAgo } },
        orderBy: { date: 'desc' },
      })

      const combinedActivities = [
        ...recentBackups.map((b) => ({
          id: `create-${b.id}`,
          action: 'create' as const,
          filename: b.filename,
          fileSize: b.fileSize,
          type: b.type || 'manual',
          backupDate: b.date.toISOString(),
          performedBy: b.createdBy,
          performedByName: b.createdByName || 'System',
          date: b.date.toISOString(),
        })),
        ...activities.map((a) => ({
          id: a.id,
          action: a.action,
          filename: a.backup?.filename || '',
          fileSize: a.backup?.fileSize || '',
          type: a.backup?.type || 'manual',
          backupDate: a.backup?.date?.toISOString() || '',
          performedBy: a.performedBy,
          performedByName: a.performedByName || 'Unknown',
          date: a.date.toISOString(),
        })),
      ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

      const groupedByDay: Record<string, typeof combinedActivities> = {}
      for (const act of combinedActivities) {
        const dayKey = new Date(act.date).toISOString().split('T')[0]
        if (!groupedByDay[dayKey]) groupedByDay[dayKey] = []
        groupedByDay[dayKey].push(act)
      }

      return NextResponse.json({ success: true, data: combinedActivities, grouped: groupedByDay })
    }

    // ── Fetch backup list (last 7 days by default, or all) ──
    const sevenDaysAgo = new Date()
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)

    const backups = await db.backup.findMany({
      where: includeAll ? { shopId } : { shopId, date: { gte: sevenDaysAgo } },
      orderBy: { date: 'desc' },
    })

    const allBackups = backups.map((b) => ({
      id: b.id,
      filename: b.filename,
      fileSize: b.fileSize,
      type: b.type || 'manual',
      date: b.date.toISOString(),
      createdByName: b.createdByName || undefined,
    }))

    return NextResponse.json({ success: true, data: allBackups })
  } catch (error) {
    console.error('List backups error:', error)
    return NextResponse.json({ success: false, error: 'Failed to list backups' }, { status: 500 })
  }
}

// POST /api/shop/management/backup?shopId=xxx — create a new per-shop JSON backup
export async function POST(req: NextRequest) {
  try {
    const user = await authenticate(req)
    if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    const shopId = req.nextUrl.searchParams.get('shopId')
    if (!shopId) return NextResponse.json({ success: false, error: 'shopId required' }, { status: 400 })

    if (!await userHasShopAccess(user, shopId)) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    if (!hasPermission(user, 'backup_database') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'Forbidden: backup permission required' }, { status: 403 })
    }

    let recordedBy = ''
    let recordedByName = ''

    try {
      const body = await req.json()
      recordedBy = body.recordedBy || ''
      recordedByName = body.recordedByName || ''
    } catch {
      // No body — that's okay
    }

    // Export shop data as JSON (saved to disk by the library)
    const { filename, fileSize, data: backupData } = await exportShopBackup(shopId, 'manual')

    // Save backup record to DB
    const backupRecord = await db.backup.create({
      data: {
        shopId,
        filename,
        fileSize,
        type: 'manual',
        date: new Date(),
        createdBy: recordedBy,
        createdByName: recordedByName,
      },
    })

    // Clean up old backups (older than 7 days)
    await deleteOldBackups(shopId, 7)

    return NextResponse.json({
      success: true,
      data: {
        id: backupRecord.id,
        filename,
        fileSize,
        type: 'manual',
        date: new Date().toISOString(),
        stats: backupData.stats,
      },
      message: 'Backup created successfully',
    })
  } catch (error) {
    console.error('Create backup error:', error)
    return NextResponse.json({ success: false, error: 'Failed to create backup' }, { status: 500 })
  }
}

// PATCH /api/shop/management/backup?shopId=xxx — restore from per-shop JSON backup
export async function PATCH(req: NextRequest) {
  try {
    const user = await authenticate(req)
    if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    // Restore is owner-only
    if (user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'Forbidden: owner access required for restore' }, { status: 403 })
    }

    const shopId = req.nextUrl.searchParams.get('shopId')
    if (!shopId) return NextResponse.json({ success: false, error: 'shopId required' }, { status: 400 })

    if (!await userHasShopAccess(user, shopId)) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const body = await req.json()
    const { backupId } = body

    if (!backupId) {
      return NextResponse.json({ success: false, error: 'backupId required' }, { status: 400 })
    }

    // Find the backup record
    const backup = await db.backup.findUnique({ where: { id: backupId } })
    if (!backup) {
      return NextResponse.json({ success: false, error: 'Backup not found' }, { status: 404 })
    }

    if (backup.shopId !== shopId) {
      return NextResponse.json({ success: false, error: 'Backup does not belong to this shop' }, { status: 403 })
    }

    // Find the JSON backup file (try both backups/ and backups/json/)
    const possiblePaths = [
      join(/*turbopackIgnore: true*/ process.cwd(), 'backups', backup.filename),
      join(/*turbopackIgnore: true*/ process.cwd(), 'backups', 'json', backup.filename),
    ]

    let backupFilePath = ''
    for (const p of possiblePaths) {
      if (existsSync(p)) {
        backupFilePath = p
        break
      }
    }

    if (!backupFilePath) {
      return NextResponse.json({ success: false, error: 'Backup file not found on disk' }, { status: 404 })
    }

    // Read and parse the JSON backup
    const raw = readFileSync(backupFilePath, 'utf-8')
    const backupData = JSON.parse(raw) as ShopBackupData

    // Restore the shop data
    await importShopBackup(shopId, backupData)

    // Fetch full user name
    let performedByName = user.username || ''
    try {
      const dbUser = await db.user.findUnique({ where: { id: user.id } })
      if (dbUser) performedByName = dbUser.fullName || dbUser.username || ''
    } catch { /* non-critical */ }

    // Record the restore activity
    await db.backupActivity.create({
      data: {
        shopId,
        backupId: backup.id,
        action: 'restore',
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
          action: 'backup_restored',
          details: `Restored backup from ${backup.date.toISOString()} (file: ${backup.filename})`,
        },
      })
    } catch {
      // Non-critical
    }

    return NextResponse.json({
      success: true,
      message: 'Backup restored successfully. The page will reload to apply changes.',
    })
  } catch (error) {
    console.error('Restore backup error:', error)
    return NextResponse.json({ success: false, error: 'Failed to restore backup' }, { status: 500 })
  }
}