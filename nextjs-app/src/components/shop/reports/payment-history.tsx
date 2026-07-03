'use client'

import { useEffect, useState, useCallback } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency, formatDate } from '@/lib/auth'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Input } from '@/components/ui/input'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Wallet, ArrowLeft, Calendar, Truck, ArrowDownLeft, Banknote,
  FileSpreadsheet, FileText, Search, DollarSign, Smartphone, Landmark,
} from 'lucide-react'
import { exportToExcel } from '@/lib/excel-utils'
import { cn } from '@/lib/utils'
import { toDateStr, todayStr, getUtcOffsetMinutes } from '@/lib/date-utils'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { toast } from 'sonner'
import { addThankYouFooter, downloadPdfBlob } from '@/lib/pdf-utils'

/* ─── Types ─── */

type PaymentTab = 'supplier' | 'credit' | 'cash_credit'

interface SupplierPaymentRow {
  id: string
  type: 'supplier' | 'stock_purchase'
  date: string
  entityName: string
  description: string
  amount: number
  paymentMode: string
  deductFromSales: boolean
  paymentType?: string
  recordedByName: string
}

interface CreditPaymentRow {
  id: string
  date: string
  creditorName: string
  itemName: string
  amount: number
  paymentMode: string
  recordedByName: string
  extraCharges: Array<{ description: string; amount: number; chargeType: string }>
  extraChargesServiceTotal: number
  extraChargesCashTotal: number
}

interface CashCreditPaymentRow {
  id: string
  date: string
  creditorName: string
  reason: string
  amount: number
  paymentMode: string
  recordedByName: string
}

interface SupplierSummary {
  totalPaid: number
  totalPayments: number
  itemsTotalPaid: number
  itemsPaymentCount: number
  itemsCashTotal: number
  itemsMpesaTotal: number
  itemsBankTotal: number
  shippingTotalPaid: number
  shippingPaymentCount: number
  shippingCashTotal: number
  shippingMpesaTotal: number
  shippingBankTotal: number
}

interface CollectionSummary {
  totalCollected: number
  totalPayments: number
  cashTotal: number
  mpesaTotal: number
  bankTotal: number
}

type PaymentData = {
  payments: SupplierPaymentRow[] | CreditPaymentRow[] | CashCreditPaymentRow[]
  summary: SupplierSummary | CollectionSummary
}

/* ─── Tab Config ─── */

const TAB_CONFIG: Record<PaymentTab, {
  label: string
  icon: React.ReactNode
  color: string // gradient start color
  borderColor: string
  activeBorder: string
  activeBg: string
  activeText: string
  description: string
}> = {
  supplier: {
    label: 'Supplier Payments',
    icon: <Truck className="h-4 w-4" />,
    color: 'from-orange-600 to-orange-500',
    borderColor: 'border-orange-200',
    activeBorder: 'border-orange-500 ring-orange-200',
    activeBg: 'bg-orange-50',
    activeText: 'text-orange-700',
    description: 'Money paid to items suppliers & shipping suppliers',
  },
  credit: {
    label: 'Credit Payments',
    icon: <ArrowDownLeft className="h-4 w-4" />,
    color: 'from-emerald-600 to-emerald-500',
    borderColor: 'border-emerald-200',
    activeBorder: 'border-emerald-500 ring-emerald-200',
    activeBg: 'bg-emerald-50',
    activeText: 'text-emerald-700',
    description: 'Money received from item credit customers',
  },
  cash_credit: {
    label: 'Cash Credit Payments',
    icon: <Banknote className="h-4 w-4" />,
    color: 'from-violet-600 to-violet-500',
    borderColor: 'border-violet-200',
    activeBorder: 'border-violet-500 ring-violet-200',
    activeBg: 'bg-violet-50',
    activeText: 'text-violet-700',
    description: 'Money received from cash credit / loan repayments',
  },
}

const PM_LABELS: Record<string, string> = { cash: 'Cash', mpesa: 'M-Pesa', bank: 'Bank' }
const PM_COLORS: Record<string, string> = {
  cash: 'bg-green-50 text-green-700 border-green-200',
  mpesa: 'bg-teal-50 text-teal-700 border-teal-200',
  bank: 'bg-blue-50 text-blue-700 border-blue-200',
}

