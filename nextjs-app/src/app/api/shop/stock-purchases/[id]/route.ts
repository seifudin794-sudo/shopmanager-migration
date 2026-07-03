import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { snapshotForRecovery } from '@/lib/recovery-bin'
import { hasPermission } from '@/lib/api-permissions'

// ── Types ────────────────────────────────────────────────────────────────
interface StockItem {
  name: string
  qty: number
  totalPrice: number
}

interface ItemPayment {
  paidFrom: string
  amount: number
}

type AccountField = 'cashBalance' | 'mpesaBalance' | 'bankBalance'



function getAccountField(account: string): AccountField | null {
  switch (account) {
    case 'cash': return 'cashBalance'
    case 'mpesa': return 'mpesaBalance'
    case 'bank': return 'bankBalance'
    default: return null
  }
}

function getPaymentStatus(total: number, paid: number): 'paid' | 'partial' | 'unpaid' {
  if (paid <= 0) return 'unpaid'
  if (paid >= total) return 'paid'
  return 'partial'
}

async function deductFromAccount(
  shopId: string,
  account: string,
  amount: number,
  description: string,
  referenceId: string,
  userId: string,
  userName: string
) {
  const field = getAccountField(account)
  if (!field || amount <= 0) return

  const accountBalance = await db.accountBalance.findUnique({ where: { shopId } })
  if (accountBalance) {
    await db.accountBalance.update({
      where: { shopId },
      data: { [field]: { decrement: amount } },
    })
    await db.accountTransaction.create({
      data: {
        shopId,
        accountBalanceId: accountBalance.id,
        type: 'stock_purchase',
        fromAccount: account,
        toAccount: '',
        amount,
        description,
        referenceId,
        recordedBy: userId,
        recordedByName: userName,
      },
    })
  }
}

async function restoreToAccount(
  shopId: string,
  account: string,
  amount: number,
  description: string,
  userId: string,
  userName: string
) {
  const field = getAccountField(account)
  if (!field || amount <= 0) return

  const accountBalance = await db.accountBalance.findUnique({ where: { shopId } })
  if (accountBalance) {
    await db.accountBalance.update({
      where: { shopId },
      data: { [field]: { increment: amount } },
    })
    await db.accountTransaction.create({
      data: {
        shopId,
        accountBalanceId: accountBalance.id,
        type: 'manual_adjustment',
        fromAccount: '',
        toAccount: account,
        amount,
        description,
        recordedBy: userId,
        recordedByName: userName,
      },
    })
  }
}

