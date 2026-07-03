import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner } from '@/lib/api-auth'
import { SHOP_CATEGORIES } from '@/lib/auth'

export async function POST(request: Request) {
  const { error } = await requireOwner(request)
  if (error) return error

  try {
    // Check if already seeded
    const count = await db.shopCategory.count()
    if (count > 0) {
      const existing = await db.shopCategory.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] })
      return NextResponse.json({ success: true, message: 'Already seeded', data: existing })
    }

    // Seed from hardcoded categories
    const categories: any[] = []
    for (let i = 0; i < SHOP_CATEGORIES.length; i++) {
      const cat = SHOP_CATEGORIES[i]
      const created = await db.shopCategory.create({
        data: {
          name: cat.name,
          icon: cat.icon,
          sortOrder: i + 1,
        },
      })
      categories.push(created)
    }

    return NextResponse.json({ success: true, data: categories, count: categories.length })
  } catch (err) {
    console.error('Seed categories error:', err)
    return NextResponse.json({ success: false, error: 'Failed to seed categories' }, { status: 500 })
  }
}
