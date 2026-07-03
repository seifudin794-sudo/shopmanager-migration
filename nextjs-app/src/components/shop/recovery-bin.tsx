'use client'

import { useEffect, useState, useCallback } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/auth'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Recycle, ArrowLeft, RotateCcw, Trash2, Package, ShoppingCart,
  Receipt, Truck, CreditCard, Banknote, AlertTriangle, ShieldCheck,
  History, RefreshCw,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useToast } from '@/hooks/use-toast'

/* ─── Types ─── */

type RecoveryTab = 'all' | 'sale' | 'stock' | 'expense' | 'stock_purchase' | 'credit_sale' | 'cash_credit' | 'deleted_history'

interface DeletedItemRow {
  id: string
  recordType: string
  recordId: string
  recordData: string
  deletedBy: string
  deletedByName: string
  deletedAt: string
  daysRemaining: number
  status: string
  permanentlyDeletedAt?: string | null
  permanentlyDeletedBy?: string
  permanentlyDeletedByName?: string
}

interface TabCounts {
  all: number
  sale: number
  stock: number
  expense: number
  stock_purchase: number
  credit_sale: number
  cash_credit: number
  deleted_history: number
}

/* ─── Tab Config ─── */

const TAB_CONFIG: Record<RecoveryTab, {
  label: string
  icon: React.ReactNode
  color: string
  borderColor: string
  activeBorder: string
  activeBg: string
  activeText: string
  description: string
}> = {
  all: {
    label: 'All Items',
    icon: <Recycle className="h-4 w-4" />,
    color: 'from-purple-600 to-purple-500',
    borderColor: 'border-purple-200',
    activeBorder: 'border-purple-500 ring-purple-200',
    activeBg: 'bg-purple-50',
    activeText: 'text-purple-700',
    description: 'View all deleted records',
  },
  sale: {
    label: 'Cash Sales',
    icon: <ShoppingCart className="h-4 w-4" />,
    color: 'from-orange-600 to-orange-500',
    borderColor: 'border-orange-200',
    activeBorder: 'border-orange-500 ring-orange-200',
    activeBg: 'bg-orange-50',
    activeText: 'text-orange-700',
    description: 'Deleted cash sale records',
  },
  stock: {
    label: 'Stock',
    icon: <Package className="h-4 w-4" />,
    color: 'from-teal-600 to-teal-500',
    borderColor: 'border-teal-200',
    activeBorder: 'border-teal-500 ring-teal-200',
    activeBg: 'bg-teal-50',
    activeText: 'text-teal-700',
    description: 'Deleted stock items',
  },
  expense: {
    label: 'Expenses',
    icon: <Receipt className="h-4 w-4" />,
    color: 'from-red-600 to-red-500',
    borderColor: 'border-red-200',
    activeBorder: 'border-red-500 ring-red-200',
    activeBg: 'bg-red-50',
    activeText: 'text-red-700',
    description: 'Deleted expense records',
  },
  stock_purchase: {
    label: 'Stock Purchases',
    icon: <Truck className="h-4 w-4" />,
    color: 'from-amber-600 to-amber-500',
    borderColor: 'border-amber-200',
    activeBorder: 'border-amber-500 ring-amber-200',
    activeBg: 'bg-amber-50',
    activeText: 'text-amber-700',
    description: 'Deleted stock purchase records',
  },
  credit_sale: {
    label: 'Item Credit',
    icon: <CreditCard className="h-4 w-4" />,
    color: 'from-emerald-600 to-emerald-500',
    borderColor: 'border-emerald-200',
    activeBorder: 'border-emerald-500 ring-emerald-200',
    activeBg: 'bg-emerald-50',
    activeText: 'text-emerald-700',
    description: 'Deleted credit sale records',
  },
  cash_credit: {
    label: 'Cash Credit',
    icon: <Banknote className="h-4 w-4" />,
    color: 'from-violet-600 to-violet-500',
    borderColor: 'border-violet-200',
    activeBorder: 'border-violet-500 ring-violet-200',
    activeBg: 'bg-violet-50',
    activeText: 'text-violet-700',
    description: 'Deleted cash credit records',
  },
  deleted_history: {
    label: 'Deleted History',
    icon: <History className="h-4 w-4" />,
    color: 'from-gray-600 to-gray-500',
    borderColor: 'border-gray-200',
    activeBorder: 'border-gray-500 ring-gray-200',
    activeBg: 'bg-gray-50',
    activeText: 'text-gray-700',
    description: 'Permanently deleted record history',
  },
}

