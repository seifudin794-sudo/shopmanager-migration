'use client'

import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/auth'
import type { AccountBalances } from '@/lib/types'
import { getBal } from '@/lib/account-utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Banknote, FileText, CreditCard, Truck, Check, Loader2,
  AlertCircle, History, Search, Calendar, ChevronDown,
  ArrowLeft, Smartphone, Landmark, ListFilter,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { getDateRange, periodOptions, periodLabels, type PeriodOption } from '@/lib/date-utils'

// ─── Types ───

interface CreditSaleData {
  id: string
  creditorName: string
  creditorPhone?: string
  itemName: string
  quantity?: number
  total: number
  extraCharges?: string
  balance: number
  status: string
  date: string
  deadline?: string
  payments: { id: string; amount: number; date: string; paymentMode?: string; recordedByName?: string }[]
}

interface CashCreditData {
  id: string
  creditorName: string
  creditorPhone?: string
  amount: number
  balance: number
  status: string
  date: string
  deadline?: string
  reason?: string
  payments: { id: string; amount: number; date: string; paymentMode?: string; recordedByName?: string }[]
}

interface PurchaseItem {
  name: string
  qty: number
  totalPrice: number
}

interface StockPurchasePaymentRecord {
  id: string
  paymentType: string
  amount: number
  paymentMode: string
  date: string
  recordedByName?: string
}

interface StockPurchaseData {
  id: string
  purchaseDate: string
  deadline: string | null
  supplierName: string
  items: string
  itemsTotalAmount: number
  itemsAmountPaid: number
  itemsBalance: number
  itemsPaymentStatus: string
  shippingCostName: string
  shippingCostAmount: number
  shippingCostAmountPaid: number
  shippingCostBalance: number
  shippingPaymentStatus: string
  payments?: StockPurchasePaymentRecord[]
}

type TabKey = 'item-credit' | 'cash-credit' | 'supplier'
type StatusFilter = 'all' | 'paid' | 'partial' | 'unpaid'

/* ─── Period helpers (from @/lib/date-utils) ─── */

// ─── Helpers ───

function statusBadge(status: string) {
  switch (status) {
    case 'paid': return <Badge className="bg-emerald-100 text-emerald-800 text-xs border-0 font-bold">Paid</Badge>
    case 'partial': return <Badge className="bg-amber-100 text-amber-800 text-xs border-0 font-bold">Partial</Badge>
    default: return <Badge className="bg-red-100 text-red-800 text-xs border-0 font-bold">Unpaid</Badge>
  }
}

function paymentMethodBadge(mode: string) {
  switch (mode) {
    case 'mpesa': return <Badge className="bg-blue-100 text-blue-700 text-xs border-0 font-medium">M-Pesa</Badge>
    case 'bank': return <Badge className="bg-purple-100 text-purple-700 text-xs border-0 font-medium">Bank</Badge>
    default: return <Badge className="bg-green-100 text-green-700 text-xs border-0 font-medium">Cash</Badge>
  }
}

function paymentMethodIcon(mode: string) {
  switch (mode) {
    case 'cash': return <Banknote className="h-3.5 w-3.5 text-emerald-600" />
    case 'mpesa': return <Smartphone className="h-3.5 w-3.5 text-blue-600" />
    case 'bank': return <Landmark className="h-3.5 w-3.5 text-purple-600" />
    default: return null
  }
}

function paymentMethodLabel(mode: string): string {
  switch (mode) {
    case 'mpesa': return 'M-Pesa'
    case 'bank': return 'Bank'
    default: return 'Cash'
  }
}

function parseJSON<T>(json: string, fallback: T): T {
  try { return JSON.parse(json || '[]') as T } catch { return fallback }
}

// ─── Main Component ───

