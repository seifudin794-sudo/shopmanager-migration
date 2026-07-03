import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'
import { snapshotForRecovery } from '@/lib/recovery-bin'
import { invalidateShopData } from '@/lib/response-cache'
function generateCashCreditReceiptNo(): string {
  const ts = Date.now().toString(36).toUpperCase()
  const rand = Math.random().toString(36).substring(2, 5).toUpperCase()
  return `CC-${ts}-${rand}`
}

interface CashDisbursement {
  amount: number
  paidFrom: string // cash, mpesa, bank, daily_sales
  dailySalesAccount?: string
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

    // Check permission: view_cash_credit_balances
    if (!hasPermission(user, 'view_cash_credit_balances') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to view cash credit records' }, { status: 403 })
    }

    // Pagination
    const page = parseInt(searchParams.get('page') || '1')
    const limit = Math.min(parseInt(searchParams.get('limit') || '500'), 1000)
    const skip = (page - 1) * limit

    const where: Record<string, unknown> = { shopId }

    if (dateFrom || dateTo) {
      const dateFilter: Record<string, Date> = {}
      if (dateFrom) dateFilter.gte = new Date(dateFrom)
      if (dateTo) dateFilter.lte = new Date(dateTo)
      where.date = dateFilter
    }

    if (status) where.status = status
    if (recordedBy) where.recordedBy = recordedBy

