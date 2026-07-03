'use client'

import { useEffect, useState, useCallback, useMemo } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency } from '@/lib/auth'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { toDateStr, getUtcOffsetMinutes } from '@/lib/date-utils'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  ArrowLeft, CreditCard, Wallet, DollarSign, Calendar,
  FileSpreadsheet, FileText, Search, Clock, ChevronDown, ChevronUp,
  AlertTriangle, CheckCircle2, Timer, Package,
} from 'lucide-react'
import * as XLSX from 'xlsx'
import { toast } from 'sonner'
import { createReportDoc, addKPICards, addTableSection, addSectionBanner, finalizeReport } from '@/lib/pdf-utils'

/* ─── Types ─── */

interface ExtraChargeItem {
  description: string
  amount: number
  chargeType: 'service' | 'cash'
}

interface CreditSaleRecord {
  id: string
  creditorName: string
  itemSource: string
  itemName: string
  quantity: number
  total: number
  grandTotal: number
  grandBalance: number
  paid: number
  eachUnit: number
  balance: number
  status: string
  deadline: string | null
  date: string
  isOverdue: boolean
  extraCharges: ExtraChargeItem[]
  extraChargesTotal: number
  extraChargesServiceTotal: number
  extraChargesCashTotal: number
  extraChargesDeductedTotal: number
  payments: { id: string; amount: number; date: string }[]
}

interface CashCreditRecord {
  id: string
  creditorName: string
  amount: number
  balance: number
  status: string
  deadline: string | null
  date: string
  deductFromSales: boolean
  isOverdue: boolean
  reason?: string
  payments: { id: string; amount: number; date: string }[]
}

interface CreditReportTotals {
  totalOutstanding: number
  totalPaid: number
  totalRecords: number
  itemCreditTotal: number
  itemCreditGrandTotal: number
  itemCreditPaid: number
  itemCreditBalance: number
  itemCreditGrandBalance: number
  itemCreditExtraChargesTotal: number
  itemCreditDeductedChargesTotal: number
  itemUnpaid: number
  itemPartial: number
  itemPaid: number
  itemOverdue: number
  cashCreditTotal: number
  cashCreditPaid: number
  cashCreditBalance: number
  cashUnpaid: number
  cashPartial: number
  cashPaid: number
  cashOverdue: number
}

interface CreditReportData {
  creditSales: CreditSaleRecord[]
  cashCredits: CashCreditRecord[]
  totals: CreditReportTotals
}

/* ─── Helpers ─── */

