import {
  Database,
  ArrowDownToLine,
  RotateCcw,
  Clock,
  type LucideIcon,
} from 'lucide-react'

/* ─── Types ─── */

export interface ShopDetails {
  name: string
  location: string
  phone: string
  email: string
  currency: string
  receiptHeader: string
  receiptFooter: string
  receiptMessage: string
  receiptFormat: string
  showPhone: boolean
  showEmail: boolean
  logoUrl: string
  receiptPrefix: string
  receiptCounter: number
}

export interface BackupEntry {
  id: string
  filename: string
  fileSize: number | string
  date: string
  type?: string // 'manual' or 'auto'
  createdByName?: string
  stats?: {
    totalSales: number
    totalStock: number
    totalCreditSales: number
    totalCashCredits: number
    totalSuppliers: number
    totalExpenses: number
    totalStockPurchases: number
    totalRecords: number
  }
}

export interface BackupActivity {
  id: string
  action: 'create' | 'download' | 'restore'
  filename: string
  fileSize: string
  type?: string // 'manual' or 'auto'
  backupDate: string
  performedBy: string
  performedByName: string
  date: string
}

/* ─── Helpers ─── */

export function formatFileSize(bytes: number | string): string {
  if (typeof bytes === 'string') return bytes
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function formatBackupDate(dateStr: string): string {
  try {
    const d = new Date(dateStr)
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }) + ' — ' + d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
  } catch {
    return dateStr
  }
}

export function formatTimeOnly(dateStr: string): string {
  try {
    const d = new Date(dateStr)
    return d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    })
  } catch {
    return dateStr
  }
}

export function getDayLabel(dateStr: string): string {
  const d = new Date(dateStr)
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)

  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

export function getLast7Days(): Date[] {
  const days: Date[] = []
  for (let i = 0; i < 7; i++) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    d.setHours(0, 0, 0, 0)
    days.push(d)
  }
  return days
}

export function getBackupForDay(date: Date, backups: BackupEntry[]): BackupEntry | null {
  const startOfDay = new Date(date)
  startOfDay.setHours(0, 0, 0, 0)
  const endOfDay = new Date(date)
  endOfDay.setHours(23, 59, 59, 999)

  return backups.find((b) => {
    const bd = new Date(b.date)
    return bd >= startOfDay && bd <= endOfDay
  }) || null
}

export function getCalendarDayKey(date: Date): string {
  return date.toISOString().split('T')[0]
}

export function getActionBadge(action: string): { label: string; color: string; icon: LucideIcon } {
  switch (action) {
    case 'create':
      return { label: 'Created', color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400', icon: Database }
    case 'download':
      return { label: 'Downloaded', color: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400', icon: ArrowDownToLine }
    case 'restore':
      return { label: 'Restored', color: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400', icon: RotateCcw }
    default:
      return { label: action, color: 'bg-gray-100 text-gray-700 dark:bg-gray-500/15 dark:text-gray-400', icon: Clock }
  }
}