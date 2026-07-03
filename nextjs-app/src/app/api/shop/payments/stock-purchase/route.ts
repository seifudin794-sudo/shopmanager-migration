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
    const { shopId, stockPurchaseId, paymentType, amount, paymentMode } = body

    // paymentType: "items" or "shipping"
    if (!shopId || !stockPurchaseId || !paymentType || amount === undefined) {
      return NextResponse.json({ success: false, error: 'Missing required fields: shopId, stockPurchaseId, paymentType, amount' }, { status: 400 })
    }

    if (!['items', 'shipping'].includes(paymentType)) {
      return NextResponse.json({ success: false, error: 'paymentType must be "items" or "shipping"' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    const purchase = await db.stockPurchase.findUnique({ where: { id: stockPurchaseId } })
    if (!purchase) {
      return NextResponse.json({ success: false, error: 'Stock purchase not found' }, { status: 404 })
    }

    if (purchase.shopId !== shopId) {
      return NextResponse.json({ success: false, error: 'Stock purchase does not belong to this shop' }, { status: 403 })
    }

    const paymentAmount = Number(amount)
    if (paymentAmount <= 0) {
      return NextResponse.json({ success: false, error: 'Payment amount must be positive' }, { status: 400 })
    }

    const mode = paymentMode || 'cash'

    if (paymentType === 'items') {
      if (paymentAmount > purchase.itemsBalance) {
        return NextResponse.json({ success: false, error: `Payment amount exceeds items balance of ${purchase.itemsBalance}` }, { status: 400 })
      }

      // Create payment record
      const payment = await db.stockPurchasePayment.create({
        data: {
          shopId,
          stockPurchaseId,
          paymentType: 'items',
          amount: paymentAmount,
          paymentMode: mode,
          recordedBy: user.id,
          recordedByName: user.fullName || user.username,
        },
      })

      // Update stock purchase items balance
      const newItemsPaid = purchase.itemsAmountPaid + paymentAmount
      const newItemsBalance = purchase.itemsTotalAmount - newItemsPaid
      let newItemsStatus = 'unpaid'
      if (newItemsBalance <= 0) newItemsStatus = 'paid'
      else if (newItemsPaid > 0) newItemsStatus = 'partial'

      await db.stockPurchase.update({
        where: { id: stockPurchaseId },
        data: {
          itemsAmountPaid: newItemsPaid,
          itemsBalance: Math.max(0, newItemsBalance),
          itemsPaymentStatus: newItemsStatus,
        },
      })

      // Deduct from account — supplier payment DEDUCTS from the respective account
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
          description: `Supplier items payment for ${purchase.supplierName}`,
          referenceId: payment.id,
          recordedBy: user.id,
          recordedByName: user.fullName || user.username,
        },
      })

      await db.activityLog.create({
        data: {
          shopId,
          userId: user.id,
          action: 'record_stock_purchase_items_payment',
          details: `Stock purchase items payment: ${paymentAmount} to ${purchase.supplierName} via ${mode}`,
        },
      })

      invalidateShopData(shopId)

      return NextResponse.json({
        success: true,
        data: {
          id: payment.id,
          stockPurchaseId: payment.stockPurchaseId,
          paymentType: payment.paymentType,
          amount: payment.amount,
          paymentMode: payment.paymentMode,
          date: payment.date.toISOString(),
          newBalance: Math.max(0, newItemsBalance),
          newStatus: newItemsStatus,
        },
      }, { status: 201 })

    } else {
      // Shipping payment
      if (paymentAmount > purchase.shippingCostBalance) {
        return NextResponse.json({ success: false, error: `Payment amount exceeds shipping balance of ${purchase.shippingCostBalance}` }, { status: 400 })
      }

      const payment = await db.stockPurchasePayment.create({
        data: {
          shopId,
          stockPurchaseId,
          paymentType: 'shipping',
          amount: paymentAmount,
          paymentMode: mode,
          recordedBy: user.id,
          recordedByName: user.fullName || user.username,
        },
      })

      const newShippingPaid = purchase.shippingCostAmountPaid + paymentAmount
      const newShippingBalance = purchase.shippingCostAmount - newShippingPaid
      let newShippingStatus = 'unpaid'
      if (newShippingBalance <= 0) newShippingStatus = 'paid'
      else if (newShippingPaid > 0) newShippingStatus = 'partial'

      await db.stockPurchase.update({
        where: { id: stockPurchaseId },
        data: {
          shippingCostAmountPaid: newShippingPaid,
          shippingCostBalance: Math.max(0, newShippingBalance),
          shippingPaymentStatus: newShippingStatus,
        },
      })

      // Deduct from account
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

      await db.accountTransaction.create({
        data: {
          shopId,
          accountBalanceId: account.id,
          type: 'supplier_payment',
          fromAccount: mode,
          toAccount: 'external',
          amount: paymentAmount,
          description: `Supplier shipping payment for ${purchase.shippingCostName || purchase.supplierName}`,
          referenceId: payment.id,
          recordedBy: user.id,
          recordedByName: user.fullName || user.username,
        },
      })

      await db.activityLog.create({
        data: {
          shopId,
          userId: user.id,
          action: 'record_stock_purchase_shipping_payment',
          details: `Stock purchase shipping payment: ${paymentAmount} for ${purchase.shippingCostName || purchase.supplierName} via ${mode}`,
        },
      })

      invalidateShopData(shopId)

      return NextResponse.json({
        success: true,
        data: {
          id: payment.id,
          stockPurchaseId: payment.stockPurchaseId,
          paymentType: payment.paymentType,
          amount: payment.amount,
          paymentMode: payment.paymentMode,
          date: payment.date.toISOString(),
          newBalance: Math.max(0, newShippingBalance),
          newStatus: newShippingStatus,
        },
      }, { status: 201 })
    }
  } catch (error) {
    console.error('Record stock purchase payment error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
