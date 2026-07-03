import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'



export async function GET(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  try {
    const { searchParams } = new URL(request.url)
    const shopId = searchParams.get('shopId')
    if (!shopId) return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })

    // Pagination
    const page = parseInt(searchParams.get('page') || '1')
    const limit = Math.min(parseInt(searchParams.get('limit') || '500'), 1000)
    const skip = (page - 1) * limit

    const usualExpenses = await db.usualExpense.findMany({ where: { shopId }, orderBy: { createdAt: 'desc' }, take: limit, skip })
    return NextResponse.json({ success: true, data: usualExpenses.map(e => ({ id: e.id, shopId: e.shopId, name: e.name, expenseType: e.expenseType, person: e.person, authorizedBy: e.authorizedBy, amount: e.amount, createdAt: e.createdAt.toISOString(), updatedAt: e.updatedAt.toISOString() })) })
  } catch (error) {
    console.error('Get usual expenses error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
