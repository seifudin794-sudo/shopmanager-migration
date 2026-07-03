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
    const { shopId, cashCreditId, amount, paymentMode } = body

    if (!shopId || !cashCreditId || amount === undefined) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    const cashCredit = await db.cashCredit.findUnique({ where: { id: cashCreditId } })
    if (!cashCredit) {
      return NextResponse.json({ success: false, error: 'Cash credit not found' }, { status: 404 })
    }

    if (cashCredit.shopId !== shopId) {
      return NextResponse.json({ success: false, error: 'Cash credit does not belong to this shop' }, { status: 403 })
    }

    const paymentAmount = Number(amount)
    if (paymentAmount <= 0) {
      return NextResponse.json({ success: false, error: 'Payment amount must be positive' }, { status: 400 })
    }

    if (paymentAmount > cashCredit.balance) {
      return NextResponse.json({ success: false, error: 'Payment amount exceeds balance' }, { status: 400 })
    }

    const mode = paymentMode || 'cash'

    // Create payment record
    const payment = await db.cashPayment.create({
      data: {
        shopId,
        cashCreditId,
        amount: paymentAmount,
        paymentMode: mode,
        recordedBy: user.id,
        recordedByName: user.fullName || user.username,
      },
    })

    // Update cash credit balance and status
    const newBalance = cashCredit.balance - paymentAmount
    let newStatus = cashCredit.status
    if (newBalance <= 0) {
      newStatus = 'paid'
    } else if (newBalance < cashCredit.amount) {
      newStatus = 'partial'
    }

    await db.cashCredit.update({
      where: { id: cashCreditId },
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
        description: `Cash credit payment from ${cashCredit.creditorName}`,
        referenceId: payment.id,
        recordedBy: user.id,
        recordedByName: user.fullName || user.username,
      }
    })

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'record_cash_payment',
        details: `Cash credit payment: ${paymentAmount} from ${cashCredit.creditorName} via ${mode}`,
      },
    })

    invalidateShopData(shopId)

    return NextResponse.json({
      success: true,
      data: {
        id: payment.id,
        cashCreditId: payment.cashCreditId,
        amount: payment.amount,
        paymentMode: payment.paymentMode,
        date: payment.date.toISOString(),
        newBalance: Math.max(0, newBalance),
        newStatus,
      },
    }, { status: 201 })
  } catch (error) {
    console.error('Record cash payment error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
