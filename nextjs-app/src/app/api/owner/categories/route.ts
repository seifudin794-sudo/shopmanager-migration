import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner } from '@/lib/api-auth'

export async function GET(request: Request) {
  const { error } = await requireOwner(request)
  if (error) return error

  try {
    const categories = await db.shopCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    })
    return NextResponse.json({ success: true, data: categories })
  } catch (err) {
    console.error('Fetch categories error:', err)
    return NextResponse.json({ success: false, error: 'Failed to fetch categories' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { error, user } = await requireOwner(request)
  if (error || !user) return error

  try {
    const { name, icon, sortOrder } = await request.json()

    if (!name || !name.trim()) {
      return NextResponse.json({ success: false, error: 'Category name is required' }, { status: 400 })
    }

    // Check uniqueness
    const existing = await db.shopCategory.findUnique({ where: { name: name.trim() } })
    if (existing) {
      return NextResponse.json({ success: false, error: 'Category with this name already exists' }, { status: 409 })
    }

    // Get max sort order if not provided
    const maxSort = await db.shopCategory.aggregate({ _max: { sortOrder: true } })
    const sort = sortOrder ?? (maxSort._max.sortOrder ?? 0) + 1

    const category = await db.shopCategory.create({
      data: {
        name: name.trim(),
        icon: icon || '📦',
        sortOrder: sort,
      },
    })

    await db.activityLog.create({
      data: {
        userId: user.id,
        action: 'create_category',
        details: `Created shop category "${category.name}"`,
      },
    })

    return NextResponse.json({ success: true, data: category }, { status: 201 })
  } catch (err) {
    console.error('Create category error:', err)
    return NextResponse.json({ success: false, error: 'Failed to create category' }, { status: 500 })
  }
}
