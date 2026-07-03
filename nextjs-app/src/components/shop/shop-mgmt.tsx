'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { useAppStore } from '@/lib/store'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Settings,
  Save,
  Database,
  Upload,
  Store,
  FileText,
  Ruler,
  Shield,
  Download,
  RefreshCw,
  ImageIcon,
  Trash2,
  Clock,
  HardDrive,
  ChevronDown,
  ChevronUp,
  CalendarDays,
  AlertTriangle,
  History,
  ArrowDownToLine,
  RotateCcw,
  UserCheck,
  Building2,
  MapPin,
} from 'lucide-react'
import { toast } from 'sonner'

interface ShopDetails {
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
}

interface BackupEntry {
  id: string
  filename: string
  fileSize: number | string
  date: string
  createdByName?: string
}

interface BackupActivity {
  id: string
  action: 'create' | 'download' | 'restore'
  filename: string
  fileSize: string
  backupDate: string
  performedBy: string
  performedByName: string
  date: string
}

function formatFileSize(bytes: number | string): string {
  if (typeof bytes === 'string') return bytes
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatBackupDate(dateStr: string): string {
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

function formatTimeOnly(dateStr: string): string {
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

function getDayLabel(dateStr: string): string {
  const d = new Date(dateStr)
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)

  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

// Generate the last 7 calendar days
function getLast7Days(): Date[] {
  const days: Date[] = []
  for (let i = 0; i < 7; i++) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    d.setHours(0, 0, 0, 0)
    days.push(d)
  }
  return days
}

// Check if a backup falls on a specific calendar day
function getBackupForDay(date: Date, backups: BackupEntry[]): BackupEntry | null {
  const startOfDay = new Date(date)
  startOfDay.setHours(0, 0, 0, 0)
  const endOfDay = new Date(date)
  endOfDay.setHours(23, 59, 59, 999)

  return backups.find((b) => {
    const bd = new Date(b.date)
    return bd >= startOfDay && bd <= endOfDay
  }) || null
}

// Get calendar day key for selection
function getCalendarDayKey(date: Date): string {
  return date.toISOString().split('T')[0]
}

// Action badge config
function getActionBadge(action: string) {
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

export function ShopManagement() {
  const { currentShop, hasPermission, user, myShops, switchShop } = useAppStore()
  const shopId = currentShop?.id || user?.shopId
  const [switching, setSwitching] = useState(false)

  const [form, setForm] = useState<ShopDetails>({
    name: '',
    location: '',
    phone: '',
    email: '',
    currency: 'KSh',
    receiptHeader: '',
    receiptFooter: '',
    receiptMessage: '',
    receiptFormat: '58mm',
    showPhone: false,
    showEmail: false,
    logoUrl: '',
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [backingUp, setBackingUp] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [backups, setBackups] = useState<BackupEntry[]>([])
  const [allBackups, setAllBackups] = useState<BackupEntry[]>([])
  const [selectedBackupDay, setSelectedBackupDay] = useState<string>('')
  const [selectedBackup, setSelectedBackup] = useState<string>('')
  const [backupsLoading, setBackupsLoading] = useState(false)
  const [allBackupsLoading, setAllBackupsLoading] = useState(false)
  const [showHistory, setShowHistory] = useState(false)

  // Backup activity tracking
  const [backupActivities, setBackupActivities] = useState<BackupActivity[]>([])
  const [activityLoading, setActivityLoading] = useState(false)
  const [selectedActivityDay, setSelectedActivityDay] = useState<string>('')
  const [showActivityDropdown, setShowActivityDropdown] = useState(false)

  // Restore confirmation dialog
  const [showRestoreDialog, setShowRestoreDialog] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)

  const canEdit = hasPermission('change_shop_details')
  const canBackup = hasPermission('backup_database')

  // ── Fetch shop details ──
  const fetchShop = useCallback(async () => {
    if (!shopId) return
    setLoading(true)
    try {
      const res = await fetch(`/api/shop/management?shopId=${shopId}`)
      if (res.ok) {
        const json = await res.json()
        const data = json.data || json
        setForm({
          name: data.name || '',
          location: data.location || '',
          phone: data.phone || '',
          email: data.email || '',
          currency: data.currency || 'KSh',
          receiptHeader: data.receiptHeader || '',
          receiptFooter: data.receiptFooter || '',
          receiptMessage: data.receiptMessage || '',
          receiptFormat: data.receiptFormat || '58mm',
          showPhone: data.showPhone ?? false,
          showEmail: data.showEmail ?? false,
          logoUrl: data.logoUrl || '',
        })
      }
    } catch {
      // error
    } finally {
      setLoading(false)
    }
  }, [shopId])

  // ── Fetch last 7 days backups ──
  const fetchBackups = useCallback(async () => {
    if (!shopId || !canBackup) return
    setBackupsLoading(true)
    try {
      const res = await fetch(`/api/shop/management/backup?shopId=${shopId}`)
      if (res.ok) {
        const json = await res.json()
        const data = json.data || json
        const list = Array.isArray(data) ? data : []
        setBackups(list)
        // Auto-select today's calendar day
        const today = new Date()
        today.setHours(0, 0, 0, 0)
        const todayKey = getCalendarDayKey(today)
        setSelectedBackupDay(todayKey)
        const todayBackup = getBackupForDay(today, list)
        setSelectedBackup(todayBackup?.id || '')
      }
    } catch {
      // error
    } finally {
      setBackupsLoading(false)
    }
  }, [shopId, canBackup])

  // ── Fetch ALL backups ──
  const fetchAllBackups = useCallback(async () => {
    if (!shopId || !canBackup) return
    setAllBackupsLoading(true)
    try {
      const res = await fetch(`/api/shop/management/backup?shopId=${shopId}&all=true`)
      if (res.ok) {
        const json = await res.json()
        const data = json.data || json
        setAllBackups(Array.isArray(data) ? data : [])
      }
    } catch {
      // error
    } finally {
      setAllBackupsLoading(false)
    }
  }, [shopId, canBackup])

  // ── Fetch backup activity log (last 7 days) ──
  const fetchBackupActivity = useCallback(async () => {
    if (!shopId || !canBackup) return
    setActivityLoading(true)
    try {
      const res = await fetch(`/api/shop/management/backup?shopId=${shopId}&mode=activity`)
      if (res.ok) {
        const json = await res.json()
        const data = json.data || json
        setBackupActivities(Array.isArray(data) ? data : [])
        // Auto-select today
        const todayKey = getCalendarDayKey(new Date())
        setSelectedActivityDay(todayKey)
        if (!showActivityDropdown) setShowActivityDropdown(true)
      }
    } catch {
      // error
    } finally {
      setActivityLoading(false)
    }
  }, [shopId, canBackup, showActivityDropdown])

  useEffect(() => {
    fetchShop()
    fetchBackups()
  }, [fetchShop, fetchBackups])

  // ── Listen for refresh ──
  useEffect(() => {
    const handler = () => {
      fetchShop()
      fetchBackups()
    }
    window.addEventListener('shop-refresh', handler)
    return () => window.removeEventListener('shop-refresh', handler)
  }, [fetchShop, fetchBackups])

  // ── Save all shop + receipt settings ──
  const handleSaveAll = async () => {
    if (!shopId) return
    setSaving(true)
    try {
      const res = await fetch(`/api/shop/management?shopId=${shopId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          showPhoneOnReceipt: form.showPhone,
          showEmailOnReceipt: form.showEmail,
        }),
      })
      if (res.ok) {
        toast.success('Shop details updated successfully')
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to update')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  // ── Create backup ──
  const handleBackup = async () => {
    if (!shopId) return
    setBackingUp(true)
    try {
      const res = await fetch(`/api/shop/management/backup?shopId=${shopId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          recordedBy: user?.id,
          recordedByName: user?.fullName || user?.username,
        }),
      })
      if (res.ok) {
        toast.success('Backup created successfully')
        fetchBackups()
        fetchBackupActivity() // refresh activity log too
      } else {
        toast.error('Failed to create backup')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setBackingUp(false)
    }
  }

  // ── Download backup to user's computer ──
  const handleDownload = async (backupId: string, filename: string) => {
    if (!shopId) return
    setDownloading(true)
    try {
      const res = await fetch(
        `/api/shop/management/backup/download?shopId=${shopId}&backupId=${backupId}`
      )
      if (res.ok) {
        // Trigger file download
        const blob = await res.blob()
        const url = window.URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = filename
        document.body.appendChild(a)
        a.click()
        window.URL.revokeObjectURL(url)
        document.body.removeChild(a)
        toast.success(`Backup "${filename}" downloaded to your computer`)
        fetchBackupActivity() // refresh activity log
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to download backup')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setDownloading(false)
    }
  }

  // ── Restore backup (with confirmation) ──
  const handleRestore = async () => {
    if (!selectedBackup || !shopId) return
    try {
      const res = await fetch(`/api/shop/management/backup?shopId=${shopId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ backupId: selectedBackup }),
      })
      if (res.ok) {
        toast.success('Backup restored successfully. Reloading...')
        fetchBackupActivity() // refresh activity log
        // Reload page after short delay to apply restored data
        setTimeout(() => window.location.reload(), 2000)
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to restore backup')
      }
    } catch {
      toast.error('Network error')
    }
    setShowRestoreDialog(false)
  }

  // ── Logo upload ──
  const handleLogoClick = () => {
    fileInputRef.current?.click()
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 2 * 1024 * 1024) {
      toast.error('File size must be under 2MB')
      return
    }

    const reader = new FileReader()
    reader.onloadend = () => {
      const base64 = reader.result as string
      setForm((prev) => ({ ...prev, logoUrl: base64 }))
    }
    reader.readAsDataURL(file)

    e.target.value = ''
  }

  const handleRemoveLogo = () => {
    setForm((prev) => ({ ...prev, logoUrl: '' }))
  }

  // ── Toggle helper ──
  const toggleBool = (field: keyof Pick<ShopDetails, 'showPhone' | 'showEmail'>) => {
    setForm((prev) => ({ ...prev, [field]: !prev[field] }))
  }

  // ── Get the calendar days and selected backup ──
  const calendarDays = getLast7Days()
  const selectedCalendarDate = calendarDays.find((d) => getCalendarDayKey(d) === selectedBackupDay)
  const selectedBackupEntry = selectedCalendarDate ? getBackupForDay(selectedCalendarDate, backups) : null

  // ── Filter activity for selected day ──
  const activityDays = getLast7Days()
  const selectedDayActivities = selectedActivityDay
    ? backupActivities.filter((a) => {
        const actDay = getCalendarDayKey(new Date(a.date))
        return actDay === selectedActivityDay
      })
    : backupActivities.slice(0, 20)

  // ── Handle shop switch via Select dropdown ──
  const handleShopSwitch = (newShopId: string) => {
    if (newShopId === currentShop?.id) return
    setSwitching(true)
    switchShop(newShopId)
    setTimeout(() => setSwitching(false), 500)
    toast.success('Switched to ' + myShops.find(s => s.id === newShopId)?.name || 'shop')
  }

  // ── Access denied ──
  if (!canEdit) {
    return (
      <div className="p-6">
        <Card className="dark:bg-white/5 dark:border-white/10">
          <CardContent className="p-8 text-center">
            <Shield className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold dark:text-white">Access Denied</h3>
            <p className="text-muted-foreground mt-1 dark:text-gray-400">
              You don&apos;t have permission to manage shop settings.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  // ── Loading skeleton ──
  if (loading) {
    return (
      <div className="p-4 lg:p-6 space-y-6">
        <Skeleton className="h-8 w-52" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Skeleton className="h-96 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
        <Skeleton className="h-48 w-full rounded-xl" />
        {canBackup && <Skeleton className="h-56 w-full rounded-xl" />}
      </div>
    )
  }

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* ── Page Header ── */}
      <div className="flex items-center gap-3">
        <div className="flex items-center justify-center h-10 w-10 rounded-xl bg-[#e94560]/10">
          <Settings className="h-5 w-5 text-[#e94560]" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Shop Management</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Configure your shop settings, receipts, and preferences
          </p>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════
          Shop Switcher — First Row (always visible dropdown)
      ══════════════════════════════════════════════════ */}
      <Card className="shadow-sm rounded-xl border-2 border-[#e94560]/20 dark:border-[#e94560]/30 bg-gradient-to-r from-[#e94560]/[0.03] to-orange-500/[0.03] dark:from-[#e94560]/[0.06] dark:to-orange-500/[0.06]">
        <CardContent className="p-4 lg:p-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            {/* Left: Icon + label */}
            <div className="flex items-center gap-3 shrink-0">
              <div className="flex items-center justify-center h-12 w-12 rounded-xl bg-[#e94560]/10">
                <Building2 className="h-6 w-6 text-[#e94560]" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-gray-900 dark:text-white">Select Shop</Label>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {myShops.length} {myShops.length === 1 ? 'shop' : 'shops'} available
                </p>
              </div>
            </div>

            {/* Right: Dropdown */}
            <div className="flex-1 min-w-0">
              {switching ? (
                <div className="flex items-center gap-2 h-11 px-4 rounded-xl bg-[#e94560]/5 border border-[#e94560]/20">
                  <RefreshCw className="h-4 w-4 text-[#e94560] animate-spin" />
                  <span className="text-sm text-[#e94560] font-medium">Switching...</span>
                </div>
              ) : (
                <Select
                  value={currentShop?.id || ''}
                  onValueChange={handleShopSwitch}
                >
                  <SelectTrigger className="h-11 rounded-xl bg-white dark:bg-white/5 border-gray-200 dark:border-white/10 font-semibold text-gray-900 dark:text-white hover:border-[#e94560]/40 dark:hover:border-[#e94560]/40 transition-colors">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-[#e94560] shrink-0" />
                      <SelectValue placeholder="Choose a shop" />
                    </div>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl max-h-64">
                    <SelectGroup>
                      <SelectLabel className="text-xs font-medium text-gray-400 px-3 py-1.5">
                        Your Shops ({myShops.length})
                      </SelectLabel>
                      {myShops.map((shop) => (
                        <SelectItem
                          key={shop.id}
                          value={shop.id}
                          className="rounded-lg mx-1 my-0.5 py-2.5 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5">
                            <Building2 className="h-4 w-4 text-gray-400 shrink-0" />
                            <div className="flex-1 min-w-0">
                              <span className="font-semibold truncate block">{shop.name}</span>
                              <span className="text-xs text-gray-500 dark:text-gray-400 truncate block">
                                {[shop.city, shop.location].filter(Boolean).join(', ') || shop.category || 'No location'}
                              </span>
                            </div>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>

          {/* Current shop info strip */}
          {currentShop && (
            <div className="mt-3 pt-3 border-t border-gray-200/50 dark:border-white/5 flex items-center gap-4 flex-wrap text-sm">
              <span className="flex items-center gap-1.5 text-gray-600 dark:text-gray-300">
                <MapPin className="h-3.5 w-3.5 text-[#e94560]" />
                {[currentShop.city, currentShop.location].filter(Boolean).join(', ') || 'No location set'}
              </span>
              {currentShop.category && (
                <span className="text-gray-400 dark:text-gray-500">• {currentShop.category}</span>
              )}
              {currentShop.currency && (
                <span className="text-gray-400 dark:text-gray-500">• {currentShop.currency}</span>
              )}
              <Badge className="bg-[#e94560]/10 text-[#e94560] hover:bg-[#e94560]/15 text-xs font-medium px-2 py-0.5 rounded-full ml-auto">
                Active
              </Badge>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ══════════════════════════════════════════════════
          Section 1+3: Shop Details + Receipt Customization (side-by-side)
      ══════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Shop Details Card */}
        <Card className="shadow-sm rounded-xl dark:bg-white/5 dark:border-white/10">
          <CardHeader className="pb-4 border-b dark:border-white/10">
            <CardTitle className="text-base font-semibold flex items-center gap-2 dark:text-white">
              <Store className="h-4 w-4 text-[#e94560]" />
              Shop Details
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-5 space-y-5">
            <div>
              <Label className="dark:text-gray-300">Shop Name</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Enter shop name"
                className="mt-1.5 h-11 dark:bg-white/5 dark:border-white/10 dark:text-white"
              />
            </div>
            <div>
              <Label className="dark:text-gray-300">Location</Label>
              <Input
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="Enter shop location"
                className="mt-1.5 h-11 dark:bg-white/5 dark:border-white/10 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="dark:text-gray-300">Phone</Label>
                <Input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="Phone number"
                  className="mt-1.5 h-11 dark:bg-white/5 dark:border-white/10 dark:text-white"
                />
              </div>
              <div>
                <Label className="dark:text-gray-300">Email</Label>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="Email address"
                  className="mt-1.5 h-11 dark:bg-white/5 dark:border-white/10 dark:text-white"
                />
              </div>
            </div>
            <div>
              <Label className="dark:text-gray-300">Currency</Label>
              <Input
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value })}
                placeholder="e.g. KSh, USD"
                className="mt-1.5 h-11 dark:bg-white/5 dark:border-white/10 dark:text-white"
              />
              <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">
                Currency symbol used across the system
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Receipt Customization Card */}
        <Card className="shadow-sm rounded-xl dark:bg-white/5 dark:border-white/10">
          <CardHeader className="pb-4 border-b dark:border-white/10">
            <CardTitle className="text-base font-semibold flex items-center gap-2 dark:text-white">
              <FileText className="h-4 w-4 text-[#e94560]" />
              Receipt Customization
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-5 space-y-5">
            {/* Receipt Format */}
            <div>
              <Label className="dark:text-gray-300 text-sm font-medium">Receipt Format</Label>
              <p className="text-xs text-gray-500 dark:text-gray-500 mb-3">
                Choose the paper width for your receipt printer
              </p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, receiptFormat: '58mm' })}
                  className={`flex flex-col items-center gap-2 rounded-xl border-2 p-4 transition-all cursor-pointer ${
                    form.receiptFormat === '58mm'
                      ? 'border-[#e94560] bg-[#e94560]/5 dark:bg-[#e94560]/10'
                      : 'border-gray-200 hover:border-gray-300 dark:border-white/10 dark:hover:border-white/20'
                  }`}
                >
                  <Ruler
                    className={`h-6 w-6 ${form.receiptFormat === '58mm' ? 'text-[#e94560]' : 'text-gray-400 dark:text-gray-500'}`}
                  />
                  <span
                    className={`text-sm font-semibold ${form.receiptFormat === '58mm' ? 'text-[#e94560]' : 'text-gray-600 dark:text-gray-300'}`}
                  >
                    58mm
                  </span>
                  <span className="text-xs text-gray-400 dark:text-gray-500">Thermal Small</span>
                </button>
                <button
                  type="button"
                  onClick={() => setForm({ ...form, receiptFormat: '80mm' })}
                  className={`flex flex-col items-center gap-2 rounded-xl border-2 p-4 transition-all cursor-pointer ${
                    form.receiptFormat === '80mm'
                      ? 'border-[#e94560] bg-[#e94560]/5 dark:bg-[#e94560]/10'
                      : 'border-gray-200 hover:border-gray-300 dark:border-white/10 dark:hover:border-white/20'
                  }`}
                >
                  <Ruler
                    className={`h-6 w-6 ${form.receiptFormat === '80mm' ? 'text-[#e94560]' : 'text-gray-400 dark:text-gray-500'}`}
                  />
                  <span
                    className={`text-sm font-semibold ${form.receiptFormat === '80mm' ? 'text-[#e94560]' : 'text-gray-600 dark:text-gray-300'}`}
                  >
                    80mm
                  </span>
                  <span className="text-xs text-gray-400 dark:text-gray-500">Standard Wide</span>
                </button>
              </div>
            </div>

            <Separator className="dark:bg-white/10" />

            {/* Receipt Header */}
            <div>
              <Label className="dark:text-gray-300">Receipt Header</Label>
              <Input
                value={form.receiptHeader}
                onChange={(e) => setForm({ ...form, receiptHeader: e.target.value })}
                placeholder="e.g. Shop Name — Branch"
                className="mt-1.5 h-11 dark:bg-white/5 dark:border-white/10 dark:text-white"
              />
            </div>

            {/* Receipt Footer */}
            <div>
              <Label className="dark:text-gray-300">Receipt Footer</Label>
              <Textarea
                value={form.receiptFooter}
                onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
                placeholder="e.g. Return policy, website, social handles"
                rows={2}
                className="mt-1.5 resize-none dark:bg-white/5 dark:border-white/10 dark:text-white"
              />
            </div>

            {/* Thank You Message */}
            <div>
              <Label className="dark:text-gray-300">Thank You Message</Label>
              <Textarea
                value={form.receiptMessage}
                onChange={(e) => setForm({ ...form, receiptMessage: e.target.value })}
                placeholder="e.g. Thank you for shopping with us!"
                rows={2}
                className="mt-1.5 resize-none dark:bg-white/5 dark:border-white/10 dark:text-white"
              />
            </div>

            <Separator className="dark:bg-white/10" />

            {/* Toggle: Show Phone */}
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label className="dark:text-gray-300 text-sm font-medium">Show Phone Number</Label>
                <p className="text-xs text-gray-500 dark:text-gray-500">
                  Display the shop phone number on receipts
                </p>
              </div>
              <button
                type="button"
                onClick={() => toggleBool('showPhone')}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e94560] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-800 ${
                  form.showPhone ? 'bg-[#e94560]' : 'bg-gray-300 dark:bg-gray-600'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-lg ring-0 transition-transform duration-200 ease-in-out ${
                    form.showPhone ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Toggle: Show Email */}
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label className="dark:text-gray-300 text-sm font-medium">Show Email</Label>
                <p className="text-xs text-gray-500 dark:text-gray-500">
                  Display the shop email address on receipts
                </p>
              </div>
              <button
                type="button"
                onClick={() => toggleBool('showEmail')}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e94560] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-800 ${
                  form.showEmail ? 'bg-[#e94560]' : 'bg-gray-300 dark:bg-gray-600'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-lg ring-0 transition-transform duration-200 ease-in-out ${
                    form.showEmail ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Save All Button */}
      <Button
        className="w-full md:w-auto md:min-w-[240px] h-11 bg-gradient-to-r from-[#e94560] to-orange-500 hover:from-[#d63850] hover:to-orange-600 text-white font-semibold rounded-xl shadow-sm"
        onClick={handleSaveAll}
        disabled={saving}
      >
        {saving ? (
          <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
        ) : (
          <Save className="h-4 w-4 mr-2" />
        )}
        {saving ? 'Saving Changes...' : 'Save All Settings'}
      </Button>

      {/* ══════════════════════════════════════════════════
          Section 2: Shop Logo / Picture Upload
      ══════════════════════════════════════════════════ */}
      <Card className="shadow-sm rounded-xl dark:bg-white/5 dark:border-white/10">
        <CardHeader className="pb-4 border-b dark:border-white/10">
          <CardTitle className="text-base font-semibold flex items-center gap-2 dark:text-white">
            <ImageIcon className="h-4 w-4 text-[#e94560]" />
            Shop Logo / Picture
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-5">
          <div
            onClick={handleLogoClick}
            className="border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors min-h-[160px] flex flex-col items-center justify-center hover:bg-gray-50 dark:hover:bg-white/5 dark:border-white/10"
          >
            {form.logoUrl ? (
              <div className="space-y-4 w-full">
                <img
                  src={form.logoUrl}
                  alt="Shop logo"
                  className="max-h-40 mx-auto object-contain rounded-lg"
                />
                <div className="flex items-center justify-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="dark:bg-white/5 dark:border-white/10 dark:text-white"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleLogoClick()
                    }}
                  >
                    <Upload className="h-3.5 w-3.5 mr-1.5" />
                    Change Logo
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-red-500 border-red-200 hover:bg-red-50 dark:border-red-500/30 dark:hover:bg-red-500/10"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleRemoveLogo()
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                    Remove Logo
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-center h-12 w-12 rounded-full bg-[#e94560]/10 mx-auto">
                  <Upload className="h-6 w-6 text-[#e94560]" />
                </div>
                <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Upload Shop Logo
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-500">
                  Drag &amp; drop or click to upload
                </p>
                <p className="text-xs text-gray-400 dark:text-gray-600">
                  PNG, JPG, WEBP up to 2MB
                </p>
              </div>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept="image/*"
            onChange={handleFileChange}
          />
        </CardContent>
      </Card>

      {/* ══════════════════════════════════════════════════
          Section 5: Database Backup & Activity History
      ══════════════════════════════════════════════════ */}
      {canBackup && (
        <Card className="shadow-sm rounded-xl dark:bg-white/5 dark:border-white/10">
          <CardHeader className="pb-4 border-b dark:border-white/10">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-semibold flex items-center gap-2 dark:text-white">
                <HardDrive className="h-4 w-4 text-[#e94560]" />
                Database Backup
              </CardTitle>
              <Button
                variant="outline"
                size="sm"
                onClick={fetchBackupActivity}
                disabled={activityLoading}
                className="dark:bg-white/5 dark:border-white/10 dark:text-white rounded-lg text-xs"
              >
                <History className={`h-3.5 w-3.5 mr-1.5 ${activityLoading ? 'animate-spin' : ''}`} />
                Activity Log
              </Button>
            </div>
          </CardHeader>
          <CardContent className="pt-5 space-y-5">
            {/* Info */}
            <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 dark:bg-amber-500/10 dark:border-amber-500/20">
              <div className="flex gap-2">
                <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <p className="text-sm text-amber-700 dark:text-amber-300">
                  Create backups to save your data. You can download backups to your computer or restore from a previous backup. All activity is tracked.
                </p>
              </div>
            </div>

            {/* Create Backup + Refresh */}
            <div className="flex flex-wrap gap-3">
              <Button
                onClick={handleBackup}
                disabled={backingUp}
                className="bg-[#e94560] hover:bg-[#d63850] text-white rounded-lg"
              >
                {backingUp ? (
                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Database className="h-4 w-4 mr-2" />
                )}
                {backingUp ? 'Creating Backup...' : 'Create New Backup'}
              </Button>
              <Button
                variant="outline"
                onClick={fetchBackups}
                disabled={backupsLoading}
                className="dark:bg-white/5 dark:border-white/10 dark:text-white rounded-lg"
              >
                <RefreshCw
                  className={`h-4 w-4 mr-2 ${backupsLoading ? 'animate-spin' : ''}`}
                />
                Refresh
              </Button>
            </div>

            {/* Day selector + restore + download */}
            {backupsLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-full rounded-lg" />
                <Skeleton className="h-24 w-full rounded-lg" />
              </div>
            ) : (
              <div className="space-y-4">
                {/* Day Selector Dropdown — Last 7 Calendar Days */}
                <div>
                  <Label className="dark:text-gray-300 text-sm font-medium flex items-center gap-1.5 mb-2">
                    <CalendarDays className="h-3.5 w-3.5" />
                    Select Backup Day
                  </Label>
                  <Select
                    value={selectedBackupDay}
                    onValueChange={(val) => {
                      setSelectedBackupDay(val)
                      const day = calendarDays.find((d) => getCalendarDayKey(d) === val)
                      if (day) {
                        const backup = getBackupForDay(day, backups)
                        setSelectedBackup(backup?.id || '')
                      }
                    }}
                  >
                    <SelectTrigger className="h-11 dark:bg-white/5 dark:border-white/10 dark:text-white">
                      <SelectValue placeholder="Select a day" />
                    </SelectTrigger>
                    <SelectContent>
                      {calendarDays.map((day) => {
                        const dayBackup = getBackupForDay(day, backups)
                        const dayKey = getCalendarDayKey(day)
                        return (
                          <SelectItem key={dayKey} value={dayKey}>
                            <div className="flex items-center gap-2">
                              <span className="font-medium">{getDayLabel(day.toISOString())}</span>
                              {dayBackup ? (
                                <span className="text-xs text-emerald-500">● Backup Available</span>
                              ) : (
                                <span className="text-xs text-gray-400">○ No Backup</span>
                              )}
                            </div>
                          </SelectItem>
                        )
                      })}
                    </SelectContent>
                  </Select>
                </div>

                {/* Selected Day — Backup Details or No Backup */}
                {selectedBackupEntry ? (
                  <div className="rounded-lg border border-gray-200 dark:border-white/10 p-4 space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      <div>
                        <p className="text-xs text-gray-500 dark:text-gray-500 mb-0.5">Filename</p>
                        <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{selectedBackupEntry.filename}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 dark:text-gray-500 mb-0.5">Size</p>
                        <p className="text-sm font-medium text-gray-900 dark:text-white">{formatFileSize(selectedBackupEntry.fileSize)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 dark:text-gray-500 mb-0.5">Date</p>
                        <p className="text-sm font-medium text-gray-900 dark:text-white">{formatBackupDate(selectedBackupEntry.date)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-gray-500 dark:text-gray-500 mb-0.5">Created By</p>
                        <p className="text-sm font-medium text-gray-900 dark:text-white">{selectedBackupEntry.createdByName || 'System'}</p>
                      </div>
                    </div>

                    {/* Action buttons: Download + Restore */}
                    <div className="flex flex-wrap gap-3">
                      <Button
                        variant="outline"
                        className="flex-1 min-w-[140px] dark:bg-white/5 dark:border-white/10 dark:text-white rounded-lg"
                        onClick={() => handleDownload(selectedBackupEntry.id, selectedBackupEntry.filename)}
                        disabled={downloading || selectedBackupEntry.id.startsWith('fs-')}
                      >
                        <ArrowDownToLine className={`h-4 w-4 mr-2 ${downloading ? 'animate-bounce' : ''}`} />
                        {downloading ? 'Downloading...' : 'Download to Computer'}
                      </Button>
                      <Button
                        variant="outline"
                        className="flex-1 min-w-[140px] text-red-600 border-red-200 hover:bg-red-50 dark:border-red-500/30 dark:hover:bg-red-500/10 dark:text-red-400 rounded-lg"
                        onClick={() => setShowRestoreDialog(true)}
                      >
                        <RotateCcw className="h-4 w-4 mr-2" />
                        Restore This Backup
                      </Button>
                    </div>
                  </div>
                ) : selectedBackupDay ? (
                  <div className="rounded-lg border border-dashed border-gray-300 dark:border-white/10 p-6 text-center">
                    <Database className="h-8 w-8 mx-auto text-gray-300 dark:text-gray-600 mb-2" />
                    <p className="text-sm font-medium text-gray-500 dark:text-gray-400">No backup available for this day</p>
                    <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                      Select another day or create a new backup
                    </p>
                  </div>
                ) : null}

                {/* ═══════════════════════════════════════════
                    BACKUP ACTIVITY HISTORY — Last 7 Days Dropdown
                    Shows WHO created, downloaded, or restored backups
                ═══════════════════════════════════════════ */}
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!showActivityDropdown) fetchBackupActivity()
                      setShowActivityDropdown(!showActivityDropdown)
                    }}
                    className="flex items-center gap-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:text-[#e94560] dark:hover:text-[#e94560] transition-colors"
                  >
                    {showActivityDropdown ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                    <UserCheck className="h-4 w-4" />
                    Backup Activity History (Last 7 Days)
                    {backupActivities.length > 0 && (
                      <Badge variant="secondary" className="text-xs px-1.5 py-0 h-5">
                        {backupActivities.length}
                      </Badge>
                    )}
                  </button>

                  {showActivityDropdown && (
                    <div className="mt-3 space-y-3">
                      {activityLoading ? (
                        <div className="space-y-2">
                          <Skeleton className="h-10 w-full rounded-lg" />
                          <Skeleton className="h-16 w-full rounded-lg" />
                          <Skeleton className="h-16 w-full rounded-lg" />
                        </div>
                      ) : backupActivities.length === 0 ? (
                        <div className="rounded-lg border border-gray-200 dark:border-white/10 p-6 text-center">
                          <History className="h-8 w-8 mx-auto text-gray-300 dark:text-gray-600 mb-2" />
                          <p className="text-sm font-medium text-gray-500 dark:text-gray-400">No activity recorded yet</p>
                          <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                            Activity will appear here when backups are created, downloaded, or restored
                          </p>
                        </div>
                      ) : (
                        <>
                          {/* Day filter dropdown for activity */}
                          <Select
                            value={selectedActivityDay}
                            onValueChange={setSelectedActivityDay}
                          >
                            <SelectTrigger className="h-10 dark:bg-white/5 dark:border-white/10 dark:text-white text-sm">
                              <SelectValue placeholder="Filter by day" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="all">
                                <span className="font-medium">All Days (Last 7)</span>
                              </SelectItem>
                              {activityDays.map((day) => {
                                const dayKey = getCalendarDayKey(day)
                                const dayCount = backupActivities.filter(
                                  (a) => getCalendarDayKey(new Date(a.date)) === dayKey
                                ).length
                                return (
                                  <SelectItem key={dayKey} value={dayKey}>
                                    <div className="flex items-center gap-2">
                                      <span className="font-medium">{getDayLabel(day.toISOString())}</span>
                                      <span className="text-xs text-gray-500">({dayCount} {dayCount === 1 ? 'action' : 'actions'})</span>
                                    </div>
                                  </SelectItem>
                                )
                              })}
                            </SelectContent>
                          </Select>

                          {/* Activity list */}
                          <div className="rounded-lg border border-gray-200 dark:border-white/10 overflow-hidden">
                            <div className="max-h-80 overflow-y-auto custom-scrollbar">
                              {selectedDayActivities.length === 0 ? (
                                <div className="p-4 text-center">
                                  <p className="text-sm text-gray-500 dark:text-gray-400">
                                    No activity for this day
                                  </p>
                                </div>
                              ) : (
                                <Table>
                                  <TableHeader>
                                    <TableRow className="bg-gray-50/80 hover:bg-gray-50/80">
                                      <TableHead className="text-xs font-semibold text-gray-700 w-[100px]">Action</TableHead>
                                      <TableHead className="text-xs font-semibold text-gray-700">Who</TableHead>
                                      <TableHead className="text-xs font-semibold text-gray-700">Details</TableHead>
                                      <TableHead className="text-xs font-semibold text-gray-700 w-[100px]">Time</TableHead>
                                    </TableRow>
                                  </TableHeader>
                                  <TableBody>
                                    {selectedDayActivities.map((act) => {
                                      const badge = getActionBadge(act.action)
                                      const BadgeIcon = badge.icon
                                      return (
                                        <TableRow key={act.id} className="group">
                                          <TableCell className="text-xs py-2.5">
                                            <Badge className={`${badge.color} text-[10px] px-1.5 py-0 h-5 gap-1 border-0`}>
                                              <BadgeIcon className="h-3 w-3" />
                                              {badge.label}
                                            </Badge>
                                          </TableCell>
                                          <TableCell className="text-xs dark:text-white">
                                            <div className="flex items-center gap-1.5">
                                              <div className="flex items-center justify-center h-6 w-6 rounded-full bg-[#e94560]/10 shrink-0">
                                                <UserCheck className="h-3 w-3 text-[#e94560]" />
                                              </div>
                                              <span className="font-medium text-gray-900 dark:text-white">
                                                {act.performedByName || 'Unknown'}
                                              </span>
                                            </div>
                                          </TableCell>
                                          <TableCell className="text-xs text-gray-600 dark:text-gray-300">
                                            <div className="truncate max-w-[250px]">
                                              <p className="truncate">{act.filename || '—'}</p>
                                              {act.fileSize && (
                                                <p className="text-gray-400 dark:text-gray-500">{formatFileSize(act.fileSize)}</p>
                                              )}
                                            </div>
                                          </TableCell>
                                          <TableCell className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                                            {formatTimeOnly(act.date)}
                                          </TableCell>
                                        </TableRow>
                                      )
                                    })}
                                  </TableBody>
                                </Table>
                              )}
                            </div>
                          </div>

                          {/* Summary stats */}
                          <div className="flex flex-wrap gap-4 text-xs text-gray-500 dark:text-gray-400 pt-1">
                            <div className="flex items-center gap-1.5">
                              <div className="h-2 w-2 rounded-full bg-emerald-500" />
                              <span>
                                {backupActivities.filter((a) => a.action === 'create').length} Created
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <div className="h-2 w-2 rounded-full bg-blue-500" />
                              <span>
                                {backupActivities.filter((a) => a.action === 'download').length} Downloaded
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <div className="h-2 w-2 rounded-full bg-red-500" />
                              <span>
                                {backupActivities.filter((a) => a.action === 'restore').length} Restored
                              </span>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Expandable Backup History (File-level detail) */}
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!showHistory) fetchAllBackups()
                      setShowHistory(!showHistory)
                    }}
                    className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300 hover:text-[#e94560] dark:hover:text-[#e94560] transition-colors"
                  >
                    {showHistory ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                    Backup Files History
                  </button>

                  {showHistory && (
                    <div className="mt-3 rounded-lg border border-gray-200 dark:border-white/10 overflow-hidden">
                      {allBackupsLoading ? (
                        <div className="p-4 space-y-2">
                          <Skeleton className="h-8 w-full rounded" />
                          <Skeleton className="h-8 w-full rounded" />
                          <Skeleton className="h-8 w-full rounded" />
                        </div>
                      ) : allBackups.length === 0 ? (
                        <div className="p-6 text-center">
                          <p className="text-sm text-gray-500 dark:text-gray-400">No backup history available</p>
                        </div>
                      ) : (
                        <div className="overflow-x-auto max-h-64 overflow-y-auto custom-scrollbar">
                          <Table>
                            <TableHeader>
                              <TableRow className="bg-gray-50/80 hover:bg-gray-50/80">
                                <TableHead className="text-xs font-semibold text-gray-700">Date &amp; Time</TableHead>
                                <TableHead className="text-xs font-semibold text-gray-700">Filename</TableHead>
                                <TableHead className="text-xs font-semibold text-gray-700">Size</TableHead>
                                <TableHead className="text-xs font-semibold text-gray-700">Created By</TableHead>
                                <TableHead className="text-xs font-semibold text-gray-700 w-[80px]">Action</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {allBackups.map((backup) => (
                                <TableRow key={backup.id}>
                                  <TableCell className="text-xs text-gray-600 dark:text-gray-300">
                                    {formatBackupDate(backup.date)}
                                  </TableCell>
                                  <TableCell className="text-xs text-gray-900 dark:text-white font-medium truncate max-w-[200px]">
                                    {backup.filename}
                                  </TableCell>
                                  <TableCell className="text-xs text-gray-600 dark:text-gray-300">
                                    {formatFileSize(backup.fileSize)}
                                  </TableCell>
                                  <TableCell className="text-xs text-gray-500 dark:text-gray-400">
                                    <p>{backup.createdByName || 'System'}</p>
                                  </TableCell>
                                  <TableCell className="text-xs">
                                    {!backup.id.startsWith('fs-') && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-7 px-2 text-xs text-blue-600 hover:text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10"
                                        onClick={() => handleDownload(backup.id, backup.filename)}
                                        disabled={downloading}
                                      >
                                        <ArrowDownToLine className="h-3 w-3 mr-1" />
                                        Save
                                      </Button>
                                    )}
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ── Restore Confirmation Dialog ── */}
      <AlertDialog open={showRestoreDialog} onOpenChange={setShowRestoreDialog}>
        <AlertDialogContent className="dark:bg-gray-900 dark:border-white/10">
          <AlertDialogHeader>
            <div className="flex items-center gap-3 mb-2">
              <div className="flex items-center justify-center h-10 w-10 rounded-full bg-red-100 dark:bg-red-500/15">
                <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400" />
              </div>
              <AlertDialogTitle className="text-lg dark:text-white">Restore from Backup?</AlertDialogTitle>
            </div>
            <AlertDialogDescription className="dark:text-gray-400 text-sm leading-relaxed">
              <span className="font-semibold text-red-600 dark:text-red-400">⚠ Warning:</span> This will replace
              your current database with the backup from{' '}
              <span className="font-semibold">
                {selectedBackupEntry ? formatBackupDate(selectedBackupEntry.date) : 'the selected date'}
              </span>
              . All changes made after that date will be lost. This action cannot be undone.
              <br />
              <br />
              A safety copy of your current database will be created before restoring.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="dark:bg-white/5 dark:border-white/10 dark:text-white">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleRestore}
              className="bg-red-600 hover:bg-red-700 text-white rounded-lg"
            >
              <RotateCcw className="h-4 w-4 mr-2" />
              Yes, Restore Backup
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
