import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'
import { snapshotForRecovery } from '@/lib/recovery-bin'
import { invalidateShopData } from '@/lib/response-cache'
interface ExtraCharge {
  description: string
  amount: number
  chargeType: 'cash' | 'service'
  deductFrom: string
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    if (!hasPermission(user, 'edit_item_credit') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to edit item credit' }, { status: 403 })
    }

    const { id } = await params
    const body = await request.json()
    const { creditorName, creditorPhone, itemSource, stockId, itemName, quantity, total, eachUnit, deadline, status, extraCharges, depositPaymentMode } = body

    const existingCredit = await db.creditSale.findUnique({ where: { id } })
    if (!existingCredit) {
      return NextResponse.json({ success: false, error: 'Credit sale not found' }, { status: 404 })
    }

    if (!(await userHasShopAccess(user, existingCredit.shopId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // Capture previous values for edit history before making changes
    const previousValues: Record<string, unknown> = {}
    const newValues: Record<string, unknown> = {}
    const changes: string[] = []

    // Compare and track changes
    if (creditorName !== undefined && creditorName !== existingCredit.creditorName) {
      previousValues.creditorName = existingCredit.creditorName
      newValues.creditorName = creditorName
      changes.push('creditorName')
    }
    if (creditorPhone !== undefined && creditorPhone !== existingCredit.creditorPhone) {
      previousValues.creditorPhone = existingCredit.creditorPhone
      newValues.creditorPhone = creditorPhone
      changes.push('creditorPhone')
    }
    if (itemSource !== undefined && itemSource !== existingCredit.itemSource) {
      previousValues.itemSource = existingCredit.itemSource
      newValues.itemSource = itemSource
      changes.push('itemSource')
    }
    if (stockId !== undefined && stockId !== existingCredit.stockId) {
      previousValues.stockId = existingCredit.stockId
      newValues.stockId = stockId
      changes.push('stockId')
    }
    if (itemName !== undefined && itemName !== existingCredit.itemName) {
      previousValues.itemName = existingCredit.itemName
      newValues.itemName = itemName
      changes.push('itemName')
    }
    if (quantity !== undefined && Number(quantity) !== existingCredit.quantity) {
      previousValues.quantity = existingCredit.quantity
      newValues.quantity = Number(quantity)
      changes.push('quantity')
    }
    if (total !== undefined && Number(total) !== existingCredit.total) {
      previousValues.total = existingCredit.total
      newValues.total = Number(total)
      changes.push('total')
    }
    if (eachUnit !== undefined && Number(eachUnit) !== existingCredit.eachUnit) {
      previousValues.eachUnit = existingCredit.eachUnit
      newValues.eachUnit = Number(eachUnit)
      changes.push('eachUnit')
    }
    if (deadline !== undefined) {
      const existingDeadline = existingCredit.deadline?.toISOString() || null
      const newDeadline = deadline ? new Date(deadline).toISOString() : null
      if (existingDeadline !== newDeadline) {
        previousValues.deadline = existingDeadline
        newValues.deadline = newDeadline
        changes.push('deadline')
      }
    }
    if (status !== undefined && status !== existingCredit.status) {
      previousValues.status = existingCredit.status
      newValues.status = status
      changes.push('status')
    }
    if (extraCharges !== undefined) {
      const existingExtra = existingCredit.extraCharges || '[]'
      const newExtra = typeof extraCharges === 'string' ? extraCharges : JSON.stringify(extraCharges)
      if (existingExtra !== newExtra) {
        previousValues.extraCharges = existingExtra
        newValues.extraCharges = newExtra
        changes.push('extraCharges')
      }
    }
    if (depositPaymentMode !== undefined && depositPaymentMode !== existingCredit.depositPaymentMode) {
      previousValues.depositPaymentMode = existingCredit.depositPaymentMode
      newValues.depositPaymentMode = depositPaymentMode
      changes.push('depositPaymentMode')
    }

    // If quantity changed and stockId exists, adjust stock
    if (quantity !== undefined && existingCredit.stockId) {
      const qtyDiff = (existingCredit.quantity || 0) - (quantity || 0)
      if (qtyDiff !== 0) {
        const stockItem = await db.stock.findFirst({ where: { id: existingCredit.stockId, shopId: existingCredit.shopId } })
        if (stockItem) {
          const newQty = Math.max(0, stockItem.quantity + qtyDiff)
          await db.stock.update({
            where: { id: existingCredit.stockId },
            data: { quantity: newQty },
          })
        }
      }
    }

    const updateData: Record<string, unknown> = {}
    if (creditorName !== undefined) updateData.creditorName = creditorName
    if (creditorPhone !== undefined) updateData.creditorPhone = creditorPhone
    if (itemSource !== undefined) updateData.itemSource = itemSource
    if (stockId !== undefined) updateData.stockId = stockId
    if (itemName !== undefined) updateData.itemName = itemName
    if (quantity !== undefined) updateData.quantity = Number(quantity)
    if (total !== undefined) updateData.total = Number(total)
    if (eachUnit !== undefined) updateData.eachUnit = Number(eachUnit)
    if (deadline !== undefined) updateData.deadline = deadline ? new Date(deadline) : null
    if (status !== undefined) updateData.status = status
    if (extraCharges !== undefined) updateData.extraCharges = typeof extraCharges === 'string' ? extraCharges : JSON.stringify(extraCharges)
    if (depositPaymentMode !== undefined) updateData.depositPaymentMode = depositPaymentMode

    // Recalculate balance if total changed
    if (total !== undefined) {
      const paidAmount = existingCredit.total - existingCredit.balance
      updateData.balance = Number(total) - paidAmount
      updateData.status = Number(total) - paidAmount <= 0 ? 'paid' : (paidAmount > 0 ? 'partial' : 'unpaid')
    }

    const creditSale = await db.creditSale.update({
      where: { id },
      data: updateData,
    })

    // Create edit history record if there were changes
    if (changes.length > 0) {
      await db.creditSaleEditHistory.create({
        data: {
          creditSaleId: id,
          editedBy: user.id,
          editedByName: user.fullName || user.username,
          previousValues: JSON.stringify(previousValues),
          newValues: JSON.stringify(newValues),
          changes: JSON.stringify(changes),
        },
      })
    }

    await db.activityLog.create({
      data: {
        shopId: existingCredit.shopId,
        userId: user.id,
        action: 'edit_credit_record',
        details: `Updated credit sale: ${creditSale.itemName} for ${creditSale.creditorName}`,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        id: creditSale.id,
        creditorName: creditSale.creditorName,
        creditorPhone: creditSale.creditorPhone,
        itemSource: creditSale.itemSource,
        stockId: creditSale.stockId,
        itemName: creditSale.itemName,
        quantity: creditSale.quantity,
        total: creditSale.total,
        eachUnit: creditSale.eachUnit,
        extraCharges: creditSale.extraCharges || '[]',
        deadline: creditSale.deadline?.toISOString() || null,
        receiptNo: creditSale.receiptNo,
        status: creditSale.status,
        balance: creditSale.balance,
        recordedBy: creditSale.recordedBy,
        recordedByName: creditSale.recordedByName,
        date: creditSale.date.toISOString(),
        updatedAt: creditSale.updatedAt.toISOString(),
      },
    })
  } catch (error) {
    console.error('Update credit sale error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    if (!hasPermission(user, 'delete_item_credit') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to delete item credit' }, { status: 403 })
    }

    const { id } = await params
    const existingCredit = await db.creditSale.findUnique({ where: { id } })
    if (!existingCredit) {
      return NextResponse.json({ success: false, error: 'Credit sale not found' }, { status: 404 })
    }

    if (!(await userHasShopAccess(user, existingCredit.shopId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // Restore stock
    if (existingCredit.stockId) {
      const stockItem = await db.stock.findFirst({ where: { id: existingCredit.stockId, shopId: existingCredit.shopId } })
      if (stockItem) {
        await db.stock.update({
          where: { id: existingCredit.stockId },
          data: { quantity: stockItem.quantity + existingCredit.quantity },
        })
      }
    }

    // Restore deducted amounts for cash-type extra charges
    try {
      const parsedExtraCharges: ExtraCharge[] = JSON.parse(existingCredit.extraCharges || '[]')
      for (const ec of parsedExtraCharges) {
        if (ec.chargeType === 'cash' && ec.deductFrom && ec.deductFrom !== 'daily_sales') {
          const accountBalance = await db.accountBalance.findUnique({ where: { shopId: existingCredit.shopId } })
          if (accountBalance) {
            const field = ec.deductFrom === 'cash' ? 'cashBalance' : ec.deductFrom === 'mpesa' ? 'mpesaBalance' : ec.deductFrom === 'bank' ? 'bankBalance' : null
            if (field) {
              const currentBal = accountBalance[field] as number
              await db.accountBalance.update({
                where: { shopId: existingCredit.shopId },
                data: { [field]: currentBal + Number(ec.amount) },
              })
              await db.accountTransaction.create({
                data: {
                  shopId: existingCredit.shopId,
                  accountBalanceId: accountBalance.id,
                  type: 'manual_adjustment',
                  fromAccount: '',
                  toAccount: ec.deductFrom,
                  amount: Number(ec.amount),
                  description: `Credit deleted - refund: ${ec.description}`,
                  recordedBy: user.id,
                  recordedByName: user.fullName || user.username,
                },
              })
            }
          }
        }
      }
    } catch (err) {
      console.error('Failed to restore extra charge amounts:', err)
    }

    // ─── Snapshot for Recovery Bin ───
    try {
      const editHistory = await db.creditSaleEditHistory.findMany({ where: { creditSaleId: id } })
      const payments = await db.creditPayment.findMany({ where: { creditSaleId: id } })
      const snapshotData: Record<string, unknown> = {
        id: existingCredit.id,
        shopId: existingCredit.shopId,
        creditorName: existingCredit.creditorName,
        creditorPhone: existingCredit.creditorPhone,
        itemSource: existingCredit.itemSource,
        stockId: existingCredit.stockId,
        itemName: existingCredit.itemName,
        quantity: existingCredit.quantity,
        total: existingCredit.total,
        eachUnit: existingCredit.eachUnit,
        extraCharges: existingCredit.extraCharges,
        deadline: existingCredit.deadline ? existingCredit.deadline.toISOString() : null,
        receiptNo: existingCredit.receiptNo,
        status: existingCredit.status,
        balance: existingCredit.balance,
        deposit: existingCredit.deposit,
        recordedBy: existingCredit.recordedBy,
        recordedByName: existingCredit.recordedByName,
        date: existingCredit.date.toISOString(),
        updatedAt: existingCredit.updatedAt.toISOString(),
        editHistory: editHistory.map((h) => ({
          id: h.id,
          creditSaleId: h.creditSaleId,
          editedBy: h.editedBy,
          editedByName: h.editedByName,
          previousValues: h.previousValues,
          newValues: h.newValues,
          changes: h.changes,
          date: h.date.toISOString(),
        })),
        payments: payments.map((p) => ({
          id: p.id,
          shopId: p.shopId,
          creditSaleId: p.creditSaleId,
          amount: p.amount,
          paymentMode: p.paymentMode,
          recordedBy: p.recordedBy,
          recordedByName: p.recordedByName,
          date: p.date.toISOString(),
        })),
      }
      await snapshotForRecovery({
        shopId: existingCredit.shopId,
        recordType: 'credit_sale',
        recordId: id,
        recordData: snapshotData,
        deletedBy: user.id,
        deletedByName: user.fullName || user.username,
      })
    } catch (snapErr) {
      console.error('Failed to snapshot credit sale for recovery:', snapErr)
    }

    // Delete associated edit history and payments
    await db.creditSaleEditHistory.deleteMany({ where: { creditSaleId: id } })
    await db.creditPayment.deleteMany({ where: { creditSaleId: id } })
    await db.creditSale.delete({ where: { id } })

    await db.activityLog.create({
      data: {
        shopId: existingCredit.shopId,
        userId: user.id,
        action: 'delete_credit_record',
        details: `Deleted credit sale: ${existingCredit.itemName} for ${existingCredit.creditorName}`,
      },
    })

    invalidateShopData(existingCredit.shopId)

    return NextResponse.json({ success: true, data: { message: 'Credit sale deleted' } })
  } catch (error) {
    console.error('Delete credit sale error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