export function Payments() {
  const { currentShop, hasPermission, user, setShopPage } = useAppStore()
  const shopId = currentShop?.id || user?.shopId
  const shopName = currentShop?.name || 'Shop'

  // Data
  const [creditSales, setCreditSales] = useState<CreditSaleData[]>([])
  const [cashCredits, setCashCredits] = useState<CashCreditData[]>([])
  const [stockPurchases, setStockPurchases] = useState<StockPurchaseData[]>([])
  const [accountBalances, setAccountBalances] = useState<AccountBalances | null>(null)
  const [loading, setLoading] = useState(true)

  // Tab
  const [activeTab, setActiveTab] = useState<TabKey>('item-credit')

  // Filters
  const [search, setSearch] = useState('')
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodOption>('today')
  const [periodDropdownOpen, setPeriodDropdownOpen] = useState(false)
  const [customDateFrom, setCustomDateFrom] = useState('')
  const [customDateTo, setCustomDateTo] = useState('')
  const [computedDateFrom, setComputedDateFrom] = useState('')
  const [computedDateTo, setComputedDateTo] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const periodDropdownRef = useRef<HTMLDivElement>(null)

  // Payment dialog
  const [payTarget, setPayTarget] = useState<{
    type: 'credit' | 'cash' | 'stock-items' | 'stock-shipping'
    id: string
    balance: number
    name: string
    detail?: string
    stockPurchaseId?: string
  } | null>(null)
  const [payAmount, setPayAmount] = useState('')
  const [paymentMode, setPaymentMode] = useState('cash')
  const [saving, setSaving] = useState(false)

  // Payment history dialog
  const [historyTarget, setHistoryTarget] = useState<{
    name: string
    payments: { id: string; amount: number; date: string; paymentMode?: string; recordedByName?: string }[]
  } | null>(null)

  // Permissions
  const canPayItemCredit = hasPermission('record_item_credit_payment')
  const canPayCashCredit = hasPermission('record_cash_credit_payment')
  const canPaySupplier = hasPermission('record_supplier_payment')

  // ─── Compute date range ───
  useEffect(() => {
    const range = getDateRange(selectedPeriod, customDateFrom, customDateTo)
    setComputedDateFrom(range.dateFrom)
    setComputedDateTo(range.dateTo)
  }, [selectedPeriod, customDateFrom, customDateTo])

  // ─── Close period dropdown on outside click ───
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (periodDropdownRef.current && !periodDropdownRef.current.contains(e.target as Node)) setPeriodDropdownOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // ─── Fetch Data ───

  const fetchCreditSales = useCallback(async () => {
    if (!shopId) return
    try {
      const params = new URLSearchParams({ shopId })
      if (computedDateFrom) params.set('dateFrom', computedDateFrom)
      if (computedDateTo) params.set('dateTo', computedDateTo)
      const res = await fetch(`/api/shop/credit?${params}`, { })
      if (res.ok) {
        const json = await res.json()
        const d: CreditSaleData[] = json.data || []
        setCreditSales(d)
      }
    } catch { /* ignore */ }
  }, [shopId, computedDateFrom, computedDateTo])

  const fetchCashCredits = useCallback(async () => {
    if (!shopId) return
    try {
      const params = new URLSearchParams({ shopId })
      if (computedDateFrom) params.set('dateFrom', computedDateFrom)
      if (computedDateTo) params.set('dateTo', computedDateTo)
      const res = await fetch(`/api/shop/cash-credits?${params}`, { })
      if (res.ok) {
        const json = await res.json()
        const d: CashCreditData[] = json.data || []
        setCashCredits(d)
      }
    } catch { /* ignore */ }
  }, [shopId, computedDateFrom, computedDateTo])

  const fetchStockPurchases = useCallback(async () => {
    if (!shopId) return
    try {
      const params = new URLSearchParams({ shopId })
      if (computedDateFrom) params.set('dateFrom', computedDateFrom)
      if (computedDateTo) params.set('dateTo', computedDateTo)
      const res = await fetch(`/api/shop/stock-purchases?${params}`, { })
      if (res.ok) {
        const json = await res.json()
        const d: StockPurchaseData[] = json.data || []
        setStockPurchases(d)
      }
    } catch { /* ignore */ }
  }, [shopId, computedDateFrom, computedDateTo])

  const fetchAccountBalances = useCallback(async () => {
    if (!shopId) return
    try {
      const res = await fetch(`/api/shop/accounts-balances?shopId=${shopId}`, { })
      if (res.ok) {
        const json = await res.json()
        const d = json.data
        setAccountBalances({ cashBalance: d.cashBalance || 0, mpesaBalance: d.mpesaBalance || 0, bankBalance: d.bankBalance || 0 })
      }
    } catch { /* ignore */ }
  }, [shopId])

  const fetchAll = useCallback(async () => {
    setLoading(true)
    await Promise.all([fetchCreditSales(), fetchCashCredits(), fetchStockPurchases(), fetchAccountBalances()])
    setLoading(false)
  }, [fetchCreditSales, fetchCashCredits, fetchStockPurchases, fetchAccountBalances])

  useEffect(() => { fetchAll() }, [fetchAll])

  // Listen for shop-refresh event
  useEffect(() => {
    const handleRefresh = () => fetchAll()
    window.addEventListener('shop-refresh', handleRefresh)
    return () => window.removeEventListener('shop-refresh', handleRefresh)
  }, [fetchAll])

  // ─── Status match helper ───
  const matchesStatus = (status: string, filter: StatusFilter): boolean => {
    if (filter === 'all') return true
    if (filter === 'paid') return status === 'paid'
    if (filter === 'partial') return status === 'partial'
    if (filter === 'unpaid') return status === 'unpaid' || status === ''
    return true
  }

  // ─── Sort helper: paid items at bottom, unpaid/partial first, date desc within each group ───
  const sortByStatusAndDate = <T extends { status: string; date: string }>(items: T[]): T[] => {
    return [...items].sort((a, b) => {
      const aIsPaid = a.status === 'paid'
      const bIsPaid = b.status === 'paid'
      if (aIsPaid !== bIsPaid) return aIsPaid ? 1 : -1
      return new Date(b.date).getTime() - new Date(a.date).getTime()
    })
  }

  // ─── Filtered data ───
  const filteredCreditSales = useMemo(() => {
    const filtered = creditSales.filter((c) => {
      const matchSearch = !search || c.creditorName.toLowerCase().includes(search.toLowerCase()) || c.itemName.toLowerCase().includes(search.toLowerCase())
      const matchStatus = matchesStatus(c.status, statusFilter)
      return matchSearch && matchStatus
    })
    return sortByStatusAndDate(filtered)
  }, [creditSales, search, statusFilter])

  const filteredCashCredits = useMemo(() => {
    const filtered = cashCredits.filter((c) => {
      const matchSearch = !search || c.creditorName.toLowerCase().includes(search.toLowerCase()) || (c.reason || '').toLowerCase().includes(search.toLowerCase())
      const matchStatus = matchesStatus(c.status, statusFilter)
      return matchSearch && matchStatus
    })
    return sortByStatusAndDate(filtered)
  }, [cashCredits, search, statusFilter])

  const filteredStockPurchases = useMemo(() => {
    return stockPurchases.filter((sp) => {
      const matchSearch = !search || sp.supplierName.toLowerCase().includes(search.toLowerCase()) || (sp.shippingCostName || '').toLowerCase().includes(search.toLowerCase())
      // For supplier: items row uses itemsPaymentStatus, shipping row uses shippingPaymentStatus
      // If statusFilter is 'all' or either items/shipping matches, show the row
      let matchStatus = true
      if (statusFilter !== 'all') {
        const itemsMatch = matchesStatus(sp.itemsPaymentStatus, statusFilter)
        const hasShipping = sp.shippingCostAmount > 0
        const shippingMatch = hasShipping ? matchesStatus(sp.shippingPaymentStatus, statusFilter) : false
        matchStatus = itemsMatch || shippingMatch
      }
      return matchSearch && matchStatus
    }).sort((a, b) => {
      const aAllPaid = a.itemsPaymentStatus === 'paid' && (a.shippingCostAmount <= 0 || a.shippingPaymentStatus === 'paid')
      const bAllPaid = b.itemsPaymentStatus === 'paid' && (b.shippingCostAmount <= 0 || b.shippingPaymentStatus === 'paid')
      if (aAllPaid !== bAllPaid) return aAllPaid ? 1 : -1
      return new Date(b.purchaseDate).getTime() - new Date(a.purchaseDate).getTime()
    })
  }, [stockPurchases, search, statusFilter])

  // ─── Outstanding counts for badges ───
  const itemCreditOutstanding = creditSales.filter((c) => c.status !== 'paid').length
  const cashCreditOutstanding = cashCredits.filter((c) => c.status !== 'paid').length
  const supplierOutstanding = stockPurchases.filter((sp) => sp.itemsPaymentStatus !== 'paid' || (sp.shippingCostAmount > 0 && sp.shippingPaymentStatus !== 'paid')).length

  // ─── Open Payment Dialog ───
  const openPayDialog = (target: NonNullable<typeof payTarget>) => {
    setPayTarget(target)
    setPayAmount('')
    setPaymentMode('cash')
  }

  // ─── Record Payment ───
  const handleRecordPayment = async () => {
    if (!payTarget) return
    const amount = parseFloat(payAmount)
    if (!amount || amount <= 0) {
      toast.error('Please enter a valid amount')
      return
    }
    if (amount > payTarget.balance) {
      toast.error('Amount cannot exceed the outstanding balance')
      return
    }

    setSaving(true)
    try {
      let endpoint = ''
      const body: Record<string, unknown> = { shopId, amount, paymentMode }

      if (payTarget.type === 'credit') {
        endpoint = '/api/shop/payments/credit'
        body.creditSaleId = payTarget.id
      } else if (payTarget.type === 'cash') {
        endpoint = '/api/shop/payments/cash'
        body.cashCreditId = payTarget.id
      } else {
        endpoint = '/api/shop/payments/stock-purchase'
        body.stockPurchaseId = payTarget.stockPurchaseId || payTarget.id
        body.paymentType = payTarget.type === 'stock-items' ? 'items' : 'shipping'
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

      if (res.ok) {
        toast.success('Payment recorded successfully')
        setPayTarget(null)
        setPayAmount('')
        fetchAll()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to record payment')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  // ─── Open Payment History ───
  const openHistory = (name: string, payments: { id: string; amount: number; date: string; paymentMode?: string; recordedByName?: string }[]) => {
    setHistoryTarget({ name, payments: [...payments].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()) })
  }

  // ─── Tab config ───
  const tabs: { key: TabKey; label: string; icon: React.ReactNode; activeColor: string; activeBg: string; borderColor: string; count: number }[] = [
    { key: 'item-credit', label: 'Item Credit', icon: <FileText className="h-4 w-4" />, activeColor: 'text-white', activeBg: 'bg-[#e94560]', borderColor: 'border-[#e94560]', count: itemCreditOutstanding },
    { key: 'cash-credit', label: 'Cash Credit', icon: <CreditCard className="h-4 w-4" />, activeColor: 'text-white', activeBg: 'bg-blue-600', borderColor: 'border-blue-600', count: cashCreditOutstanding },
    { key: 'supplier', label: 'Supplier', icon: <Truck className="h-4 w-4" />, activeColor: 'text-white', activeBg: 'bg-emerald-600', borderColor: 'border-emerald-600', count: supplierOutstanding },
  ]

  // ─── Payment direction label ───
  const paymentDirection = payTarget
    ? (payTarget.type === 'credit' || payTarget.type === 'cash')
      ? 'add'
      : 'deduct'
    : null

  /* ═══════════════════════════════════════════════════════════════════════ */
  /*  RENDER                                                                */
  /* ═══════════════════════════════════════════════════════════════════════ */

  return (
    <div className="min-h-screen flex flex-col p-4 lg:p-6 space-y-4">

      {/* ═══ HEADER ═══ */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setShopPage('home')} className="h-9 w-9">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Banknote className="h-5 w-5 sm:h-6 sm:w-6 text-[#e94560]" />
              Payments
            </h1>
            <p className="text-sm text-muted-foreground">Shop: {shopName}</p>
          </div>
        </div>
      </div>

      {/* ═══ BOLD TAB BUTTONS ═══ */}
      <div className="flex gap-4 flex-wrap">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`
                flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-bold transition-all duration-200
                ${isActive
                  ? `${tab.activeBg} ${tab.activeColor} shadow-lg scale-[1.02]`
                  : `bg-white ${tab.borderColor} border-2 text-gray-700 hover:bg-gray-50`
                }
              `}
            >
              {tab.icon}
              <span>{tab.label}</span>
              <span className={`
                ml-1 px-2 py-0.5 rounded-full text-xs font-extrabold
                ${isActive ? 'bg-white/25 text-white' : `bg-gray-100 text-gray-600`}
              `}>
                {tab.count}
              </span>
            </button>
          )
        })}
      </div>

      {/* ═══ FILTERS ═══ */}
      <div className="bg-gradient-to-r from-gray-50 to-white rounded-xl border border-gray-200 p-4 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {/* Period */}
          <div className="relative" ref={periodDropdownRef}>
            <Label className="text-xs font-bold text-blue-700 mb-1 block flex items-center gap-1">
              <Calendar className="h-3 w-3" /> PERIOD
            </Label>
            <button
              type="button"
              onClick={() => setPeriodDropdownOpen(!periodDropdownOpen)}
              className="flex items-center justify-between w-full rounded-md border-2 border-blue-300 bg-blue-50/50 px-3 py-2 text-sm font-medium text-blue-900 hover:bg-blue-100/50"
            >
              <span className="truncate">{periodLabels[selectedPeriod]}</span>
              <ChevronDown className="h-4 w-4 opacity-50 shrink-0 ml-1" />
            </button>
            {periodDropdownOpen && (
              <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover text-popover-foreground shadow-md">
                <div className="p-1 max-h-64 overflow-y-auto">
                  {periodOptions.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => { setSelectedPeriod(opt); if (opt !== 'custom') setPeriodDropdownOpen(false) }}
                      className={`w-full text-left px-3 py-2 text-sm rounded-sm hover:bg-accent hover:text-accent-foreground ${selectedPeriod === opt ? 'bg-accent text-accent-foreground font-medium' : ''}`}
                    >
                      {periodLabels[opt]}
                    </button>
                  ))}
                </div>
                {selectedPeriod === 'custom' && (
                  <div className="p-3 border-t space-y-2">
                    <div><Label className="text-xs">Date From</Label><Input type="date" value={customDateFrom} onChange={(e) => setCustomDateFrom(e.target.value)} className="h-8 text-sm" /></div>
                    <div><Label className="text-xs">Date To</Label><Input type="date" value={customDateTo} onChange={(e) => setCustomDateTo(e.target.value)} className="h-8 text-sm" /></div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Status */}
          <div>
            <Label className="text-xs font-bold text-amber-700 mb-1 block flex items-center gap-1">
              <ListFilter className="h-3 w-3" /> STATUS
            </Label>
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
              <SelectTrigger className="w-full border-2 border-amber-300 bg-amber-50/50 text-amber-900 font-medium text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="paid">Paid</SelectItem>
                <SelectItem value="partial">Partial</SelectItem>
                <SelectItem value="unpaid">Not Paid</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Search */}
          <div className="col-span-2 sm:col-span-2">
            <Label className="text-xs font-bold text-purple-700 mb-1 block flex items-center gap-1">
              <Search className="h-3 w-3" /> SEARCH
            </Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Search by customer / supplier name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 border-2 border-purple-300 bg-purple-50/50 text-purple-900 font-medium"
              />
            </div>
          </div>
        </div>
      </div>

      {/* ═══ ITEM CREDIT TAB ═══ */}
      {activeTab === 'item-credit' && (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="bg-[#e94560]/5 px-4 py-3 border-b border-gray-200">
            <h2 className="text-sm font-bold text-[#e94560] uppercase tracking-wide flex items-center gap-2">
              <FileText className="h-4 w-4" /> Item Credit Payments
            </h2>
          </div>
          {loading ? (
            <div className="p-4 space-y-3">
              {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
            </div>
          ) : filteredCreditSales.length === 0 ? (
            <div className="py-16 text-center">
              <div className="h-14 w-14 rounded-full bg-[#e94560]/10 flex items-center justify-center mx-auto mb-3">
                <FileText className="h-7 w-7 text-[#e94560]/40" />
              </div>
              <p className="text-sm font-semibold text-gray-600">No Item Credits Found</p>
              <p className="text-xs text-muted-foreground mt-1">
                {search ? 'Try adjusting your search' : 'All item credits have been settled'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-gray-50/80">
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600">Customer</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600">Item</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600 text-right">Total</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600 text-right">Balance</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600">Status</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600">Deadline</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCreditSales.map((cs) => (
                    <TableRow key={cs.id} className="hover:bg-gray-50/50">
                      <TableCell>
                        <div>
                          <p className="font-semibold text-gray-900 text-sm">{cs.creditorName}</p>
                          {cs.creditorPhone && <p className="text-xs text-muted-foreground">{cs.creditorPhone}</p>}
                        </div>
                      </TableCell>
                      <TableCell>
                        <p className="text-sm text-gray-700">{cs.itemName}</p>
                        <p className="text-xs text-muted-foreground">{formatDate(cs.date)}</p>
                        {(() => {
                          let ecList: Array<{description: string; amount: number; chargeType: string}> = []
                          try { ecList = JSON.parse(cs.extraCharges || '[]') } catch { /* */ }
                          if (ecList.length === 0) return null
                          return (
                            <div className="flex flex-wrap gap-x-1.5 mt-0.5">
                              {ecList.map((ec, i) => (
                                <span key={i} className={cn(
                                  'text-[10px] px-1.5 py-0.5 rounded font-bold',
                                  ec.chargeType === 'cash' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'
                                )}>
                                  {ec.chargeType === 'cash' ? 'Cash Given' : 'Service'}: {formatCurrency(ec.amount)}
                                </span>
                              ))}
                            </div>
                          )
                        })()}
                      </TableCell>
                      <TableCell className="text-right font-medium text-sm">{formatCurrency(cs.total)}</TableCell>
                      <TableCell className="text-right font-bold text-sm text-red-600">{formatCurrency(cs.balance)}</TableCell>
                      <TableCell>{statusBadge(cs.status)}</TableCell>
                      <TableCell className="text-sm text-gray-600">
                        {cs.deadline ? formatDate(cs.deadline) : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 text-blue-600 hover:text-blue-800 hover:bg-blue-50 text-xs"
                            onClick={() => openHistory(cs.creditorName, cs.payments || [])}
                          >
                            <History className="h-3.5 w-3.5 mr-1" /> History
                          </Button>
                          {canPayItemCredit && cs.status !== 'paid' && (
                            <Button
                              size="sm"
                              className="h-8 bg-[#e94560] hover:bg-[#d63850] text-xs"
                              onClick={() => openPayDialog({ type: 'credit', id: cs.id, balance: cs.balance, name: cs.creditorName, detail: cs.itemName })}
                            >
                              <Banknote className="h-3.5 w-3.5 mr-1" /> Pay
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {/* ═══ CASH CREDIT TAB ═══ */}
      {activeTab === 'cash-credit' && (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="bg-blue-600/5 px-4 py-3 border-b border-gray-200">
            <h2 className="text-sm font-bold text-blue-600 uppercase tracking-wide flex items-center gap-2">
              <CreditCard className="h-4 w-4" /> Cash Credit Payments
            </h2>
          </div>
          {loading ? (
            <div className="p-4 space-y-3">
              {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
            </div>
          ) : filteredCashCredits.length === 0 ? (
            <div className="py-16 text-center">
              <div className="h-14 w-14 rounded-full bg-blue-600/10 flex items-center justify-center mx-auto mb-3">
                <CreditCard className="h-7 w-7 text-blue-600/40" />
              </div>
              <p className="text-sm font-semibold text-gray-600">No Cash Credits Found</p>
              <p className="text-xs text-muted-foreground mt-1">
                {search ? 'Try adjusting your search' : 'All cash credits have been settled'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-gray-50/80">
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600">Customer</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600">Reason</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600 text-right">Amount</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600 text-right">Balance</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600">Status</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600">Deadline</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCashCredits.map((cc) => (
                    <TableRow key={cc.id} className="hover:bg-gray-50/50">
                      <TableCell>
                        <div>
                          <p className="font-semibold text-gray-900 text-sm">{cc.creditorName}</p>
                          {cc.creditorPhone && <p className="text-xs text-muted-foreground">{cc.creditorPhone}</p>}
                        </div>
                      </TableCell>
                      <TableCell>
                        <p className="text-sm text-gray-700">{cc.reason || '—'}</p>
                        <p className="text-xs text-muted-foreground">{formatDate(cc.date)}</p>
                      </TableCell>
                      <TableCell className="text-right font-medium text-sm">{formatCurrency(cc.amount)}</TableCell>
                      <TableCell className="text-right font-bold text-sm text-red-600">{formatCurrency(cc.balance)}</TableCell>
                      <TableCell>{statusBadge(cc.status)}</TableCell>
                      <TableCell className="text-sm text-gray-600">
                        {cc.deadline ? formatDate(cc.deadline) : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 text-blue-600 hover:text-blue-800 hover:bg-blue-50 text-xs"
                            onClick={() => openHistory(cc.creditorName, cc.payments || [])}
                          >
                            <History className="h-3.5 w-3.5 mr-1" /> History
                          </Button>
                          {canPayCashCredit && cc.status !== 'paid' && (
                            <Button
                              size="sm"
                              className="h-8 bg-blue-600 hover:bg-blue-700 text-xs"
                              onClick={() => openPayDialog({ type: 'cash', id: cc.id, balance: cc.balance, name: cc.creditorName, detail: cc.reason })}
                            >
                              <Banknote className="h-3.5 w-3.5 mr-1" /> Pay
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {/* ═══ SUPPLIER TAB ═══ */}
      {activeTab === 'supplier' && (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="bg-emerald-600/5 px-4 py-3 border-b border-gray-200">
            <h2 className="text-sm font-bold text-emerald-600 uppercase tracking-wide flex items-center gap-2">
              <Truck className="h-4 w-4" /> Supplier / Stock Purchase Payments
            </h2>
          </div>
          {loading ? (
            <div className="p-4 space-y-3">
              {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
            </div>
          ) : filteredStockPurchases.length === 0 ? (
            <div className="py-16 text-center">
              <div className="h-14 w-14 rounded-full bg-emerald-600/10 flex items-center justify-center mx-auto mb-3">
                <Truck className="h-7 w-7 text-emerald-600/40" />
              </div>
              <p className="text-sm font-semibold text-gray-600">No Stock Purchases Found</p>
              <p className="text-xs text-muted-foreground mt-1">
                {search ? 'Try adjusting your search' : 'No stock purchases recorded yet'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-gray-50/80">
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600">Supplier / Owner</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600">Type</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600 text-right">Total</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600 text-right">Paid</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600 text-right">Balance</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600">Status</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600">Deadline</TableHead>
                    <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredStockPurchases.map((sp) => {
                    const items = parseJSON<PurchaseItem[]>(sp.items, [])
                    const allPayments = sp.payments || []
                    const itemsPayments = allPayments.filter((p) => p.paymentType === 'items')
                    const shippingPayments = allPayments.filter((p) => p.paymentType === 'shipping')
                    const hasShipping = sp.shippingCostAmount > 0

                    return (
                      <SupplierRowGroup key={sp.id as string}>
                        {/* Items row */}
                        <TableRow className="hover:bg-gray-50/50">
                          <TableCell>
                            <div>
                              <p className="font-semibold text-gray-900 text-sm">{sp.supplierName}</p>
                              <p className="text-xs text-muted-foreground">
                                {items.map((it) => it.name).join(', ')} · {formatDate(sp.purchaseDate)}
                              </p>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge className="bg-gray-100 text-gray-700 text-xs border-0 font-bold">Items</Badge>
                          </TableCell>
                          <TableCell className="text-right font-medium text-sm">{formatCurrency(sp.itemsTotalAmount)}</TableCell>
                          <TableCell className="text-right font-medium text-sm text-emerald-600">{formatCurrency(sp.itemsAmountPaid)}</TableCell>
                          <TableCell className="text-right font-bold text-sm text-red-600">{formatCurrency(sp.itemsBalance)}</TableCell>
                          <TableCell>{statusBadge(sp.itemsPaymentStatus)}</TableCell>
                          <TableCell className="text-sm text-gray-600">
                            {sp.deadline ? formatDate(sp.deadline) : <span className="text-muted-foreground">—</span>}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 text-blue-600 hover:text-blue-800 hover:bg-blue-50 text-xs"
                                onClick={() => openHistory(sp.supplierName + ' (Items)', itemsPayments)}
                              >
                                <History className="h-3.5 w-3.5 mr-1" /> History
                              </Button>
                              {canPaySupplier && sp.itemsPaymentStatus !== 'paid' && (
                                <Button
                                  size="sm"
                                  className="h-8 bg-emerald-600 hover:bg-emerald-700 text-xs"
                                  onClick={() => openPayDialog({ type: 'stock-items', id: sp.id, stockPurchaseId: sp.id, balance: sp.itemsBalance, name: sp.supplierName, detail: 'Items' })}
                                >
                                  <Banknote className="h-3.5 w-3.5 mr-1" /> Pay
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>

                        {/* Shipping row (only if shippingCostAmount > 0) */}
                        {hasShipping && (
                          <TableRow className="hover:bg-gray-50/50 bg-amber-50/30">
                            <TableCell>
                              <div>
                                <p className="font-semibold text-gray-900 text-sm">{sp.shippingCostName || sp.supplierName}</p>
                                <p className="text-xs text-muted-foreground">Shipping cost</p>
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge className="bg-amber-100 text-amber-800 text-xs border-0 font-bold">Shipping</Badge>
                            </TableCell>
                            <TableCell className="text-right font-medium text-sm">{formatCurrency(sp.shippingCostAmount)}</TableCell>
                            <TableCell className="text-right font-medium text-sm text-emerald-600">{formatCurrency(sp.shippingCostAmountPaid)}</TableCell>
                            <TableCell className="text-right font-bold text-sm text-red-600">{formatCurrency(sp.shippingCostBalance)}</TableCell>
                            <TableCell>{statusBadge(sp.shippingPaymentStatus)}</TableCell>
                            <TableCell className="text-sm text-gray-600">
                              {sp.deadline ? formatDate(sp.deadline) : <span className="text-muted-foreground">—</span>}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 text-blue-600 hover:text-blue-800 hover:bg-blue-50 text-xs"
                                  onClick={() => openHistory((sp.shippingCostName || sp.supplierName) + ' (Shipping)', shippingPayments)}
                                >
                                  <History className="h-3.5 w-3.5 mr-1" /> History
                                </Button>
                                {canPaySupplier && sp.shippingPaymentStatus !== 'paid' && (
                                  <Button
                                    size="sm"
                                    className="h-8 bg-emerald-600 hover:bg-emerald-700 text-xs"
                                    onClick={() => openPayDialog({ type: 'stock-shipping', id: sp.id, stockPurchaseId: sp.id, balance: sp.shippingCostBalance, name: sp.shippingCostName || sp.supplierName, detail: 'Shipping' })}
                                  >
                                    <Banknote className="h-3.5 w-3.5 mr-1" /> Pay
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </SupplierRowGroup>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {/* ═══ PAYMENT DIALOG ═══ */}
      <Dialog open={!!payTarget} onOpenChange={(open) => { if (!open) setPayTarget(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Banknote className="h-5 w-5 text-[#e94560]" />
              Record Payment
            </DialogTitle>
          </DialogHeader>
          {payTarget && (
            <div className="space-y-4">
              {/* Creditor Info */}
              <div className="bg-gray-50 rounded-lg p-3 space-y-1">
                <p className="font-semibold text-gray-900">{payTarget.name}</p>
                {payTarget.detail && (
                  <p className="text-sm text-muted-foreground">{payTarget.detail}</p>
                )}
                <div className="flex items-center justify-between pt-1">
                  <span className="text-sm text-muted-foreground">Outstanding Balance</span>
                  <span className="text-sm font-bold text-red-600">{formatCurrency(payTarget.balance)}</span>
                </div>
              </div>

              {/* Direction hint */}
              <div className={`rounded-lg p-2.5 flex items-center gap-2 text-sm ${
                paymentDirection === 'add'
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border border-amber-200 text-amber-800'
              }`}>
                {paymentDirection === 'add' ? (
                  <>Payment will be <strong>added</strong> to your {paymentMethodLabel(paymentMode)} account</>
                ) : (
                  <>Payment will be <strong>deducted</strong> from your {paymentMethodLabel(paymentMode)} account</>
                )}
              </div>

              {/* Amount */}
              <div className="space-y-2">
                <Label htmlFor="pay-amount" className="text-sm font-medium">Amount (KSh)</Label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">KSh</span>
                  <Input
                    id="pay-amount"
                    type="number"
                    min={0}
                    max={payTarget.balance}
                    step={1}
                    placeholder="0.00"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="pl-11 text-lg font-bold"
                  />
                </div>
                {payAmount && parseFloat(payAmount) > payTarget.balance && (
                  <p className="text-xs text-red-500 flex items-center gap-1">
                    <AlertCircle className="h-3 w-3" /> Amount exceeds balance
                  </p>
                )}
                {payAmount && parseFloat(payAmount) > 0 && parseFloat(payAmount) <= payTarget.balance && (
                  <div className="flex items-center gap-2">
                    {parseFloat(payAmount) >= payTarget.balance ? (
                      <p className="text-xs text-green-600 flex items-center gap-1">
                        <Check className="h-3 w-3" /> Full payment — will mark as paid
                      </p>
                    ) : (
                      <p className="text-xs text-amber-600">Partial payment — status will become &quot;partial&quot;</p>
                    )}
                  </div>
                )}
                {/* Quick amount buttons */}
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-xs h-7 font-bold"
                    onClick={() => setPayAmount(payTarget.balance.toString())}
                  >
                    Full
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-xs h-7 font-bold"
                    onClick={() => setPayAmount((payTarget.balance / 2).toFixed(2))}
                  >
                    Half
                  </Button>
                </div>
              </div>

              {/* Payment Method */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">Payment Method</Label>
                <Select value={paymentMode} onValueChange={setPaymentMode}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select method" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">
                      <span className="flex items-center gap-2">
                        <Banknote className="h-3.5 w-3.5 text-emerald-600" />
                        Cash ({formatCurrency(getBal('cash', accountBalances))})
                      </span>
                    </SelectItem>
                    <SelectItem value="mpesa">
                      <span className="flex items-center gap-2">
                        <Smartphone className="h-3.5 w-3.5 text-blue-600" />
                        M-Pesa ({formatCurrency(getBal('mpesa', accountBalances))})
                      </span>
                    </SelectItem>
                    <SelectItem value="bank">
                      <span className="flex items-center gap-2">
                        <Landmark className="h-3.5 w-3.5 text-purple-600" />
                        Bank ({formatCurrency(getBal('bank', accountBalances))})
                      </span>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Separator />

              {/* Submit */}
              <Button
                className="w-full bg-[#e94560] hover:bg-[#d63850] h-10 font-bold"
                onClick={handleRecordPayment}
                disabled={saving || !payAmount || parseFloat(payAmount) <= 0 || parseFloat(payAmount) > payTarget.balance}
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4 mr-2" />
                    Record Payment
                  </>
                )}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ═══ PAYMENT HISTORY DIALOG ═══ */}
      <Dialog open={!!historyTarget} onOpenChange={(open) => { if (!open) setHistoryTarget(null) }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="h-5 w-5 text-blue-600" />
              Payment History — {historyTarget?.name}
            </DialogTitle>
          </DialogHeader>
          {historyTarget && (
            <div className="space-y-3">
              {historyTarget.payments.length === 0 ? (
                <div className="py-8 text-center">
                  <AlertCircle className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">No payments recorded yet</p>
                </div>
              ) : (
                <>
                  {/* Summary */}
                  <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 rounded-lg p-3 flex items-center justify-between">
                    <span className="text-sm font-bold text-emerald-800">Total Paid</span>
                    <span className="text-base font-extrabold text-emerald-700">
                      KSh {historyTarget.payments.reduce((sum, p) => sum + p.amount, 0).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground text-center">
                    {historyTarget.payments.length} payment{historyTarget.payments.length !== 1 ? 's' : ''} recorded
                  </p>

                  {/* Table */}
                  <div className="max-h-80 overflow-y-auto custom-scrollbar">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-gray-100/80 hover:bg-gray-100/80">
                          <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600">Date</TableHead>
                          <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600 text-right">Amount</TableHead>
                          <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600">Payment Mode</TableHead>
                          <TableHead className="font-bold text-xs uppercase tracking-wide text-gray-600">Recorded By</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {historyTarget.payments.map((p) => (
                          <TableRow key={p.id} className="hover:bg-gray-50/50">
                            <TableCell className="text-sm text-gray-700">{formatDateTime(p.date)}</TableCell>
                            <TableCell className="text-right text-sm font-bold text-gray-900">{formatCurrency(p.amount)}</TableCell>
                            <TableCell>{paymentMethodBadge(p.paymentMode || 'cash')}</TableCell>
                            <TableCell className="text-sm text-gray-600">{p.recordedByName || '—'}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ─── Helper component to group supplier rows (avoids React key issues) ───
function SupplierRowGroup({ children }: { children: React.ReactNode; key?: React.Key }) {
  return <>{children}</>
}
