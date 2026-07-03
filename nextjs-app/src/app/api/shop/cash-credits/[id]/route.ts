import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'
import { snapshotForRecovery } from '@/lib/recovery-bin'
import { invalidateShopData } from '@/lib/response-cache'
interface CashDisbursement {
  amount: number
  paidFrom: string
  dailySalesAccount?: string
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
    if (!hasPermission(user, 'edit_cash_credit') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to edit cash credit' }, { status: 403 })
    }

    const { id } = await params
    const body = await request.json()
    const {
      creditorName, creditorPhone, amount, deadline, deductFromSales, status,
      cashDisbursements, authorizedBy, authorizedByName, reason,
    } = body

    const existingCashCredit = await db.cashCredit.findUnique({ where: { id } })
    if (!existingCashCredit) {
      return NextResponse.json({ success: false, error: 'Cash credit not found' }, { status: 404 })
    }

    if (!(await userHasShopAccess(user, existingCashCredit.shopId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // Capture previous values for edit history before making changes
    const previousValues: Record<string, unknown> = {}
    const newValuesRecord: Record<string, unknown> = {}
    const changes: string[] = []

    // Compare and track changes
    if (creditorName !== undefined && creditorName !== existingCashCredit.creditorName) {
      previousValues.creditorName = existingCashCredit.creditorName
      newValuesRecord.creditorName = creditorName
      changes.push('creditorName')
    }
    if (creditorPhone !== undefined && creditorPhone !== existingCashCredit.creditorPhone) {
      previousValues.creditorPhone = existingCashCredit.creditorPhone
      newValuesRecord.creditorPhone = creditorPhone
      changes.push('creditorPhone')
    }
    if (amount !== undefined && Number(amount) !== existingCashCredit.amount) {
      previousValues.amount = existingCashCredit.amount
      newValuesRecord.amount = Number(amount)
      changes.push('amount')
    }
    if (deadline !== undefined) {
      const existingDeadline = existingCashCredit.deadline?.toISOString() || null
      const newDeadline = deadline ? new Date(deadline).toISOString() : null
      if (existingDeadline !== newDeadline) {
        previousValues.deadline = existingDeadline
        newValuesRecord.deadline = newDeadline
        changes.push('deadline')
      }
    }
    if (deductFromSales !== undefined && deductFromSales !== existingCashCredit.deductFromSales) {
      previousValues.deductFromSales = existingCashCredit.deductFromSales
      newValuesRecord.deductFromSales = deductFromSales
      changes.push('deductFromSales')
    }
    if (cashDisbursements !== undefined) {
      const existingDisbursements = existingCashCredit.cashDisbursements || '[]'
      const newDisbursements = typeof cashDisbursements === 'string' ? cashDisbursements : JSON.stringify(cashDisbursements)
      if (existingDisbursements !== newDisbursements) {
        previousValues.cashDisbursements = existingDisbursements
        newValuesRecord.cashDisbursements = newDisbursements
        changes.push('cashDisbursements')
      }
    }
    if (authorizedBy !== undefined && authorizedBy !== existingCashCredit.authorizedBy) {
      previousValues.authorizedBy = existingCashCredit.authorizedBy
      newValuesRecord.authorizedBy = authorizedBy
      changes.push('authorizedBy')
    }
    if (authorizedByName !== undefined && authorizedByName !== existingCashCredit.authorizedByName) {
      previousValues.authorizedByName = existingCashCredit.authorizedByName
      newValuesRecord.authorizedByName = authorizedByName
      changes.push('authorizedByName')
    }
    if (reason !== undefined && reason !== existingCashCredit.reason) {
      previousValues.reason = existingCashCredit.reason
      newValuesRecord.reason = reason
      changes.push('reason')
    }
    if (status !== undefined && status !== existingCashCredit.status) {
      previousValues.status = existingCashCredit.status
      newValuesRecord.status = status
      changes.push('status')
    }

    const updateData: Record<string, unknown> = {}
    if (creditorName !== undefined) updateData.creditorName = creditorName
    if (creditorPhone !== undefined) updateData.creditorPhone = creditorPhone
    if (amount !== undefined) updateData.amount = Number(amount)
    if (deadline !== undefined) updateData.deadline = deadline ? new Date(deadline) : null
    if (deductFromSales !== undefined) updateData.deductFromSales = deductFromSales
    if (status !== undefined) updateData.status = status
    if (authorizedBy !== undefined) updateData.authorizedBy = authorizedBy
    if (authorizedByName !== undefined) updateData.authorizedByName = authorizedByName
    if (reason !== undefined) updateData.reason = reason
    if (cashDisbursements !== undefined) updateData.cashDisbursements = typeof cashDisbursements === 'string' ? cashDisbursements : JSON.stringify(cashDisbursements)

    // Recalculate balance if amount changed
    if (amount !== undefined) {
      const paidAmount = existingCashCredit.amount - existingCashCredit.balance
      updateData.balance = Number(amount) - paidAmount
      updateData.status = Number(amount) - paidAmount <= 0 ? 'paid' : (paidAmount > 0 ? 'partial' : 'unpaid')
    }

    const cashCredit = await db.cashCredit.update({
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
        shopId: existingCashCredit.shopId,
        userId: user.id,
        action: 'edit_cash_credit',
        details: `Updated cash credit: ${cashCredit.creditorName}`,
      },
    })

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
        updatedAt: cashCredit.updatedAt.toISOString(),
      },
    })
  } catch (error) {
    console.error('Update cash credit error:', error)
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
    if (!hasPermission(user, 'delete_cash_credit') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to delete cash credit' }, { status: 403 })
    }

    const { id } = await params
    const existingCashCredit = await db.cashCredit.findUnique({ where: { id } })
    if (!existingCashCredit) {
      return NextResponse.json({ success: false, error: 'Cash credit not found' }, { status: 404 })
    }

    if (!(await userHasShopAccess(user, existingCashCredit.shopId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // Restore deducted amounts from cash disbursements
    try {
      const parsedDisbursements: CashDisbursement[] = JSON.parse(existingCashCredit.cashDisbursements || '[]')
      for (const disbursement of parsedDisbursements) {
        const actualPaidFrom = disbursement.paidFrom === 'daily_sales'
          ? (disbursement.dailySalesAccount || 'cash')
          : disbursement.paidFrom

        if (actualPaidFrom && actualPaidFrom !== 'daily_sales') {
          const accountBalance = await db.accountBalance.findUnique({ where: { shopId: existingCashCredit.shopId } })
          if (accountBalance) {
            const field = actualPaidFrom === 'cash' ? 'cashBalance'
              : actualPaidFrom === 'mpesa' ? 'mpesaBalance'
              : actualPaidFrom === 'bank' ? 'bankBalance'
              : null

            if (field) {
              const currentBal = accountBalance[field] as number
              await db.accountBalance.update({
                where: { shopId: existingCashCredit.shopId },
                data: { [field]: currentBal + Number(disbursement.amount) },
              })
              await db.accountTransaction.create({
                data: {
                  shopId: existingCashCredit.shopId,
                  accountBalanceId: accountBalance.id,
                  type: 'manual_adjustment',
                  fromAccount: '',
                  toAccount: actualPaidFrom,
                  amount: Number(disbursement.amount),
                  description: `Cash credit deleted - refund disbursement: ${existingCashCredit.creditorName}`,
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
        id: existingCashCredit.id,
        shopId: existingCashCredit.shopId,
        creditorName: existingCashCredit.creditorName,
        creditorPhone: existingCashCredit.creditorPhone,
        amount: existingCashCredit.amount,
        cashDisbursements: existingCashCredit.cashDisbursements,
        authorizedBy: existingCashCredit.authorizedBy,
        authorizedByName: existingCashCredit.authorizedByName,
        reason: existingCashCredit.reason,
        deadline: existingCashCredit.deadline ? existingCashCredit.deadline.toISOString() : null,
        deductFromSales: existingCashCredit.deductFromSales,
        receiptNo: existingCashCredit.receiptNo,
        status: existingCashCredit.status,
        balance: existingCashCredit.balance,
        recordedBy: existingCashCredit.recordedBy,
        recordedByName: existingCashCredit.recordedByName,
        date: existingCashCredit.date.toISOString(),
        updatedAt: existingCashCredit.updatedAt.toISOString(),
        editHistory: editHistory.map((h) => ({
          id: h.id,
          cashCreditId: h.cashCreditId,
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
          cashCreditId: p.cashCreditId,
          amount: p.amount,
          paymentMode: p.paymentMode,
          recordedBy: p.recordedBy,
          recordedByName: p.recordedByName,
          date: p.date.toISOString(),
        })),
      }
      await snapshotForRecovery({
        shopId: existingCashCredit.shopId,
        recordType: 'cash_credit',
        recordId: id,
        recordData: snapshotData,
        deletedBy: user.id,
        deletedByName: user.fullName || user.username,
      })
    } catch (snapErr) {
      console.error('Failed to snapshot cash credit for recovery:', snapErr)
    }

    // Delete associated edit history and payments
    await db.cashCreditEditHistory.deleteMany({ where: { cashCreditId: id } })
    await db.cashPayment.deleteMany({ where: { cashCreditId: id } })
    await db.cashCredit.delete({ where: { id } })

    await db.activityLog.create({
      data: {
        shopId: existingCashCredit.shopId,
        userId: user.id,
        action: 'delete_cash_credit',
        details: `Deleted cash credit: ${existingCashCredit.creditorName}`,
      },
    })

    invalidateShopData(existingCashCredit.shopId)

    return NextResponse.json({ success: true, data: { message: 'Cash credit deleted' } })
  } catch (error) {
    console.error('Delete cash credit error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
