import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner } from '@/lib/api-auth'

export async function POST(request: Request) {
  const { error } = await requireOwner(request)
  if (error) return error

  try {
    // Check if already seeded
    const count = await db.location.count()
    if (count > 0) {
      const existing = await db.location.findMany({ orderBy: [{ sortOrder: 'asc' }, { country: 'asc' }, { city: 'asc' }] })
      return NextResponse.json({ success: true, message: 'Already seeded', data: existing })
    }

    // Extract unique country+city pairs from existing shops
    const shops = await db.shop.findMany({
      select: { country: true, city: true },
      distinct: ['country', 'city'],
      where: { city: { not: '' } },
    })

    const locations: any[] = []
    for (let i = 0; i < shops.length; i++) {
      const shop = shops[i]
      const existing = await db.location.findUnique({
        where: { country_city: { country: shop.country, city: shop.city } },
      })
      if (!existing) {
        const created = await db.location.create({
          data: {
            country: shop.country,
            city: shop.city,
            sortOrder: i + 1,
          },
        })
        locations.push(created)
      }
    }

    return NextResponse.json({ success: true, data: locations, count: locations.length })
  } catch (err) {
    console.error('Seed locations error:', err)
    return NextResponse.json({ success: false, error: 'Failed to seed locations' }, { status: 500 })
  }
}
