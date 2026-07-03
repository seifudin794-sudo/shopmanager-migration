'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { useAppStore } from '@/lib/store'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Shield, Settings } from 'lucide-react'
import { toast } from 'sonner'
import type { ShopDetails, BackupEntry, BackupActivity } from './types'
import {
  getLast7Days,
  getBackupForDay,
  getCalendarDayKey,
} from './types'
import { ShopSwitcher } from './ShopSwitcher'
import { ShopDetailsForm } from './ShopDetailsForm'
import { LogoUpload } from './LogoUpload'
import { BackupSection } from './BackupSection'
import { RestoreDialog } from './RestoreDialog'

/* ═══════════════════════════════════════════════════════════════════════ */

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
    receiptPrefix: '',
    receiptCounter: 0,
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [backingUp, setBackingUp] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [resettingCounter, setResettingCounter] = useState(false)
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
          receiptPrefix: data.receiptPrefix || '',
          receiptCounter: data.receiptCounter || 0,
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

  // ── Reset receipt counter ──
  const handleResetCounter = async () => {
    if (!shopId) return
    setResettingCounter(true)
    try {
      const res = await fetch(`/api/shop/management?shopId=${shopId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shopId }),
      })
      if (res.ok) {
        toast.success('Receipt counter reset to 0')
        setForm((prev) => ({ ...prev, receiptCounter: 0 }))
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to reset counter')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setResettingCounter(false)
    }
  }

  // ── Create backup ──
  const handleBackup = async () => {
    if (!shopId) return
    setBackingUp(true)
    try {
      const res = await fetch(`/api/shop/management/backup?shopId=${shopId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recordedBy: user?.id,
          recordedByName: user?.fullName || user?.username,
        }),
      })
      if (res.ok) {
        toast.success('Backup created successfully')
        fetchBackups()
        fetchBackupActivity()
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
        fetchBackupActivity()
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ backupId: selectedBackup }),
      })
      if (res.ok) {
        toast.success('Backup restored successfully. Reloading...')
        fetchBackupActivity()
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
  const toggleBool = (field: 'showPhone' | 'showEmail') => {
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

      {/* ── Shop Switcher ── */}
      <ShopSwitcher
        myShops={myShops}
        currentShop={currentShop}
        switching={switching}
        handleShopSwitch={handleShopSwitch}
      />

      {/* ── Shop Details + Receipt Customization ── */}
      <ShopDetailsForm
        form={form}
        saving={saving}
        setForm={setForm}
        toggleBool={toggleBool}
        handleSaveAll={handleSaveAll}
        handleResetCounter={handleResetCounter}
        resettingCounter={resettingCounter}
      />

      {/* ── Logo Upload ── */}
      <LogoUpload
        logoUrl={form.logoUrl}
        fileInputRef={fileInputRef}
        handleLogoClick={handleLogoClick}
        handleFileChange={handleFileChange}
        handleRemoveLogo={handleRemoveLogo}
      />

      {/* ── Database Backup ── */}
      {canBackup && (
        <BackupSection
          backups={backups}
          allBackups={allBackups}
          backupActivities={backupActivities}
          selectedBackupDay={selectedBackupDay}
          selectedBackup={selectedBackup}
          selectedBackupEntry={selectedBackupEntry}
          calendarDays={calendarDays}
          activityDays={activityDays}
          selectedDayActivities={selectedDayActivities}
          selectedActivityDay={selectedActivityDay}
          backingUp={backingUp}
          downloading={downloading}
          backupsLoading={backupsLoading}
          allBackupsLoading={allBackupsLoading}
          activityLoading={activityLoading}
          showActivityDropdown={showActivityDropdown}
          showHistory={showHistory}
          setSelectedBackupDay={setSelectedBackupDay}
          setSelectedBackup={setSelectedBackup}
          setSelectedActivityDay={setSelectedActivityDay}
          setShowActivityDropdown={setShowActivityDropdown}
          setShowHistory={setShowHistory}
          setShowRestoreDialog={setShowRestoreDialog}
          handleBackup={handleBackup}
          handleDownload={handleDownload}
          fetchBackups={fetchBackups}
          fetchAllBackups={fetchAllBackups}
          fetchBackupActivity={fetchBackupActivity}
        />
      )}

      {/* ── Restore Confirmation Dialog ── */}
      <RestoreDialog
        showRestoreDialog={showRestoreDialog}
        selectedBackupEntry={selectedBackupEntry}
        setShowRestoreDialog={setShowRestoreDialog}
        handleRestore={handleRestore}
      />
    </div>
  )
}