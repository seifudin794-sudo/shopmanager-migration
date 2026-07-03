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
    const { shopId, creditSaleId, amount, paymentMode } = body

    if (!shopId || !creditSaleId || amount === undefined) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    const creditSale = await db.creditSale.findUnique({ where: { id: creditSaleId } })
    if (!creditSale) {
      return NextResponse.json({ success: false, error: 'Credit sale not found' }, { status: 404 })
    }

    if (creditSale.shopId !== shopId) {
      return NextResponse.json({ success: false, error: 'Credit sale does not belong to this shop' }, { status: 403 })
    }

    const paymentAmount = Number(amount)
    if (paymentAmount <= 0) {
      return NextResponse.json({ success: false, error: 'Payment amount must be positive' }, { status: 400 })
    }

    if (paymentAmount > creditSale.balance) {
      return NextResponse.json({ success: false, error: 'Payment amount exceeds balance' }, { status: 400 })
    }

    const mode = paymentMode || 'cash'

    // Create payment record
    const payment = await db.creditPayment.create({
      data: {
        shopId,
        creditSaleId,
        amount: paymentAmount,
        paymentMode: mode,
        recordedBy: user.id,
        recordedByName: user.fullName || user.username,
      },
    })

    // Update credit sale balance and status
    const newBalance = creditSale.balance - paymentAmount
    let newStatus = creditSale.status
    if (newBalance <= 0) {
      newStatus = 'paid'
    } else if (newBalance < creditSale.total) {
      newStatus = 'partial'
    }

    await db.creditSale.update({
      where: { id: creditSaleId },
      data: { balance: Math.max(0, newBalance), status: newStatus },
    })

    // Update account balance — payment received ADDS to the respective account
    let account = await db.accountBalance.findUnique({ where: { shopId } })
    if (!account) {
      account = await db.accountBalance.create({
        data: { shopId, cashBalance: 0, mpesaBalance: 0, bankBalance: 0 }
      })
    }

    const accountField = mode === 'mpesa' ? 'mpesaBalance' : mode === 'bank' ? 'bankBalance' : 'cashBalance'
    const updateData: Record<string, number> = {}
    updateData[accountField] = account[accountField] + paymentAmount

    await db.accountBalance.update({
      where: { shopId },
      data: updateData,
    })

    // Create account transaction record
    await db.accountTransaction.create({
      data: {
        shopId,
        accountBalanceId: account.id,
        type: 'credit_payment',
        fromAccount: 'external',
        toAccount: mode,
        amount: paymentAmount,
        description: `Item credit payment from ${creditSale.creditorName} for ${creditSale.itemName}`,
        referenceId: payment.id,
        recordedBy: user.id,
        recordedByName: user.fullName || user.username,
      }
    })

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'record_credit_payment',
        details: `Credit payment: ${paymentAmount} from ${creditSale.creditorName} for ${creditSale.itemName} via ${mode}`,
      },
    })

    invalidateShopData(shopId)

    return NextResponse.json({
      success: true,
      data: {
        id: payment.id,
        creditSaleId: payment.creditSaleId,
        amount: payment.amount,
        paymentMode: payment.paymentMode,
        date: payment.date.toISOString(),
        newBalance: Math.max(0, newBalance),
        newStatus,
      },
    }, { status: 201 })
  } catch (error) {
    console.error('Record credit payment error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
