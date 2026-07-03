import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate } from '@/lib/api-auth'
import { writeFile, mkdir } from 'fs/promises'
import { join } from 'path'
import { randomUUID } from 'crypto'

// PUT /api/shop/login-banner — Upload/update the login page banner image
export async function PUT(req: NextRequest) {
  try {
    const user = await authenticate(req)
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const shopId = user.shopId
    if (!shopId) {
      return NextResponse.json({ success: false, error: 'No shop assigned' }, { status: 400 })
    }

    const formData = await req.formData()
    const file = formData.get('bannerImage') as File | null

    if (!file) {
      return NextResponse.json({ success: false, error: 'No image provided' }, { status: 400 })
    }

    // Validate file type
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json(
        { success: false, error: 'Invalid file type. Use JPEG, PNG, WebP, or GIF.' },
        { status: 400 }
      )
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json(
        { success: false, error: 'Image too large. Maximum size is 5MB.' },
        { status: 400 }
      )
    }

    // Save file to public/uploads/login/
    const uploadsDir = join(process.cwd(), 'public', 'uploads', 'login')
    await mkdir(uploadsDir, { recursive: true })

    // Derive extension from validated MIME type, not from client-provided filename
    const mimeToExt: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif',
    }
    const ext = mimeToExt[file.type] || 'jpg'
    const filename = `banner_${shopId}_${randomUUID().slice(0, 8)}.${ext}`
    const filePath = join(uploadsDir, filename)

    const bytes = await file.arrayBuffer()
    await writeFile(filePath, Buffer.from(bytes))

    const imageUrl = `/uploads/login/${filename}`

    // Update shop record
    await db.shop.update({
      where: { id: shopId },
      data: { loginBannerImage: imageUrl },
    })

    return NextResponse.json({
      success: true,
      data: { loginBannerImage: imageUrl },
    })
  } catch (error) {
    console.error('Login banner upload error:', error)
    return NextResponse.json({ success: false, error: 'Failed to upload banner image' }, { status: 500 })
  }
}

// DELETE /api/shop/login-banner — Remove the login page banner image
export async function DELETE(req: NextRequest) {
  try {
    const user = await authenticate(req)
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const shopId = user.shopId
    if (!shopId) {
      return NextResponse.json({ success: false, error: 'No shop assigned' }, { status: 400 })
    }

    // Clear the banner image
    await db.shop.update({
      where: { id: shopId },
      data: { loginBannerImage: '' },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Login banner delete error:', error)
    return NextResponse.json({ success: false, error: 'Failed to remove banner image' }, { status: 500 })
  }
}