// ── PUT: Update a stock purchase ────────────────────────────────────────
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    if (!hasPermission(user, 'edit_product') && !hasPermission(user, 'receive_stock') && user.role !== 'owner' && user.role !== 'superadmin') {
      return NextResponse.json({ success: false, error: 'No permission to edit stock purchases' }, { status: 403 })
    }

    const { id } = await params
    const body = await request.json()
    const {
      shopId,
      purchaseDate,
      deadline,
      supplierName,
      items,
      itemsPayments,
      invoiceReceipt,
      shippingCostName,
      shippingCostAmount,
      shippingCostPaidFrom,
      shippingCostAmountPaid,
      recordedBy,
      recordedByName,
    } = body

    // ── Find existing purchase ──────────────────────────────────────
    const existing = await db.stockPurchase.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Stock purchase not found' }, { status: 404 })
    }

    if (!(await userHasShopAccess(user, existing.shopId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // ── Save previous values for edit history ───────────────────────
    const previousValues: Record<string, unknown> = {}
    const newValuesRecord: Record<string, unknown> = {}
    const changes: string[] = []

    // Compare fields
    if (supplierName !== undefined && supplierName !== existing.supplierName) {
      previousValues.supplierName = existing.supplierName
      newValuesRecord.supplierName = supplierName
      changes.push('supplierName')
    }
    if (purchaseDate !== undefined) {
      const existingDate = existing.purchaseDate.toISOString()
      const newDate = new Date(purchaseDate).toISOString()
      if (existingDate !== newDate) {
        previousValues.purchaseDate = existingDate
        newValuesRecord.purchaseDate = newDate
        changes.push('purchaseDate')
      }
    }
    if (deadline !== undefined) {
      const existingDeadline = existing.deadline?.toISOString() || null
      const newDeadline = deadline ? new Date(deadline).toISOString() : null
      if (existingDeadline !== newDeadline) {
        previousValues.deadline = existingDeadline
        newValuesRecord.deadline = newDeadline
        changes.push('deadline')
      }
    }
    if (invoiceReceipt !== undefined && invoiceReceipt !== existing.invoiceReceipt) {
      previousValues.invoiceReceipt = existing.invoiceReceipt
      newValuesRecord.invoiceReceipt = invoiceReceipt
      changes.push('invoiceReceipt')
    }
    if (shippingCostName !== undefined && shippingCostName !== existing.shippingCostName) {
      previousValues.shippingCostName = existing.shippingCostName
      newValuesRecord.shippingCostName = shippingCostName
      changes.push('shippingCostName')
    }
    if (shippingCostPaidFrom !== undefined && shippingCostPaidFrom !== existing.shippingCostPaidFrom) {
      previousValues.shippingCostPaidFrom = existing.shippingCostPaidFrom
      newValuesRecord.shippingCostPaidFrom = shippingCostPaidFrom
      changes.push('shippingCostPaidFrom')
    }

    // ── Parse items & payments ──────────────────────────────────────
    const itemsList: StockItem[] = items
      ? (typeof items === 'string' ? JSON.parse(items) : items)
      : JSON.parse(existing.items || '[]')

    const itemsPaymentsList: ItemPayment[] = itemsPayments
      ? (typeof itemsPayments === 'string' ? JSON.parse(itemsPayments) : itemsPayments)
      : JSON.parse(existing.itemsPayments || '[]')

    // Track items changes
    if (items !== undefined) {
      const existingItems = existing.items || '[]'
      const newItemsStr = typeof items === 'string' ? items : JSON.stringify(items)
      if (existingItems !== newItemsStr) {
        previousValues.items = existingItems
        newValuesRecord.items = newItemsStr
        changes.push('items')
      }
    }

    if (itemsPayments !== undefined) {
      const existingPayments = existing.itemsPayments || '[]'
      const newPaymentsStr = typeof itemsPayments === 'string' ? itemsPayments : JSON.stringify(itemsPayments)
      if (existingPayments !== newPaymentsStr) {
        previousValues.itemsPayments = existingPayments
        newValuesRecord.itemsPayments = newPaymentsStr
        changes.push('itemsPayments')
      }
    }

    // ── Recalculate totals ──────────────────────────────────────────
    const itemsTotalAmount = itemsList.reduce((sum, item) => sum + (Number(item.totalPrice) || 0), 0)
    const itemsAmountPaid = itemsPaymentsList.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    const itemsBalance = itemsTotalAmount - itemsAmountPaid
    const itemsPaymentStatus = getPaymentStatus(itemsTotalAmount, itemsAmountPaid)

    const shippingCost = shippingCostAmount !== undefined ? Number(shippingCostAmount) : existing.shippingCostAmount
    const shippingPaid = shippingCostAmountPaid !== undefined ? Number(shippingCostAmountPaid) : existing.shippingCostAmountPaid
    const shippingCostBalance = shippingCost - shippingPaid
    const shippingPaymentStatus = getPaymentStatus(shippingCost, shippingPaid)

    // Track calculated field changes
    if (itemsTotalAmount !== existing.itemsTotalAmount) {
      previousValues.itemsTotalAmount = existing.itemsTotalAmount
      newValuesRecord.itemsTotalAmount = itemsTotalAmount
      changes.push('itemsTotalAmount')
    }
    if (itemsAmountPaid !== existing.itemsAmountPaid) {
      previousValues.itemsAmountPaid = existing.itemsAmountPaid
      newValuesRecord.itemsAmountPaid = itemsAmountPaid
      changes.push('itemsAmountPaid')
    }
    if (itemsBalance !== existing.itemsBalance) {
      previousValues.itemsBalance = existing.itemsBalance
      newValuesRecord.itemsBalance = itemsBalance
      changes.push('itemsBalance')
    }
    if (itemsPaymentStatus !== existing.itemsPaymentStatus) {
      previousValues.itemsPaymentStatus = existing.itemsPaymentStatus
      newValuesRecord.itemsPaymentStatus = itemsPaymentStatus
      changes.push('itemsPaymentStatus')
    }
    if (shippingCost !== existing.shippingCostAmount) {
      previousValues.shippingCostAmount = existing.shippingCostAmount
      newValuesRecord.shippingCostAmount = shippingCost
      changes.push('shippingCostAmount')
    }
    if (shippingPaid !== existing.shippingCostAmountPaid) {
      previousValues.shippingCostAmountPaid = existing.shippingCostAmountPaid
      newValuesRecord.shippingCostAmountPaid = shippingPaid
      changes.push('shippingCostAmountPaid')
    }
    if (shippingCostBalance !== existing.shippingCostBalance) {
      previousValues.shippingCostBalance = existing.shippingCostBalance
      newValuesRecord.shippingCostBalance = shippingCostBalance
      changes.push('shippingCostBalance')
    }
    if (shippingPaymentStatus !== existing.shippingPaymentStatus) {
      previousValues.shippingPaymentStatus = existing.shippingPaymentStatus
      newValuesRecord.shippingPaymentStatus = shippingPaymentStatus
      changes.push('shippingPaymentStatus')
    }

    // ── Handle account balance adjustments ──────────────────────────
    // Reverse old item payments deductions
    const oldItemsPayments: ItemPayment[] = JSON.parse(existing.itemsPayments || '[]')
    for (const payment of oldItemsPayments) {
      const account = payment.paidFrom?.toLowerCase()
      if ((account === 'cash' || account === 'mpesa' || account === 'bank') && Number(payment.amount) > 0) {
        await restoreToAccount(
          existing.shopId,
          account,
          Number(payment.amount),
          `Stock purchase edit reversal (items) - ${existing.supplierName || 'Unknown'}`,
          user.id,
          user.fullName || user.username
        )
      }
    }

    // Reverse old shipping cost deduction
    if (existing.shippingCostAmountPaid > 0 && existing.shippingCostPaidFrom) {
      const oldShippingAccount = existing.shippingCostPaidFrom.toLowerCase()
      if (oldShippingAccount === 'cash' || oldShippingAccount === 'mpesa' || oldShippingAccount === 'bank') {
        await restoreToAccount(
          existing.shopId,
          oldShippingAccount,
          existing.shippingCostAmountPaid,
          `Stock purchase edit reversal (shipping) - ${existing.shippingCostName || existing.supplierName || 'Unknown'}`,
          user.id,
          user.fullName || user.username
        )
      }
    }

    // Apply new item payments deductions
    for (const payment of itemsPaymentsList) {
      const account = payment.paidFrom?.toLowerCase()
      if ((account === 'cash' || account === 'mpesa' || account === 'bank') && Number(payment.amount) > 0) {
        await deductFromAccount(
          existing.shopId,
          account,
          Number(payment.amount),
          `Stock purchase items - ${supplierName || existing.supplierName || 'Unknown supplier'}`,
          id,
          recordedBy || user.id,
          recordedByName || user.fullName || user.username
        )
      }
    }

    // Apply new shipping cost deduction
    if (shippingPaid > 0 && shippingCostPaidFrom) {
      const newShippingAccount = shippingCostPaidFrom.toLowerCase()
      if (newShippingAccount === 'cash' || newShippingAccount === 'mpesa' || newShippingAccount === 'bank') {
        await deductFromAccount(
          existing.shopId,
          newShippingAccount,
          shippingPaid,
          `Stock purchase shipping - ${shippingCostName || existing.shippingCostName || supplierName || 'Unknown'}`,
          id,
          recordedBy || user.id,
          recordedByName || user.fullName || user.username
        )
      }
    }

    // ── Update the purchase ─────────────────────────────────────────
    const updateData: Record<string, unknown> = {
      supplierName: supplierName !== undefined ? supplierName : existing.supplierName,
      items: JSON.stringify(itemsList),
      itemsTotalAmount,
      itemsPayments: JSON.stringify(itemsPaymentsList),
      itemsAmountPaid,
      itemsBalance,
      itemsPaymentStatus,
      invoiceReceipt: invoiceReceipt !== undefined ? invoiceReceipt : existing.invoiceReceipt,
      shippingCostName: shippingCostName !== undefined ? shippingCostName : existing.shippingCostName,
      shippingCostAmount: shippingCost,
      shippingCostPaidFrom: shippingCostPaidFrom !== undefined ? shippingCostPaidFrom : existing.shippingCostPaidFrom,
      shippingCostAmountPaid: shippingPaid,
      shippingCostBalance,
      shippingPaymentStatus,
    }

    if (purchaseDate !== undefined) {
      updateData.purchaseDate = new Date(purchaseDate)
    }
    if (deadline !== undefined) {
      updateData.deadline = deadline ? new Date(deadline) : null
    }

    const updated = await db.stockPurchase.update({
      where: { id },
      data: updateData,
    })

    // ── Sync StockPurchasePayment records to match current amounts ───
    // When itemsPayments or shipping amounts change, the payment records
    // must stay consistent with the StockPurchase totals.
    const paymentsChanged = itemsPayments !== undefined || shippingCostAmountPaid !== undefined
    if (paymentsChanged) {
      // Delete all existing StockPurchasePayment records for this purchase
      await db.stockPurchasePayment.deleteMany({ where: { stockPurchaseId: id } })

      // Recreate from itemsPaymentsList (initial payments at purchase)
      for (const payment of itemsPaymentsList) {
        const payAmt = Number(payment.amount) || 0
        if (payAmt > 0) {
          await db.stockPurchasePayment.create({
            data: {
              shopId: existing.shopId,
              stockPurchaseId: id,
              paymentType: 'items',
              amount: payAmt,
              paymentMode: payment.paidFrom?.toLowerCase() || 'cash',
              date: updated.purchaseDate,
              recordedBy: updated.recordedBy,
              recordedByName: updated.recordedByName || 'System',
            },
          })
        }
      }

      // If itemsAmountPaid > sum of itemsPaymentsList, create record for subsequent payments
      const initialItemsSum = itemsPaymentsList.reduce((s, p) => s + (Number(p.amount) || 0), 0)
      const subsequentItems = itemsAmountPaid - initialItemsSum
      if (subsequentItems > 0.01) {
        await db.stockPurchasePayment.create({
          data: {
            shopId: existing.shopId,
            stockPurchaseId: id,
            paymentType: 'items',
            amount: Math.round(subsequentItems * 100) / 100,
            paymentMode: 'cash',
            date: updated.purchaseDate,
            recordedBy: updated.recordedBy,
            recordedByName: updated.recordedByName || 'System',
          },
        })
      }

      // Recreate shipping payment record
      if (shippingPaid > 0) {
        await db.stockPurchasePayment.create({
          data: {
            shopId: existing.shopId,
            stockPurchaseId: id,
            paymentType: 'shipping',
            amount: shippingPaid,
            paymentMode: (shippingCostPaidFrom || 'cash').toLowerCase(),
            date: updated.purchaseDate,
            recordedBy: updated.recordedBy,
            recordedByName: updated.recordedByName || 'System',
          },
        })
      }
    }

    // ── Create edit history record if there were changes ────────────
    if (changes.length > 0) {
      await db.stockPurchaseEditHistory.create({
        data: {
          shopId: existing.shopId,
          stockPurchaseId: id,
          editedBy: user.id,
          editedByName: user.fullName || user.username,
          previousValues: JSON.stringify(previousValues),
          newValues: JSON.stringify(newValuesRecord),
          changes: JSON.stringify(changes),
        },
      })
    }

    // ── Activity log ────────────────────────────────────────────────
    await db.activityLog.create({
      data: {
        shopId: existing.shopId,
        userId: user.id,
        action: 'edit_stock_purchase',
        details: `Edited stock purchase: ${updated.supplierName || 'Unknown'}`,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        id: updated.id,
        shopId: updated.shopId,
        purchaseDate: updated.purchaseDate.toISOString(),
        deadline: updated.deadline?.toISOString() || null,
        supplierName: updated.supplierName,
        items: updated.items,
        itemsTotalAmount: updated.itemsTotalAmount,
        itemsPayments: updated.itemsPayments,
        itemsAmountPaid: updated.itemsAmountPaid,
        itemsBalance: updated.itemsBalance,
        itemsPaymentStatus: updated.itemsPaymentStatus,
        invoiceReceipt: updated.invoiceReceipt,
        shippingCostName: updated.shippingCostName,
        shippingCostAmount: updated.shippingCostAmount,
        shippingCostPaidFrom: updated.shippingCostPaidFrom,
        shippingCostAmountPaid: updated.shippingCostAmountPaid,
        shippingCostBalance: updated.shippingCostBalance,
        shippingPaymentStatus: updated.shippingPaymentStatus,
        recordedBy: updated.recordedBy,
        recordedByName: updated.recordedByName,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    })
  } catch (error) {
    console.error('Stock purchase PUT error:', error)
    return NextResponse.json({ success: false, error: 'Failed to update stock purchase' }, { status: 500 })
  }
}

// ── DELETE: Delete a stock purchase ─────────────────────────────────────
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    if (!hasPermission(user, 'delete_product') && user.role !== 'owner' && user.role !== 'superadmin') {
      return NextResponse.json({ success: false, error: 'No permission to delete stock purchases' }, { status: 403 })
    }

    const { id } = await params
    const { searchParams } = new URL(request.url)
    const shopId = searchParams.get('shopId')

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }

    const existing = await db.stockPurchase.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Stock purchase not found' }, { status: 404 })
    }

    if (existing.shopId !== shopId) {
      return NextResponse.json({ success: false, error: 'Stock purchase does not belong to this shop' }, { status: 403 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // ── Reverse item payments deductions ────────────────────────────
    try {
      const oldItemsPayments: ItemPayment[] = JSON.parse(existing.itemsPayments || '[]')
      for (const payment of oldItemsPayments) {
        const account = payment.paidFrom?.toLowerCase()
        if ((account === 'cash' || account === 'mpesa' || account === 'bank') && Number(payment.amount) > 0) {
          await restoreToAccount(
            shopId,
            account,
            Number(payment.amount),
            `Stock purchase deleted - reversal (items): ${existing.supplierName || 'Unknown'}`,
            user.id,
            user.fullName || user.username
          )
        }
      }
    } catch (err) {
      console.error('Failed to reverse item payment deductions:', err)
    }

    // ── Reverse shipping cost deduction ─────────────────────────────
    try {
      if (existing.shippingCostAmountPaid > 0 && existing.shippingCostPaidFrom) {
        const shippingAccount = existing.shippingCostPaidFrom.toLowerCase()
        if (shippingAccount === 'cash' || shippingAccount === 'mpesa' || shippingAccount === 'bank') {
          await restoreToAccount(
            shopId,
            shippingAccount,
            existing.shippingCostAmountPaid,
            `Stock purchase deleted - reversal (shipping): ${existing.shippingCostName || existing.supplierName || 'Unknown'}`,
            user.id,
            user.fullName || user.username
          )
        }
      }
    } catch (err) {
      console.error('Failed to reverse shipping cost deduction:', err)
    }

    // ─── Snapshot for Recovery Bin ───
    try {
      const editHistory = await db.stockPurchaseEditHistory.findMany({ where: { stockPurchaseId: id } })
      const payments = await db.stockPurchasePayment.findMany({ where: { stockPurchaseId: id } })
      const snapshotData: Record<string, unknown> = {
        id: existing.id,
        shopId: existing.shopId,
        purchaseDate: existing.purchaseDate.toISOString(),
        deadline: existing.deadline ? existing.deadline.toISOString() : null,
        supplierName: existing.supplierName,
        items: existing.items,
        itemsTotalAmount: existing.itemsTotalAmount,
        itemsPayments: existing.itemsPayments,
        itemsAmountPaid: existing.itemsAmountPaid,
        itemsBalance: existing.itemsBalance,
        itemsPaymentStatus: existing.itemsPaymentStatus,
        invoiceReceipt: existing.invoiceReceipt,
        shippingCostName: existing.shippingCostName,
        shippingCostAmount: existing.shippingCostAmount,
        shippingCostPaidFrom: existing.shippingCostPaidFrom,
        shippingCostAmountPaid: existing.shippingCostAmountPaid,
        shippingCostBalance: existing.shippingCostBalance,
        shippingPaymentStatus: existing.shippingPaymentStatus,
        recordedBy: existing.recordedBy,
        recordedByName: existing.recordedByName,
        createdAt: existing.createdAt.toISOString(),
        updatedAt: existing.updatedAt.toISOString(),
        stockPurchaseEditHistory: editHistory.map((h) => ({
          id: h.id,
          shopId: h.shopId,
          stockPurchaseId: h.stockPurchaseId,
          editedBy: h.editedBy,
          editedByName: h.editedByName,
          previousValues: h.previousValues,
          newValues: h.newValues,
          changes: h.changes,
          date: h.date.toISOString(),
        })),
        stockPurchasePayment: payments.map((p) => ({
          id: p.id,
          shopId: p.shopId,
          stockPurchaseId: p.stockPurchaseId,
          paymentType: p.paymentType,
          amount: p.amount,
          paymentMode: p.paymentMode,
          date: p.date.toISOString(),
          recordedBy: p.recordedBy,
          recordedByName: p.recordedByName,
        })),
      }
      await snapshotForRecovery({
        shopId: existing.shopId,
        recordType: 'stock_purchase',
        recordId: id,
        recordData: snapshotData,
        deletedBy: user.id,
        deletedByName: user.fullName || user.username,
      })
    } catch (snapErr) {
      console.error('Failed to snapshot stock purchase for recovery:', snapErr)
    }

    // ── Delete associated records ───────────────────────────────────
    await db.stockPurchaseEditHistory.deleteMany({ where: { stockPurchaseId: id } })
    await db.stockPurchasePayment.deleteMany({ where: { stockPurchaseId: id } })
    await db.stockPurchase.delete({ where: { id } })

    // ── Activity log ────────────────────────────────────────────────
    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'delete_stock_purchase',
        details: `Deleted stock purchase: ${existing.supplierName || 'Unknown'} - KSh ${existing.itemsTotalAmount}`,
      },
    })

    return NextResponse.json({ success: true, data: { message: 'Stock purchase deleted successfully' } })
  } catch (error) {
    console.error('Stock purchase DELETE error:', error)
    return NextResponse.json({ success: false, error: 'Failed to delete stock purchase' }, { status: 500 })
  }
}