/* ─── Type label helpers ─── */

const TYPE_LABELS: Record<string, string> = {
  sale: 'Cash Sale',
  stock: 'Stock Item',
  expense: 'Expense',
  stock_purchase: 'Stock Purchase',
  credit_sale: 'Item Credit',
  cash_credit: 'Cash Credit',
}

const TYPE_BADGE_COLORS: Record<string, string> = {
  sale: 'bg-orange-100 text-orange-700 border-orange-200',
  stock: 'bg-teal-100 text-teal-700 border-teal-200',
  expense: 'bg-red-100 text-red-700 border-red-200',
  stock_purchase: 'bg-amber-100 text-amber-700 border-amber-200',
  credit_sale: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  cash_credit: 'bg-violet-100 text-violet-700 border-violet-200',
}

/* ─── Description extraction helpers ─── */

function getDescription(item: DeletedItemRow): string {
  try {
    const data = JSON.parse(item.recordData) as Record<string, unknown>
    switch (item.recordType) {
      case 'sale': {
        const parts: string[] = []
        if (data.itemName) parts.push(String(data.itemName))
        if (data.quantity) parts.push(`x${data.quantity}`)
        if (data.totalPrice) parts.push(formatCurrency(Number(data.totalPrice)))
        if (data.paymentMode) parts.push(`(${String(data.paymentMode).charAt(0).toUpperCase() + String(data.paymentMode).slice(1)})`)
        return parts.join(' — ')
      }
      case 'stock': {
        const parts: string[] = []
        if (data.name) parts.push(String(data.name))
        if (data.quantity) parts.push(`Qty: ${data.quantity}`)
        if (data.sellingPrice) parts.push(`@ ${formatCurrency(Number(data.sellingPrice))}`)
        return parts.join(' — ')
      }
      case 'expense': {
        const parts: string[] = []
        if (data.reason) parts.push(String(data.reason))
        if (data.amount) parts.push(formatCurrency(Number(data.amount)))
        if (data.paidFrom) parts.push(`(${String(data.paidFrom).charAt(0).toUpperCase() + String(data.paidFrom).slice(1)})`)
        return parts.join(' — ')
      }
      case 'stock_purchase': {
        const parts: string[] = []
        if (data.supplierName) parts.push(String(data.supplierName))
        if (data.itemsTotalAmount) parts.push(formatCurrency(Number(data.itemsTotalAmount)))
        return parts.join(' — ')
      }
      case 'credit_sale': {
        const parts: string[] = []
        if (data.creditorName) parts.push(String(data.creditorName))
        if (data.itemName) parts.push(String(data.itemName))
        if (data.total) parts.push(formatCurrency(Number(data.total)))
        return parts.join(' — ')
      }
      case 'cash_credit': {
        const parts: string[] = []
        if (data.creditorName) parts.push(String(data.creditorName))
        if (data.reason) parts.push(String(data.reason))
        if (data.amount) parts.push(formatCurrency(Number(data.amount)))
        return parts.join(' — ')
      }
      default:
        return `${item.recordType} #${item.recordId.slice(0, 8)}`
    }
  } catch {
    return `${item.recordType} #${item.recordId.slice(0, 8)}`
  }
}

