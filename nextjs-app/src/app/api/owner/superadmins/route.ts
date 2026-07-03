import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner } from '@/lib/api-auth'

export async function GET(request: Request) {
  const { error } = await requireOwner(request)
  if (error) return error

  try {
    const superadmins = await db.user.findMany({
      where: { role: 'superadmin' },
      include: {
        _count: { select: { shopUsers: true } },
        shopUsers: {
          include: {
            shop: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json({
      success: true,
      data: {
        superadmins: superadmins.map((sa) => ({
        id: sa.id,
        username: sa.username,
        fullName: sa.fullName,
        email: sa.email,
        phone: sa.phone,
        suspended: sa.suspended,
        shopCount: sa._count.shopUsers,
        shops: sa.shopUsers.map((su) => ({ id: su.shop.id, name: su.shop.name })),
      })),
      },
    })
  } catch (err) {
    console.error('Fetch superadmins error:', err)
    return NextResponse.json({ success: false, error: 'Failed to fetch superadmins' }, { status: 500 })
  }
}
