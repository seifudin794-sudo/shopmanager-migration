import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { invalidateShopData } from '@/lib/response-cache'

export async function POST(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await request.json()
    const { shopId, supplierId, amount, paymentMode, deductFromSales } = body

    if (!shopId || !supplierId || amount === undefined) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    const supplier = await db.supplier.findUnique({ where: { id: supplierId } })
    if (!supplier) {
      return NextResponse.json({ success: false, error: 'Supplier not found' }, { status: 404 })
    }

    if (supplier.shopId !== shopId) {
      return NextResponse.json({ success: false, error: 'Supplier does not belong to this shop' }, { status: 403 })
    }

    const paymentAmount = Number(amount)
    if (paymentAmount <= 0) {
      return NextResponse.json({ success: false, error: 'Payment amount must be positive' }, { status: 400 })
    }

    if (paymentAmount > supplier.balance) {
      return NextResponse.json({ success: false, error: 'Payment amount exceeds balance' }, { status: 400 })
    }

    const mode = paymentMode || 'cash'
    const shouldDeduct = deductFromSales || false

    // Create payment record
    const payment = await db.supplierPayment.create({
      data: {
        shopId,
        supplierId,
        amount: paymentAmount,
        paymentMode: mode,
        deductFromSales: shouldDeduct,
        recordedBy: user.id,
        recordedByName: user.fullName || user.username,
      },
    })

    // Update supplier balance and amount paid
    const newBalance = supplier.balance - paymentAmount
    await db.supplier.update({
      where: { id: supplierId },
      data: {
        balance: Math.max(0, newBalance),
        amountPaid: supplier.amountPaid + paymentAmount,
      },
    })

    // Update account balance — payment to supplier DEDUCTS from the respective account
    let account = await db.accountBalance.findUnique({ where: { shopId } })
    if (!account) {
      account = await db.accountBalance.create({
        data: { shopId, cashBalance: 0, mpesaBalance: 0, bankBalance: 0 }
      })
    }

    const accountField = mode === 'mpesa' ? 'mpesaBalance' : mode === 'bank' ? 'bankBalance' : 'cashBalance'
    const currentBalance = account[accountField]
    const updateData: Record<string, number> = {}
    updateData[accountField] = Math.max(0, currentBalance - paymentAmount)

    await db.accountBalance.update({
      where: { shopId },
      data: updateData,
    })

    // Create account transaction record
    await db.accountTransaction.create({
      data: {
        shopId,
        accountBalanceId: account.id,
        type: 'supplier_payment',
        fromAccount: mode,
        toAccount: 'external',
        amount: paymentAmount,
        description: `Supplier payment to ${supplier.supplierName} for ${supplier.itemName}`,
        referenceId: payment.id,
        recordedBy: user.id,
        recordedByName: user.fullName || user.username,
      }
    })

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'record_supplier_payment',
        details: `Supplier payment: ${paymentAmount} to ${supplier.supplierName} for ${supplier.itemName} via ${mode}`,
      },
    })

    invalidateShopData(shopId)

    return NextResponse.json({
      success: true,
      data: {
        id: payment.id,
        supplierId: payment.supplierId,
        amount: payment.amount,
        paymentMode: payment.paymentMode,
        deductFromSales: payment.deductFromSales,
        date: payment.date.toISOString(),
        newBalance: Math.max(0, newBalance),
      },
    }, { status: 201 })
  } catch (error) {
    console.error('Record supplier payment error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
