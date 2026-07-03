import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'



// ── GET: Edit history for a specific stock purchase ──────────────────────
export async function GET(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { searchParams } = new URL(request.url)
    const shopId = searchParams.get('shopId')
    const stockPurchaseId = searchParams.get('stockPurchaseId')

    if (!shopId || !stockPurchaseId) {
      return NextResponse.json(
        { success: false, error: 'Missing required fields: shopId, stockPurchaseId' },
        { status: 400 }
      )
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    if (!hasPermission(user, 'add_product') && !hasPermission(user, 'receive_stock') && user.role !== 'owner' && user.role !== 'superadmin') {
      return NextResponse.json({ success: false, error: 'No permission to view stock purchase history' }, { status: 403 })
    }

    // Verify the stock purchase belongs to this shop
    const stockPurchase = await db.stockPurchase.findFirst({
      where: { id: stockPurchaseId, shopId },
    })
    if (!stockPurchase) {
      return NextResponse.json({ success: false, error: 'Stock purchase not found' }, { status: 404 })
    }

    const editHistory = await db.stockPurchaseEditHistory.findMany({
      where: { stockPurchaseId },
      orderBy: { date: 'desc' },
    })

    return NextResponse.json({
      success: true,
      data: editHistory.map((e) => ({
        id: e.id,
        shopId: e.shopId,
        stockPurchaseId: e.stockPurchaseId,
        editedBy: e.editedBy,
        editedByName: e.editedByName,
        previousValues: e.previousValues,
        newValues: e.newValues,
        changes: e.changes,
        date: e.date.toISOString(),
      })),
    })
  } catch (error) {
    console.error('Stock purchase edit history GET error:', error)
    return NextResponse.json({ success: false, error: 'Failed to fetch edit history' }, { status: 500 })
  }
}
