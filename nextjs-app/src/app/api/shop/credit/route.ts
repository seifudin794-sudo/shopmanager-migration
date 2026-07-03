import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'
import { snapshotForRecovery } from '@/lib/recovery-bin'
import { invalidateShopData } from '@/lib/response-cache'
function generateReceiptNo(): string {
  const ts = Date.now().toString(36).toUpperCase()
  const rand = Math.random().toString(36).substring(2, 5).toUpperCase()
  return `CR-${ts}-${rand}`
}

interface ExtraCharge {
  description: string
  amount: number
  chargeType: 'cash' | 'service'
  deductFrom: string
}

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
    const status = searchParams.get('status')
    const recordedBy = searchParams.get('recordedBy')

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    // Pagination
    const page = parseInt(searchParams.get('page') || '1')
    const limit = Math.min(parseInt(searchParams.get('limit') || '500'), 1000)
    const skip = (page - 1) * limit

    if (!hasPermission(user, 'view_item_credit_balances') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to view item credit records' }, { status: 403 })
    }

    const where: Record<string, unknown> = { shopId }

    if (dateFrom || dateTo) {
      const dateFilter: Record<string, Date> = {}
      if (dateFrom) dateFilter.gte = new Date(dateFrom)
      if (dateTo) dateFilter.lte = new Date(dateTo)
      where.date = dateFilter
    }

    if (status) where.status = status
    if (recordedBy) where.recordedBy = recordedBy

    const creditSales = await db.creditSale.findMany({
      where,
      orderBy: { date: 'desc' },
      take: limit,
      skip,
      include: {
        payments: { orderBy: { date: 'desc' } },
        editHistory: { orderBy: { date: 'desc' } },
      },
    })

    return NextResponse.json({
      success: true,
      data: creditSales.map((c) => ({
        id: c.id,
        shopId: c.shopId,
        creditorName: c.creditorName,
        creditorPhone: c.creditorPhone,
        itemSource: c.itemSource,
        stockId: c.stockId,
        itemName: c.itemName,
        quantity: c.quantity,
        total: c.total,
        eachUnit: c.eachUnit,
        extraCharges: c.extraCharges || '[]',
        deposit: c.deposit || 0,
        depositPaymentMode: c.depositPaymentMode || 'cash',
        deadline: c.deadline?.toISOString() || null,
        receiptNo: c.receiptNo,
        status: c.status,
        balance: c.balance,
        recordedBy: c.recordedBy,
        recordedByName: c.recordedByName,
        date: c.date.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        payments: c.payments.map((p) => ({
          id: p.id,
          amount: p.amount,
          paymentMode: p.paymentMode,
          recordedByName: p.recordedByName,
          date: p.date.toISOString(),
        })),
        editHistory: c.editHistory.map((e) => ({
          id: e.id,
          editedBy: e.editedBy,
          editedByName: e.editedByName,
          previousValues: e.previousValues,
          newValues: e.newValues,
          changes: e.changes,
          date: e.date.toISOString(),
        })),
      })),
    })
  } catch (error) {
    console.error('Get credit sales error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    if (!hasPermission(user, 'create_item_credit') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to create item credit' }, { status: 403 })
    }

    const body = await request.json()
    const { shopId, creditorName, creditorPhone, deadline, items, extraCharges, deposit, depositPaymentMode } = body

    // Support both single item and batch (items array) creation
    if (!shopId || !creditorName) {
      return NextResponse.json({ success: false, error: 'Missing required fields: shopId, creditorName' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    const receiptNo = generateReceiptNo()
    const createdRecords: any[] = []

    // Parse extra charges
    const parsedExtraCharges: ExtraCharge[] = Array.isArray(extraCharges) ? extraCharges : []
    const extraChargesJson = JSON.stringify(parsedExtraCharges)
    const extraChargesTotal = parsedExtraCharges.reduce((sum: number, ec: ExtraCharge) => sum + Number(ec.amount), 0)

    // Deduct cash-type extra charges from accounts
    for (const ec of parsedExtraCharges) {
      if (ec.chargeType === 'cash' && ec.deductFrom && ec.deductFrom !== 'daily_sales') {
        try {
          const accountBalance = await db.accountBalance.findUnique({ where: { shopId } })
          if (accountBalance) {
            const field = ec.deductFrom === 'cash' ? 'cashBalance' : ec.deductFrom === 'mpesa' ? 'mpesaBalance' : ec.deductFrom === 'bank' ? 'bankBalance' : null
            if (field) {
              const currentBal = accountBalance[field] as number
              if (currentBal >= Number(ec.amount)) {
                await db.accountBalance.update({
                  where: { shopId },
                  data: { [field]: currentBal - Number(ec.amount) },
                })
                await db.accountTransaction.create({
                  data: {
                    shopId,
                    accountBalanceId: accountBalance.id,
                    type: 'expense_payment',
                    fromAccount: ec.deductFrom,
                    toAccount: '',
                    amount: Number(ec.amount),
                    description: `Credit extra charge: ${ec.description}`,
                    recordedBy: user.id,
                    recordedByName: user.fullName || user.username,
                  },
                })
              }
            }
          }
        } catch (err) {
          console.error('Failed to deduct extra charge from account:', err)
        }
      }
    }

    // Batch mode: items array provided
    if (items && Array.isArray(items) && items.length > 0) {
      // Calculate total for balance (items total + extra charges)
      const itemsTotal = items.reduce((sum: number, item: { total: number }) => sum + Number(item.total), 0)
      const _totalBalance = itemsTotal + extraChargesTotal
      const depositAmount = Number(deposit) || 0

      // Distribute deposit proportionally across items
      let remainingDeposit = depositAmount

      for (const item of items) {
        if (!item.itemName || !item.total || item.total <= 0) continue

        // Deduct from stock if stockId provided
        if (item.stockId) {
          const stockItem = await db.stock.findFirst({ where: { id: item.stockId, shopId } })
          if (stockItem) {
            const deductQty = item.quantity || 1
            const newQty = Math.max(0, stockItem.quantity - deductQty)
            await db.stock.update({
              where: { id: item.stockId },
              data: { quantity: newQty },
            })
          }
        }

        // Calculate proportional deposit for this item
        const itemTotal = Number(item.total)
        const itemDeposit = itemsTotal > 0 ? Math.min(remainingDeposit, Math.round(depositAmount * (itemTotal / itemsTotal))) : 0
        remainingDeposit -= itemDeposit

        const adjustedBalance = Math.max(0, itemTotal - itemDeposit)
        const adjustedStatus = adjustedBalance <= 0 ? 'paid' : itemDeposit > 0 ? 'partial' : 'unpaid'

        const creditSale = await db.creditSale.create({
          data: {
            shopId,
            creditorName: creditorName.trim(),
            creditorPhone: creditorPhone?.trim() || '',
            itemSource: item.itemSource || 'stock',
            stockId: item.stockId || '',
            itemName: item.itemName,
            quantity: item.quantity || 1,
            total: itemTotal,
            eachUnit: item.eachUnit ? Number(item.eachUnit) : itemTotal / (item.quantity || 1),
            extraCharges: extraChargesJson,
            deadline: deadline ? new Date(deadline) : null,
            receiptNo,
            deposit: itemDeposit,
            depositPaymentMode: depositPaymentMode || 'cash',
            balance: adjustedBalance,
            status: adjustedStatus,
            recordedBy: user.id,
            recordedByName: user.fullName || user.username,
          },
        })

        // Auto-create payment record for deposit on first item
        if (itemDeposit > 0 && createdRecords.length === 0) {
          await db.creditPayment.create({
            data: {
              shopId,
              creditSaleId: creditSale.id,
              amount: depositAmount,
              paymentMode: depositPaymentMode || 'cash',
              recordedBy: user.id,
              recordedByName: user.fullName || user.username,
            },
          })
        }

        createdRecords.push(creditSale)
      }
    } else {
      // Single item mode (backward compatible)
      const { itemSource, itemName, quantity, total, eachUnit, stockId, deposit } = body
      if (!itemName || total === undefined) {
        return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
      }

      // Deduct from stock if stockId provided
      if (stockId) {
        const stockItem = await db.stock.findFirst({ where: { id: stockId, shopId } })
        if (stockItem) {
          const deductQty = quantity || 1
          const newQty = Math.max(0, stockItem.quantity - deductQty)
          await db.stock.update({
            where: { id: stockId },
            data: { quantity: newQty },
          })
        }
      }

      const depositAmount = Number(deposit) || 0
      const adjustedTotal = Number(total)
      const adjustedBalance = Math.max(0, adjustedTotal - depositAmount)
      const adjustedStatus = adjustedBalance <= 0 ? 'paid' : depositAmount > 0 ? 'partial' : 'unpaid'

      const creditSale = await db.creditSale.create({
        data: {
          shopId,
          creditorName: creditorName.trim(),
          creditorPhone: creditorPhone?.trim() || '',
          itemSource: itemSource || 'stock',
          stockId: stockId || '',
          itemName,
          quantity: quantity || 1,
          total: adjustedTotal,
          eachUnit: eachUnit ? Number(eachUnit) : Number(total) / (quantity || 1),
          extraCharges: extraChargesJson,
          deposit: depositAmount,
          depositPaymentMode: depositPaymentMode || 'cash',
          deadline: deadline ? new Date(deadline) : null,
          receiptNo,
          balance: adjustedBalance,
          status: adjustedStatus,
          recordedBy: user.id,
          recordedByName: user.fullName || user.username,
        },
      })

      // Auto-create payment record for deposit
      if (depositAmount > 0) {
        await db.creditPayment.create({
          data: {
            shopId,
            creditSaleId: creditSale.id,
            amount: depositAmount,
            paymentMode: depositPaymentMode || 'cash',
            recordedBy: user.id,
            recordedByName: user.fullName || user.username,
          },
        })
      }

      createdRecords.push(creditSale)
    }

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'create_item_credit',
        details: `Item credit created: ${createdRecords.length} item(s) for ${creditorName} - Receipt: ${receiptNo}${parsedExtraCharges.length > 0 ? ` (Extra charges: ${parsedExtraCharges.length})` : ''}`,
      },
    })

    invalidateShopData(shopId)

    return NextResponse.json({
      success: true,
      data: {
        receiptNo,
        count: createdRecords.length,
        records: createdRecords.map((c) => ({
          id: c.id,
          shopId: c.shopId,
          creditorName: c.creditorName,
          creditorPhone: c.creditorPhone,
          itemSource: c.itemSource,
          stockId: c.stockId,
          itemName: c.itemName,
          quantity: c.quantity,
          total: c.total,
          eachUnit: c.eachUnit,
          extraCharges: c.extraCharges || '[]',
          deposit: c.deposit || 0,
          deadline: c.deadline?.toISOString() || null,
          receiptNo: c.receiptNo,
          status: c.status,
          balance: c.balance,
          recordedBy: c.recordedBy,
          recordedByName: c.recordedByName,
          date: c.date.toISOString(),
        })),
      },
    }, { status: 201 })
  } catch (error) {
    console.error('Create credit sale error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    if (!hasPermission(user, 'edit_item_credit') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to edit item credit' }, { status: 403 })
    }

    const body = await request.json()
    const { id, shopId, creditorName, creditorPhone, itemSource, itemName, quantity, total, eachUnit, deadline, stockId, extraCharges } = body

    if (!id || !shopId) {
      return NextResponse.json({ success: false, error: 'Missing required fields: id, shopId' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    const existing = await db.creditSale.findFirst({ where: { id, shopId } })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Credit sale not found' }, { status: 404 })
    }

    // Capture previous values for edit history before making changes
    const previousValues: Record<string, unknown> = {}
    const newValues: Record<string, unknown> = {}
    const changes: string[] = []

    // Compare and track changes
    if (creditorName !== undefined && creditorName !== existing.creditorName) {
      previousValues.creditorName = existing.creditorName
      newValues.creditorName = creditorName
      changes.push('creditorName')
    }
    if (creditorPhone !== undefined && creditorPhone !== existing.creditorPhone) {
      previousValues.creditorPhone = existing.creditorPhone
      newValues.creditorPhone = creditorPhone
      changes.push('creditorPhone')
    }
    if (itemSource !== undefined && itemSource !== existing.itemSource) {
      previousValues.itemSource = existing.itemSource
      newValues.itemSource = itemSource
      changes.push('itemSource')
    }
    if (stockId !== undefined && stockId !== existing.stockId) {
      previousValues.stockId = existing.stockId
      newValues.stockId = stockId
      changes.push('stockId')
    }
    if (itemName !== undefined && itemName !== existing.itemName) {
      previousValues.itemName = existing.itemName
      newValues.itemName = itemName
      changes.push('itemName')
    }
    if (quantity !== undefined && Number(quantity) !== existing.quantity) {
      previousValues.quantity = existing.quantity
      newValues.quantity = Number(quantity)
      changes.push('quantity')
    }
    if (total !== undefined && Number(total) !== existing.total) {
      previousValues.total = existing.total
      newValues.total = Number(total)
      changes.push('total')
    }
    if (eachUnit !== undefined && Number(eachUnit) !== existing.eachUnit) {
      previousValues.eachUnit = existing.eachUnit
      newValues.eachUnit = Number(eachUnit)
      changes.push('eachUnit')
    }
    if (deadline !== undefined) {
      const existingDeadline = existing.deadline?.toISOString() || null
      const newDeadline = deadline ? new Date(deadline).toISOString() : null
      if (existingDeadline !== newDeadline) {
        previousValues.deadline = existingDeadline
        newValues.deadline = newDeadline
        changes.push('deadline')
      }
    }
    if (extraCharges !== undefined) {
      const existingExtra = existing.extraCharges || '[]'
      const newExtra = typeof extraCharges === 'string' ? extraCharges : JSON.stringify(extraCharges)
      if (existingExtra !== newExtra) {
        previousValues.extraCharges = existingExtra
        newValues.extraCharges = newExtra
        changes.push('extraCharges')
      }
    }

    // If quantity changed and stockId exists, adjust stock
    if (quantity !== undefined && existing.stockId) {
      const qtyDiff = (existing.quantity || 0) - (quantity || 0)
      if (qtyDiff !== 0) {
        const stockItem = await db.stock.findFirst({ where: { id: existing.stockId, shopId } })
        if (stockItem) {
          const newQty = Math.max(0, stockItem.quantity + qtyDiff)
          await db.stock.update({
            where: { id: existing.stockId },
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
    if (extraCharges !== undefined) updateData.extraCharges = typeof extraCharges === 'string' ? extraCharges : JSON.stringify(extraCharges)

    // Recalculate balance if total changed
    if (total !== undefined) {
      const paidAmount = existing.total - existing.balance
      updateData.balance = Number(total) - paidAmount
      updateData.status = Number(total) - paidAmount <= 0 ? 'paid' : (paidAmount > 0 ? 'partial' : 'unpaid')
    }

    const updated = await db.creditSale.update({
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
        shopId,
        userId: user.id,
        action: 'edit_item_credit',
        details: `Item credit edited: ${updated.itemName} for ${updated.creditorName}`,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        id: updated.id,
        shopId: updated.shopId,
        creditorName: updated.creditorName,
        creditorPhone: updated.creditorPhone,
        itemSource: updated.itemSource,
        stockId: updated.stockId,
        itemName: updated.itemName,
        quantity: updated.quantity,
        total: updated.total,
        eachUnit: updated.eachUnit,
        extraCharges: updated.extraCharges || '[]',
        deposit: updated.deposit || 0,
        deadline: updated.deadline?.toISOString() || null,
        receiptNo: updated.receiptNo,
        status: updated.status,
        balance: updated.balance,
        recordedBy: updated.recordedBy,
        recordedByName: updated.recordedByName,
        date: updated.date.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    })
  } catch (error) {
    console.error('Edit credit sale error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    if (!hasPermission(user, 'delete_item_credit') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to delete item credit' }, { status: 403 })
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

    const existing = await db.creditSale.findFirst({ where: { id, shopId } })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Credit sale not found' }, { status: 404 })
    }

    // Restore stock if stockId exists
    if (existing.stockId) {
      const stockItem = await db.stock.findFirst({ where: { id: existing.stockId, shopId } })
      if (stockItem) {
        await db.stock.update({
          where: { id: existing.stockId },
          data: { quantity: stockItem.quantity + existing.quantity },
        })
      }
    }

    // Restore deducted amounts for cash-type extra charges
    try {
      const parsedExtraCharges: ExtraCharge[] = JSON.parse(existing.extraCharges || '[]')
      for (const ec of parsedExtraCharges) {
        if (ec.chargeType === 'cash' && ec.deductFrom && ec.deductFrom !== 'daily_sales') {
          const accountBalance = await db.accountBalance.findUnique({ where: { shopId } })
          if (accountBalance) {
            const field = ec.deductFrom === 'cash' ? 'cashBalance' : ec.deductFrom === 'mpesa' ? 'mpesaBalance' : ec.deductFrom === 'bank' ? 'bankBalance' : null
            if (field) {
              const currentBal = accountBalance[field] as number
              await db.accountBalance.update({
                where: { shopId },
                data: { [field]: currentBal + Number(ec.amount) },
              })
              await db.accountTransaction.create({
                data: {
                  shopId,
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
        id: existing.id,
        shopId: existing.shopId,
        creditorName: existing.creditorName,
        creditorPhone: existing.creditorPhone,
        itemSource: existing.itemSource,
        stockId: existing.stockId,
        itemName: existing.itemName,
        quantity: existing.quantity,
        total: existing.total,
        eachUnit: existing.eachUnit,
        extraCharges: existing.extraCharges,
        deadline: existing.deadline ? existing.deadline.toISOString() : null,
        receiptNo: existing.receiptNo,
        status: existing.status,
        balance: existing.balance,
        recordedBy: existing.recordedBy,
        recordedByName: existing.recordedByName,
        date: existing.date.toISOString(),
        updatedAt: existing.updatedAt.toISOString(),
        creditSaleEditHistory: editHistory.map((h) => ({
          id: h.id,
          creditSaleId: h.creditSaleId,
          editedBy: h.editedBy,
          editedByName: h.editedByName,
          previousValues: h.previousValues,
          newValues: h.newValues,
          changes: h.changes,
          date: h.date.toISOString(),
        })),
        creditPayment: payments.map((p) => ({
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
        shopId: existing.shopId,
        recordType: 'credit_sale',
        recordId: id,
        recordData: snapshotData,
        deletedBy: user.id,
        deletedByName: user.fullName || user.username,
      })
    } catch (snapErr) {
      console.error('Failed to snapshot credit sale for recovery:', snapErr)
    }

    // Delete associated edit history and payments first
    await db.creditSaleEditHistory.deleteMany({ where: { creditSaleId: id } })
    await db.creditPayment.deleteMany({ where: { creditSaleId: id } })
    await db.creditSale.delete({ where: { id } })

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'delete_item_credit',
        details: `Item credit deleted: ${existing.itemName} for ${existing.creditorName}`,
      },
    })

    return NextResponse.json({ success: true, data: { message: 'Item credit deleted' } })
  } catch (error) {
    console.error('Delete credit sale error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
