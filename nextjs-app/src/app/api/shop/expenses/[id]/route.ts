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
    const { expenseType, person, authorizedBy, reason, amount, paidFrom } = body

    const existingExpense = await db.expense.findUnique({ where: { id } })
    if (!existingExpense) {
      return NextResponse.json({ success: false, error: 'Expense not found' }, { status: 404 })
    }

    if (!(await userHasShopAccess(user, existingExpense.shopId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // Permission check: edit_expense
    if (!hasPermission(user, 'edit_expense') && user.role !== 'owner' && user.role !== 'superadmin') {
      return NextResponse.json({ success: false, error: 'Permission denied: cannot edit expenses' }, { status: 403 })
    }

    const updateData: Record<string, unknown> = {}
    if (expenseType !== undefined) updateData.expenseType = expenseType
    if (person !== undefined) updateData.person = person
    if (authorizedBy !== undefined) updateData.authorizedBy = authorizedBy
    if (reason !== undefined) updateData.reason = reason
    if (amount !== undefined) updateData.amount = Number(amount)
    if (paidFrom !== undefined) updateData.paidFrom = paidFrom

    const expense = await db.expense.update({
      where: { id },
      data: updateData,
    })

    await db.activityLog.create({
      data: {
        shopId: existingExpense.shopId,
        userId: user.id,
        action: 'edit_expense',
        details: `Edited expense: ${expense.reason}`,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        id: expense.id,
        expenseType: expense.expenseType,
        person: expense.person,
        authorizedBy: expense.authorizedBy,
        reason: expense.reason,
        amount: expense.amount,
        paidFrom: expense.paidFrom,
        date: expense.date.toISOString(),
        updatedAt: expense.updatedAt.toISOString(),
      },
    })
  } catch (error) {
    console.error('Update expense error:', error)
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

    const existingExpense = await db.expense.findUnique({ where: { id } })
    if (!existingExpense) {
      return NextResponse.json({ success: false, error: 'Expense not found' }, { status: 404 })
    }

    if (!(await userHasShopAccess(user, existingExpense.shopId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // Permission check: delete_expense
    if (!hasPermission(user, 'delete_expense') && user.role !== 'owner' && user.role !== 'superadmin') {
      return NextResponse.json({ success: false, error: 'Permission denied: cannot delete expenses' }, { status: 403 })
    }

    // ─── Snapshot for Recovery Bin ───
    try {
      const snapshotData: Record<string, unknown> = {
        id: existingExpense.id,
        shopId: existingExpense.shopId,
        expenseType: existingExpense.expenseType,
        person: existingExpense.person,
        authorizedBy: existingExpense.authorizedBy,
        reason: existingExpense.reason,
        amount: existingExpense.amount,
        paidFrom: existingExpense.paidFrom,
        date: existingExpense.date.toISOString(),
        postedBy: existingExpense.postedBy,
        postedByName: existingExpense.postedByName,
        saveAsUsual: existingExpense.saveAsUsual,
        updatedAt: existingExpense.updatedAt.toISOString(),
      }
      await snapshotForRecovery({
        shopId: existingExpense.shopId,
        recordType: 'expense',
        recordId: id,
        recordData: snapshotData,
        deletedBy: user.id,
        deletedByName: user.fullName || user.username,
      })
    } catch (snapErr) {
      console.error('Failed to snapshot expense for recovery:', snapErr)
    }

    await db.expense.delete({ where: { id } })

    await db.activityLog.create({
      data: {
        shopId: existingExpense.shopId,
        userId: user.id,
        action: 'delete_expense',
        details: `Deleted expense: ${existingExpense.reason}`,
      },
    })

    invalidateShopData(existingExpense.shopId)

    return NextResponse.json({ success: true, data: { message: 'Expense deleted successfully' } })
  } catch (error) {
    console.error('Delete expense error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
