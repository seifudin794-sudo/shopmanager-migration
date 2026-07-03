import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'
import { snapshotForRecovery } from '@/lib/recovery-bin'
import { invalidateShopData } from '@/lib/response-cache'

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
    const { action } = body

    const existingStock = await db.stock.findUnique({ where: { id } })
    if (!existingStock) {
      return NextResponse.json({ success: false, error: 'Stock item not found' }, { status: 404 })
    }

    if (!(await userHasShopAccess(user, existingStock.shopId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    if (action === 'add') {
      if (!hasPermission(user, 'receive_stock') && user.role !== 'owner') {
        return NextResponse.json({ success: false, error: 'Permission denied' }, { status: 403 })
      }
      const { quantity } = body
      if (quantity === undefined || quantity <= 0) {
        return NextResponse.json({ success: false, error: 'Valid quantity is required for addition' }, { status: 400 })
      }

      const previousQty = existingStock.quantity
      const updatedStock = await db.stock.update({
        where: { id },
        data: { quantity: existingStock.quantity + Number(quantity) },
      })

      await db.stockHistory.create({
        data: {
          shopId: existingStock.shopId,
          stockId: id,
          action: 'addition',
          quantity: Number(quantity),
          previousValues: JSON.stringify({ quantity: previousQty }),
          details: `Added ${quantity} units to ${existingStock.name}`,
          editedBy: user.id,
          editedByName: user.fullName || user.username,
        },
      })

      await db.activityLog.create({
        data: {
          shopId: existingStock.shopId,
          userId: user.id,
          action: 'receive_stock',
          details: `Received ${quantity} units of ${existingStock.name}`,
        },
      })

      invalidateShopData(existingStock.shopId)

      return NextResponse.json({
        success: true,
        data: {
          id: updatedStock.id,
          name: updatedStock.name,
          buyingPrice: updatedStock.buyingPrice,
          sellingPrice: updatedStock.sellingPrice,
          quantity: updatedStock.quantity,
          threshold: updatedStock.threshold,
          updatedAt: updatedStock.updatedAt.toISOString(),
        },
      })
    }

    if (action === 'edit') {
      if (!hasPermission(user, 'edit_product') && user.role !== 'owner') {
        return NextResponse.json({ success: false, error: 'Permission denied' }, { status: 403 })
      }

      const { name, buyingPrice, sellingPrice, quantity, threshold, expiryDate, expiryReminder, expiryReminderDate } = body

      // Save previous values for history
      const previousValues: Record<string, unknown> = {
        name: existingStock.name,
        buyingPrice: existingStock.buyingPrice,
        sellingPrice: existingStock.sellingPrice,
        quantity: existingStock.quantity,
        threshold: existingStock.threshold,
        expiryDate: existingStock.expiryDate ? existingStock.expiryDate.toISOString() : null,
        expiryReminder: existingStock.expiryReminder,
      }

      const updateData: Record<string, unknown> = {}
      if (name !== undefined) updateData.name = name
      if (buyingPrice !== undefined) updateData.buyingPrice = Number(buyingPrice)
      if (sellingPrice !== undefined) updateData.sellingPrice = Number(sellingPrice)
      if (quantity !== undefined) updateData.quantity = Number(quantity)
      if (threshold !== undefined) updateData.threshold = Number(threshold)
      if (expiryDate !== undefined) updateData.expiryDate = expiryDate ? new Date(expiryDate) : null
      if (expiryReminder !== undefined) updateData.expiryReminder = expiryReminder

      // Calculate expiry reminder date
      if (expiryDate && expiryReminder) {
        const expDate = new Date(expiryDate)
        const reminderMs: Record<string, number> = {
          '1_week': 7 * 24 * 60 * 60 * 1000,
          '2_weeks': 14 * 24 * 60 * 60 * 1000,
          '3_weeks': 21 * 24 * 60 * 60 * 1000,
          '1_month': 30 * 24 * 60 * 60 * 1000,
          '3_months': 90 * 24 * 60 * 60 * 1000,
        }
        if (expiryReminder === 'custom' && expiryReminderDate) {
          updateData.expiryReminderDate = new Date(expiryReminderDate)
        } else if (reminderMs[expiryReminder]) {
          updateData.expiryReminderDate = new Date(expDate.getTime() - reminderMs[expiryReminder])
        }
      } else if (expiryDate === null) {
        updateData.expiryReminderDate = null
        updateData.expiryReminder = ''
      }

      const updatedStock = await db.stock.update({
        where: { id },
        data: updateData,
      })

      const changes: string[] = []
      if (name && name !== existingStock.name) changes.push(`name: ${existingStock.name} → ${name}`)
      if (buyingPrice !== undefined && Number(buyingPrice) !== existingStock.buyingPrice) changes.push(`buying: ${existingStock.buyingPrice} → ${buyingPrice}`)
      if (sellingPrice !== undefined && Number(sellingPrice) !== existingStock.sellingPrice) changes.push(`selling: ${existingStock.sellingPrice} → ${sellingPrice}`)
      if (quantity !== undefined && Number(quantity) !== existingStock.quantity) changes.push(`quantity: ${existingStock.quantity} → ${quantity}`)
      if (threshold !== undefined && Number(threshold) !== existingStock.threshold) changes.push(`threshold: ${existingStock.threshold} → ${threshold}`)

      await db.stockHistory.create({
        data: {
          shopId: existingStock.shopId,
          stockId: id,
          action: 'edit',
          quantity: existingStock.quantity,
          previousValues: JSON.stringify(previousValues),
          details: changes.length > 0 ? `Edited: ${changes.join(', ')}` : `Edited ${existingStock.name}`,
          editedBy: user.id,
          editedByName: user.fullName || user.username,
        },
      })

      await db.activityLog.create({
        data: {
          shopId: existingStock.shopId,
          userId: user.id,
          action: 'edit_product',
          details: `Edited stock item: ${existingStock.name}`,
        },
      })

      invalidateShopData(existingStock.shopId)

      return NextResponse.json({
        success: true,
        data: {
          id: updatedStock.id,
          name: updatedStock.name,
          buyingPrice: updatedStock.buyingPrice,
          sellingPrice: updatedStock.sellingPrice,
          quantity: updatedStock.quantity,
          threshold: updatedStock.threshold,
          expiryDate: updatedStock.expiryDate ? updatedStock.expiryDate.toISOString() : null,
          expiryReminder: updatedStock.expiryReminder,
          expiryReminderDate: updatedStock.expiryReminderDate ? updatedStock.expiryReminderDate.toISOString() : null,
          updatedAt: updatedStock.updatedAt.toISOString(),
        },
      })
    }

    return NextResponse.json({ success: false, error: 'Invalid action. Use "add" or "edit"' }, { status: 400 })
  } catch (error) {
    console.error('Update stock error:', error)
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
    const { searchParams } = new URL(request.url)
    const shopId = searchParams.get('shopId')

    const existingStock = await db.stock.findUnique({ where: { id } })
    if (!existingStock) {
      return NextResponse.json({ success: false, error: 'Stock item not found' }, { status: 404 })
    }

    if (!(await userHasShopAccess(user, existingStock.shopId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    if (!hasPermission(user, 'delete_product') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'Permission denied' }, { status: 403 })
    }

    // Create history entry for deletion
    await db.stockHistory.create({
      data: {
        shopId: existingStock.shopId,
        stockId: id,
        action: 'edit',
        quantity: existingStock.quantity,
        previousValues: JSON.stringify({
          name: existingStock.name,
          buyingPrice: existingStock.buyingPrice,
          sellingPrice: existingStock.sellingPrice,
          quantity: existingStock.quantity,
          threshold: existingStock.threshold,
        }),
        details: `Deleted stock item: ${existingStock.name} (had ${existingStock.quantity} units)`,
      },
    })

    await db.activityLog.create({
      data: {
        shopId: existingStock.shopId,
        userId: user.id,
        action: 'delete_product',
        details: `Deleted stock item: ${existingStock.name}`,
      },
    })

    // ─── Snapshot for Recovery Bin ───
    try {
      const stockHistory = await db.stockHistory.findMany({ where: { stockId: id } })
      const snapshotData: Record<string, unknown> = {
        id: existingStock.id,
        shopId: existingStock.shopId,
        name: existingStock.name,
        buyingPrice: existingStock.buyingPrice,
        sellingPrice: existingStock.sellingPrice,
        quantity: existingStock.quantity,
        threshold: existingStock.threshold,
        expiryDate: existingStock.expiryDate ? existingStock.expiryDate.toISOString() : null,
        expiryReminder: existingStock.expiryReminder,
        expiryReminderDate: existingStock.expiryReminderDate ? existingStock.expiryReminderDate.toISOString() : null,
        dateAdded: existingStock.dateAdded ? existingStock.dateAdded.toISOString() : null,
        updatedAt: existingStock.updatedAt.toISOString(),
        stockHistory: stockHistory.map((h) => ({
          id: h.id,
          shopId: h.shopId,
          stockId: h.stockId,
          action: h.action,
          quantity: h.quantity,
          previousValues: h.previousValues,
          details: h.details,
          editedBy: h.editedBy,
          editedByName: h.editedByName,
          date: h.date.toISOString(),
        })),
      }
      await snapshotForRecovery({
        shopId: existingStock.shopId,
        recordType: 'stock',
        recordId: id,
        recordData: snapshotData,
        deletedBy: user.id,
        deletedByName: user.fullName || user.username,
      })
    } catch (snapErr) {
      console.error('Failed to snapshot stock for recovery:', snapErr)
    }

    // Delete stock history entries first (foreign key constraint)
    await db.stockHistory.deleteMany({ where: { stockId: id } })

    // Also delete related sales references (set stockId to null)
    await db.sale.updateMany({
      where: { stockId: id },
      data: { stockId: null },
    })

    // Delete the stock item
    await db.stock.delete({ where: { id } })

    invalidateShopData(existingStock.shopId)

    return NextResponse.json({
      success: true,
      message: `Deleted ${existingStock.name}`,
    })
  } catch (error) {
    console.error('Delete stock error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
