import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate } from '@/lib/api-auth'

// GET /api/shop/activity-log?shopId=xxx — fetch last 20 activities
export async function GET(req: NextRequest) {
  try {
    const user = await authenticate(req)
    if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    const shopId = req.nextUrl.searchParams.get('shopId')
    if (!shopId) return NextResponse.json({ success: false, error: 'shopId required' }, { status: 400 })

    // Fetch the last 20 activities for this shop, ordered newest first
    const activities = await db.activityLog.findMany({
      where: { shopId },
      include: {
        user: {
          select: { id: true, fullName: true, username: true, role: true },
        },
      },
      orderBy: { date: 'desc' },
      take: 20,
    })

    const kept = activities.map((a) => ({
      id: a.id,
      action: a.action,
      details: a.details,
      date: a.date.toISOString(),
      userName: a.user?.fullName || a.user?.username || 'System',
      userRole: a.user?.role || '',
    }))

    return NextResponse.json({ success: true, data: kept })
  } catch (error) {
    console.error('Fetch activity log error:', error)
    return NextResponse.json({ success: false, error: 'Failed to fetch activity log' }, { status: 500 })
  }
}
