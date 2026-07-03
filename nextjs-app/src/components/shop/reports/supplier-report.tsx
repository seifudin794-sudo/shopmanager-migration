'use client'

import { useEffect, useState, useCallback, useMemo } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency, formatDate } from '@/lib/auth'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  ArrowLeft, Truck, Calendar, FileSpreadsheet, FileText,
  Search, Clock, ArrowUpDown, CheckCircle, AlertTriangle, AlertCircle,
  Skull, Package, Wallet, Ship, MapPin,
} from 'lucide-react'
import { toDateStr, todayStr, getUtcOffsetMinutes } from '@/lib/date-utils'
import * as XLSX from 'xlsx'
import { toast } from 'sonner'
import { createReportDoc, addKPICards, addTableSection, addSectionBanner, finalizeReport } from '@/lib/pdf-utils'

/* ─── Types ─── */

interface StockPurchaseRecord {
  id: string
  supplierName: string
  purchaseDate: string
  deadline: string | null
  items: string
  itemsTotalAmount: number
  itemsPaid: number
  itemsBalance: number
  itemsPaymentStatus: string
  shippingCostName: string
  shippingCostAmount: number
  shippingPaid: number
  shippingBalance: number
  shippingPaymentStatus: string
  grandTotal: number
  grandPaid: number
  grandBalance: number
  status: string
  payments: { id: string; paymentType: string; amount: number; paymentMode: string; date: string }[]
}

interface TopSupplier {
  name: string
  totalPurchased: number
  totalPaid: number
  balance: number
  recordCount: number
}

interface ReportAging {
  current: { count: number; amount: number }
  aging: { count: number; amount: number }
  old: { count: number; amount: number }
  critical: { count: number; amount: number }
}

interface SectionTotals {
  totalPurchased: number
  totalPaid: number
  totalBalance: number
  recordCount: number
  supplierCount: number
}

interface SupplierReportData {
  stockPurchases: StockPurchaseRecord[]
  itemsSuppliers: TopSupplier[]
  shippingSuppliers: TopSupplier[]
  aging: ReportAging
  itemsTotals: SectionTotals
  shippingTotals: SectionTotals
}

/* ─── Status Helpers ─── */

