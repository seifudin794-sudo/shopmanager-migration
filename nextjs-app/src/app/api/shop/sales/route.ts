import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { snapshotForRecovery } from '@/lib/recovery-bin'
import { hasPermission, accountField } from '@/lib/api-permissions'
import { formatCurrency } from '@/lib/auth'
import { invalidateShopData } from '@/lib/response-cache'



export async function GET(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { searchParams } = new URL(request.url)
    const shopId = searchParams.get('shopId')
    const dateFrom = searchParams.get('dateFrom')
    const dateTo = searchParams.get('dateTo')
    const paymentMode = searchParams.get('paymentMode')
    const itemName = searchParams.get('itemName')
    const postedBy = searchParams.get('postedBy')

    // Pagination
    const page = parseInt(searchParams.get('page') || '1')
    const limit = Math.min(parseInt(searchParams.get('limit') || '500'), 1000)
    const skip = (page - 1) * limit

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    // Check permission: view_all_sales
    if (!hasPermission(user, 'view_all_sales') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to view sales' }, { status: 403 })
    }

    const where: Record<string, unknown> = { shopId }

    // If user doesn't have view_others_sales, filter to only their own sales
    if (!hasPermission(user, 'view_others_sales') && user.role !== 'owner') {
      where.soldBy = user.id
    }

    if (dateFrom || dateTo) {
      const dateFilter: Record<string, Date> = {}
      if (dateFrom) dateFilter.gte = new Date(dateFrom)
      if (dateTo) dateFilter.lte = new Date(dateTo)
      where.date = dateFilter
    }

    if (paymentMode) {
      where.paymentMode = paymentMode
    }

    if (itemName) {
      where.itemName = { contains: itemName }
    }

    if (postedBy) {
      where.soldBy = postedBy
    }

    const sales = await db.sale.findMany({
      where,
      orderBy: { date: 'desc' },
      take: limit,
      skip,
      include: { _count: { select: { editHistory: true } } },
    })

    return NextResponse.json({
      success: true,
      data: sales.map((s) => ({
        id: s.id,
        shopId: s.shopId,
        stockId: s.stockId,
        itemName: s.itemName,
        quantity: s.quantity,
        unitPrice: s.unitPrice,
        totalPrice: s.totalPrice,
        paymentMode: s.paymentMode,
        soldBy: s.soldBy,
        soldByName: s.soldByName,
        receiptNo: s.receiptNo,
        date: s.date.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
        editCount: s._count.editHistory,
      })),
    })
  } catch (error) {
    console.error('Get sales error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // Check permission: create_sale
    if (!hasPermission(user, 'create_sale') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to create sales' }, { status: 403 })
    }

    const body = await request.json()
    const { shopId, stockId, itemName, quantity, unitPrice, totalPrice, paymentMode } = body

    if (!shopId || !itemName || quantity === undefined || unitPrice === undefined || totalPrice === undefined || !paymentMode) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    // Generate receipt number (timestamp + random suffix to avoid race conditions)
    const now = new Date()
    const dateStr = now.getFullYear().toString() + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0')
    const rand = Math.random().toString(36).substring(2, 7).toUpperCase()
    const receiptNo = `RCP-${dateStr}-${rand}`

    // If stockId provided, decrement stock quantity
    if (stockId) {
      const stockItem = await db.stock.findUnique({ where: { id: stockId } })
      if (stockItem) {
        if (stockItem.quantity < quantity) {
          return NextResponse.json({ success: false, error: 'Insufficient stock quantity' }, { status: 400 })
        }
        await db.stock.update({
          where: { id: stockId },
          data: { quantity: stockItem.quantity - quantity },
        })

        // Create stock history entry
        await db.stockHistory.create({
          data: {
            shopId,
            stockId,
            action: 'sale',
            quantity: -quantity,
            details: `Sold ${quantity} units of ${stockItem.name} - Receipt: ${receiptNo}`,
          },
        })
      }
    }

    // Force soldBy to the authenticated user's ID to prevent spoofing
    const soldBy = user.id

    // Get soldBy user name
    const soldByName = user.fullName || user.username || ''

    const sale = await db.sale.create({
      data: {
        shopId,
        stockId: stockId || null,
        itemName,
        quantity,
        unitPrice,
        totalPrice,
        paymentMode,
        soldBy,
        soldByName,
        receiptNo,
      },
    })

    // ─── Update account balance ───
    try {
      let account = await db.accountBalance.findUnique({ where: { shopId } })
      if (!account) {
        account = await db.accountBalance.create({
          data: { shopId, cashBalance: 0, mpesaBalance: 0, bankBalance: 0 }
        })
      }

      const field = accountField(paymentMode)
      const currentBalance = account[field] as number
      const newBalance = currentBalance + totalPrice

      const updateData: Record<string, number> = {}
      updateData[field] = newBalance

      await db.accountBalance.update({
        where: { shopId },
        data: updateData,
      })

      // Create account transaction record
      await db.accountTransaction.create({
        data: {
          shopId,
          accountBalanceId: account.id,
          type: 'sale_income',
          fromAccount: 'external',
          toAccount: paymentMode,
          amount: totalPrice,
          description: `Sale - Receipt ${receiptNo}: ${itemName} x${quantity}`,
          recordedBy: user.id,
          recordedByName: user.fullName || user.username,
        },
      })
    } catch (accError) {
      console.error('Account balance update error (sale):', accError)
      // Don't fail the sale if account update fails
    }

    // Log activity
    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'create_sale',
        details: `Sale created: ${itemName} x${quantity} - ${receiptNo} (${paymentMode})`,
      },
    })

    invalidateShopData(shopId)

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
      },
    }, { status: 201 })
  } catch (error) {
    console.error('Create sale error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // Check permission: edit_sale
    if (!hasPermission(user, 'edit_sale') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to edit sales' }, { status: 403 })
    }

    const body = await request.json()
    const { id, shopId, quantity, unitPrice, totalPrice, paymentMode } = body

    if (!id || !shopId) {
      return NextResponse.json({ success: false, error: 'Missing required fields: id, shopId' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    const existingSale = await db.sale.findFirst({ where: { id, shopId } })
    if (!existingSale) {
      return NextResponse.json({ success: false, error: 'Sale not found' }, { status: 404 })
    }

    // If user doesn't have edit_others_sales, they can only edit their own sales
    if (!hasPermission(user, 'edit_others_sales') && user.role !== 'owner') {
      if (existingSale.soldBy !== user.id) {
        return NextResponse.json({ success: false, error: "No permission to edit other users' sales" }, { status: 403 })
      }
    }

    const updateData: Record<string, unknown> = {}
    if (quantity !== undefined) updateData.quantity = quantity
    if (unitPrice !== undefined) updateData.unitPrice = unitPrice
    if (totalPrice !== undefined) updateData.totalPrice = totalPrice
    if (paymentMode !== undefined) updateData.paymentMode = paymentMode

    // If quantity changed and there's a stock item, adjust stock
    if (quantity !== undefined && existingSale.stockId) {
      const quantityDiff = quantity - existingSale.quantity
      if (quantityDiff !== 0) {
        const stockItem = await db.stock.findUnique({ where: { id: existingSale.stockId } })
        if (stockItem) {
          const newStockQty = stockItem.quantity - quantityDiff
          if (newStockQty < 0) {
            return NextResponse.json({ success: false, error: 'Insufficient stock for this change' }, { status: 400 })
          }
          await db.stock.update({
            where: { id: existingSale.stockId },
            data: { quantity: newStockQty },
          })
          await db.stockHistory.create({
            data: {
              shopId,
              stockId: existingSale.stockId,
              action: quantityDiff > 0 ? 'sale' : 'return',
              quantity: -quantityDiff,
              details: `Sale edit adjustment: ${existingSale.itemName} - Receipt: ${existingSale.receiptNo}`,
            },
          })
        }
      }
    }

    // ─── Adjust account balance if totalPrice or paymentMode changed ───
    const newTotalPrice = totalPrice !== undefined ? totalPrice : existingSale.totalPrice
    const newPaymentMode = paymentMode !== undefined ? paymentMode : existingSale.paymentMode
    const totalChanged = newTotalPrice !== existingSale.totalPrice
    const modeChanged = newPaymentMode !== existingSale.paymentMode

    if (totalChanged || modeChanged) {
      try {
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
            description: `Sale edited - Receipt ${existingSale.receiptNo}: adjusted from ${existingSale.paymentMode} ${formatCurrency(existingSale.totalPrice)} to ${newPaymentMode} ${formatCurrency(newTotalPrice)}`,
            recordedBy: user.id,
            recordedByName: user.fullName || user.username,
          },
        })
      } catch (accError) {
        console.error('Account balance adjustment error (sale edit):', accError)
      }
    }

    const updated = await db.sale.update({
      where: { id },
      data: updateData,
    })

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'edit_sale',
        details: `Sale edited: ${updated.itemName} x${updated.quantity} - ${updated.receiptNo}`,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        id: updated.id,
        shopId: updated.shopId,
        stockId: updated.stockId,
        itemName: updated.itemName,
        quantity: updated.quantity,
        unitPrice: updated.unitPrice,
        totalPrice: updated.totalPrice,
        paymentMode: updated.paymentMode,
        soldBy: updated.soldBy,
        soldByName: updated.soldByName,
        receiptNo: updated.receiptNo,
        date: updated.date.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    })
  } catch (error) {
    console.error('Edit sale error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // Check permission: delete_sale
    if (!hasPermission(user, 'delete_sale') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to delete sales' }, { status: 403 })
    }

    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    const shopId = searchParams.get('shopId')

    if (!id || !shopId) {
      return NextResponse.json({ success: false, error: 'Missing required fields: id, shopId' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    const existingSale = await db.sale.findFirst({ where: { id, shopId } })
    if (!existingSale) {
      return NextResponse.json({ success: false, error: 'Sale not found' }, { status: 404 })
    }

    // If user doesn't have edit_others_sales, they can only delete their own sales
    if (!hasPermission(user, 'edit_others_sales') && user.role !== 'owner') {
      if (existingSale.soldBy !== user.id) {
        return NextResponse.json({ success: false, error: "No permission to delete other users' sales" }, { status: 403 })
      }
    }

    // Restore stock quantity if sale had stock
    if (existingSale.stockId) {
      const stockItem = await db.stock.findUnique({ where: { id: existingSale.stockId } })
      if (stockItem) {
        await db.stock.update({
          where: { id: existingSale.stockId },
          data: { quantity: stockItem.quantity + existingSale.quantity },
        })
        await db.stockHistory.create({
          data: {
            shopId,
            stockId: existingSale.stockId,
            action: 'return',
            quantity: existingSale.quantity,
            details: `Sale deleted, stock restored: ${existingSale.itemName} - Receipt: ${existingSale.receiptNo}`,
          },
        })
      }
    }

    // ─── Reverse account balance ───
    try {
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
      console.error('Account balance reversal error (sale delete):', accError)
      // Don't fail the delete if account reversal fails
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
        editHistory: saleEditHistory.map((h) => ({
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
        shopId,
        userId: user.id,
        action: 'delete_sale',
        details: `Sale deleted: ${existingSale.itemName} x${existingSale.quantity} - ${existingSale.receiptNo}`,
      },
    })

    return NextResponse.json({ success: true, data: { message: 'Sale deleted' } })
  } catch (error) {
    console.error('Delete sale error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
