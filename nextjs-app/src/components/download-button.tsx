'use client'

import { useState } from 'react'
import { Download } from 'lucide-react'
import { useAppStore } from '@/lib/store'

export default function DownloadButton() {
  const [downloading, setDownloading] = useState(false)
  const isAuthenticated = useAppStore((s) => s.isAuthenticated)
  const user = useAppStore((s) => s.user)

  // Only show for authenticated owners
  if (!isAuthenticated || user?.role !== 'owner') return null

  const handleDownload = async () => {
    setDownloading(true)
    try {
      const response = await fetch('/api/download')
      if (!response.ok) throw new Error('Download failed')
      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'shop-manager-source.zip'
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)
    } catch (err) {
      alert('Download failed. Please try again.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="fixed bottom-4 right-4 z-[9999]">
      <button
        onClick={handleDownload}
        disabled={downloading}
        className="flex items-center gap-2 px-4 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-full shadow-lg transition-all duration-200 hover:shadow-xl disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <Download className="h-4 w-4" />
        <span className="text-sm font-medium">
          {downloading ? 'Downloading...' : 'Download Source'}
        </span>
      </button>
    </div>
  )
}
