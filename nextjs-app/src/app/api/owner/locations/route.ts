import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner } from '@/lib/api-auth'

export async function GET(request: Request) {
  const { error } = await requireOwner(request)
  if (error) return error

  try {
    const locations = await db.location.findMany({
      orderBy: [{ sortOrder: 'asc' }, { country: 'asc' }, { city: 'asc' }],
    })
    return NextResponse.json({ success: true, data: locations })
  } catch (err) {
    console.error('Fetch locations error:', err)
    return NextResponse.json({ success: false, error: 'Failed to fetch locations' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { error, user } = await requireOwner(request)
  if (error || !user) return error

  try {
    const { country, city, sortOrder } = await request.json()

    if (!city || !city.trim()) {
      return NextResponse.json({ success: false, error: 'City is required' }, { status: 400 })
    }

    const countryVal = (country || 'Kenya').trim()
    const cityVal = city.trim()

    // Check uniqueness
    const existing = await db.location.findUnique({
      where: { country_city: { country: countryVal, city: cityVal } },
    })
    if (existing) {
      return NextResponse.json({ success: false, error: 'This location (country + city) already exists' }, { status: 409 })
    }

    const maxSort = await db.location.aggregate({ _max: { sortOrder: true } })
    const sort = sortOrder ?? (maxSort._max.sortOrder ?? 0) + 1

    const location = await db.location.create({
      data: {
        country: countryVal,
        city: cityVal,
        sortOrder: sort,
      },
    })

    await db.activityLog.create({
      data: {
        userId: user.id,
        action: 'create_location',
        details: `Created location "${cityVal}, ${countryVal}"`,
      },
    })

    return NextResponse.json({ success: true, data: location }, { status: 201 })
  } catch (err) {
    console.error('Create location error:', err)
    return NextResponse.json({ success: false, error: 'Failed to create location' }, { status: 500 })
  }
}