function getDaysDisplay(daysRemaining: number, status: string): { text: string; className: string } {
  if (daysRemaining < 1) {
    return { text: '< 1d left', className: 'text-red-600 font-bold' }
  }
  if (daysRemaining < 3) {
    return { text: `${Math.round(daysRemaining)}d left`, className: 'text-orange-600 font-bold' }
  }
  return { text: `${Math.round(daysRemaining)}d left`, className: 'text-green-600 font-bold' }
}

/* ═══════════════════════════════════════════════════════════════════════ */

export function RecoveryBin() {
  const { currentShop, user, setShopPage } = useAppStore()
  const shopId = currentShop?.id || user?.shopId
  const { toast } = useToast()

  const [activeTab, setActiveTab] = useState<RecoveryTab>('all')
  const [items, setItems] = useState<DeletedItemRow[]>([])
  const [counts, setCounts] = useState<TabCounts>({ all: 0, sale: 0, stock: 0, expense: 0, stock_purchase: 0, credit_sale: 0, cash_credit: 0, deleted_history: 0 })
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [restoring, setRestoring] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)

  // Alert dialogs
  const [restoreTarget, setRestoreTarget] = useState<DeletedItemRow | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DeletedItemRow | null>(null)

  // ─── Fetch data ───
  const fetchData = useCallback(async () => {
    if (!shopId) {
      setLoading(false)
      setFetchError('No shop selected. Please select a shop first.')
      return
    }
    setLoading(true)
    setFetchError(null)
    try {
      const params = new URLSearchParams({ shopId, type: activeTab })
      const res = await fetch(`/api/shop/recovery-bin?${params}`)
      const json = await res.json()
      if (res.ok && json.success) {
        const data = json.data || {}
        setItems(data.items || [])
        if (activeTab === 'deleted_history') {
          setCounts((prev) => ({ ...prev, deleted_history: data.counts?.deleted_history || 0 }))
        } else {
          setCounts(data.counts || { all: 0, sale: 0, stock: 0, expense: 0, stock_purchase: 0, credit_sale: 0, cash_credit: 0, deleted_history: 0 })
        }
      } else {
        setFetchError(json.error || 'Failed to load recovery bin data')
        console.error('Recovery bin API error:', json.error)
      }
    } catch (err) {
      setFetchError('Network error. Please check your connection and try again.')
      console.error('Recovery bin fetch error:', err)
    } finally {
      setLoading(false)
    }
  }, [shopId, activeTab])

  useEffect(() => { fetchData() }, [fetchData])
  useEffect(() => {
    const h = () => fetchData()
    window.addEventListener('shop-refresh', h)
    return () => window.removeEventListener('shop-refresh', h)
  }, [fetchData])

  // ─── Restore handler ───
  const handleRestore = async (item: DeletedItemRow) => {
    setRestoring(item.id)
    try {
      const res = await fetch('/api/shop/recovery-bin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, shopId }),
      })
      const json = await res.json()
      if (json.success) {
        toast({
          title: 'Restored Successfully',
          description: json.data.message,
        })
        setRestoreTarget(null)
        fetchData()
      } else {
        toast({
          title: 'Restore Failed',
          description: json.error || 'Failed to restore item',
          variant: 'destructive',
        })
      }
    } catch {
      toast({
        title: 'Error',
        description: 'Network error occurred',
        variant: 'destructive',
      })
    } finally {
      setRestoring(null)
    }
  }

  // ─── Permanent delete handler ───
  const handlePermanentDelete = async (item: DeletedItemRow) => {
    setDeleting(item.id)
    try {
      const res = await fetch('/api/shop/recovery-bin', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, shopId }),
      })
      const json = await res.json()
      if (json.success) {
        toast({
          title: 'Permanently Deleted',
          description: json.data.message,
        })
        setDeleteTarget(null)
        fetchData()
      } else {
        toast({
          title: 'Delete Failed',
          description: json.error || 'Failed to delete item',
          variant: 'destructive',
        })
      }
    } catch {
      toast({
        title: 'Error',
        description: 'Network error occurred',
        variant: 'destructive',
      })
    } finally {
      setDeleting(null)
    }
  }

  // ─── Purge expired handler ───
  const handlePurgeExpired = async () => {
    const expiredItems = items.filter((i) => i.status === 'expiring' || i.daysRemaining <= 0)
    if (expiredItems.length === 0) {
      toast({
        title: 'Nothing to Purge',
        description: 'No expired items to purge.',
      })
      return
    }
    try {
      for (const item of expiredItems) {
        await fetch('/api/shop/recovery-bin', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.id, shopId }),
        })
      }
      toast({
        title: 'Expired Items Purged',
        description: `${expiredItems.length} expired item(s) permanently deleted.`,
      })
      fetchData()
    } catch {
      toast({
        title: 'Error',
        description: 'Failed to purge expired items',
        variant: 'destructive',
      })
    }
  }

  // ─── Computed ───
  const totalCount = counts.all
  const expiringCount = items.filter((i) => i.status === 'expiring').length
  const isDeletedHistory = activeTab === 'deleted_history'

  /* ═══════════════════════════════════════════════════════════════════════ */

  if (loading && items.length === 0) {
    return (
      <div className="p-4 lg:p-6 space-y-5">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-16" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[...Array(7)].map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
        <Skeleton className="h-24" />
        <Skeleton className="h-[400px]" />
      </div>
    )
  }

  /* ─── Error state ─── */
  if (fetchError && items.length === 0) {
    return (
      <div className="p-4 lg:p-6">
        <div className="flex items-center gap-3 mb-4">
          <Button variant="ghost" size="icon" onClick={() => setShopPage('home')} className="h-9 w-9">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Recycle className="h-5 w-5 text-purple-500" />
            Recovery Bin
          </h1>
        </div>
        <div className="flex flex-col items-center justify-center min-h-[300px] gap-4">
          <div className="h-16 w-16 rounded-full bg-red-100 flex items-center justify-center">
            <AlertTriangle className="h-8 w-8 text-red-500" />
          </div>
          <p className="text-gray-600 text-sm text-center max-w-md">{fetchError}</p>
          <Button variant="outline" onClick={fetchData} className="gap-2">
            <RefreshCw className="h-4 w-4" />
            Retry
          </Button>
        </div>
      </div>
    )
  }

  /* ═══════════════════════════════════════════════════════════════════════ */

  return (
    <div className="p-4 lg:p-6 space-y-5">

      {/* ─── Row 1: Header ─── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setShopPage('home')} className="h-9 w-9">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            {isDeletedHistory ? (
              <History className="h-5 w-5 text-gray-500" />
            ) : (
              <Recycle className="h-5 w-5 text-purple-500" />
            )}
            {isDeletedHistory ? 'Deleted History' : 'Recovery Bin'}
          </h1>
        </div>
        {!isDeletedHistory && (
          <Button
            variant="outline"
            size="sm"
            onClick={handlePurgeExpired}
            className="border-2 border-red-300 text-red-700 hover:bg-red-50 font-semibold"
          >
            <Trash2 className="h-4 w-4 mr-1" />
            Purge Expired
          </Button>
        )}
      </div>

      {/* ─── Warning Banner ─── */}
      {!isDeletedHistory && totalCount > 0 && (
        <Alert className={cn(
          'border-2',
          expiringCount > 0
            ? 'border-orange-400 bg-orange-50'
            : 'border-slate-300 bg-slate-50'
        )}>
          <Recycle className="h-4 w-4 text-purple-500" />
          <AlertDescription className={cn(
            'text-sm font-medium',
            expiringCount > 0 ? 'text-orange-800' : 'text-slate-700'
          )}>
            {expiringCount > 0
              ? `${expiringCount} item${expiringCount > 1 ? 's' : ''} expiring within 24 hours — ${totalCount} total item${totalCount > 1 ? 's' : ''} in recovery bin`
              : `${totalCount} item${totalCount > 1 ? 's' : ''} in recovery bin`
            }
          </AlertDescription>
        </Alert>
      )}

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* Row 2: Tab Buttons ─── */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-slate-200 shadow-md overflow-hidden">
        <CardContent className="p-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            {(Object.keys(TAB_CONFIG) as RecoveryTab[]).map((tab) => {
              const config = TAB_CONFIG[tab]
              const isActive = activeTab === tab
              const tabCount = counts[tab]

              return (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={cn(
                    'relative flex items-center gap-2 rounded-xl border-2 px-3 py-3 transition-all duration-200 text-left',
                    isActive
                      ? `${config.activeBorder} ${config.activeBg} ${config.activeText} ring-2 shadow-lg`
                      : `${config.borderColor} bg-white text-gray-600 hover:bg-gray-50 hover:shadow-md`
                  )}
                >
                  <div className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-lg shrink-0',
                    isActive ? `bg-gradient-to-br ${config.color} text-white` : 'bg-gray-100 text-gray-500'
                  )}>
                    {config.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={cn('text-xs font-bold leading-tight', isActive ? config.activeText : 'text-gray-800')}>
                      {config.label}
                    </p>
                  </div>
                  {tabCount > 0 && (
                    <Badge className={cn(
                      'shrink-0 text-[10px] font-bold border',
                      isActive
                        ? tab === 'all' ? 'bg-purple-100 text-purple-700 border-purple-300' :
                          tab === 'sale' ? 'bg-orange-100 text-orange-700 border-orange-300' :
                          tab === 'stock' ? 'bg-teal-100 text-teal-700 border-teal-300' :
                          tab === 'expense' ? 'bg-red-100 text-red-700 border-red-300' :
                          tab === 'stock_purchase' ? 'bg-amber-100 text-amber-700 border-amber-300' :
                          tab === 'credit_sale' ? 'bg-emerald-100 text-emerald-700 border-emerald-300' :
                          tab === 'deleted_history' ? 'bg-gray-200 text-gray-700 border-gray-300' :
                          'bg-violet-100 text-violet-700 border-violet-300'
                        : 'bg-gray-100 text-gray-500 border-gray-200'
                    )}>
                      {tabCount}
                    </Badge>
                  )}
                </button>
              )
            })}
          </div>
        </CardContent>
      </Card>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* Row 3: Summary Card (not shown for deleted_history) ─── */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      {!isDeletedHistory && (
      <Card className="border-2 border-purple-200 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-purple-600 to-purple-500 px-5 py-3">
          <div className="flex items-center gap-2">
            <Recycle className="h-4 w-4 text-white" />
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">
              Recovery Bin Summary
            </h3>
          </div>
        </div>
        <CardContent className="p-5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="text-3xl font-extrabold text-purple-700">{items.length}</p>
              <p className="text-sm text-gray-500 mt-1">
                item{items.length !== 1 ? 's' : ''} in recovery bin
              </p>
            </div>
            <div className="flex items-center gap-6 text-sm">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-green-500" />
                <span className="text-gray-600">
                  Safe: <span className="font-bold text-green-700">{items.filter((i) => i.status === 'safe').length}</span>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-orange-500" />
                <span className="text-gray-600">
                  Warning: <span className="font-bold text-orange-700">{items.filter((i) => i.status === 'warning').length}</span>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-red-500" />
                <span className="text-gray-600">
                  Expiring: <span className="font-bold text-red-700">{items.filter((i) => i.status === 'expiring').length}</span>
                </span>
              </div>
            </div>
          </div>
          <div className="mt-4 pt-4 border-t border-purple-100">
            <p className="text-xs text-gray-500 flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-purple-400" />
              Items are automatically purged after 7 days. Restore before they expire.
            </p>
          </div>
        </CardContent>
      </Card>
      )}

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* Row 4: Records Table ─── */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-slate-200 shadow-md overflow-hidden">
        <div className={cn(
          "px-5 py-3 flex items-center justify-between",
          isDeletedHistory
            ? "bg-gradient-to-r from-gray-700 to-gray-600"
            : "bg-gradient-to-r from-slate-800 to-slate-700"
        )}>
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            {isDeletedHistory ? (
              <History className="h-4 w-4 text-gray-300" />
            ) : (
              <Recycle className="h-4 w-4 text-purple-400" />
            )}
            {activeTab === 'all' ? 'All Deleted Records' : `${TAB_CONFIG[activeTab].label} Records`}
          </h3>
          <Badge className="text-[10px] font-bold border bg-purple-500/20 text-purple-300 border-purple-500/30">
            {items.length} item{items.length !== 1 ? 's' : ''}
          </Badge>
        </div>
        <CardContent className="p-4">
          <div className="overflow-x-auto rounded-lg border border-gray-200">
            <Table>
              <TableHeader>
                {isDeletedHistory ? (
                  <TableRow className="bg-gradient-to-r from-gray-700 to-gray-600 hover:bg-gray-700">
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">
                      Date & Time
                    </TableHead>
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">
                      Record Type
                    </TableHead>
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">
                      Record Details
                    </TableHead>
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">
                      Deleted By
                    </TableHead>
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">
                      Permanently Deleted By
                    </TableHead>
                  </TableRow>
                ) : (
                  <TableRow className="bg-gradient-to-r from-slate-700 to-slate-600 hover:bg-slate-700">
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">
                      Date Deleted
                    </TableHead>
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">
                      Type
                    </TableHead>
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">
                      Description
                    </TableHead>
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">
                      Deleted By
                    </TableHead>
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">
                      Days Remaining
                    </TableHead>
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">
                      Actions
                    </TableHead>
                  </TableRow>
                )}
              </TableHeader>
              <TableBody>
                {items.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={isDeletedHistory ? 5 : 6} className="text-center py-12 text-gray-400 text-sm">
                      {isDeletedHistory ? (
                        <History className="h-10 w-10 mx-auto mb-2 opacity-30" />
                      ) : (
                        <Recycle className="h-10 w-10 mx-auto mb-2 opacity-30" />
                      )}
                      {isDeletedHistory
                        ? 'No permanently deleted records'
                        : activeTab === 'all'
                          ? 'Recovery bin is empty'
                          : `No deleted ${TAB_CONFIG[activeTab].label.toLowerCase()} records found`
                      }
                    </TableCell>
                  </TableRow>
                ) : isDeletedHistory ? (
                  items.map((item, idx) => {
                    const isEven = idx % 2 === 0
                    return (
                      <TableRow key={item.id} className={cn(
                        isEven ? 'bg-white' : 'bg-gray-50',
                        'hover:bg-gray-100/50 transition-colors'
                      )}>
                        <TableCell className="text-sm font-medium text-gray-700 py-3">
                          {item.permanentlyDeletedAt ? formatDateTime(item.permanentlyDeletedAt) : '-'}
                        </TableCell>
                        <TableCell className="text-center py-3">
                          <Badge className={cn(
                            'text-[10px] font-bold border',
                            TYPE_BADGE_COLORS[item.recordType] || 'bg-gray-100 text-gray-700 border-gray-200'
                          )}>
                            {TYPE_LABELS[item.recordType] || item.recordType}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm text-gray-700 py-3 max-w-[300px]">
                          <p className="font-semibold text-gray-900 truncate">{getDescription(item)}</p>
                        </TableCell>
                        <TableCell className="text-sm text-gray-500 py-3">
                          {item.deletedByName || '-'}
                        </TableCell>
                        <TableCell className="text-sm text-gray-500 py-3">
                          {item.permanentlyDeletedByName || '-'}
                        </TableCell>
                      </TableRow>
                    )
                  })
                ) : (
                  items.map((item, idx) => {
                    const isEven = idx % 2 === 0
                    const daysInfo = getDaysDisplay(item.daysRemaining, item.status)

                    return (
                      <TableRow key={item.id} className={cn(
                        isEven ? 'bg-white' : 'bg-gray-50',
                        'hover:bg-purple-50/50 transition-colors'
                      )}>
                        <TableCell className="text-sm font-medium text-gray-700 py-3">
                          {formatDate(item.deletedAt)}
                        </TableCell>
                        <TableCell className="text-center py-3">
                          <Badge className={cn(
                            'text-[10px] font-bold border',
                            TYPE_BADGE_COLORS[item.recordType] || 'bg-gray-100 text-gray-700 border-gray-200'
                          )}>
                            {TYPE_LABELS[item.recordType] || item.recordType}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm text-gray-700 py-3 max-w-[300px]">
                          <p className="font-semibold text-gray-900 truncate">{getDescription(item)}</p>
                        </TableCell>
                        <TableCell className="text-sm text-gray-500 py-3">
                          {item.deletedByName || '-'}
                        </TableCell>
                        <TableCell className="text-center py-3">
                          <span className={cn(
                            'text-xs font-bold px-2 py-1 rounded-md',
                            item.status === 'expiring'
                              ? 'bg-red-100 text-red-700'
                              : item.status === 'warning'
                                ? 'bg-orange-100 text-orange-700'
                                : 'bg-green-100 text-green-700',
                            daysInfo.className
                          )}>
                            {daysInfo.text}
                          </span>
                        </TableCell>
                        <TableCell className="text-center py-3">
                          <div className="flex items-center justify-center gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 border-2 border-green-400 text-green-700 hover:bg-green-50 font-semibold"
                              onClick={() => setRestoreTarget(item)}
                              disabled={restoring === item.id}
                            >
                              <RotateCcw className={cn('h-3.5 w-3.5 mr-1', restoring === item.id && 'animate-spin')} />
                              Restore
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 border-2 border-red-400 text-red-700 hover:bg-red-50 font-semibold"
                              onClick={() => setDeleteTarget(item)}
                              disabled={deleting === item.id}
                            >
                              <Trash2 className="h-3.5 w-3.5 mr-1" />
                              Delete
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* Restore Confirmation Dialog ─── */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <AlertDialog open={!!restoreTarget} onOpenChange={(open) => { if (!open) setRestoreTarget(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <RotateCcw className="h-5 w-5 text-green-600" />
              Restore Item
            </AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to restore this {TYPE_LABELS[restoreTarget?.recordType || '']?.toLowerCase()} record?
              This will recreate the original record and re-apply all account balance effects.
              <div className="mt-3 p-3 bg-gray-50 rounded-lg text-sm">
                <p className="font-semibold text-gray-900">{restoreTarget ? getDescription(restoreTarget) : ''}</p>
                <p className="text-gray-500 mt-1">
                  Deleted on {restoreTarget ? formatDate(restoreTarget.deletedAt) : ''} by {restoreTarget?.deletedByName || '-'}
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => restoreTarget && handleRestore(restoreTarget)}
              className="bg-green-600 hover:bg-green-700 text-white font-semibold"
            >
              {restoring === restoreTarget?.id ? 'Restoring...' : 'Yes, Restore'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* Permanent Delete Confirmation Dialog ─── */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="h-5 w-5" />
              Permanently Delete
            </AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. The deleted record will be permanently removed from the recovery bin
              and cannot be restored again.
              <div className="mt-3 p-3 bg-red-50 rounded-lg border border-red-200 text-sm">
                <p className="font-semibold text-red-800">{deleteTarget ? getDescription(deleteTarget) : ''}</p>
                <p className="text-red-600 mt-1">
                  Deleted on {deleteTarget ? formatDate(deleteTarget.deletedAt) : ''} by {deleteTarget?.deletedByName || '-'}
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteTarget && handlePermanentDelete(deleteTarget)}
              className="bg-red-600 hover:bg-red-700 text-white font-semibold"
            >
              {deleting === deleteTarget?.id ? 'Deleting...' : 'Yes, Delete Permanently'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
