import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'



export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await authenticate(request)
  if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  try {
    if (!hasPermission(user, 'edit_expense') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to edit' }, { status: 403 })
    }

    const { id } = await params
    const body = await request.json()
    const { shopId, name, person, authorizedBy, amount } = body

    if (!id || !shopId) return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })

    const existing = await db.usualExpense.findUnique({ where: { id } })
    if (!existing) return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 })
    if (existing.shopId !== shopId && user.role !== 'owner') return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })

    const updateData: Record<string, unknown> = {}
    if (name !== undefined) updateData.name = name
    if (person !== undefined) updateData.person = person
    if (authorizedBy !== undefined) updateData.authorizedBy = authorizedBy
    if (amount !== undefined) updateData.amount = Number(amount)

    const updated = await db.usualExpense.update({ where: { id }, data: updateData })

    return NextResponse.json({
      success: true,
      data: {
        id: updated.id,
        name: updated.name,
        expenseType: updated.expenseType,
        person: updated.person,
        authorizedBy: updated.authorizedBy,
        amount: updated.amount,
      },
    })
  } catch (error) {
    console.error('Update usual expense error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await authenticate(request)
  if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

  try {
    if (!hasPermission(user, 'delete_expense') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to delete' }, { status: 403 })
    }

    const { id } = await params
    const { searchParams } = new URL(request.url)
    const shopId = searchParams.get('shopId')

    if (!id || !shopId) return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })

    const existing = await db.usualExpense.findUnique({ where: { id } })
    if (!existing) return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 })
    if (existing.shopId !== shopId && user.role !== 'owner') return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })

    await db.usualExpense.delete({ where: { id } })

    return NextResponse.json({ success: true, data: { message: 'Usual expense deleted' } })
  } catch (error) {
    console.error('Delete usual expense error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