const STATUS_CONFIG: Record<string, { label: string; bg: string }> = {
  unpaid:  { label: 'Unpaid',  bg: 'bg-red-50 text-red-700 border-red-200' },
  partial: { label: 'Partial', bg: 'bg-amber-50 text-amber-700 border-amber-200' },
  paid:    { label: 'Paid',    bg: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
}

const getStatusBadge = (status: string) =>
  STATUS_CONFIG[status] || { label: status, bg: 'bg-gray-50 text-gray-700 border-gray-200' }

/* ─── Parse Items JSON helper ─── */

function summarizeItems(itemsJson: string): string {
  try {
    const items = JSON.parse(itemsJson)
    if (!Array.isArray(items)) return itemsJson
    return items
      .slice(0, 5)
      .map((it: { name?: string; quantity?: number }, i: number) => {
        const name = it.name || `Item ${i + 1}`
        const qty = it.quantity != null ? ` (${it.quantity})` : ''
        return `${name}${qty}`
      })
      .join(', ') + (items.length > 5 ? ` +${items.length - 5} more` : '')
  } catch {
    return itemsJson
  }
}

/* ═══════════════════════════════════════════════════════════════════════ */

export function SupplierReport() {
  const { currentShop, user, setShopPage } = useAppStore()
  const shopId = currentShop?.id || user?.shopId

  const [data, setData] = useState<SupplierReportData | null>(null)
  const [loading, setLoading] = useState(true)

  // ─── Filters ───
  const [datePeriod, setDatePeriod] = useState('today')
  const [customDateFrom, setCustomDateFrom] = useState(() => toDateStr(new Date(new Date().getFullYear(), new Date().getMonth(), 1)))
  const [customDateTo, setCustomDateTo] = useState(() => todayStr())
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest')

  // Search + status filter
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')

  // ─── Date helpers (using shared toDateStr) ───
  const getDateRange = (period: string, fromDate?: string, toDate?: string) => {
    const now = new Date()
    switch (period) {
      case 'all_time': return { dateFrom: '', dateTo: '' }
      case 'today': { const d = toDateStr(now); return { dateFrom: d, dateTo: d } }
      case 'yesterday': { const yd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1); return { dateFrom: toDateStr(yd), dateTo: toDateStr(yd) } }
      case 'this_week': { const day = now.getDay(); const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((day + 6) % 7)); return { dateFrom: toDateStr(monday), dateTo: toDateStr(now) } }
      case 'last_week': { const day = now.getDay(); const thisMon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((day + 6) % 7)); const lastMon = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - 7); const lastSun = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - 1); return { dateFrom: toDateStr(lastMon), dateTo: toDateStr(lastSun) } }
      case 'this_month': { const first = new Date(now.getFullYear(), now.getMonth(), 1); return { dateFrom: toDateStr(first), dateTo: toDateStr(now) } }
      case 'last_month': { const first = new Date(now.getFullYear(), now.getMonth() - 1, 1); const last = new Date(now.getFullYear(), now.getMonth(), 0); return { dateFrom: toDateStr(first), dateTo: toDateStr(last) } }
      case 'custom': return { dateFrom: fromDate || '', dateTo: toDate || '' }
      default: return { dateFrom: '', dateTo: '' }
    }
  }

  const { dateFrom, dateTo } = getDateRange(datePeriod, customDateFrom, customDateTo)

  // ─── Fetch ───
  const fetchData = useCallback(async () => {
    if (!shopId) return
    setLoading(true)
    try {
      const utcOffset = String(-getUtcOffsetMinutes())
      const params = new URLSearchParams({ shopId, utcOffset })
      if (dateFrom) params.set('dateFrom', dateFrom)
      if (dateTo) params.set('dateTo', dateTo)
      const res = await fetch(`/api/shop/reports/supplier?${params}`)
      if (res.ok) {
        const json = await res.json()
        setData(json.data || json)
      }
    } catch { /* */ } finally { setLoading(false) }
  }, [shopId, dateFrom, dateTo])

  useEffect(() => { fetchData() }, [fetchData])
  useEffect(() => {
    const h = () => fetchData()
    window.addEventListener('shop-refresh', h)
    return () => window.removeEventListener('shop-refresh', h)
  }, [fetchData])

  // ─── Derived values ───
  const itemsTotals = data?.itemsTotals
  const shippingTotals = data?.shippingTotals
  const aging = data?.aging
  const itemsSuppliers = data?.itemsSuppliers || []
  const shippingSuppliers = data?.shippingSuppliers || []
  const purchaseRecords = data?.stockPurchases || []

  // ─── Filtered purchases ───
  const filteredPurchases = useMemo(() => {
    let items = [...purchaseRecords]
    if (search.trim()) {
      const q = search.toLowerCase()
      items = items.filter(s =>
        s.supplierName.toLowerCase().includes(q) || s.items.toLowerCase().includes(q) ||
        s.shippingCostName.toLowerCase().includes(q)
      )
    }
    if (statusFilter !== 'all') {
      items = items.filter(s => s.status === statusFilter)
    }
    items.sort((a, b) => {
      const da = new Date(a.purchaseDate).getTime()
      const db2 = new Date(b.purchaseDate).getTime()
      return sortOrder === 'newest' ? db2 - da : da - db2
    })
    return items
  }, [purchaseRecords, search, statusFilter, sortOrder])

  // ─── Count helpers ───
  const statusCounts = useMemo(() => ({
    all: purchaseRecords.length,
    unpaid: purchaseRecords.filter(s => s.status === 'unpaid').length,
    partial: purchaseRecords.filter(s => s.status === 'partial').length,
    paid: purchaseRecords.filter(s => s.status === 'paid').length,
  }), [purchaseRecords])

  // ─── Aging total ───
  const agingTotal = aging
    ? aging.current.amount + aging.aging.amount + aging.old.amount + aging.critical.amount
    : 0

  // ─── Export ───
  // NOTE: Uses multiple sheets (Items Suppliers, Shipping Suppliers, Stock Purchases) in a single
  // workbook — cannot use the shared exportToExcel from @/lib/excel-utils which only supports
  // single-sheet exports.
  const exportExcel = () => {
    if (!data) return
    const wb = XLSX.utils.book_new()

    const ws1 = XLSX.utils.json_to_sheet(
      itemsSuppliers.map((c, i) => ({
        '#': i + 1,
        Supplier: c.name,
        'Total Purchased': c.totalPurchased,
        'Total Paid': c.totalPaid,
        'Balance Remaining': c.balance,
        Records: c.recordCount,
      }))
    )
    XLSX.utils.book_append_sheet(wb, ws1, 'Items Suppliers')

    const ws2 = XLSX.utils.json_to_sheet(
      shippingSuppliers.map((c, i) => ({
        '#': i + 1,
        'Shipping Supplier': c.name,
        'Total Purchased': c.totalPurchased,
        'Total Paid': c.totalPaid,
        'Balance Remaining': c.balance,
        Records: c.recordCount,
      }))
    )
    XLSX.utils.book_append_sheet(wb, ws2, 'Shipping Suppliers')

    const ws3 = XLSX.utils.json_to_sheet(
      filteredPurchases.map(p => ({
        Date: formatDate(p.purchaseDate),
        'Items Supplier': p.supplierName,
        Items: summarizeItems(p.items),
        'Items Total': p.itemsTotalAmount,
        'Items Paid': p.itemsPaid,
        'Items Balance': p.itemsBalance,
        'Shipping Supplier': p.shippingCostName,
        'Shipping Total': p.shippingCostAmount,
        'Shipping Paid': p.shippingPaid,
        'Shipping Balance': p.shippingBalance,
        'Grand Total': p.grandTotal,
        'Grand Paid': p.grandPaid,
        'Grand Balance': p.grandBalance,
        Status: getStatusBadge(p.status).label,
      }))
    )
    XLSX.utils.book_append_sheet(wb, ws3, 'Stock Purchases')

    XLSX.writeFile(wb, 'supplier_report.xlsx')
  }

  const exportPDF = () => {
    if (!data) return
    const toastId = toast.loading('Generating PDF...')
    try {
      const doc = createReportDoc('Supplier Report', dateFrom && dateTo ? `Period: ${dateFrom} to ${dateTo}` : 'All Time')

      // ─── Row 1: Items Summary Cards (matches in-page Row 2) ───
      let y = addKPICards(doc, 40, [
        { label: 'Items — Total Purchases', value: formatCurrency(itemsTotals?.totalPurchased || 0), color: [59, 130, 246], sublabel: `${itemsTotals?.supplierCount || 0} suppliers · ${itemsTotals?.recordCount || 0} purchases` },
        { label: 'Items — Total Paid', value: formatCurrency(itemsTotals?.totalPaid || 0), color: [16, 185, 129], sublabel: 'All items payments made' },
        { label: 'Items — Balance Remaining', value: formatCurrency(itemsTotals?.totalBalance || 0), color: [220, 38, 38], sublabel: 'Unpaid across all items' },
      ])

      // ─── Row 2: Shipping Summary Cards (matches in-page Row 3) ───
      y = addSectionBanner(doc, y + 2, 'Shipping Costs', [6, 182, 212])
      y = addKPICards(doc, y + 2, [
        { label: 'Shipping — Total Cost', value: formatCurrency(shippingTotals?.totalPurchased || 0), color: [6, 182, 212], sublabel: `${shippingTotals?.recordCount || 0} shipping records` },
        { label: 'Shipping — Total Paid', value: formatCurrency(shippingTotals?.totalPaid || 0), color: [20, 184, 166], sublabel: 'All shipping payments' },
        { label: 'Shipping — Balance', value: formatCurrency(shippingTotals?.totalBalance || 0), color: [249, 115, 22], sublabel: 'Unpaid shipping' },
      ])

      // ─── Row 3: Aging Summary (matches in-page Row 4) ───
      if (aging) {
        y = addSectionBanner(doc, y + 4, 'Aging Summary', [217, 119, 6])
        y = addKPICards(doc, y + 2, [
          { label: 'Current (0-30 days)', value: formatCurrency(aging.current.amount), color: [16, 185, 129], sublabel: `${aging.current.count} invoices` },
          { label: 'Aging (31-60 days)', value: formatCurrency(aging.aging.amount), color: [245, 158, 11], sublabel: `${aging.aging.count} invoices` },
          { label: 'Old (61-90 days)', value: formatCurrency(aging.old.amount), color: [249, 115, 22], sublabel: `${aging.old.count} invoices` },
          { label: 'Critical (90+ days)', value: formatCurrency(aging.critical.amount), color: [220, 38, 38], sublabel: `${aging.critical.count} invoices` },
        ])
      }

      // ─── Row 4: Items Suppliers Summary (small table, matches in-page Row 5) ───
      if (itemsSuppliers.length > 0) {
        y = addTableSection(doc, y + 4,
          ['#', 'Supplier Name', 'Total Purchased', 'Total Paid', 'Balance', 'Records'],
          itemsSuppliers.slice(0, 15).map((s, idx) => [
            String(idx + 1),
            s.name,
            formatCurrency(s.totalPurchased),
            formatCurrency(s.totalPaid),
            formatCurrency(s.balance),
            String(s.recordCount),
          ]),
          'Items Suppliers Summary'
        )
      }

      // ─── Row 5: Shipping Suppliers Summary (small table, matches in-page Row 6) ───
      if (shippingSuppliers.length > 0) {
        y = addTableSection(doc, y + 4,
          ['#', 'Shipping Supplier', 'Total Cost', 'Total Paid', 'Balance', 'Records'],
          shippingSuppliers.slice(0, 15).map((s, idx) => [
            String(idx + 1),
            s.name,
            formatCurrency(s.totalPurchased),
            formatCurrency(s.totalPaid),
            formatCurrency(s.balance),
            String(s.recordCount),
          ]),
          'Shipping Suppliers Summary'
        )
      }

      finalizeReport(doc, 'supplier_report.pdf')
      toast.success('PDF downloaded successfully', { id: toastId })
    } catch (err) {
      toast.error('Failed to generate PDF', { id: toastId })
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════ */

  if (loading) {
    return (
      <div className="p-4 lg:p-6 space-y-5">
        <Skeleton className="h-10 w-72" />
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-32" />)}
        </div>
        <Skeleton className="h-48" />
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
        <Skeleton className="h-[400px]" />
      </div>
    )
  }

  /* ═══════════════════════════════════════════════════════════════════════ */

  return (
    <div className="p-4 lg:p-6 space-y-5">

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ROW 1: Header */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setShopPage('home')} className="h-9 w-9">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Truck className="h-5 w-5 text-red-500" />
            Supplier Report
          </h1>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-gray-500" />
            <Select value={datePeriod} onValueChange={setDatePeriod}>
              <SelectTrigger className="h-9 w-[150px] border-2 border-red-400 text-sm font-semibold focus:ring-red-200">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all_time">All Time</SelectItem>
                <SelectItem value="today">Today</SelectItem>
                <SelectItem value="yesterday">Yesterday</SelectItem>
                <SelectItem value="this_week">This Week</SelectItem>
                <SelectItem value="last_week">Last Week</SelectItem>
                <SelectItem value="this_month">This Month</SelectItem>
                <SelectItem value="last_month">Last Month</SelectItem>
                <SelectItem value="custom">Custom Date</SelectItem>
              </SelectContent>
            </Select>
            {datePeriod === 'custom' && (
              <>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-semibold text-gray-500 uppercase">From</span>
                  <input type="date" value={customDateFrom} onChange={(e) => setCustomDateFrom(e.target.value)}
                    className="h-9 px-3 text-sm border-2 border-gray-300 rounded-md focus:border-red-500" />
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-semibold text-gray-500 uppercase">To</span>
                  <input type="date" value={customDateTo} onChange={(e) => setCustomDateTo(e.target.value)}
                    className="h-9 px-3 text-sm border-2 border-gray-300 rounded-md focus:border-red-500" />
                </div>
              </>
            )}
          </div>
          <div className="flex items-center gap-1">
            <ArrowUpDown className="h-4 w-4 text-gray-500" />
            <Select value={sortOrder} onValueChange={(v) => setSortOrder(v as 'newest' | 'oldest')}>
              <SelectTrigger className="h-9 w-[140px] border-2 border-slate-300 text-sm font-semibold">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Newest First</SelectItem>
                <SelectItem value="oldest">Oldest First</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" size="sm" onClick={exportExcel} className="border-2 border-emerald-300 text-emerald-700 hover:bg-emerald-50">
            <FileSpreadsheet className="h-4 w-4 mr-1" /> Excel
          </Button>
          <Button variant="outline" size="sm" onClick={exportPDF} className="border-2 border-rose-300 text-rose-700 hover:bg-rose-50">
            <FileText className="h-4 w-4 mr-1" /> PDF
          </Button>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ROW 2: ITEMS SUMMARY CARDS (3) */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <div className="space-y-1">
        <div className="flex items-center gap-2 px-1">
          <Package className="h-4 w-4 text-red-500" />
          <span className="text-xs font-bold text-gray-600 uppercase tracking-wider">Items Purchases</span>
          <Badge className="bg-red-100 text-red-700 border border-red-200 text-[9px] font-bold">
            {itemsTotals?.supplierCount || 0} suppliers
          </Badge>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Items Total Purchases */}
          <Card className="border-2 border-blue-200 shadow-md overflow-hidden">
            <div className="bg-gradient-to-r from-blue-600 to-blue-500 px-5 py-3">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Package className="h-4 w-4" />
                Items — Total Purchases
              </h3>
            </div>
            <CardContent className="p-5 text-center">
              <p className="text-3xl font-extrabold text-blue-700">{formatCurrency(itemsTotals?.totalPurchased || 0)}</p>
              <p className="text-xs text-gray-500 mt-1">{itemsTotals?.recordCount || 0} purchases</p>
            </CardContent>
          </Card>

          {/* Items Total Paid */}
          <Card className="border-2 border-emerald-200 shadow-md overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-600 to-emerald-500 px-5 py-3">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Wallet className="h-4 w-4" />
                Items — Total Paid
              </h3>
            </div>
            <CardContent className="p-5 text-center">
              <p className="text-3xl font-extrabold text-emerald-700">{formatCurrency(itemsTotals?.totalPaid || 0)}</p>
              <p className="text-xs text-gray-500 mt-1">All items payments made</p>
            </CardContent>
          </Card>

          {/* Items Balance Remaining */}
          <Card className="border-2 border-red-200 shadow-md overflow-hidden">
            <div className="bg-gradient-to-r from-red-600 to-red-500 px-5 py-3">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Truck className="h-4 w-4" />
                Items — Balance Remaining
              </h3>
            </div>
            <CardContent className="p-5 text-center">
              <p className="text-3xl font-extrabold text-red-700">{formatCurrency(itemsTotals?.totalBalance || 0)}</p>
              <p className="text-xs text-gray-500 mt-1">Unpaid across all items purchases</p>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ROW 3: SHIPPING SUMMARY CARDS (3) */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <div className="space-y-1">
        <div className="flex items-center gap-2 px-1">
          <Ship className="h-4 w-4 text-cyan-500" />
          <span className="text-xs font-bold text-gray-600 uppercase tracking-wider">Shipping Costs</span>
          <Badge className="bg-cyan-100 text-cyan-700 border border-cyan-200 text-[9px] font-bold">
            {shippingTotals?.supplierCount || 0} shipping suppliers
          </Badge>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Shipping Total Purchases */}
          <Card className="border-2 border-cyan-200 shadow-md overflow-hidden">
            <div className="bg-gradient-to-r from-cyan-600 to-cyan-500 px-5 py-3">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Ship className="h-4 w-4" />
                Shipping — Total Cost
              </h3>
            </div>
            <CardContent className="p-5 text-center">
              <p className="text-3xl font-extrabold text-cyan-700">{formatCurrency(shippingTotals?.totalPurchased || 0)}</p>
              <p className="text-xs text-gray-500 mt-1">{shippingTotals?.recordCount || 0} shipping records</p>
            </CardContent>
          </Card>

          {/* Shipping Total Paid */}
          <Card className="border-2 border-teal-200 shadow-md overflow-hidden">
            <div className="bg-gradient-to-r from-teal-600 to-teal-500 px-5 py-3">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Wallet className="h-4 w-4" />
                Shipping — Total Paid
              </h3>
            </div>
            <CardContent className="p-5 text-center">
              <p className="text-3xl font-extrabold text-teal-700">{formatCurrency(shippingTotals?.totalPaid || 0)}</p>
              <p className="text-xs text-gray-500 mt-1">All shipping payments made</p>
            </CardContent>
          </Card>

          {/* Shipping Balance Remaining */}
          <Card className="border-2 border-orange-200 shadow-md overflow-hidden">
            <div className="bg-gradient-to-r from-orange-600 to-orange-500 px-5 py-3">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Ship className="h-4 w-4" />
                Shipping — Balance Remaining
              </h3>
            </div>
            <CardContent className="p-5 text-center">
              <p className="text-3xl font-extrabold text-orange-700">{formatCurrency(shippingTotals?.totalBalance || 0)}</p>
              <p className="text-xs text-gray-500 mt-1">Unpaid across all shipping</p>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ROW 4: AGING SUMMARY CARD */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-orange-200 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-orange-600 to-amber-500 px-5 py-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Clock className="h-4 w-4" />
            Aging Summary
          </h3>
          <p className="text-xs text-orange-100 font-medium">
            How long have payments been pending?
          </p>
        </div>
        <CardContent className="p-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">

            {/* Current (0-30 days) */}
            <div className="rounded-lg border-2 border-emerald-300 bg-emerald-50/70 p-4 flex flex-col items-center gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle className="h-5 w-5 text-emerald-600" />
                <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider">Current</span>
              </div>
              <p className="text-[10px] text-emerald-600 font-medium">0–30 days</p>
              <Badge className="bg-emerald-600 text-white text-[10px] font-bold border-0">
                {aging?.current.count || 0} invoices
              </Badge>
              <p className={`text-lg font-extrabold ${(aging?.current.amount || 0) > 0 ? 'text-emerald-700' : 'text-emerald-400'}`}>
                {formatCurrency(aging?.current.amount || 0)}
              </p>
            </div>

            {/* Aging (31-60 days) */}
            <div className="rounded-lg border-2 border-amber-300 bg-amber-50/70 p-4 flex flex-col items-center gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-600" />
                <span className="text-xs font-bold text-amber-800 uppercase tracking-wider">Aging</span>
              </div>
              <p className="text-[10px] text-amber-600 font-medium">31–60 days</p>
              <Badge className="bg-amber-600 text-white text-[10px] font-bold border-0">
                {aging?.aging.count || 0} invoices
              </Badge>
              <p className={`text-lg font-extrabold ${(aging?.aging.amount || 0) > 0 ? 'text-amber-700' : 'text-amber-400'}`}>
                {formatCurrency(aging?.aging.amount || 0)}
              </p>
            </div>

            {/* Old (61-90 days) */}
            <div className="rounded-lg border-2 border-orange-300 bg-orange-50/70 p-4 flex flex-col items-center gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-5 w-5 text-orange-600" />
                <span className="text-xs font-bold text-orange-800 uppercase tracking-wider">Old</span>
              </div>
              <p className="text-[10px] text-orange-600 font-medium">61–90 days</p>
              <Badge className="bg-orange-600 text-white text-[10px] font-bold border-0">
                {aging?.old.count || 0} invoices
              </Badge>
              <p className={`text-lg font-extrabold ${(aging?.old.amount || 0) > 0 ? 'text-orange-700' : 'text-orange-400'}`}>
                {formatCurrency(aging?.old.amount || 0)}
              </p>
            </div>

            {/* Critical (90+ days) */}
            <div className="rounded-lg border-2 border-red-300 bg-red-50/70 p-4 flex flex-col items-center gap-2">
              <div className="flex items-center gap-2">
                <Skull className="h-5 w-5 text-red-600" />
                <span className="text-xs font-bold text-red-800 uppercase tracking-wider">Critical</span>
              </div>
              <p className="text-[10px] text-red-600 font-medium">90+ days</p>
              <Badge className="bg-red-600 text-white text-[10px] font-bold border-0">
                {aging?.critical.count || 0} invoices
              </Badge>
              <p className={`text-lg font-extrabold ${(aging?.critical.amount || 0) > 0 ? 'text-red-700' : 'text-red-400'}`}>
                {formatCurrency(aging?.critical.amount || 0)}
              </p>
            </div>
          </div>

          {/* Aging total bar */}
          {agingTotal > 0 && (
            <div className="mt-4 pt-3 border-t border-orange-200 flex items-center justify-between">
              <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                Total Unpaid across all aging tiers
              </span>
              <span className="text-sm font-extrabold text-red-700">
                {formatCurrency(agingTotal)}
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ROW 5: Items Suppliers Summary Table */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-slate-200 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-slate-800 to-slate-700 px-5 py-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Package className="h-4 w-4 text-red-400" />
            Items Suppliers Summary
          </h3>
          <Badge className="bg-red-500/20 text-red-300 border border-red-500/30 text-[10px]">
            {itemsSuppliers.length} suppliers
          </Badge>
        </div>
        <CardContent className="p-4">
          <div className="overflow-x-auto rounded-lg border border-gray-200 max-h-96 overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-gradient-to-r from-slate-700 to-slate-600 hover:bg-slate-700">
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center w-12">#</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Supplier Name</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Total Purchased</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Total Paid</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Balance Remaining</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Records</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {itemsSuppliers.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-gray-400 text-sm">
                      No items supplier data available
                    </TableCell>
                  </TableRow>
                ) : (
                  itemsSuppliers.map((supplier, idx) => {
                    const isEven = idx % 2 === 0
                    return (
                      <TableRow
                        key={supplier.name}
                        className={`${isEven ? 'bg-white' : 'bg-gray-50/80'} hover:bg-slate-50 transition-colors`}
                      >
                        <TableCell className="text-sm font-bold text-center text-gray-400 py-3">
                          {idx + 1}
                        </TableCell>
                        <TableCell className="text-sm font-bold text-gray-900 py-3">
                          <div className="flex items-center gap-2">
                            <span className="h-7 w-7 rounded-full bg-red-100 flex items-center justify-center text-[10px] font-extrabold text-red-600">
                              {supplier.name.charAt(0).toUpperCase()}
                            </span>
                            {supplier.name}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm font-semibold text-gray-600 text-right py-3">
                          {formatCurrency(supplier.totalPurchased)}
                        </TableCell>
                        <TableCell className="text-sm font-semibold text-emerald-600 text-right py-3">
                          {formatCurrency(supplier.totalPaid)}
                        </TableCell>
                        <TableCell className={`text-sm font-extrabold text-right py-3 ${supplier.balance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                          {formatCurrency(supplier.balance)}
                        </TableCell>
                        <TableCell className="text-sm text-center py-3">
                          <Badge className="bg-slate-100 text-slate-700 border-slate-200 text-[10px] font-bold">
                            {supplier.recordCount}
                          </Badge>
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
      {/* ROW 6: Shipping Suppliers Summary Table */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-cyan-200 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-cyan-700 to-cyan-600 px-5 py-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Ship className="h-4 w-4 text-cyan-200" />
            Shipping Suppliers Summary
          </h3>
          <Badge className="bg-cyan-500/20 text-cyan-100 border border-cyan-500/30 text-[10px]">
            {shippingSuppliers.length} shipping suppliers
          </Badge>
        </div>
        <CardContent className="p-4">
          <div className="overflow-x-auto rounded-lg border border-gray-200 max-h-96 overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-gradient-to-r from-cyan-600 to-cyan-500 hover:bg-cyan-600">
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center w-12">#</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Shipping Supplier</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Total Cost</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Total Paid</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Balance Remaining</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Records</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shippingSuppliers.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-gray-400 text-sm">
                      No shipping supplier data available
                    </TableCell>
                  </TableRow>
                ) : (
                  shippingSuppliers.map((supplier, idx) => {
                    const isEven = idx % 2 === 0
                    return (
                      <TableRow
                        key={supplier.name}
                        className={`${isEven ? 'bg-white' : 'bg-cyan-50/30'} hover:bg-cyan-50/60 transition-colors`}
                      >
                        <TableCell className="text-sm font-bold text-center text-gray-400 py-3">
                          {idx + 1}
                        </TableCell>
                        <TableCell className="text-sm font-bold text-gray-900 py-3">
                          <div className="flex items-center gap-2">
                            <span className="h-7 w-7 rounded-full bg-cyan-100 flex items-center justify-center text-[10px] font-extrabold text-cyan-600">
                              {supplier.name.charAt(0).toUpperCase()}
                            </span>
                            {supplier.name}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm font-semibold text-gray-600 text-right py-3">
                          {formatCurrency(supplier.totalPurchased)}
                        </TableCell>
                        <TableCell className="text-sm font-semibold text-emerald-600 text-right py-3">
                          {formatCurrency(supplier.totalPaid)}
                        </TableCell>
                        <TableCell className={`text-sm font-extrabold text-right py-3 ${supplier.balance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                          {formatCurrency(supplier.balance)}
                        </TableCell>
                        <TableCell className="text-sm text-center py-3">
                          <Badge className="bg-cyan-100 text-cyan-700 border-cyan-200 text-[10px] font-bold">
                            {supplier.recordCount}
                          </Badge>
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
      {/* ROW 7: Stock Purchase Records Table */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-slate-200 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-slate-800 to-slate-700 px-5 py-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Package className="h-4 w-4 text-purple-400" />
            Stock Purchase Records
          </h3>
          <Badge className="bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[10px]">
            {filteredPurchases.length} / {purchaseRecords.length} records
          </Badge>
        </div>
        <CardContent className="p-4 space-y-3">
          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px] max-w-[260px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                type="text"
                placeholder="Search supplier or items…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-9 pl-9 pr-3 text-sm border-2 border-gray-200 rounded-md focus:border-purple-500 focus:ring-purple-200"
              />
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mr-1">Filter:</span>
              {[
                { key: 'all', label: 'All', count: statusCounts.all, active: 'bg-gray-800 text-white', inactive: 'bg-gray-100 text-gray-700 hover:bg-gray-200' },
                { key: 'unpaid', label: 'Unpaid', count: statusCounts.unpaid, active: 'bg-red-600 text-white', inactive: 'bg-red-50 text-red-700 hover:bg-red-100' },
                { key: 'partial', label: 'Partial', count: statusCounts.partial, active: 'bg-amber-600 text-white', inactive: 'bg-amber-50 text-amber-700 hover:bg-amber-100' },
                { key: 'paid', label: 'Paid', count: statusCounts.paid, active: 'bg-emerald-600 text-white', inactive: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
              ].map(btn => (
                <button
                  key={btn.key}
                  onClick={() => setStatusFilter(btn.key)}
                  className={`h-8 px-3 rounded-md text-[11px] font-bold flex items-center gap-1.5 transition-colors ${statusFilter === btn.key ? btn.active : btn.inactive}`}
                >
                  {btn.label}
                  <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full ${statusFilter === btn.key ? 'bg-white/20' : 'bg-black/5'}`}>
                    {btn.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto rounded-lg border border-gray-200 max-h-96 overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-gradient-to-r from-slate-700 to-slate-600 hover:bg-slate-700">
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Date</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Items Supplier</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Items</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Ship Supplier</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Items Total</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Items Paid</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Items Balance</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Shipping</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Ship Paid</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Ship Balance</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPurchases.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={11} className="text-center py-10 text-gray-400 text-sm">
                      No stock purchase records match your filter
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredPurchases.map((p, idx) => {
                    const isEven = idx % 2 === 0
                    const status = getStatusBadge(p.status)
                    return (
                      <TableRow
                        key={p.id}
                        className={`${isEven ? 'bg-white' : 'bg-gray-50/80'} hover:bg-purple-50/50 transition-colors`}
                      >
                        <TableCell className="text-sm font-medium text-gray-600 py-3">
                          {formatDate(p.purchaseDate)}
                        </TableCell>
                        <TableCell className="text-sm font-bold text-gray-900 py-3">{p.supplierName || '-'}</TableCell>
                        <TableCell className="text-sm text-gray-700 py-3 max-w-[150px] truncate">{summarizeItems(p.items)}</TableCell>
                        <TableCell className="text-sm font-semibold text-cyan-700 py-3">{p.shippingCostName || '-'}</TableCell>
                        <TableCell className="text-sm font-bold text-gray-800 text-right py-3">{formatCurrency(p.itemsTotalAmount)}</TableCell>
                        <TableCell className="text-sm font-semibold text-emerald-600 text-right py-3">{formatCurrency(p.itemsPaid)}</TableCell>
                        <TableCell className={`text-sm font-extrabold text-right py-3 ${p.itemsBalance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                          {formatCurrency(p.itemsBalance)}
                        </TableCell>
                        <TableCell className="text-sm font-bold text-gray-800 text-right py-3">{formatCurrency(p.shippingCostAmount)}</TableCell>
                        <TableCell className="text-sm font-semibold text-emerald-600 text-right py-3">{formatCurrency(p.shippingPaid)}</TableCell>
                        <TableCell className={`text-sm font-extrabold text-right py-3 ${p.shippingBalance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                          {formatCurrency(p.shippingBalance)}
                        </TableCell>
                        <TableCell className="text-center py-3">
                          <Badge className={`${status.bg} text-[10px] font-bold border`}>{status.label}</Badge>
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
    </div>
  )
}
