import { NextRequest, NextResponse } from 'next/server'
import { authenticate } from '@/lib/api-auth'
import { execFile } from 'child_process'
import { writeFile, readFile, unlink } from 'fs/promises'
import { join } from 'path'
import { tmpdir } from 'os'

export async function POST(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { pdfBase64, password, filename } = await request.json()

    if (!pdfBase64 || !password) {
      return NextResponse.json({ success: false, error: 'Missing PDF data or password' }, { status: 400 })
    }

    // Decode base64 PDF
    const pdfBuffer = Buffer.from(pdfBase64, 'base64')

    // Write to temp file
    const tmpName = `pdf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    const inputPath = join(tmpdir(), `${tmpName}_input.pdf`)
    const outputPath = join(tmpdir(), `${tmpName}_encrypted.pdf`)

    try {
      await writeFile(inputPath, pdfBuffer)

      // Encrypt with qpdf — requires password to open the PDF
      // qpdf v12+ syntax: --encrypt [options] -- input output
      await new Promise<void>((resolve, reject) => {
        execFile(
          'qpdf',
          ['--encrypt', '--user-password=' + password, '--owner-password=' + password, '--bits=256', '--', inputPath, outputPath],
          (error, stdout, stderr) => {
            if (error) {
              console.error('qpdf encrypt error:', stderr)
              reject(error)
            } else {
              resolve()
            }
          }
        )
      })

      // Read encrypted PDF
      const encryptedPdf = await readFile(outputPath)

      return new NextResponse(encryptedPdf, {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${filename || 'report.pdf'}"`,
        },
      })
    } finally {
      // Clean up temp files
      try { await unlink(inputPath) } catch { /* */ }
      try { await unlink(outputPath) } catch { /* */ }
    }
  } catch (error) {
    console.error('PDF encryption error:', error)
    return NextResponse.json({ success: false, error: 'Failed to encrypt PDF' }, { status: 500 })
  }
}
