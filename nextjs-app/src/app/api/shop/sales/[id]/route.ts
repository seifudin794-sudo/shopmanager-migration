import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { snapshotForRecovery } from '@/lib/recovery-bin'
import { hasPermission, accountField } from '@/lib/api-permissions'
import { invalidateShopData } from '@/lib/response-cache'



export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { id } = await params
    const { searchParams } = new URL(request.url)
    const action = searchParams.get('action')

    // Get edit history for a sale
    if (action === 'history') {
      const sale = await db.sale.findUnique({ where: { id } })
      if (!sale) {
        return NextResponse.json({ success: false, error: 'Sale not found' }, { status: 404 })
      }
      if (!(await userHasShopAccess(user, sale.shopId))) {
        return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
      }

      const history = await db.saleEditHistory.findMany({
        where: { saleId: id },
        orderBy: { date: 'desc' },
      })

      return NextResponse.json({
        success: true,
        data: history.map((h) => ({
          id: h.id,
          editedBy: h.editedBy,
          editedByName: h.editedByName,
          previousQty: h.previousQty,
          previousTotalPrice: h.previousTotalPrice,
          previousPaymentMode: h.previousPaymentMode,
          newQty: h.newQty,
          newTotalPrice: h.newTotalPrice,
          newPaymentMode: h.newPaymentMode,
          date: h.date.toISOString(),
        })),
      })
    }

    // Get single sale with edit count
    const sale = await db.sale.findUnique({
      where: { id },
      include: { _count: { select: { editHistory: true } } },
    })
    if (!sale) {
      return NextResponse.json({ success: false, error: 'Sale not found' }, { status: 404 })
    }
    if (!(await userHasShopAccess(user, sale.shopId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    return NextResponse.json({
      success: true,
      data: {
        id: sale.id,
        shopId: sale.shopId,
        stockId: sale.stockId,
        itemName: sale.itemName,
        quantity: sale.quantity,
        unitPrice: sale.unitPrice,
        totalPrice: sale.totalPrice,
        paymentMode: sale.paymentMode,
        soldBy: sale.soldBy,
        soldByName: sale.soldByName,
        receiptNo: sale.receiptNo,
        date: sale.date.toISOString(),
        updatedAt: sale.updatedAt.toISOString(),
        editCount: sale._count.editHistory,
      },
    })
  } catch (error) {
    console.error('Get sale error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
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
    const { id } = await params
    const body = await request.json()
    const { quantity, totalPrice, paymentMode, itemName } = body

    const existingSale = await db.sale.findUnique({ where: { id } })
    if (!existingSale) {
      return NextResponse.json({ success: false, error: 'Sale not found' }, { status: 404 })
    }

    if (!(await userHasShopAccess(user, existingSale.shopId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    if (!hasPermission(user, 'edit_sale') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to edit sales' }, { status: 403 })
    }

    // If user doesn't have edit_others_sales, they can only edit their own sales
    if (!hasPermission(user, 'edit_others_sales') && user.role !== 'owner') {
      if (existingSale.soldBy !== user.id) {
        return NextResponse.json({ success: false, error: "No permission to edit other users' sales" }, { status: 403 })
      }
    }

    const updateData: Record<string, unknown> = {}
    if (quantity !== undefined) updateData.quantity = quantity
    if (totalPrice !== undefined) updateData.totalPrice = totalPrice
    if (paymentMode !== undefined) updateData.paymentMode = paymentMode
    if (itemName !== undefined) updateData.itemName = itemName
    // Recalculate unitPrice
    if (quantity !== undefined && totalPrice !== undefined && quantity > 0) {
      updateData.unitPrice = totalPrice / quantity
    }

    // ─── Adjust account balance if totalPrice or paymentMode changed ───
    const newTotalPrice = totalPrice !== undefined ? totalPrice : existingSale.totalPrice
    const newPaymentMode = paymentMode !== undefined ? paymentMode : existingSale.paymentMode
    const totalChanged = newTotalPrice !== existingSale.totalPrice
    const modeChanged = newPaymentMode !== existingSale.paymentMode

    if (totalChanged || modeChanged) {
      try {
        const shopId = existingSale.shopId
        let account = await db.accountBalance.findUnique({ where: { shopId } })
        if (!account) {
          account = await db.accountBalance.create({
            data: { shopId, cashBalance: 0, mpesaBalance: 0, bankBalance: 0 }
          })
        }

        // Reverse the old amount from old account
        const oldField = accountField(existingSale.paymentMode)
        const updateDataAcc: Record<string, number> = {}
        updateDataAcc[oldField] = (account[oldField] as number) - existingSale.totalPrice

        // Add the new amount to new account
        const newField = accountField(newPaymentMode)
        updateDataAcc[newField] = (account[newField] as number) + newTotalPrice

        await db.accountBalance.update({
          where: { shopId },
          data: updateDataAcc,
        })

        await db.accountTransaction.create({
          data: {
            shopId,
            accountBalanceId: account.id,
            type: 'sale_income',
            fromAccount: 'external',
            toAccount: newPaymentMode,
            amount: newTotalPrice,
            description: `Sale edited - Receipt ${existingSale.receiptNo}: adjusted account`,
            recordedBy: user.id,
            recordedByName: user.fullName || user.username,
          },
        })
      } catch (accError) {
        console.error('Account balance adjustment error (sale edit [id]):', accError)
      }
    }

    const sale = await db.sale.update({
      where: { id },
      data: updateData,
    })

    // Record edit history
    await db.saleEditHistory.create({
      data: {
        saleId: id,
        editedBy: user.id,
        editedByName: user.fullName || user.username,
        previousQty: existingSale.quantity,
        previousTotalPrice: existingSale.totalPrice,
        previousPaymentMode: existingSale.paymentMode,
        newQty: quantity ?? existingSale.quantity,
        newTotalPrice: totalPrice ?? existingSale.totalPrice,
        newPaymentMode: paymentMode ?? existingSale.paymentMode,
      },
    })

    await db.activityLog.create({
      data: {
        shopId: existingSale.shopId,
        userId: user.id,
        action: 'edit_sale',
        details: `Sale updated: ${existingSale.receiptNo}`,
      },
    })

    invalidateShopData(existingSale.shopId)

    return NextResponse.json({
      success: true,
      data: {
        id: sale.id,
        itemName: sale.itemName,
        quantity: sale.quantity,
        unitPrice: sale.unitPrice,
        totalPrice: sale.totalPrice,
        paymentMode: sale.paymentMode,
        receiptNo: sale.receiptNo,
        date: sale.date.toISOString(),
        updatedAt: sale.updatedAt.toISOString(),
      },
    })
  } catch (error) {
    console.error('Update sale error:', error)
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
    const { id } = await params

    const existingSale = await db.sale.findUnique({ where: { id } })
    if (!existingSale) {
      return NextResponse.json({ success: false, error: 'Sale not found' }, { status: 404 })
    }

    if (!(await userHasShopAccess(user, existingSale.shopId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    if (!hasPermission(user, 'delete_sale') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to delete sales' }, { status: 403 })
    }

    // If user doesn't have edit_others_sales, they can only delete their own sales
    if (!hasPermission(user, 'edit_others_sales') && user.role !== 'owner') {
      if (existingSale.soldBy !== user.id) {
        return NextResponse.json({ success: false, error: "No permission to delete other users' sales" }, { status: 403 })
      }
    }

    // Reverse stock quantity if stockId exists
    if (existingSale.stockId) {
      const stockItem = await db.stock.findUnique({ where: { id: existingSale.stockId } })
      if (stockItem) {
        await db.stock.update({
          where: { id: existingSale.stockId },
          data: { quantity: stockItem.quantity + existingSale.quantity },
        })

        await db.stockHistory.create({
          data: {
            shopId: existingSale.shopId,
            stockId: existingSale.stockId,
            action: 'return',
            quantity: existingSale.quantity,
            details: `Sale deleted, stock returned: ${existingSale.itemName} x${existingSale.quantity} - Receipt: ${existingSale.receiptNo}`,
          },
        })
      }
    }

    // ─── Reverse account balance ───
    try {
      const shopId = existingSale.shopId
      let account = await db.accountBalance.findUnique({ where: { shopId } })
      if (!account) {
        account = await db.accountBalance.create({
          data: { shopId, cashBalance: 0, mpesaBalance: 0, bankBalance: 0 }
        })
      }

      const field = accountField(existingSale.paymentMode)
      const currentBalance = account[field] as number
      const newBalance = Math.max(0, currentBalance - existingSale.totalPrice)

      const updateData: Record<string, number> = {}
      updateData[field] = newBalance

      await db.accountBalance.update({
        where: { shopId },
        data: updateData,
      })

      await db.accountTransaction.create({
        data: {
          shopId,
          accountBalanceId: account.id,
          type: 'sale_reversal',
          fromAccount: existingSale.paymentMode,
          toAccount: 'external',
          amount: existingSale.totalPrice,
          description: `Sale deleted - Receipt ${existingSale.receiptNo}: ${existingSale.itemName} x${existingSale.quantity}`,
          recordedBy: user.id,
          recordedByName: user.fullName || user.username,
        },
      })
    } catch (accError) {
      console.error('Account balance reversal error (sale delete [id]):', accError)
    }

    // ─── Snapshot for Recovery Bin ───
    try {
      const saleEditHistory = await db.saleEditHistory.findMany({ where: { saleId: id } })
      const snapshotData: Record<string, unknown> = {
        id: existingSale.id,
        shopId: existingSale.shopId,
        stockId: existingSale.stockId,
        itemName: existingSale.itemName,
        quantity: existingSale.quantity,
        unitPrice: existingSale.unitPrice,
        totalPrice: existingSale.totalPrice,
        paymentMode: existingSale.paymentMode,
        soldBy: existingSale.soldBy,
        soldByName: existingSale.soldByName,
        receiptNo: existingSale.receiptNo,
        date: existingSale.date.toISOString(),
        updatedAt: existingSale.updatedAt.toISOString(),
        saleEditHistory: saleEditHistory.map((h) => ({
          id: h.id,
          editedBy: h.editedBy,
          editedByName: h.editedByName,
          previousQty: h.previousQty,
          previousTotalPrice: h.previousTotalPrice,
          previousPaymentMode: h.previousPaymentMode,
          newQty: h.newQty,
          newTotalPrice: h.newTotalPrice,
          newPaymentMode: h.newPaymentMode,
          date: h.date.toISOString(),
        })),
      }
      await snapshotForRecovery({
        shopId: existingSale.shopId,
        recordType: 'sale',
        recordId: id,
        recordData: snapshotData,
        deletedBy: user.id,
        deletedByName: user.fullName || user.username,
      })
    } catch (snapErr) {
      console.error('Failed to snapshot sale for recovery:', snapErr)
    }

    // Delete edit history first
    await db.saleEditHistory.deleteMany({ where: { saleId: id } })
    await db.sale.delete({ where: { id } })

    await db.activityLog.create({
      data: {
        shopId: existingSale.shopId,
        userId: user.id,
        action: 'delete_sale',
        details: `Sale deleted: ${existingSale.receiptNo} - ${existingSale.itemName}`,
      },
    })

    invalidateShopData(existingSale.shopId)

    return NextResponse.json({ success: true, data: { message: 'Sale deleted successfully' } })
  } catch (error) {
    console.error('Delete sale error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
