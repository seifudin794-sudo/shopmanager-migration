import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'

export async function GET(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { searchParams } = new URL(request.url)
    const shopId = searchParams.get('shopId')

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

    const usualExpenses = await db.usualExpense.findMany({
      where: { shopId },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip,
    })

    return NextResponse.json({
      success: true,
      data: usualExpenses.map((e) => ({
        id: e.id,
        shopId: e.shopId,
        name: e.name,
        expenseType: e.expenseType,
        person: e.person,
        authorizedBy: e.authorizedBy,
        amount: e.amount,
        createdAt: e.createdAt.toISOString(),
        updatedAt: e.updatedAt.toISOString(),
      })),
    })
  } catch (error) {
    console.error('Get usual expenses error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await request.json()
    const { shopId, usualExpenseId, postedBy, postedByName } = body

    if (!shopId || !usualExpenseId || !postedBy) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    const usualExpense = await db.usualExpense.findUnique({ where: { id: usualExpenseId } })
    if (!usualExpense) {
      return NextResponse.json({ success: false, error: 'Usual expense not found' }, { status: 404 })
    }

    if (usualExpense.shopId !== shopId) {
      return NextResponse.json({ success: false, error: 'Usual expense does not belong to this shop' }, { status: 403 })
    }

    // Create expense from usual (sets today's date)
    const expense = await db.expense.create({
      data: {
        shopId,
        expenseType: usualExpense.expenseType,
        person: usualExpense.person,
        authorizedBy: usualExpense.authorizedBy,
        reason: usualExpense.name,
        amount: usualExpense.amount,
        postedBy,
        postedByName: postedByName || '',
        saveAsUsual: false,
      },
    })

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'add_expense',
        details: `Created expense from usual: ${usualExpense.name} - ${usualExpense.amount}`,
      },
    })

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
        date: expense.date.toISOString(),
        postedBy: expense.postedBy,
        postedByName: expense.postedByName,
      },
    }, { status: 201 })
  } catch (error) {
    console.error('Create usual expense error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
