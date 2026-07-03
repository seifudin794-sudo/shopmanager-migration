import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireOwner } from '@/lib/api-auth'

export async function POST(request: Request) {
  const { error, user } = await requireOwner(request)
  if (error || !user) return error

  try {
    // Find all users with a shopId
    const users = await db.user.findMany({
      where: { shopId: { not: null } },
      select: { id: true, shopId: true, username: true, fullName: true },
    })

    let created = 0
    const results: string[] = []

    for (const u of users) {
      if (!u.shopId) continue

      // Check if ShopUser already exists
      const existing = await db.shopUser.findUnique({
        where: {
          userId_shopId: { userId: u.id, shopId: u.shopId },
        },
      })

      if (!existing) {
        await db.shopUser.create({
          data: { userId: u.id, shopId: u.shopId },
        })
        created++
        results.push(`${u.fullName || u.username} → shop ${u.shopId}`)
      }
    }

    return NextResponse.json({
      success: true,
      message: `Migration complete. Created ${created} ShopUser records.`,
      created,
      total: users.length,
      results,
    })
  } catch (err) {
    console.error('Migration error:', err)
    return NextResponse.json({ error: 'Migration failed' }, { status: 500 })
  }
}
