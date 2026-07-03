import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'
import { snapshotForRecovery } from '@/lib/recovery-bin'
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
    const expenseType = searchParams.get('expenseType')
    const authorizedBy = searchParams.get('authorizedBy')
    const postedBy = searchParams.get('postedBy')

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    // Check permission: view_expense_report (at minimum)
    if (!hasPermission(user, 'add_expense') && !hasPermission(user, 'view_expense_report') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to view expenses' }, { status: 403 })
    }

    const where: Record<string, unknown> = { shopId }

    // If user doesn't have view_others_expenses, filter to only their own expenses
    if (!hasPermission(user, 'view_others_expenses') && user.role !== 'owner') {
      where.postedBy = user.id
    }

    if (dateFrom || dateTo) {
      const dateFilter: Record<string, Date> = {}
      if (dateFrom) dateFilter.gte = new Date(dateFrom)
      if (dateTo) dateFilter.lte = new Date(dateTo)
      where.date = dateFilter
    }

    if (expenseType) where.expenseType = expenseType
    if (authorizedBy) where.authorizedBy = { contains: authorizedBy }
    // Only apply postedBy filter if user has view_others_expenses (otherwise already filtered)
    if (postedBy && (hasPermission(user, 'view_others_expenses') || user.role === 'owner')) {
      where.postedBy = postedBy
    }

    // Pagination
    const page = parseInt(searchParams.get('page') || '1')
    const limit = Math.min(parseInt(searchParams.get('limit') || '500'), 1000)
    const skip = (page - 1) * limit

    const expenses = await db.expense.findMany({
      where,
      orderBy: { date: 'desc' },
      take: limit,
      skip,
    })

    return NextResponse.json({
      success: true,
      data: expenses.map((e) => ({
        id: e.id,
        shopId: e.shopId,
        expenseType: e.expenseType,
        person: e.person,
        authorizedBy: e.authorizedBy,
        reason: e.reason,
        amount: e.amount,
        paidFrom: e.paidFrom,
        date: e.date.toISOString(),
        postedBy: e.postedBy,
        postedByName: e.postedByName,
        saveAsUsual: e.saveAsUsual,
        updatedAt: e.updatedAt.toISOString(),
      })),
    })
  } catch (error) {
    console.error('Get expenses error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // Check permission: add_expense
    if (!hasPermission(user, 'add_expense') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to add expenses' }, { status: 403 })
    }

    const body = await request.json()
    const { shopId, expenseType, person, authorizedBy, reason, amount, saveAsUsual, postedBy, postedByName, paidFrom, dailySalesSource } = body

    if (!shopId || !reason || amount === undefined || !postedBy) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    const expense = await db.expense.create({
      data: {
        shopId,
        expenseType: expenseType || 'daily',
        person: person || '',
        authorizedBy: authorizedBy || '',
        reason,
        amount: Number(amount),
        paidFrom: paidFrom || 'cash',
        postedBy,
        postedByName: postedByName || '',
        saveAsUsual: saveAsUsual || false,
      },
    })

    // If saveAsUsual, also create UsualExpense entry
    if (saveAsUsual) {
      await db.usualExpense.create({
        data: {
          shopId,
          name: reason,
          expenseType: expenseType || 'daily',
          person: person || '',
          authorizedBy: authorizedBy || '',
          amount: Number(amount),
        },
      })
    }

    // Deduct from account balance and create account transaction
    // If paidFrom is "daily_sales", use the dailySalesSource for actual account deduction
    const paymentAccount = (paidFrom === 'daily_sales' && dailySalesSource) ? dailySalesSource : (paidFrom || 'cash')
    const accountField = paymentAccount === 'mpesa' ? 'mpesaBalance' : paymentAccount === 'bank' ? 'bankBalance' : 'cashBalance'

    let account = await db.accountBalance.findUnique({ where: { shopId } })
    if (!account) {
      account = await db.accountBalance.create({
        data: { shopId, cashBalance: 0, mpesaBalance: 0, bankBalance: 0 }
      })
    }

    const currentBalance = account[accountField]
    const updateData: Record<string, number> = {}
    updateData[accountField] = Math.max(0, currentBalance - Number(amount))

    account = await db.accountBalance.update({
      where: { shopId },
      data: updateData,
    })

    await db.accountTransaction.create({
      data: {
        shopId,
        accountBalanceId: account.id,
        type: 'expense_payment',
        fromAccount: paymentAccount,
        toAccount: 'external',
        amount: Number(amount),
        description: `Expense: ${reason}`,
        referenceId: expense.id,
        recordedBy: user.id,
        recordedByName: user.fullName || user.username,
      },
    })

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'add_expense',
        details: `Added expense: ${reason} - ${amount}`,
      },
    })

    invalidateShopData(shopId)

    return NextResponse.json({
      success: true,
      data: {
        id: expense.id,
        shopId: expense.shopId,
        expenseType: expense.expenseType,
        person: expense.person,
        authorizedBy: expense.authorizedBy,
        reason: expense.reason,
        amount: expense.amount,
        paidFrom: expense.paidFrom,
        date: expense.date.toISOString(),
        postedBy: expense.postedBy,
        postedByName: expense.postedByName,
        saveAsUsual: expense.saveAsUsual,
      },
    }, { status: 201 })
  } catch (error) {
    console.error('Create expense error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // Check permission: edit_expense
    if (!hasPermission(user, 'edit_expense') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to edit expenses' }, { status: 403 })
    }

    const body = await request.json()
    const { id, shopId, expenseType, person, authorizedBy, reason, amount, paidFrom } = body

    if (!id || !shopId) {
      return NextResponse.json({ success: false, error: 'Missing required fields: id, shopId' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    const existing = await db.expense.findFirst({ where: { id, shopId } })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Expense not found' }, { status: 404 })
    }

    // If user doesn't have edit_others_expenses, they can only edit their own expenses
    if (!hasPermission(user, 'edit_others_expenses') && user.role !== 'owner') {
      if (existing.postedBy !== user.id) {
        return NextResponse.json({ success: false, error: "No permission to edit other users' expenses" }, { status: 403 })
      }
    }

    const updateData: Record<string, unknown> = {}
    if (expenseType !== undefined) updateData.expenseType = expenseType
    if (person !== undefined) updateData.person = person
    if (authorizedBy !== undefined) updateData.authorizedBy = authorizedBy
    if (reason !== undefined) updateData.reason = reason
    if (amount !== undefined) updateData.amount = Number(amount)
    if (paidFrom !== undefined) updateData.paidFrom = paidFrom

    const updated = await db.expense.update({
      where: { id },
      data: updateData,
    })

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'edit_expense',
        details: `Expense edited: ${updated.reason} - ${updated.amount}`,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        id: updated.id,
        shopId: updated.shopId,
        expenseType: updated.expenseType,
        person: updated.person,
        authorizedBy: updated.authorizedBy,
        reason: updated.reason,
        amount: updated.amount,
        paidFrom: updated.paidFrom,
        date: updated.date.toISOString(),
        postedBy: updated.postedBy,
        postedByName: updated.postedByName,
        saveAsUsual: updated.saveAsUsual,
        updatedAt: updated.updatedAt.toISOString(),
      },
    })
  } catch (error) {
    console.error('Edit expense error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // Check permission: delete_expense
    if (!hasPermission(user, 'delete_expense') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to delete expenses' }, { status: 403 })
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

    const existing = await db.expense.findFirst({ where: { id, shopId } })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Expense not found' }, { status: 404 })
    }

    // If user doesn't have edit_others_expenses, they can only delete their own expenses
    if (!hasPermission(user, 'edit_others_expenses') && user.role !== 'owner') {
      if (existing.postedBy !== user.id) {
        return NextResponse.json({ success: false, error: "No permission to delete other users' expenses" }, { status: 403 })
      }
    }

    // Refund to account balance when expense is deleted
    const paymentAccount = existing.paidFrom || 'cash'
    const accountField = paymentAccount === 'mpesa' ? 'mpesaBalance' : paymentAccount === 'bank' ? 'bankBalance' : 'cashBalance'

    let account = await db.accountBalance.findUnique({ where: { shopId: existing.shopId } })
    if (account) {
      const currentBalance = account[accountField]
      const updateData: Record<string, number> = {}
      updateData[accountField] = currentBalance + existing.amount

      account = await db.accountBalance.update({
        where: { shopId: existing.shopId },
        data: updateData,
      })

      // Create a refund transaction
      await db.accountTransaction.create({
        data: {
          shopId: existing.shopId,
          accountBalanceId: account.id,
          type: 'expense_payment',
          fromAccount: 'external',
          toAccount: paymentAccount,
          amount: existing.amount,
          description: `Expense deleted (refund): ${existing.reason}`,
          referenceId: existing.id,
          recordedBy: user.id,
          recordedByName: user.fullName || user.username,
        },
      })
    }

    // ─── Snapshot for Recovery Bin ───
    try {
      const snapshotData: Record<string, unknown> = {
        id: existing.id,
        shopId: existing.shopId,
        expenseType: existing.expenseType,
        person: existing.person,
        authorizedBy: existing.authorizedBy,
        reason: existing.reason,
        amount: existing.amount,
        paidFrom: existing.paidFrom,
        date: existing.date.toISOString(),
        postedBy: existing.postedBy,
        postedByName: existing.postedByName,
        saveAsUsual: existing.saveAsUsual,
        updatedAt: existing.updatedAt.toISOString(),
      }
      await snapshotForRecovery({
        shopId: existing.shopId,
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
        shopId,
        userId: user.id,
        action: 'delete_expense',
        details: `Expense deleted: ${existing.reason} - ${existing.amount}`,
      },
    })

    return NextResponse.json({ success: true, data: { message: 'Expense deleted' } })
  } catch (error) {
    console.error('Delete expense error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
