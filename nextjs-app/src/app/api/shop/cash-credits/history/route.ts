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
    const cashCreditId = searchParams.get('cashCreditId')
    const shopId = searchParams.get('shopId')

    if (!cashCreditId || !shopId) {
      return NextResponse.json({ success: false, error: 'Missing required fields: cashCreditId, shopId' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    if (!hasPermission(user, 'view_cash_credit_balances') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to view cash credit edit history' }, { status: 403 })
    }

    // Verify the cash credit belongs to this shop
    const cashCredit = await db.cashCredit.findFirst({ where: { id: cashCreditId, shopId } })
    if (!cashCredit) {
      return NextResponse.json({ success: false, error: 'Cash credit not found' }, { status: 404 })
    }

    const editHistory = await db.cashCreditEditHistory.findMany({
      where: { cashCreditId },
      orderBy: { date: 'desc' },
    })

    return NextResponse.json({
      success: true,
      data: editHistory.map((e) => ({
        id: e.id,
        cashCreditId: e.cashCreditId,
        editedBy: e.editedBy,
        editedByName: e.editedByName,
        previousValues: e.previousValues,
        newValues: e.newValues,
        changes: e.changes,
        date: e.date.toISOString(),
      })),
    })
  } catch (error) {
    console.error('Get cash credit edit history error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
