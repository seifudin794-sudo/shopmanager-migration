import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'
import { invalidateShopData } from '@/lib/response-cache'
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

    // Check permission: view_supplier_balances
    if (!hasPermission(user, 'view_supplier_balances') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to view supplier records' }, { status: 403 })
    }

    // Pagination
    const page = parseInt(searchParams.get('page') || '1')
    const limit = Math.min(parseInt(searchParams.get('limit') || '500'), 1000)
    const skip = (page - 1) * limit

    const suppliers = await db.supplier.findMany({
      where: { shopId },
      orderBy: { date: 'desc' },
      take: limit,
      skip,
      include: { payments: { orderBy: { date: 'desc' } } },
    })

    return NextResponse.json({
      success: true,
      data: suppliers.map((s) => ({
        id: s.id,
        shopId: s.shopId,
        supplierName: s.supplierName,
        itemSource: s.itemSource,
        itemName: s.itemName,
        quantity: s.quantity,
        costPerUnit: s.costPerUnit,
        totalCost: s.totalCost,
        amountPaid: s.amountPaid,
        balance: s.balance,
        date: s.date.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
        payments: s.payments.map((p) => ({
          id: p.id,
          amount: p.amount,
          deductFromSales: p.deductFromSales,
          date: p.date.toISOString(),
        })),
      })),
    })
  } catch (error) {
    console.error('Get suppliers error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // Check permission: add_supplier
    if (!hasPermission(user, 'add_supplier') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to add suppliers' }, { status: 403 })
    }

    const body = await request.json()
    const { shopId, supplierName, itemSource, itemName, quantity, costPerUnit, totalCost, amountPaid } = body

    if (!shopId || !supplierName || !itemName || totalCost === undefined) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    const paid = amountPaid ? Number(amountPaid) : 0
    const cost = Number(totalCost)
    const balance = cost - paid

    const supplier = await db.supplier.create({
      data: {
        shopId,
        supplierName,
        itemSource: itemSource || 'stock',
        itemName,
        quantity: quantity || 1,
        costPerUnit: costPerUnit ? Number(costPerUnit) : 0,
        totalCost: cost,
        amountPaid: paid,
        balance,
      },
    })

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'add_supplier',
        details: `Added supplier: ${supplierName} - ${itemName} (cost: ${totalCost})`,
      },
    })

    invalidateShopData(shopId)

    return NextResponse.json({
      success: true,
      data: {
        id: supplier.id,
        shopId: supplier.shopId,
        supplierName: supplier.supplierName,
        itemSource: supplier.itemSource,
        itemName: supplier.itemName,
        quantity: supplier.quantity,
        costPerUnit: supplier.costPerUnit,
        totalCost: supplier.totalCost,
        amountPaid: supplier.amountPaid,
        balance: supplier.balance,
        date: supplier.date.toISOString(),
      },
    }, { status: 201 })
  } catch (error) {
    console.error('Create supplier error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // Check permission: edit_supplier
    if (!hasPermission(user, 'edit_supplier') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to edit suppliers' }, { status: 403 })
    }

    const body = await request.json()
    const { id, shopId, supplierName, itemSource, itemName, quantity, costPerUnit, totalCost, amountPaid } = body

    if (!id || !shopId) {
      return NextResponse.json({ success: false, error: 'Missing required fields: id, shopId' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    const existing = await db.supplier.findFirst({ where: { id, shopId } })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Supplier not found' }, { status: 404 })
    }

    const updateData: Record<string, unknown> = {}
    if (supplierName !== undefined) updateData.supplierName = supplierName
    if (itemSource !== undefined) updateData.itemSource = itemSource
    if (itemName !== undefined) updateData.itemName = itemName
    if (quantity !== undefined) updateData.quantity = quantity
    if (costPerUnit !== undefined) updateData.costPerUnit = Number(costPerUnit)

    if (totalCost !== undefined) {
      updateData.totalCost = Number(totalCost)
      const paid = amountPaid !== undefined ? Number(amountPaid) : existing.amountPaid
      updateData.amountPaid = paid
      updateData.balance = Number(totalCost) - paid
    } else if (amountPaid !== undefined) {
      updateData.amountPaid = Number(amountPaid)
      updateData.balance = existing.totalCost - Number(amountPaid)
    }

    const updated = await db.supplier.update({
      where: { id },
      data: updateData,
    })

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'edit_supplier',
        details: `Supplier edited: ${updated.supplierName} - ${updated.itemName}`,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        id: updated.id,
        shopId: updated.shopId,
        supplierName: updated.supplierName,
        itemSource: updated.itemSource,
        itemName: updated.itemName,
        quantity: updated.quantity,
        costPerUnit: updated.costPerUnit,
        totalCost: updated.totalCost,
        amountPaid: updated.amountPaid,
        balance: updated.balance,
        date: updated.date.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    })
  } catch (error) {
    console.error('Edit supplier error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    // Check permission: delete_supplier
    if (!hasPermission(user, 'delete_supplier') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to delete suppliers' }, { status: 403 })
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

    const existing = await db.supplier.findFirst({ where: { id, shopId } })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Supplier not found' }, { status: 404 })
    }

    // Delete associated payments first
    await db.supplierPayment.deleteMany({ where: { supplierId: id } })
    await db.supplier.delete({ where: { id } })

    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'delete_supplier',
        details: `Supplier deleted: ${existing.supplierName} - ${existing.itemName}`,
      },
    })

    return NextResponse.json({ success: true, data: { message: 'Supplier deleted' } })
  } catch (error) {
    console.error('Delete supplier error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
