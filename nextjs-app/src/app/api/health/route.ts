import { NextResponse } from 'next/server'
import { db } from '@/lib/db'

export async function GET() {
  try {
    const userCount = await db.user.count()
    return NextResponse.json({ status: 'ok', database: 'connected', userCount, provider: 'postgresql' })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ status: 'error', database: 'disconnected', error: msg }, { status: 500 })
  }
}
