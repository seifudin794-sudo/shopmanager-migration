import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner } from '@/lib/api-auth'

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await requireOwner(request)
  if (error || !user) return error

  try {
    const { id } = await params
    const { country, city, sortOrder } = await request.json()

    const existing = await db.location.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Location not found' }, { status: 404 })
    }

    const countryVal = country !== undefined ? country.trim() : existing.country
    const cityVal = city !== undefined ? city.trim() : existing.city

    if (countryVal && cityVal) {
      const dup = await db.location.findFirst({
        where: { country: countryVal, city: cityVal, NOT: { id } },
      })
      if (dup) {
        return NextResponse.json({ success: false, error: 'This location already exists' }, { status: 409 })
      }
    }

    const updated = await db.location.update({
      where: { id },
      data: {
        country: countryVal,
        city: cityVal,
        ...(sortOrder !== undefined ? { sortOrder } : {}),
      },
    })

    await db.activityLog.create({
      data: {
        userId: user.id,
        action: 'update_location',
        details: `Updated location "${existing.city}, ${existing.country}"`,
      },
    })

    return NextResponse.json({ success: true, data: updated })
  } catch (err) {
    console.error('Update location error:', err)
    return NextResponse.json({ success: false, error: 'Failed to update location' }, { status: 500 })
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await requireOwner(request)
  if (error || !user) return error

  try {
    const { id } = await params
    const existing = await db.location.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Location not found' }, { status: 404 })
    }

    await db.location.delete({ where: { id } })

    await db.activityLog.create({
      data: {
        userId: user.id,
        action: 'delete_location',
        details: `Deleted location "${existing.city}, ${existing.country}"`,
      },
    })

    return NextResponse.json({ success: true, data: { message: 'Location deleted' } })
  } catch (err) {
    console.error('Delete location error:', err)
    return NextResponse.json({ success: false, error: 'Failed to delete location' }, { status: 500 })
  }
}
