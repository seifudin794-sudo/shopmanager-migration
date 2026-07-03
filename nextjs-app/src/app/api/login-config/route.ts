import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { readFile } from 'fs/promises'
import { join } from 'path'

// GET /api/login-config — Public endpoint for login page configuration
// Returns shop info needed to render the login page (before auth)
export async function GET() {
  try {
    // Get the first active shop with a login banner
    const shop = await db.shop.findFirst({
      where: {
        status: 'active',
        loginBannerImage: { not: '' },
      },
      select: {
        name: true,
        loginBannerImage: true,
        logoUrl: true,
        category: true,
        city: true,
        country: true,
      },
      orderBy: { createdAt: 'asc' },
    })

    if (shop && shop.loginBannerImage) {
      return NextResponse.json({
        success: true,
        data: {
          shopName: shop.name,
          bannerImage: shop.loginBannerImage,
          logoUrl: shop.logoUrl,
          category: shop.category,
          city: shop.city,
          country: shop.country,
        },
      })
    }

    return NextResponse.json({
      success: true,
      data: null,
    })
  } catch (error) {
    return NextResponse.json({ success: true, data: null })
  }
}
