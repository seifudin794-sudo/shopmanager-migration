import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'



export async function GET(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { searchParams } = new URL(request.url)
    const creditSaleId = searchParams.get('creditSaleId')
    const shopId = searchParams.get('shopId')

    if (!creditSaleId || !shopId) {
      return NextResponse.json({ success: false, error: 'Missing required fields: creditSaleId, shopId' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    if (!hasPermission(user, 'view_item_credit_balances') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to view credit sale edit history' }, { status: 403 })
    }

    // Verify the credit sale belongs to this shop
    const creditSale = await db.creditSale.findFirst({ where: { id: creditSaleId, shopId } })
    if (!creditSale) {
      return NextResponse.json({ success: false, error: 'Credit sale not found' }, { status: 404 })
    }

    const editHistory = await db.creditSaleEditHistory.findMany({
      where: { creditSaleId },
      orderBy: { date: 'desc' },
    })

    return NextResponse.json({
      success: true,
      data: editHistory.map((e) => ({
        id: e.id,
        creditSaleId: e.creditSaleId,
        editedBy: e.editedBy,
        editedByName: e.editedByName,
        previousValues: e.previousValues,
        newValues: e.newValues,
        changes: e.changes,
        date: e.date.toISOString(),
      })),
    })
  } catch (error) {
    console.error('Get credit sale edit history error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