/* ═══════════════════════════════════════════════════════════════════════ */

export function PaymentHistory() {
  const { currentShop, user, setShopPage } = useAppStore()
  const shopId = currentShop?.id || user?.shopId

  const [activeTab, setActiveTab] = useState<PaymentTab>('supplier')
  const [data, setData] = useState<PaymentData | null>(null)
  const [loading, setLoading] = useState(true)

  // Date filters
  const [datePeriod, setDatePeriod] = useState('today')
  const [customDateFrom, setCustomDateFrom] = useState(() => toDateStr(new Date(new Date().getFullYear(), new Date().getMonth(), 1)))
  const [customDateTo, setCustomDateTo] = useState(() => todayStr())

  // Search
  const [search, setSearch] = useState('')

  // Supplier type filter
  const [supplierTypeFilter, setSupplierTypeFilter] = useState<'all' | 'items' | 'shipping'>('all')

  // ─── Date helpers (using shared utilities) ───
  const getDateRange = (period: string, from?: string, to?: string) => {
    const now = new Date()
    switch (period) {
      case 'today': { const d = toDateStr(now); return { dateFrom: d, dateTo: d } }
      case 'yesterday': { const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1); return { dateFrom: toDateStr(y), dateTo: toDateStr(y) } }
      case 'this_week': { const day = now.getDay(); const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((day + 6) % 7)); return { dateFrom: toDateStr(mon), dateTo: toDateStr(now) } }
      case 'last_week': { const day = now.getDay(); const thisMon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((day + 6) % 7)); const lastMon = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - 7); const lastSun = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - 1); return { dateFrom: toDateStr(lastMon), dateTo: toDateStr(lastSun) } }
      case 'this_month': { const f = new Date(now.getFullYear(), now.getMonth(), 1); return { dateFrom: toDateStr(f), dateTo: toDateStr(now) } }
      case 'last_month': { const f = new Date(now.getFullYear(), now.getMonth() - 1, 1); const l = new Date(now.getFullYear(), now.getMonth(), 0); return { dateFrom: toDateStr(f), dateTo: toDateStr(l) } }
      case 'this_year': return { dateFrom: `${now.getFullYear()}-01-01`, dateTo: toDateStr(now) }
      case 'last_year': return { dateFrom: `${now.getFullYear() - 1}-01-01`, dateTo: `${now.getFullYear() - 1}-12-31` }
      case 'custom': return { dateFrom: from || toDateStr(now), dateTo: to || toDateStr(now) }
      default: return { dateFrom: toDateStr(now), dateTo: toDateStr(now) }
    }
  }

  const { dateFrom, dateTo } = getDateRange(datePeriod, customDateFrom, customDateTo)

  // ─── Fetch data ───
  const fetchData = useCallback(async () => {
    if (!shopId) return
    setLoading(true)
    try {
      const utcOffset = String(-getUtcOffsetMinutes())
      const params = new URLSearchParams({
        shopId,
        utcOffset,
        dateFrom,
        dateTo,
        tab: activeTab,
      })
      const res = await fetch(`/api/shop/reports/payments?${params}`)
      if (res.ok) {
        const json = await res.json()
        setData(json.data || null)
      }
    } catch { /* */ } finally {
      setLoading(false)
    }
  }, [shopId, dateFrom, dateTo, activeTab])

  useEffect(() => { fetchData() }, [fetchData])
  useEffect(() => {
    const h = () => fetchData()
    window.addEventListener('shop-refresh', h)
    return () => window.removeEventListener('shop-refresh', h)
  }, [fetchData])

  // ─── Filtered rows ───
  const payments = (data?.payments || []) as any[]
  const filteredPayments = (() => {
    let result = payments
    // Supplier type filter
    if (activeTab === 'supplier' && supplierTypeFilter !== 'all') {
      result = result.filter((p: any) => p.paymentType === supplierTypeFilter)
    }
    // Search filter
    if (search.trim()) {
      const searchLower = search.toLowerCase()
      result = result.filter((p: any) => {
        if (activeTab === 'supplier') {
          return (
            p.entityName?.toLowerCase().includes(searchLower) ||
            p.description?.toLowerCase().includes(searchLower) ||
            p.recordedByName?.toLowerCase().includes(searchLower)
          )
        } else if (activeTab === 'credit') {
          return (
            p.creditorName?.toLowerCase().includes(searchLower) ||
            p.itemName?.toLowerCase().includes(searchLower) ||
            p.recordedByName?.toLowerCase().includes(searchLower)
          )
        } else {
          return (
            p.creditorName?.toLowerCase().includes(searchLower) ||
            p.reason?.toLowerCase().includes(searchLower) ||
            p.recordedByName?.toLowerCase().includes(searchLower)
          )
        }
      })
    }
    return result
  })()

  const summary = data?.summary as any

  // ─── Export ───
  const exportExcel = () => {
    if (!data) return
    const rows = filteredPayments as any[]
    let wsData: any[] = []
    if (activeTab === 'supplier') {
      wsData = rows.map((r: any) => ({
        Date: formatDate(r.date),
        'Supplier/Source': r.entityName,
        Description: r.description,
        'Type': r.paymentType === 'shipping' ? 'Shipping' : 'Items',
        Amount: r.amount,
        'Payment Mode': PM_LABELS[r.paymentMode] || r.paymentMode,
        'Recorded By': r.recordedByName || '-',
      }))
    } else if (activeTab === 'credit') {
      wsData = rows.map((r: any) => ({
        Date: formatDate(r.date),
        'Customer Name': r.creditorName,
        'Item Name': r.itemName,
        Amount: r.amount,
        'Payment Mode': PM_LABELS[r.paymentMode] || r.paymentMode,
        'Recorded By': r.recordedByName || '-',
      }))
    } else {
      wsData = rows.map((r: any) => ({
        Date: formatDate(r.date),
        'Customer Name': r.creditorName,
        Reason: r.reason,
        Amount: r.amount,
        'Payment Mode': PM_LABELS[r.paymentMode] || r.paymentMode,
        'Recorded By': r.recordedByName || '-',
      }))
    }
    exportToExcel({
      data: wsData,
      sheetName: TAB_CONFIG[activeTab].label,
      filename: `payment_history_${activeTab}`,
    })
  }

  const exportPDF = () => {
    if (!data) return
    try {
      const id = toast.loading('Generating PDF...')
      const rows = filteredPayments as any[]
      const doc = new jsPDF()
      doc.setFontSize(16)
      doc.text(`${TAB_CONFIG[activeTab].label} History`, 14, 22)
      doc.setFontSize(10)
      doc.text(`${currentShop?.name || 'Shop'} | ${dateFrom} to ${dateTo}`, 14, 30)

      let headers: string[] = []
      let bodyData: any[][] = []

      if (activeTab === 'supplier') {
        headers = ['Date', 'Supplier', 'Description', 'Amount', 'Mode', 'By']
        bodyData = rows.map((r: any) => [formatDate(r.date), r.entityName, r.description?.slice(0, 40), formatCurrency(r.amount), PM_LABELS[r.paymentMode] || r.paymentMode, r.recordedByName || '-'])
      } else if (activeTab === 'credit') {
        headers = ['Date', 'Customer', 'Item', 'Amount', 'Mode', 'By']
        bodyData = rows.map((r: any) => [formatDate(r.date), r.creditorName, r.itemName, formatCurrency(r.amount), PM_LABELS[r.paymentMode] || r.paymentMode, r.recordedByName || '-'])
      } else {
        headers = ['Date', 'Customer', 'Reason', 'Amount', 'Mode', 'By']
        bodyData = rows.map((r: any) => [formatDate(r.date), r.creditorName, r.reason, formatCurrency(r.amount), PM_LABELS[r.paymentMode] || r.paymentMode, r.recordedByName || '-'])
      }

      autoTable(doc, {
        startY: 36,
        head: [headers],
        body: bodyData,
      })
      addThankYouFooter(doc, { isAutoTable: true, lastAutoTableFinalY: (doc as any).lastAutoTable?.finalY })
      const pdfBlob = doc.output('blob')
      downloadPdfBlob(pdfBlob, `payment_history_${activeTab}.pdf`)
      toast.success('PDF downloaded successfully', { id })
    } catch {
      toast.error('Failed to generate PDF. Please try again.')
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════ */

  if (loading && !data) {
    return (
      <div className="p-4 lg:p-6 space-y-5">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-16" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[...Array(2)].map((_, i) => <Skeleton key={i} className="h-52" />)}
        </div>
        <Skeleton className="h-[400px]" />
      </div>
    )
  }

  const isSupplier = activeTab === 'supplier'
  const isInflow = activeTab === 'credit' || activeTab === 'cash_credit'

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
            <Wallet className="h-5 w-5 text-orange-500" />
            Payment History
          </h1>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {/* Date Filter */}
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-gray-500" />
            <Select value={datePeriod} onValueChange={setDatePeriod}>
              <SelectTrigger className="h-9 w-[160px] border-2 border-orange-400 text-sm font-semibold focus:ring-orange-200">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="today">Today</SelectItem>
                <SelectItem value="yesterday">Yesterday</SelectItem>
                <SelectItem value="this_week">This Week</SelectItem>
                <SelectItem value="last_week">Last Week</SelectItem>
                <SelectItem value="this_month">This Month</SelectItem>
                <SelectItem value="last_month">Last Month</SelectItem>
                <SelectItem value="this_year">This Year</SelectItem>
                <SelectItem value="last_year">Last Year</SelectItem>
                <SelectItem value="custom">Custom Date</SelectItem>
              </SelectContent>
            </Select>
            {datePeriod === 'custom' && (
              <>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-semibold text-gray-500 uppercase">From</span>
                  <input type="date" value={customDateFrom} onChange={(e) => setCustomDateFrom(e.target.value)}
                    className="h-9 px-3 text-sm border-2 border-gray-300 rounded-md focus:border-orange-500" />
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-semibold text-gray-500 uppercase">To</span>
                  <input type="date" value={customDateTo} onChange={(e) => setCustomDateTo(e.target.value)}
                    className="h-9 px-3 text-sm border-2 border-gray-300 rounded-md focus:border-orange-500" />
                </div>
              </>
            )}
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
      {/* Row 2: 3 Tab Buttons ─── */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-slate-200 shadow-md overflow-hidden">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(Object.keys(TAB_CONFIG) as PaymentTab[]).map((tab) => {
              const config = TAB_CONFIG[tab]
              const isActive = activeTab === tab
              const tabCount = tab === 'supplier'
                ? (summary as SupplierSummary)?.totalPayments || 0
                : (summary as CollectionSummary)?.totalPayments || 0

              return (
                <button
                  key={tab}
                  onClick={() => { setActiveTab(tab); setData(null); setSearch(''); setSupplierTypeFilter('all') }}
                  className={cn(
                    'relative flex items-center gap-3 rounded-xl border-2 px-5 py-4 transition-all duration-200 text-left',
                    isActive
                      ? `${config.activeBorder} ${config.activeBg} ${config.activeText} ring-2 shadow-lg`
                      : `${config.borderColor} bg-white text-gray-600 hover:bg-gray-50 hover:shadow-md`
                  )}
                >
                  <div className={cn(
                    'flex h-10 w-10 items-center justify-center rounded-lg shrink-0',
                    isActive ? `bg-gradient-to-br ${config.color} text-white` : 'bg-gray-100 text-gray-500'
                  )}>
                    {config.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={cn('text-sm font-bold leading-tight', isActive ? config.activeText : 'text-gray-800')}>
                      {config.label}
                    </p>
                    <p className="text-[11px] text-gray-400 mt-0.5 truncate">
                      {config.description}
                    </p>
                  </div>
                  {isActive && (
                    <Badge className={cn(
                      'shrink-0 text-[10px] font-bold border',
                      tab === 'supplier' ? 'bg-orange-100 text-orange-700 border-orange-300' :
                      tab === 'credit' ? 'bg-emerald-100 text-emerald-700 border-emerald-300' :
                      'bg-violet-100 text-violet-700 border-violet-300'
                    )}>
                      {tabCount} {tabCount === 1 ? 'record' : 'records'}
                    </Badge>
                  )}
                </button>
              )
            })}
          </div>
        </CardContent>
      </Card>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* Row 3: Summary Cards ─── */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[...Array(2)].map((_, i) => <Skeleton key={i} className="h-52" />)}
        </div>
      ) : isSupplier ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Items Payment Card */}
          <Card className="border-2 border-orange-200 shadow-md overflow-hidden">
            <div className="bg-gradient-to-r from-orange-600 to-orange-500 px-5 py-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                  <Truck className="h-3.5 w-3.5" /> Items Payments
                </h3>
                <Badge className="bg-white/20 text-white border border-white/30 text-[10px] font-bold">
                  {(summary as SupplierSummary)?.itemsPaymentCount || 0} payments
                </Badge>
              </div>
            </div>
            <CardContent className="p-5">
              <div className="text-center mb-4">
                <p className="text-3xl font-extrabold text-orange-700">{formatCurrency((summary as SupplierSummary)?.itemsTotalPaid || 0)}</p>
                <p className="text-[11px] text-gray-500 mt-1">Total Items Paid</p>
              </div>
              <div className="border-t border-orange-100 pt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-600 flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-green-500" /> Cash
                  </span>
                  <span className="text-sm font-bold text-green-700">{formatCurrency((summary as SupplierSummary)?.itemsCashTotal || 0)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-600 flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-teal-500" /> M-Pesa
                  </span>
                  <span className="text-sm font-bold text-teal-700">{formatCurrency((summary as SupplierSummary)?.itemsMpesaTotal || 0)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-600 flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-blue-500" /> Bank
                  </span>
                  <span className="text-sm font-bold text-blue-700">{formatCurrency((summary as SupplierSummary)?.itemsBankTotal || 0)}</span>
                </div>
              </div>
            </CardContent>
          </Card>
          {/* Shipping Cost Payment Card */}
          <Card className="border-2 border-sky-200 shadow-md overflow-hidden">
            <div className="bg-gradient-to-r from-sky-600 to-sky-500 px-5 py-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                  <Truck className="h-3.5 w-3.5" /> Shipping Cost Payments
                </h3>
                <Badge className="bg-white/20 text-white border border-white/30 text-[10px] font-bold">
                  {(summary as SupplierSummary)?.shippingPaymentCount || 0} payments
                </Badge>
              </div>
            </div>
            <CardContent className="p-5">
              <div className="text-center mb-4">
                <p className="text-3xl font-extrabold text-sky-700">{formatCurrency((summary as SupplierSummary)?.shippingTotalPaid || 0)}</p>
                <p className="text-[11px] text-gray-500 mt-1">Total Shipping Paid</p>
              </div>
              <div className="border-t border-sky-100 pt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-600 flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-green-500" /> Cash
                  </span>
                  <span className="text-sm font-bold text-green-700">{formatCurrency((summary as SupplierSummary)?.shippingCashTotal || 0)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-600 flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-teal-500" /> M-Pesa
                  </span>
                  <span className="text-sm font-bold text-teal-700">{formatCurrency((summary as SupplierSummary)?.shippingMpesaTotal || 0)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-600 flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-blue-500" /> Bank
                  </span>
                  <span className="text-sm font-bold text-blue-700">{formatCurrency((summary as SupplierSummary)?.shippingBankTotal || 0)}</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {/* Total Collected */}
          <Card className={cn('border-2 shadow-md overflow-hidden',
            activeTab === 'credit' ? 'border-emerald-200' : 'border-violet-200'
          )}>
            <div className={cn('bg-gradient-to-r px-4 py-2.5',
              activeTab === 'credit' ? 'from-emerald-600 to-emerald-500' : 'from-violet-600 to-violet-500'
            )}>
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                <DollarSign className="h-3.5 w-3.5" /> Total Collected
              </h3>
            </div>
            <CardContent className="p-4 text-center">
              <p className={cn('text-2xl font-extrabold',
                activeTab === 'credit' ? 'text-emerald-700' : 'text-violet-700'
              )}>{formatCurrency((summary as CollectionSummary)?.totalCollected || 0)}</p>
              <p className="text-[10px] text-gray-500 mt-1">{(summary as CollectionSummary)?.totalPayments || 0} payments</p>
            </CardContent>
          </Card>
          {/* Cash */}
          <Card className="border-2 border-green-200 shadow-md overflow-hidden">
            <div className="bg-gradient-to-r from-green-600 to-green-500 px-4 py-2.5">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                <Banknote className="h-3.5 w-3.5" /> Cash
              </h3>
            </div>
            <CardContent className="p-4 text-center">
              <p className="text-2xl font-extrabold text-green-700">{formatCurrency((summary as CollectionSummary)?.cashTotal || 0)}</p>
              <p className="text-[10px] text-gray-500 mt-1">Received in cash</p>
            </CardContent>
          </Card>
          {/* M-Pesa */}
          <Card className="border-2 border-teal-200 shadow-md overflow-hidden">
            <div className="bg-gradient-to-r from-teal-600 to-teal-500 px-4 py-2.5">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                <Smartphone className="h-3.5 w-3.5" /> M-Pesa
              </h3>
            </div>
            <CardContent className="p-4 text-center">
              <p className="text-2xl font-extrabold text-teal-700">{formatCurrency((summary as CollectionSummary)?.mpesaTotal || 0)}</p>
              <p className="text-[10px] text-gray-500 mt-1">Received via M-Pesa</p>
            </CardContent>
          </Card>
          {/* Bank */}
          <Card className="border-2 border-blue-200 shadow-md overflow-hidden">
            <div className="bg-gradient-to-r from-blue-600 to-blue-500 px-4 py-2.5">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                <Landmark className="h-3.5 w-3.5" /> Bank
              </h3>
            </div>
            <CardContent className="p-4 text-center">
              <p className="text-2xl font-extrabold text-blue-700">{formatCurrency((summary as CollectionSummary)?.bankTotal || 0)}</p>
              <p className="text-[10px] text-gray-500 mt-1">Received via bank</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* Row 4: Records Table ─── */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-slate-200 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-slate-800 to-slate-700 px-5 py-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Wallet className="h-4 w-4 text-orange-400" />
            {isSupplier ? 'Supplier Payment Records' : activeTab === 'credit' ? 'Credit Payment Records' : 'Cash Credit Payment Records'}
          </h3>
          <div className="flex items-center gap-3">
            {/* Supplier Type Filter */}
            {isSupplier && (
              <Select value={supplierTypeFilter} onValueChange={(v) => setSupplierTypeFilter(v as 'all' | 'items' | 'shipping')}>
                <SelectTrigger className="h-8 w-[140px] bg-white/10 border-white/20 text-white text-xs font-semibold">
                  <Truck className="h-3 w-3 mr-1 opacity-70" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="items">Items Supplier</SelectItem>
                  <SelectItem value="shipping">Shipping Supplier</SelectItem>
                </SelectContent>
              </Select>
            )}
            {/* Search */}
            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <Input
                placeholder="Search..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 w-[180px] pl-8 bg-white/10 border-white/20 text-white text-xs placeholder:text-gray-400"
              />
            </div>
            <Badge className={cn(
              'text-[10px] border',
              activeTab === 'supplier' ? 'bg-orange-500/20 text-orange-300 border-orange-500/30' :
              activeTab === 'credit' ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' :
              'bg-violet-500/20 text-violet-300 border-violet-500/30'
            )}>
              {filteredPayments.length} records
            </Badge>
          </div>
        </div>
        <CardContent className="p-4">
          <div className="overflow-x-auto rounded-lg border border-gray-200">
            <Table>
              <TableHeader>
                <TableRow className="bg-gradient-to-r from-slate-700 to-slate-600 hover:bg-slate-700">
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Date</TableHead>

                  {isSupplier && (
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Supplier / Source</TableHead>
                  )}
                  {isSupplier && (
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Description</TableHead>
                  )}
                  {isSupplier && (
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Type</TableHead>
                  )}

                  {!isSupplier && activeTab === 'credit' && (
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Customer</TableHead>
                  )}
                  {!isSupplier && activeTab === 'credit' && (
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Item Name</TableHead>
                  )}

                  {!isSupplier && activeTab === 'cash_credit' && (
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Customer</TableHead>
                  )}
                  {!isSupplier && activeTab === 'cash_credit' && (
                    <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Reason</TableHead>
                  )}

                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Amount</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Payment Mode</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Recorded By</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPayments.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={isSupplier ? 8 : 6} className="text-center py-12 text-gray-400 text-sm">
                      <Wallet className="h-10 w-10 mx-auto mb-2 opacity-30" />
                      No payment records found for this period
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredPayments.map((row: any, idx: number) => {
                    const isEven = idx % 2 === 0
                    return (
                      <TableRow key={row.id} className={cn(
                        isEven ? 'bg-white' : 'bg-gray-50',
                        isSupplier ? 'hover:bg-orange-50/50' :
                        activeTab === 'credit' ? 'hover:bg-emerald-50/50' :
                        'hover:bg-violet-50/50',
                        'transition-colors'
                      )}>
                        <TableCell className="text-sm font-medium text-gray-700 py-3">
                          {formatDate(row.date)}
                        </TableCell>

                        {/* Supplier columns */}
                        {isSupplier && (
                          <TableCell className="text-sm font-bold text-gray-900 py-3">{row.entityName}</TableCell>
                        )}
                        {isSupplier && (
                          <TableCell className="text-sm text-gray-600 py-3 max-w-[200px] truncate">{row.description}</TableCell>
                        )}
                        {isSupplier && (
                          <TableCell className="text-center py-3">
                            <Badge className={cn(
                              'text-[10px] font-bold border',
                              row.paymentType === 'shipping'
                                ? 'bg-sky-100 text-sky-700 border-sky-200'
                                : 'bg-orange-100 text-orange-700 border-orange-200'
                            )}>
                              {row.paymentType === 'shipping' ? 'Shipping' : 'Items'}
                            </Badge>
                          </TableCell>
                        )}

                        {/* Credit columns */}
                        {!isSupplier && activeTab === 'credit' && (
                          <TableCell className="text-sm font-bold text-gray-900 py-3">{row.creditorName}</TableCell>
                        )}
                        {!isSupplier && activeTab === 'credit' && (
                          <TableCell className="text-sm text-gray-600 py-3">
                            <div>{row.itemName}</div>
                            {row.extraCharges && row.extraCharges.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-0.5">
                                {row.extraCharges.map((ec: any, i: number) => (
                                  <span key={i} className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${ec.chargeType === 'service' ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'}`}>
                                    {ec.chargeType === 'service' ? 'Svc' : 'Cash'}: {formatCurrency(ec.amount)}
                                  </span>
                                ))}
                              </div>
                            )}
                          </TableCell>
                        )}

                        {/* Cash Credit columns */}
                        {!isSupplier && activeTab === 'cash_credit' && (
                          <TableCell className="text-sm font-bold text-gray-900 py-3">{row.creditorName}</TableCell>
                        )}
                        {!isSupplier && activeTab === 'cash_credit' && (
                          <TableCell className="text-sm text-gray-600 py-3">{row.reason}</TableCell>
                        )}

                        {/* Amount — color coded by direction */}
                        <TableCell className={cn(
                          'text-sm font-bold text-right py-3',
                          isSupplier ? 'text-red-600' : 'text-emerald-600'
                        )}>
                          {isSupplier ? '-' : '+'}{formatCurrency(row.amount)}
                        </TableCell>

                        {/* Payment Mode */}
                        <TableCell className="text-center py-3">
                          <Badge className={cn('text-[10px] font-bold border', PM_COLORS[row.paymentMode] || 'bg-gray-100 text-gray-700 border-gray-200')}>
                            {PM_LABELS[row.paymentMode] || row.paymentMode}
                          </Badge>
                        </TableCell>

                        {/* Recorded By */}
                        <TableCell className="text-sm text-gray-500 py-3">{row.recordedByName || '-'}</TableCell>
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
