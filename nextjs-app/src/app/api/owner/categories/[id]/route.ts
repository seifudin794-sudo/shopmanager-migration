import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner } from '@/lib/api-auth'

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await requireOwner(request)
  if (error || !user) return error

  try {
    const { id } = await params
    const { name, icon, sortOrder } = await request.json()

    const existing = await db.shopCategory.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Category not found' }, { status: 404 })
    }

    if (name && name.trim()) {
      const dup = await db.shopCategory.findFirst({ where: { name: name.trim(), NOT: { id } } })
      if (dup) {
        return NextResponse.json({ success: false, error: 'Category with this name already exists' }, { status: 409 })
      }
    }

    const updated = await db.shopCategory.update({
      where: { id },
      data: {
        ...(name ? { name: name.trim() } : {}),
        ...(icon !== undefined ? { icon } : {}),
        ...(sortOrder !== undefined ? { sortOrder } : {}),
      },
    })

    await db.activityLog.create({
      data: {
        userId: user.id,
        action: 'update_category',
        details: `Updated shop category "${existing.name}"`,
      },
    })

    return NextResponse.json({ success: true, data: updated })
  } catch (err) {
    console.error('Update category error:', err)
    return NextResponse.json({ success: false, error: 'Failed to update category' }, { status: 500 })
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await requireOwner(request)
  if (error || !user) return error

  try {
    const { id } = await params
    const existing = await db.shopCategory.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Category not found' }, { status: 404 })
    }

    await db.shopCategory.delete({ where: { id } })

    await db.activityLog.create({
      data: {
        userId: user.id,
        action: 'delete_category',
        details: `Deleted shop category "${existing.name}"`,
      },
    })

    return NextResponse.json({ success: true, data: { message: 'Category deleted' } })
  } catch (err) {
    console.error('Delete category error:', err)
    return NextResponse.json({ success: false, error: 'Failed to delete category' }, { status: 500 })
  }
}
