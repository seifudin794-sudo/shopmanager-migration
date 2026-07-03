import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner } from '@/lib/api-auth'
import { exec } from 'child_process'
import { promisify } from 'util'
import path from 'path'
import fs from 'fs'

const execAsync = promisify(exec)

export async function GET(request: Request) {
  const { error, user } = await requireOwner(request)
  if (error || !user) return error

  try {
    // Get database file stats
    const dbPath = path.join(process.cwd(), 'db', 'custom.db')
    let dbSize = '0 MB'
    try {
      const stats = fs.statSync(dbPath)
      dbSize = (stats.size / (1024 * 1024)).toFixed(2) + ' MB'
    } catch {
      dbSize = 'Unknown'
    }

    // Count tables (approximate from model names)
    const tableCount = 14 // Based on schema models

    // Calculate uptime
    const uptimeMs = process.uptime() * 1000
    const days = Math.floor(process.uptime() / 86400)
    const hours = Math.floor((process.uptime() % 86400) / 3600)
    const minutes = Math.floor((process.uptime() % 3600) / 60)
    const uptimeStr = `${days}d ${hours}h ${minutes}m`

    // Get backups
    const backups = await db.backup.findMany({
      take: 20,
      orderBy: { date: 'desc' },
      include: { shop: { select: { name: true } } },
    })

    const lastBackup = backups.length > 0 ? backups[0].date.toISOString() : null

    // Storage info (rough estimate)
    const usedStorage = parseFloat(dbSize) || 0

    return NextResponse.json({
      success: true,
      data: {
        server: {
          status: 'online',
          uptime: uptimeStr,
          version: '1.0.0',
        },
        database: {
          status: 'online',
          size: dbSize,
          tables: tableCount,
        },
        storage: {
          used: usedStorage,
          total: 100,
          unit: 'MB',
        },
        backups: backups.map((b) => ({
          id: b.id,
          filename: b.filename,
          fileSize: b.fileSize,
          date: b.date.toISOString(),
          shopName: b.shop.name,
          createdBy: b.createdBy || '',
          createdByName: b.createdByName || 'System',
        })),
        lastBackup,
      },
    })
  } catch (err) {
    console.error('System status error:', err)
    return NextResponse.json({ success: false, error: 'Failed to fetch system status' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { error, user: ownerUser } = await requireOwner(request)
  if (error || !ownerUser) return error

  try {
    const body = await request.json()
    const { action } = body

    if (action === 'backup') {
      // Get the first shop to associate the backup with
      const shop = await db.shop.findFirst()
      if (!shop) {
        return NextResponse.json({ success: false, error: 'No shops to backup' }, { status: 400 })
      }

      const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
      const filename = `backup-${timestamp}.db`

      // Create a copy of the database file
      const dbPath = path.join(process.cwd(), 'db', 'custom.db')
      const backupDir = path.join(process.cwd(), 'backups')

      if (!fs.existsSync(backupDir)) {
        fs.mkdirSync(backupDir, { recursive: true })
      }

      const backupPath = path.join(backupDir, filename)

      try {
        fs.copyFileSync(dbPath, backupPath)
        const stats = fs.statSync(backupPath)
        const fileSize = (stats.size / 1024).toFixed(2) + ' KB'

        const backup = await db.backup.create({
          data: {
            shopId: shop.id,
            filename,
            fileSize,
            createdBy: ownerUser.id,
            createdByName: ownerUser.fullName || ownerUser.username,
          },
        })

        await db.activityLog.create({
          data: {
            shopId: shop.id,
            userId: ownerUser.id,
            action: 'backup',
            details: `Database backup created: ${filename}`,
          },
        })

        return NextResponse.json({ success: true, data: { backup, message: 'Backup created successfully' } })
      } catch (copyErr) {
        console.error('Backup copy error:', copyErr)
        return NextResponse.json({ success: false, error: 'Failed to create backup file' }, { status: 500 })
      }
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 })
  } catch (err) {
    console.error('Backup error:', err)
    return NextResponse.json({ success: false, error: 'Backup operation failed' }, { status: 500 })
  }
}
