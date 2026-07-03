import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate } from '@/lib/api-auth'

// GET /api/shop/account-transactions?shopId=xxx&fromDate=xxx&toDate=xxx
export async function GET(req: NextRequest) {
  try {
    const user = await authenticate(req)
    if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    const shopId = req.nextUrl.searchParams.get('shopId')
    if (!shopId) return NextResponse.json({ success: false, error: 'shopId required' }, { status: 400 })

    const fromDate = req.nextUrl.searchParams.get('fromDate')
    const toDate = req.nextUrl.searchParams.get('toDate')

    // Pagination
    const page = parseInt(req.nextUrl.searchParams.get('page') || '1')
    const limit = Math.min(parseInt(req.nextUrl.searchParams.get('limit') || '500'), 1000)
    const skip = (page - 1) * limit

    const whereClause: Record<string, unknown> = { shopId }

    if (fromDate || toDate) {
      const dateFilter: Record<string, unknown> = {}
      if (fromDate) dateFilter.gte = new Date(fromDate)
      if (toDate) dateFilter.lte = new Date(toDate + 'T23:59:59.999Z')
      whereClause.date = dateFilter
    }

    const transactions = await db.accountTransaction.findMany({
      where: whereClause,
      orderBy: { date: 'desc' },
      take: limit,
      skip,
    })

    return NextResponse.json({ success: true, data: transactions })
  } catch (error) {
    console.error('Account transactions GET error:', error)
    return NextResponse.json({ success: false, error: 'Failed to fetch transactions' }, { status: 500 })
  }
}