const getStatusStyle = (status: string, isOverdue: boolean) => {
  if (isOverdue) return { label: 'Overdue', bg: 'bg-orange-50 text-orange-700 border-orange-200' }
  switch (status) {
    case 'unpaid': return { label: 'Unpaid', bg: 'bg-red-50 text-red-700 border-red-200' }
    case 'partial': return { label: 'Partial', bg: 'bg-amber-50 text-amber-700 border-amber-200' }
    case 'paid': return { label: 'Paid', bg: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
    default: return { label: status, bg: 'bg-gray-50 text-gray-700 border-gray-200' }
  }
}

const getBalanceColor = (status: string, isOverdue: boolean) => {
  if (isOverdue) return 'text-orange-600'
  switch (status) {
    case 'unpaid': return 'text-red-600'
    case 'partial': return 'text-amber-600'
    case 'paid': return 'text-emerald-600'
    default: return 'text-gray-600'
  }
}

/* ═══════════════════════════════════════════════════════════════════════ */

export function CreditReport() {
  const { currentShop, user, setShopPage } = useAppStore()
  const shopId = currentShop?.id || user?.shopId

  const [data, setData] = useState<CreditReportData | null>(null)
  const [loading, setLoading] = useState(true)

  // ─── Filters ───
  const [datePeriod, setDatePeriod] = useState('today')
  const [customDateFrom, setCustomDateFrom] = useState('')
  const [customDateTo, setCustomDateTo] = useState('')
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest')
  const [searchQuery, setSearchQuery] = useState('')
  const [itemStatusFilter, setItemStatusFilter] = useState('all')
  const [cashStatusFilter, setCashStatusFilter] = useState('all')
  const [cashExpanded, setCashExpanded] = useState(false)

  // ─── Date Range (using shared toDateStr) ───
  const getDateRange = () => {
    const now = new Date()
    switch (datePeriod) {
      case 'today': { const d = toDateStr(now); return { dateFrom: d, dateTo: d } }
      case 'yesterday': { const yd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1); return { dateFrom: toDateStr(yd), dateTo: toDateStr(yd) } }
      case 'this_week': { const day = now.getDay(); const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((day + 6) % 7)); return { dateFrom: toDateStr(mon), dateTo: toDateStr(now) } }
      case 'last_week': { const day = now.getDay(); const thisMon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((day + 6) % 7)); const lastMon = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - 7); const lastSun = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - 1); return { dateFrom: toDateStr(lastMon), dateTo: toDateStr(lastSun) } }
      case 'this_month': { const first = new Date(now.getFullYear(), now.getMonth(), 1); return { dateFrom: toDateStr(first), dateTo: toDateStr(now) } }
      case 'last_month': { const first = new Date(now.getFullYear(), now.getMonth() - 1, 1); const last = new Date(now.getFullYear(), now.getMonth(), 0); return { dateFrom: toDateStr(first), dateTo: toDateStr(last) } }
      case 'custom': return { dateFrom: customDateFrom, dateTo: customDateTo }
      default: return { dateFrom: '', dateTo: '' }
    }
  }

  const { dateFrom, dateTo } = getDateRange()

  // ─── Fetch ───
  const fetchData = useCallback(async () => {
    if (!shopId) return
    setLoading(true)
    try {
      const utcOffset = String(-getUtcOffsetMinutes())
      const params = new URLSearchParams({ shopId, utcOffset })
      if (dateFrom) params.set('dateFrom', dateFrom)
      if (dateTo) params.set('dateTo', dateTo)
      const res = await fetch(`/api/shop/reports/credit?${params}`)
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

  // ─── Filtered + sorted item credits ───
  const filteredItemCredits = useMemo(() => {
    let items = [...(data?.creditSales || [])]

    // Status filter
    if (itemStatusFilter === 'overdue') {
      items = items.filter(i => i.isOverdue)
    } else if (itemStatusFilter !== 'all') {
      items = items.filter(i => i.status === itemStatusFilter)
    }

    // Search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      items = items.filter(i =>
        i.creditorName.toLowerCase().includes(q) || i.itemName.toLowerCase().includes(q)
      )
    }

    // Sort
    items.sort((a, b) => {
      const da = new Date(a.date).getTime()
      const db2 = new Date(b.date).getTime()
      return sortOrder === 'newest' ? db2 - da : da - db2
    })

    return items
  }, [data?.creditSales, itemStatusFilter, searchQuery, sortOrder])

  // ─── Filtered + sorted cash credits ───
  const filteredCashCredits = useMemo(() => {
    let items = [...(data?.cashCredits || [])]

    // Status filter
    if (cashStatusFilter === 'overdue') {
      items = items.filter(i => i.isOverdue)
    } else if (cashStatusFilter !== 'all') {
      items = items.filter(i => i.status === cashStatusFilter)
    }

    // Sort
    items.sort((a, b) => {
      const da = new Date(a.date).getTime()
      const db2 = new Date(b.date).getTime()
      return sortOrder === 'newest' ? db2 - da : da - db2
    })

    return items
  }, [data?.cashCredits, cashStatusFilter, sortOrder])

  // ─── Totals ───
  const totals = data?.totals
  const totalOwed = totals?.totalOutstanding || 0
  const itemCreditBalance = totals?.itemCreditGrandBalance || 0
  const cashCreditBalance = totals?.cashCreditBalance || 0
  const itemCreditEC = totals?.itemCreditExtraChargesTotal || 0
  const itemUnpaid = totals?.itemUnpaid || 0
  const itemOverdue = totals?.itemOverdue || 0
  const itemPartial = totals?.itemPartial || 0
  const itemPaid = totals?.itemPaid || 0
  const cashUnpaid = totals?.cashUnpaid || 0
  const cashOverdue = totals?.cashOverdue || 0
  const cashPartial = totals?.cashPartial || 0
  const cashPaid = totals?.cashPaid || 0
  const allItemCredits = data?.creditSales || []
  const allCashCredits = data?.cashCredits || []

  // ─── Export ───
  // NOTE: Uses multiple sheets (Item Credit, Cash Credit) in a single workbook — cannot use the
  // shared exportToExcel from @/lib/excel-utils which only supports single-sheet exports.
  const exportExcel = () => {
    if (!data) return
    const wb = XLSX.utils.book_new()

    // Item Credit sheet
    const itemSheet = XLSX.utils.json_to_sheet(
      filteredItemCredits.map(c => ({
        Date: new Date(c.date).toLocaleDateString('en-KE'),
        'Creditor Name': c.creditorName,
        Item: c.itemName,
        Qty: c.quantity,
        'Item Total': c.total,
        'Service Charges': c.extraChargesServiceTotal || 0,
        'Cash Given': c.extraChargesCashTotal || 0,
        'Grand Total': c.grandTotal || c.total,
        Paid: c.paid || (c.total - c.balance),
        Balance: c.grandBalance !== undefined ? c.grandBalance : c.balance,
        Status: c.isOverdue ? 'Overdue' : c.status,
        Deadline: c.deadline ? new Date(c.deadline).toLocaleDateString('en-KE') : '—',
      }))
    )
    XLSX.utils.book_append_sheet(wb, itemSheet, 'Item Credit')

    // Cash Credit sheet
    const cashSheet = XLSX.utils.json_to_sheet(
      filteredCashCredits.map(c => ({
        Date: new Date(c.date).toLocaleDateString('en-KE'),
        Person: c.creditorName,
        Reason: c.reason || '—',
        Amount: c.amount,
        Paid: c.amount - c.balance,
        Balance: c.balance,
        Status: c.isOverdue ? 'Overdue' : c.status,
        Deadline: c.deadline ? new Date(c.deadline).toLocaleDateString('en-KE') : '—',
      }))
    )
    XLSX.utils.book_append_sheet(wb, cashSheet, 'Cash Credit')

    XLSX.writeFile(wb, 'credit_report.xlsx')
  }

  const exportPDF = () => {
    if (!data) return
    const toastId = toast.loading('Generating PDF...')
    try {
      const doc = createReportDoc('Credit Report', dateFrom && dateTo ? `Period: ${dateFrom} to ${dateTo}` : 'All Time')

      // ─── Row 1: Main Summary Cards (matches in-page Row 2) ───
      let y = addKPICards(doc, 40, [
        { label: 'Total Outstanding', value: formatCurrency(totalOwed), color: [220, 38, 38], sublabel: 'Item Credit + Cash Credit' },
        { label: 'Item Credit Balance', value: formatCurrency(itemCreditBalance), color: [139, 92, 246], sublabel: `${itemUnpaid} unpaid · ${itemOverdue} overdue` },
        { label: 'Cash Credit Balance', value: formatCurrency(cashCreditBalance), color: [20, 184, 166], sublabel: `${cashUnpaid} unpaid` },
      ])

      // ─── Row 2: Item Credit Status Breakdown ───
      y = addSectionBanner(doc, y + 2, 'Item Credit Status', [139, 92, 246])
      y = addKPICards(doc, y + 2, [
        { label: 'Unpaid', value: String(itemUnpaid), color: [220, 38, 38] },
        { label: 'Overdue', value: String(itemOverdue), color: [249, 115, 22] },
        { label: 'Partial', value: String(itemPartial), color: [245, 158, 11] },
        { label: 'Paid', value: String(itemPaid), color: [16, 185, 129] },
      ])

      // ─── Row 3: Cash Credit Status Breakdown ───
      y = addSectionBanner(doc, y + 4, 'Cash Credit Status', [20, 184, 166])
      y = addKPICards(doc, y + 2, [
        { label: 'Unpaid', value: String(cashUnpaid), color: [220, 38, 38] },
        { label: 'Overdue', value: String(cashOverdue), color: [249, 115, 22] },
        { label: 'Partial', value: String(cashPartial), color: [245, 158, 11] },
        { label: 'Paid', value: String(cashPaid), color: [16, 185, 129] },
      ])

      finalizeReport(doc, 'credit_report.pdf')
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
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-36" />)}
        </div>
        <Skeleton className="h-[400px]" />
        <Skeleton className="h-12" />
      </div>
    )
  }

  /* ═══════════════════════════════════════════════════════════════════════ */

  return (
    <div className="p-4 lg:p-6 space-y-5">

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ROW 1: Header — Back, Title, Date filter, Sort, Export */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setShopPage('reports')} className="h-9 w-9">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-purple-500" />
            Credit Report
          </h1>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {/* Date filter */}
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-gray-500" />
            <Select value={datePeriod} onValueChange={setDatePeriod}>
              <SelectTrigger className="h-9 w-[150px] border-2 border-purple-400 text-sm font-semibold focus:ring-purple-200">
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
                    className="h-9 px-3 text-sm border-2 border-gray-300 rounded-md focus:border-purple-500" />
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-semibold text-gray-500 uppercase">To</span>
                  <input type="date" value={customDateTo} onChange={(e) => setCustomDateTo(e.target.value)}
                    className="h-9 px-3 text-sm border-2 border-gray-300 rounded-md focus:border-purple-500" />
                </div>
              </>
            )}
          </div>
          {/* Sort */}
          <div className="flex items-center gap-1">
            <Clock className="h-4 w-4 text-gray-500" />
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
          {/* Export */}
          <Button variant="outline" size="sm" onClick={exportExcel} className="border-2 border-emerald-300 text-emerald-700 hover:bg-emerald-50">
            <FileSpreadsheet className="h-4 w-4 mr-1" /> Excel
          </Button>
          <Button variant="outline" size="sm" onClick={exportPDF} className="border-2 border-rose-300 text-rose-700 hover:bg-rose-50">
            <FileText className="h-4 w-4 mr-1" /> PDF
          </Button>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ROW 2: Three Summary Cards */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

        {/* Total Outstanding */}
        <Card className="border-2 border-red-200 shadow-md overflow-hidden">
          <div className="bg-gradient-to-r from-red-600 to-red-500 px-5 py-3">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <DollarSign className="h-4 w-4" />
              Total Outstanding
            </h3>
          </div>
          <CardContent className="p-5 text-center">
            <p className="text-3xl font-extrabold text-red-700">{formatCurrency(totalOwed)}</p>
            <p className="text-xs text-gray-500 mt-1">Item Credit + Cash Credit</p>
          </CardContent>
        </Card>

        {/* Item Credit Outstanding */}
        <Card className="border-2 border-purple-200 shadow-md overflow-hidden">
          <div className="bg-gradient-to-r from-purple-600 to-purple-500 px-5 py-3">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Package className="h-4 w-4" />
              Item Credit Outstanding
            </h3>
          </div>
          <CardContent className="p-5 text-center">
            <p className="text-3xl font-extrabold text-purple-700">{formatCurrency(itemCreditBalance)}</p>
            <p className="text-xs text-gray-500 mt-1">
              {itemUnpaid} unpaid &bull; {itemOverdue} overdue
              {itemCreditEC > 0 && <span className="text-purple-500 font-medium"> &bull; +{formatCurrency(itemCreditEC)} extra charges</span>}
            </p>
          </CardContent>
        </Card>

        {/* Cash Credit Outstanding */}
        <Card className="border-2 border-teal-200 shadow-md overflow-hidden">
          <div className="bg-gradient-to-r from-teal-600 to-teal-500 px-5 py-3">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Wallet className="h-4 w-4" />
              Cash Credit Outstanding
            </h3>
          </div>
          <CardContent className="p-5 text-center">
            <p className="text-3xl font-extrabold text-teal-700">{formatCurrency(cashCreditBalance)}</p>
            <p className="text-[10px] text-gray-400 mt-1 italic">(less common)</p>
          </CardContent>
        </Card>
      </div>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ROW 3: Item Credit Records Table */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-slate-200 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-slate-800 to-slate-700 px-5 py-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-purple-400" />
            Item Credit Records
          </h3>
          <Badge className="bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[10px]">
            {filteredItemCredits.length} records
          </Badge>
        </div>
        <CardContent className="p-4 space-y-3">
          {/* ─── Filter Bar ─── */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Search */}
            <div className="relative flex-1 min-w-[180px] max-w-[260px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                type="text"
                placeholder="Search creditor or item…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 pl-9 pr-3 text-sm border-2 border-gray-200 rounded-md focus:border-purple-500 focus:ring-purple-200"
              />
            </div>
            {/* Status Filter Buttons */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mr-1">Filter:</span>
              {[
                { key: 'all', label: 'All', count: allItemCredits.length, active: 'bg-gray-800 text-white', inactive: 'bg-gray-100 text-gray-700 hover:bg-gray-200' },
                { key: 'unpaid', label: 'Unpaid', count: itemUnpaid, active: 'bg-red-600 text-white', inactive: 'bg-red-50 text-red-700 hover:bg-red-100' },
                { key: 'overdue', label: 'Overdue', icon: AlertTriangle, count: itemOverdue, active: 'bg-orange-600 text-white', inactive: 'bg-orange-50 text-orange-700 hover:bg-orange-100' },
                { key: 'partial', label: 'Partial', count: itemPartial, active: 'bg-amber-600 text-white', inactive: 'bg-amber-50 text-amber-700 hover:bg-amber-100' },
                { key: 'paid', label: 'Paid', icon: CheckCircle2, count: itemPaid, active: 'bg-emerald-600 text-white', inactive: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
              ].map(btn => (
                <button
                  key={btn.key}
                  onClick={() => setItemStatusFilter(btn.key)}
                  className={`h-8 px-3 rounded-md text-[11px] font-bold flex items-center gap-1.5 transition-colors ${itemStatusFilter === btn.key ? btn.active : btn.inactive}`}
                >
                  {btn.icon && <btn.icon className="h-3 w-3" />}
                  {btn.label}
                  <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full ${itemStatusFilter === btn.key ? 'bg-white/20' : 'bg-black/5'}`}>
                    {btn.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* ─── Table ─── */}
          <div className="overflow-x-auto rounded-lg border border-gray-200 max-h-[450px] overflow-y-auto">
            <Table>
              <TableHeader className="sticky top-0 z-10">
                <TableRow className="bg-gradient-to-r from-slate-700 to-slate-600 hover:bg-slate-700">
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Date</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Creditor Name</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Item / Extra Charges</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Qty</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Item Total</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Grand Total</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Paid</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Balance</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Status</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Deadline</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredItemCredits.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="text-center py-10 text-gray-400 text-sm">
                      No item credit records match your filter
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredItemCredits.map((item, idx) => {
                    const status = getStatusStyle(item.status, item.isOverdue)
                    const isEven = idx % 2 === 0
                    const grandTotal = item.grandTotal || item.total
                    const grandBalance = item.grandBalance !== undefined ? item.grandBalance : item.balance
                    const paid = item.paid || (item.total - item.balance)
                    const hasExtraCharges = (item.extraChargesTotal || 0) > 0
                    return (
                      <TableRow
                        key={item.id}
                        className={`${isEven ? 'bg-white' : 'bg-gray-50/80'} hover:bg-purple-50/50 transition-colors`}
                      >
                        <TableCell className="text-sm font-medium text-gray-600 py-3">
                          {new Date(item.date).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </TableCell>
                        <TableCell className="text-sm font-bold text-gray-900 py-3">{item.creditorName}</TableCell>
                        <TableCell className="text-sm font-semibold text-gray-700 py-3">
                          <div>{item.itemName}</div>
                          {hasExtraCharges && (
                            <div className="flex flex-wrap gap-1 mt-0.5">
                              {item.extraCharges.map((ec, i) => (
                                <span key={i} className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${ec.chargeType === 'service' ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'}`}>
                                  {ec.chargeType === 'service' ? 'Svc' : 'Cash'}: {formatCurrency(ec.amount)}
                                </span>
                              ))}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-sm text-center py-3 text-gray-600">{item.quantity}</TableCell>
                        <TableCell className="text-sm text-right py-3 text-gray-600">{formatCurrency(item.total)}</TableCell>
                        <TableCell className="text-sm text-right py-3 font-semibold text-gray-800">
                          {formatCurrency(grandTotal)}
                          {hasExtraCharges && (
                            <div className="text-[9px] text-purple-500 font-medium">+{formatCurrency(item.extraChargesTotal)} EC</div>
                          )}
                        </TableCell>
                        <TableCell className="text-sm text-right py-3 text-emerald-600">{formatCurrency(paid)}</TableCell>
                        <TableCell className={`text-sm font-bold text-right py-3 ${getBalanceColor(item.status, item.isOverdue)}`}>
                          {formatCurrency(grandBalance)}
                          {hasExtraCharges && grandBalance !== item.balance && (
                            <div className="text-[9px] font-normal text-orange-500">incl. {formatCurrency(item.extraChargesTotal)} EC</div>
                          )}
                        </TableCell>
                        <TableCell className="text-center py-3">
                          <Badge className={`${status.bg} text-[10px] font-bold border`}>{status.label}</Badge>
                        </TableCell>
                        <TableCell className="text-sm text-center py-3">
                          {item.deadline ? (
                            <span className={item.isOverdue ? 'text-red-600 font-bold' : 'text-gray-600'}>
                              {new Date(item.deadline).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}
                            </span>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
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
      {/* ROW 4: Cash Credit Records (COLLAPSIBLE) */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-teal-200 shadow-md overflow-hidden">
        {/* ─── Collapsible Header ─── */}
        <button
          onClick={() => setCashExpanded(!cashExpanded)}
          className="w-full bg-gradient-to-r from-teal-700 to-teal-600 px-5 py-3 flex items-center justify-between hover:from-teal-800 hover:to-teal-700 transition-colors"
        >
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Wallet className="h-4 w-4 text-teal-200" />
            Cash Credit Records
          </h3>
          <div className="flex items-center gap-3">
            <Badge className="bg-teal-500/20 text-teal-100 border border-teal-500/30 text-[10px]">
              {cashExpanded ? filteredCashCredits.length : allCashCredits.length} records
            </Badge>
            {cashExpanded ? (
              <ChevronUp className="h-4 w-4 text-white/80" />
            ) : (
              <ChevronDown className="h-4 w-4 text-white/80" />
            )}
          </div>
        </button>

        {/* ─── Expanded Content ─── */}
        {cashExpanded && (
          <CardContent className="p-4 space-y-3">
            {/* ─── Filter Bar ─── */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mr-1">Filter:</span>
                {[
                  { key: 'all', label: 'All', count: allCashCredits.length, active: 'bg-gray-800 text-white', inactive: 'bg-gray-100 text-gray-700 hover:bg-gray-200' },
                  { key: 'unpaid', label: 'Unpaid', count: cashUnpaid, active: 'bg-red-600 text-white', inactive: 'bg-red-50 text-red-700 hover:bg-red-100' },
                  { key: 'overdue', label: 'Overdue', icon: AlertTriangle, count: cashOverdue, active: 'bg-orange-600 text-white', inactive: 'bg-orange-50 text-orange-700 hover:bg-orange-100' },
                  { key: 'partial', label: 'Partial', count: cashPartial, active: 'bg-amber-600 text-white', inactive: 'bg-amber-50 text-amber-700 hover:bg-amber-100' },
                  { key: 'paid', label: 'Paid', icon: CheckCircle2, count: cashPaid, active: 'bg-emerald-600 text-white', inactive: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
                ].map(btn => (
                  <button
                    key={btn.key}
                    onClick={() => setCashStatusFilter(btn.key)}
                    className={`h-8 px-3 rounded-md text-[11px] font-bold flex items-center gap-1.5 transition-colors ${cashStatusFilter === btn.key ? btn.active : btn.inactive}`}
                  >
                    {btn.icon && <btn.icon className="h-3 w-3" />}
                    {btn.label}
                    <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full ${cashStatusFilter === btn.key ? 'bg-white/20' : 'bg-black/5'}`}>
                      {btn.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* ─── Table ─── */}
            <div className="overflow-x-auto rounded-lg border border-gray-200 max-h-[450px] overflow-y-auto">
              <Table>
                <TableHeader className="sticky top-0 z-10">
                  <TableRow className="bg-gradient-to-r from-teal-700 to-teal-600 hover:bg-teal-700">
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Date</TableHead>
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Person</TableHead>
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Reason</TableHead>
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Amount</TableHead>
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Paid</TableHead>
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Balance</TableHead>
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Status</TableHead>
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Deadline</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCashCredits.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-10 text-gray-400 text-sm">
                        No cash credit records match your filter
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredCashCredits.map((item, idx) => {
                      const status = getStatusStyle(item.status, item.isOverdue)
                      const isEven = idx % 2 === 0
                      const paid = item.amount - item.balance
                      return (
                        <TableRow
                          key={item.id}
                          className={`${isEven ? 'bg-white' : 'bg-gray-50/80'} hover:bg-teal-50/50 transition-colors`}
                        >
                          <TableCell className="text-sm font-medium text-gray-600 py-3">
                            {new Date(item.date).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}
                          </TableCell>
                          <TableCell className="text-sm font-bold text-gray-900 py-3">{item.creditorName}</TableCell>
                          <TableCell className="text-sm text-gray-600 py-3">{item.reason || '—'}</TableCell>
                          <TableCell className="text-sm text-right py-3 text-gray-600">{formatCurrency(item.amount)}</TableCell>
                          <TableCell className="text-sm text-right py-3 text-emerald-600">{formatCurrency(paid)}</TableCell>
                          <TableCell className={`text-sm font-bold text-right py-3 ${getBalanceColor(item.status, item.isOverdue)}`}>
                            {formatCurrency(item.balance)}
                          </TableCell>
                          <TableCell className="text-center py-3">
                            <Badge className={`${status.bg} text-[10px] font-bold border`}>{status.label}</Badge>
                          </TableCell>
                          <TableCell className="text-sm text-center py-3">
                            {item.deadline ? (
                              <span className={item.isOverdue ? 'text-red-600 font-bold' : 'text-gray-600'}>
                                {new Date(item.deadline).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}
                              </span>
                            ) : (
                              <span className="text-gray-400">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      )
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        )}
      </Card>
    </div>
  )
}