    const cashCredits = await db.cashCredit.findMany({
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
      data: cashCredits.map((c) => ({
        id: c.id,
        shopId: c.shopId,
        creditorName: c.creditorName,
        creditorPhone: c.creditorPhone,
        amount: c.amount,
        cashDisbursements: c.cashDisbursements || '[]',
        authorizedBy: c.authorizedBy,
        authorizedByName: c.authorizedByName,
        reason: c.reason,
        deadline: c.deadline?.toISOString() || null,
        deductFromSales: c.deductFromSales,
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
    console.error('Get cash credits error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // Check permission: create_cash_credit
    if (!hasPermission(user, 'create_cash_credit') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to create cash credit' }, { status: 403 })
    }

    const body = await request.json()
    const {
      shopId, creditorName, creditorPhone, amount, deadline, deductFromSales,
      cashDisbursements, authorizedBy, authorizedByName, reason,
    } = body

    if (!shopId || !creditorName || amount === undefined) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    // Generate receipt number
    const receiptNo = generateCashCreditReceiptNo()

    // Parse and store cash disbursements
    const parsedDisbursements: CashDisbursement[] = Array.isArray(cashDisbursements) ? cashDisbursements : []
    const disbursementsJson = JSON.stringify(parsedDisbursements)

    // Deduct from accounts for each disbursement
    for (const disbursement of parsedDisbursements) {
      const actualPaidFrom = disbursement.paidFrom === 'daily_sales'
        ? (disbursement.dailySalesAccount || 'cash')
        : disbursement.paidFrom

      if (actualPaidFrom && actualPaidFrom !== 'daily_sales') {
        try {
          const accountBalance = await db.accountBalance.findUnique({ where: { shopId } })
          if (accountBalance) {
            const field = actualPaidFrom === 'cash' ? 'cashBalance'
              : actualPaidFrom === 'mpesa' ? 'mpesaBalance'
              : actualPaidFrom === 'bank' ? 'bankBalance'
              : null

            if (field) {
              const currentBal = accountBalance[field] as number
              if (currentBal >= Number(disbursement.amount)) {
                await db.accountBalance.update({
                  where: { shopId },
                  data: { [field]: currentBal - Number(disbursement.amount) },
                })
                await db.accountTransaction.create({
                  data: {
                    shopId,
                    accountBalanceId: accountBalance.id,
                    type: 'expense_payment',
                    fromAccount: actualPaidFrom,
                    toAccount: '',
                    amount: Number(disbursement.amount),
                    description: `Cash credit disbursement: ${creditorName}`,
                    referenceId: '',
                    recordedBy: user.id,
                    recordedByName: user.fullName || user.username,
                  },
                })
              }
            }
          }
        } catch (err) {
          console.error('Failed to deduct disbursement from account:', err)
        }
      }
    }

    const cashCredit = await db.cashCredit.create({
      data: {
        shopId,
        creditorName,
        creditorPhone: creditorPhone || '',
        amount: Number(amount),
        cashDisbursements: disbursementsJson,
        authorizedBy: authorizedBy || '',
        authorizedByName: authorizedByName || '',
        reason: reason || '',
        deadline: deadline ? new Date(deadline) : null,
        deductFromSales: deductFromSales || false,
        receiptNo,
        balance: Number(amount),
        status: 'unpaid',
        recordedBy: user.id,
        recordedByName: user.fullName || user.username,
      },
    })

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'create_cash_credit',
        details: `Cash credit created: ${amount} for ${creditorName} - Receipt: ${receiptNo}`,
      },
    })

    invalidateShopData(shopId)

    return NextResponse.json({
      success: true,
      data: {
        id: cashCredit.id,
        shopId: cashCredit.shopId,
        creditorName: cashCredit.creditorName,
        creditorPhone: cashCredit.creditorPhone,
        amount: cashCredit.amount,
        cashDisbursements: cashCredit.cashDisbursements || '[]',
        authorizedBy: cashCredit.authorizedBy,
        authorizedByName: cashCredit.authorizedByName,
        reason: cashCredit.reason,
        deadline: cashCredit.deadline?.toISOString() || null,
        deductFromSales: cashCredit.deductFromSales,
        receiptNo: cashCredit.receiptNo,
        status: cashCredit.status,
        balance: cashCredit.balance,
        recordedBy: cashCredit.recordedBy,
        recordedByName: cashCredit.recordedByName,
        date: cashCredit.date.toISOString(),
      },
    }, { status: 201 })
  } catch (error) {
    console.error('Create cash credit error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // Check permission: edit_cash_credit
    if (!hasPermission(user, 'edit_cash_credit') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to edit cash credit' }, { status: 403 })
    }

    const body = await request.json()
    const {
      id, shopId, creditorName, creditorPhone, amount, deadline, deductFromSales,
      cashDisbursements, authorizedBy, authorizedByName, reason, status,
    } = body

    if (!id || !shopId) {
      return NextResponse.json({ success: false, error: 'Missing required fields: id, shopId' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    const existing = await db.cashCredit.findFirst({ where: { id, shopId } })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Cash credit not found' }, { status: 404 })
    }

    // Capture previous values for edit history before making changes
    const previousValues: Record<string, unknown> = {}
    const newValuesRecord: Record<string, unknown> = {}
    const changes: string[] = []

    // Compare and track changes
    if (creditorName !== undefined && creditorName !== existing.creditorName) {
      previousValues.creditorName = existing.creditorName
      newValuesRecord.creditorName = creditorName
      changes.push('creditorName')
    }
    if (creditorPhone !== undefined && creditorPhone !== existing.creditorPhone) {
      previousValues.creditorPhone = existing.creditorPhone
      newValuesRecord.creditorPhone = creditorPhone
      changes.push('creditorPhone')
    }
    if (amount !== undefined && Number(amount) !== existing.amount) {
      previousValues.amount = existing.amount
      newValuesRecord.amount = Number(amount)
      changes.push('amount')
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
    if (deductFromSales !== undefined && deductFromSales !== existing.deductFromSales) {
      previousValues.deductFromSales = existing.deductFromSales
      newValuesRecord.deductFromSales = deductFromSales
      changes.push('deductFromSales')
    }
    if (cashDisbursements !== undefined) {
      const existingDisbursements = existing.cashDisbursements || '[]'
      const newDisbursements = typeof cashDisbursements === 'string' ? cashDisbursements : JSON.stringify(cashDisbursements)
      if (existingDisbursements !== newDisbursements) {
        previousValues.cashDisbursements = existingDisbursements
        newValuesRecord.cashDisbursements = newDisbursements
        changes.push('cashDisbursements')
      }
    }
    if (authorizedBy !== undefined && authorizedBy !== existing.authorizedBy) {
      previousValues.authorizedBy = existing.authorizedBy
      newValuesRecord.authorizedBy = authorizedBy
      changes.push('authorizedBy')
    }
    if (authorizedByName !== undefined && authorizedByName !== existing.authorizedByName) {
      previousValues.authorizedByName = existing.authorizedByName
      newValuesRecord.authorizedByName = authorizedByName
      changes.push('authorizedByName')
    }
    if (reason !== undefined && reason !== existing.reason) {
      previousValues.reason = existing.reason
      newValuesRecord.reason = reason
      changes.push('reason')
    }
    if (status !== undefined && status !== existing.status) {
      previousValues.status = existing.status
      newValuesRecord.status = status
      changes.push('status')
    }

    const updateData: Record<string, unknown> = {}
    if (creditorName !== undefined) updateData.creditorName = creditorName
    if (creditorPhone !== undefined) updateData.creditorPhone = creditorPhone
    if (deadline !== undefined) updateData.deadline = deadline ? new Date(deadline) : null
    if (deductFromSales !== undefined) updateData.deductFromSales = deductFromSales
    if (authorizedBy !== undefined) updateData.authorizedBy = authorizedBy
    if (authorizedByName !== undefined) updateData.authorizedByName = authorizedByName
    if (reason !== undefined) updateData.reason = reason
    if (cashDisbursements !== undefined) updateData.cashDisbursements = typeof cashDisbursements === 'string' ? cashDisbursements : JSON.stringify(cashDisbursements)

    if (amount !== undefined) {
      updateData.amount = Number(amount)
      const paidAmount = existing.amount - existing.balance
      updateData.balance = Number(amount) - paidAmount
      updateData.status = Number(amount) - paidAmount <= 0 ? 'paid' : (paidAmount > 0 ? 'partial' : 'unpaid')
    }

    if (status !== undefined && amount === undefined) {
      updateData.status = status
    }

    const updated = await db.cashCredit.update({
      where: { id },
      data: updateData,
    })

    // Create edit history record if there were changes
    if (changes.length > 0) {
      await db.cashCreditEditHistory.create({
        data: {
          cashCreditId: id,
          editedBy: user.id,
          editedByName: user.fullName || user.username,
          previousValues: JSON.stringify(previousValues),
          newValues: JSON.stringify(newValuesRecord),
          changes: JSON.stringify(changes),
        },
      })
    }

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'edit_cash_credit',
        details: `Cash credit edited: ${updated.creditorName}`,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        id: updated.id,
        shopId: updated.shopId,
        creditorName: updated.creditorName,
        creditorPhone: updated.creditorPhone,
        amount: updated.amount,
        cashDisbursements: updated.cashDisbursements || '[]',
        authorizedBy: updated.authorizedBy,
        authorizedByName: updated.authorizedByName,
        reason: updated.reason,
        deadline: updated.deadline?.toISOString() || null,
        deductFromSales: updated.deductFromSales,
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
    console.error('Edit cash credit error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // Check permission: delete_cash_credit
    if (!hasPermission(user, 'delete_cash_credit') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to delete cash credit' }, { status: 403 })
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

    const existing = await db.cashCredit.findFirst({ where: { id, shopId } })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Cash credit not found' }, { status: 404 })
    }

    // Restore deducted amounts from cash disbursements
    try {
      const parsedDisbursements: CashDisbursement[] = JSON.parse(existing.cashDisbursements || '[]')
      for (const disbursement of parsedDisbursements) {
        const actualPaidFrom = disbursement.paidFrom === 'daily_sales'
          ? (disbursement.dailySalesAccount || 'cash')
          : disbursement.paidFrom

        if (actualPaidFrom && actualPaidFrom !== 'daily_sales') {
          const accountBalance = await db.accountBalance.findUnique({ where: { shopId } })
          if (accountBalance) {
            const field = actualPaidFrom === 'cash' ? 'cashBalance'
              : actualPaidFrom === 'mpesa' ? 'mpesaBalance'
              : actualPaidFrom === 'bank' ? 'bankBalance'
              : null

            if (field) {
              const currentBal = accountBalance[field] as number
              await db.accountBalance.update({
                where: { shopId },
                data: { [field]: currentBal + Number(disbursement.amount) },
              })
              await db.accountTransaction.create({
                data: {
                  shopId,
                  accountBalanceId: accountBalance.id,
                  type: 'manual_adjustment',
                  fromAccount: '',
                  toAccount: actualPaidFrom,
                  amount: Number(disbursement.amount),
                  description: `Cash credit deleted - refund disbursement: ${existing.creditorName}`,
                  referenceId: '',
                  recordedBy: user.id,
                  recordedByName: user.fullName || user.username,
                },
              })
            }
          }
        }
      }
    } catch (err) {
      console.error('Failed to restore disbursement amounts:', err)
    }

    // ─── Snapshot for Recovery Bin ───
    try {
      const editHistory = await db.cashCreditEditHistory.findMany({ where: { cashCreditId: id } })
      const payments = await db.cashPayment.findMany({ where: { cashCreditId: id } })
      const snapshotData: Record<string, unknown> = {
        id: existing.id,
        shopId: existing.shopId,
        creditorName: existing.creditorName,
        creditorPhone: existing.creditorPhone,
        amount: existing.amount,
        cashDisbursements: existing.cashDisbursements,
        authorizedBy: existing.authorizedBy,
        authorizedByName: existing.authorizedByName,
        reason: existing.reason,
        deadline: existing.deadline ? existing.deadline.toISOString() : null,
        deductFromSales: existing.deductFromSales,
        receiptNo: existing.receiptNo,
        status: existing.status,
        balance: existing.balance,
        recordedBy: existing.recordedBy,
        recordedByName: existing.recordedByName,
        date: existing.date.toISOString(),
        updatedAt: existing.updatedAt.toISOString(),
        cashCreditEditHistory: editHistory.map((h) => ({
          id: h.id,
          cashCreditId: h.cashCreditId,
          editedBy: h.editedBy,
          editedByName: h.editedByName,
          previousValues: h.previousValues,
          newValues: h.newValues,
          changes: h.changes,
          date: h.date.toISOString(),
        })),
        cashPayment: payments.map((p) => ({
          id: p.id,
          shopId: p.shopId,
          cashCreditId: p.cashCreditId,
          amount: p.amount,
          paymentMode: p.paymentMode,
          recordedBy: p.recordedBy,
          recordedByName: p.recordedByName,
          date: p.date.toISOString(),
        })),
      }
      await snapshotForRecovery({
        shopId: existing.shopId,
        recordType: 'cash_credit',
        recordId: id,
        recordData: snapshotData,
        deletedBy: user.id,
        deletedByName: user.fullName || user.username,
      })
    } catch (snapErr) {
      console.error('Failed to snapshot cash credit for recovery:', snapErr)
    }

    // Delete associated edit history and payments first
    await db.cashCreditEditHistory.deleteMany({ where: { cashCreditId: id } })
    await db.cashPayment.deleteMany({ where: { cashCreditId: id } })
    await db.cashCredit.delete({ where: { id } })

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'delete_cash_credit',
        details: `Cash credit deleted: ${existing.creditorName}`,
      },
    })

    return NextResponse.json({ success: true, data: { message: 'Cash credit deleted' } })
  } catch (error) {
    console.error('Delete cash credit error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
