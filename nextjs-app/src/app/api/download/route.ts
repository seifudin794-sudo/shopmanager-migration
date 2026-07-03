import { NextResponse } from 'next/server'
import { readFile } from 'fs/promises'
import { existsSync } from 'fs'
import path from 'path'
import { authenticate } from '@/lib/api-auth'

export async function GET(request: Request) {
  try {
    // SECURITY: Require authentication
    const user = await authenticate(request)
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    // Only owners can download source code
    if (user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'Forbidden: Owner access required' }, { status: 403 })
    }

    const filePath = path.join(process.cwd(), 'download', 'shop-manager-source.txt.zip')
    
    if (!existsSync(filePath)) {
      return NextResponse.json({ success: false, error: 'File not found' }, { status: 404 })
    }

    const fileBuffer = await readFile(filePath)
    
    return new NextResponse(fileBuffer, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="shop-manager-source.zip"',
        'Content-Length': fileBuffer.length.toString(),
      },
    })
  } catch (error) {
    console.error('Download error:', error)
    return NextResponse.json({ success: false, error: 'Download failed' }, { status: 500 })
  }
}
