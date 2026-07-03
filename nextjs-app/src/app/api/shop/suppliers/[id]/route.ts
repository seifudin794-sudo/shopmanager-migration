import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'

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
    const { supplierName, itemSource, itemName, quantity, costPerUnit, totalCost, amountPaid } = body

    const existingSupplier = await db.supplier.findUnique({ where: { id } })
    if (!existingSupplier) {
      return NextResponse.json({ success: false, error: 'Supplier not found' }, { status: 404 })
    }

    if (!(await userHasShopAccess(user, existingSupplier.shopId))) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // Permission check: edit_supplier
    if (!hasPermission(user, 'edit_supplier') && user.role !== 'owner' && user.role !== 'superadmin') {
      return NextResponse.json({ success: false, error: 'Permission denied: cannot edit suppliers' }, { status: 403 })
    }

    const updateData: Record<string, unknown> = {}
    if (supplierName !== undefined) updateData.supplierName = supplierName
    if (itemSource !== undefined) updateData.itemSource = itemSource
    if (itemName !== undefined) updateData.itemName = itemName
    if (quantity !== undefined) updateData.quantity = Number(quantity)
    if (costPerUnit !== undefined) updateData.costPerUnit = Number(costPerUnit)

    const cost = totalCost !== undefined ? Number(totalCost) : existingSupplier.totalCost
    const paid = amountPaid !== undefined ? Number(amountPaid) : existingSupplier.amountPaid

    if (totalCost !== undefined) updateData.totalCost = cost
    if (amountPaid !== undefined) updateData.amountPaid = paid
    updateData.balance = cost - paid

    const supplier = await db.supplier.update({
      where: { id },
      data: updateData,
    })

    await db.activityLog.create({
      data: {
        shopId: existingSupplier.shopId,
        userId: user.id,
        action: 'edit_supplier',
        details: `Updated supplier: ${supplier.supplierName}`,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        id: supplier.id,
        supplierName: supplier.supplierName,
        itemSource: supplier.itemSource,
        itemName: supplier.itemName,
        quantity: supplier.quantity,
        costPerUnit: supplier.costPerUnit,
        totalCost: supplier.totalCost,
        amountPaid: supplier.amountPaid,
        balance: supplier.balance,
        date: supplier.date.toISOString(),
        updatedAt: supplier.updatedAt.toISOString(),
      },
    })
  } catch (error) {
    console.error('Update supplier error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
