'use client'

import { useEffect, useState, useCallback, useMemo } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency } from '@/lib/auth'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  ArrowLeft, Package, Wallet, TrendingUp, DollarSign, Calendar,
  FileSpreadsheet, FileText, Search, Clock, AlertTriangle,
  XCircle, PackageCheck, PackageOpen, HourglassIcon, Skull, ArrowDown, ArrowUp,
} from 'lucide-react'
import { exportToExcel } from '@/lib/excel-utils'
import { toast } from 'sonner'
import { createReportDoc, addKPICards, addTableSection, addSectionBanner, finalizeReport } from '@/lib/pdf-utils'

/* ─── Types ─── */

interface StockItem {
  id: string
  name: string
  quantity: number
  buyingPrice: number
  sellingPrice: number
  threshold: number
  dateAdded: string
  expiryDate: string | null
  stockValue: number
  retailValue: number
  totalSold: number
}

interface OldStockItem {
  id: string
  name: string
  buyingPrice: number
  sellingPrice: number
  quantity: number
  threshold: number
  dateAdded: string
  totalSold: number
  totalOriginally: number
  sellRate: number
  daysSinceAdded: number
  category: 'critical' | 'slow'
}

interface StockReportData {
  stockDistribution: StockItem[]
  summary: {
    totalItems: number
    totalQuantity: number
    totalStockValue: number
    totalSaleValue: number
    profitEstimate: number
    lowStockCount: number
  }
  oldStockItems: OldStockItem[]
}

/* ═══════════════════════════════════════════════════════════════════════ */

export function StockReport() {
  const { currentShop, user, setShopPage } = useAppStore()
  const shopId = currentShop?.id || user?.shopId

  const [data, setData] = useState<StockReportData | null>(null)
  const [loading, setLoading] = useState(true)

  // ─── Filters ───
  const [addedPeriod, setAddedPeriod] = useState('all_time')
  const [addedFrom, setAddedFrom] = useState('')
  const [addedTo, setAddedTo] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest')
  const [searchQuery, setSearchQuery] = useState('')

  const toLocalDateStr = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

  const getAddedRange = () => {
    const now = new Date()
    switch (addedPeriod) {
      case 'today': { const d = toLocalDateStr(now); return { from: d, to: d } }
      case 'yesterday': { const yd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1); return { from: toLocalDateStr(yd), to: toLocalDateStr(yd) } }
      case 'this_week': { const day = now.getDay(); const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((day + 6) % 7)); return { from: toLocalDateStr(mon), to: toLocalDateStr(now) } }
      case 'last_week': { const day = now.getDay(); const thisMon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((day + 6) % 7)); const lastMon = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - 7); const lastSun = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - 1); return { from: toLocalDateStr(lastMon), to: toLocalDateStr(lastSun) } }
      case 'this_month': { const first = new Date(now.getFullYear(), now.getMonth(), 1); return { from: toLocalDateStr(first), to: toLocalDateStr(now) } }
      case 'last_month': { const first = new Date(now.getFullYear(), now.getMonth() - 1, 1); const last = new Date(now.getFullYear(), now.getMonth(), 0); return { from: toLocalDateStr(first), to: toLocalDateStr(last) } }
      case 'custom': return { from: addedFrom || '', to: addedTo || '' }
      default: return { from: '', to: '' }
    }
  }

  // ─── Fetch ───
  const fetchData = useCallback(async () => {
    if (!shopId) return
    setLoading(true)
    try {
      const res = await fetch(`/api/shop/reports/stock?shopId=${shopId}`)
      if (res.ok) {
        const json = await res.json()
        setData(json.data || json)
      }
    } catch { /* */ } finally { setLoading(false) }
  }, [shopId])

  useEffect(() => { fetchData() }, [fetchData])
  useEffect(() => {
    const h = () => fetchData()
    window.addEventListener('shop-refresh', h)
    return () => window.removeEventListener('shop-refresh', h)
  }, [fetchData])

  // ─── Filtered + sorted stock ───
  const filteredStock = useMemo(() => {
    let items = [...(data?.stockDistribution || [])]
    const range = getAddedRange()

    // When Added filter
    if (range.from || range.to) {
      items = items.filter(item => {
        const d = item.dateAdded.substring(0, 10)
        if (range.from && d < range.from) return false
        if (range.to && d > range.to) return false
        return true
      })
    }

    // Status filter
    const now = new Date()
    items = items.filter(item => {
      switch (statusFilter) {
        case 'in_stock': return item.quantity > item.threshold
        case 'low': return item.quantity > 0 && item.quantity <= item.threshold
        case 'out': return item.quantity === 0
        case 'expired': return item.expiryDate && new Date(item.expiryDate) < now
        case 'expiring': {
          if (!item.expiryDate) return false
          const daysLeft = Math.ceil((new Date(item.expiryDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
          return daysLeft > 0 && daysLeft <= 30
        }
        default: return true
      }
    })

    // Search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      items = items.filter(item => item.name.toLowerCase().includes(q))
    }

    // Sort
    items.sort((a, b) => {
      const da = new Date(a.dateAdded).getTime()
      const db2 = new Date(b.dateAdded).getTime()
      return sortOrder === 'newest' ? db2 - da : da - db2
    })

    return items
  }, [data?.stockDistribution, addedPeriod, addedFrom, addedTo, statusFilter, sortOrder, searchQuery])

  // ─── Summary values ───
  const totalStockValue = data?.summary?.totalStockValue || 0
  const totalSaleValue = data?.summary?.totalSaleValue || 0
  const profitEstimate = data?.summary?.profitEstimate || 0
  const totalItems = data?.summary?.totalItems || 0
  const lowStockCount = data?.summary?.lowStockCount || 0
  const outOfStockCount = (data?.stockDistribution || []).filter(s => s.quantity === 0).length
  const expiredCount = (data?.stockDistribution || []).filter(s => s.expiryDate && new Date(s.expiryDate) < new Date()).length
  const expiringCount = (data?.stockDistribution || []).filter(s => {
    if (!s.expiryDate) return false
    const daysLeft = Math.ceil((new Date(s.expiryDate).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))
    return daysLeft > 0 && daysLeft <= 30
  }).length

  const oldStockItems = data?.oldStockItems || []
  const slowMoving = oldStockItems.filter(s => s.category === 'slow')
  const criticalStock = oldStockItems.filter(s => s.category === 'critical')

  // ─── Helper: status + expiry info ───
  const getItemStatus = (item: StockItem) => {
    if (item.quantity === 0) return { label: 'Out of Stock', color: '#ef4444', bg: 'bg-red-50 text-red-700 border-red-200' }
    if (item.expiryDate && new Date(item.expiryDate) < new Date()) return { label: 'Expired', color: '#ef4444', bg: 'bg-red-50 text-red-700 border-red-200' }
    if (item.quantity <= item.threshold) return { label: 'Low Stock', color: '#f59e0b', bg: 'bg-amber-50 text-amber-700 border-amber-200' }
    if (item.expiryDate) {
      const daysLeft = Math.ceil((new Date(item.expiryDate).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))
      if (daysLeft > 0 && daysLeft <= 30) return { label: 'Expiring Soon', color: '#f97316', bg: 'bg-orange-50 text-orange-700 border-orange-200' }
    }
    return { label: 'In Stock', color: '#10b981', bg: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
  }

  const getExpiryBadge = (item: StockItem) => {
    if (!item.expiryDate) return null
    const daysLeft = Math.ceil((new Date(item.expiryDate).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))
    if (daysLeft < 0) return { text: `${Math.abs(daysLeft)}d ago`, bg: 'bg-red-100 text-red-700' }
    if (daysLeft <= 7) return { text: `${daysLeft}d left`, bg: 'bg-red-100 text-red-700' }
    if (daysLeft <= 30) return { text: `${daysLeft}d left`, bg: 'bg-orange-100 text-orange-700' }
    return { text: `${daysLeft}d left`, bg: 'bg-gray-100 text-gray-600' }
  }

  // ─── Export ───
  const exportExcel = () => {
    if (!data) return
    exportToExcel({
      data: filteredStock.map((s) => ({
        'Date Added': new Date(s.dateAdded).toLocaleDateString('en-KE'),
        Name: s.name,
        'Buying Price': s.buyingPrice,
        'Selling Price': s.sellingPrice,
        Quantity: s.quantity,
        Threshold: s.threshold,
        'Stock Value': s.stockValue,
        'Sale Value': s.retailValue,
        Status: getItemStatus(s).label,
      })),
      sheetName: 'Stock Report',
      filename: 'stock_report',
    })
  }

  const exportPDF = () => {
    if (!data) return
    const toastId = toast.loading('Generating PDF...')
    try {
      const doc = createReportDoc('Stock Report', 'Current Inventory Status')

      // ─── Row 1: Value Cards (matches in-page Row 2) ───
      let y = addKPICards(doc, 40, [
        { label: 'Stock Value', value: formatCurrency(totalStockValue), color: [59, 130, 246], sublabel: `Buying Price × Qty · ${totalItems} items` },
        { label: 'Sale Value', value: formatCurrency(totalSaleValue), color: [16, 185, 129], sublabel: 'Selling Price × Qty' },
        { label: 'Profit Estimate', value: formatCurrency(profitEstimate), color: profitEstimate >= 0 ? [20, 184, 166] : [220, 38, 38], sublabel: 'Sale Value − Stock Value' },
      ])

      // ─── Row 2: Stock Status Summary (matches in-page filter counts) ───
      y = addSectionBanner(doc, y + 2, 'Stock Status Overview', [30, 41, 59])
      y = addKPICards(doc, y + 2, [
        { label: 'In Stock', value: String(totalItems - lowStockCount - outOfStockCount), color: [16, 185, 129] },
        { label: 'Low Stock', value: String(lowStockCount), color: [245, 158, 11] },
        { label: 'Out of Stock', value: String(outOfStockCount), color: [220, 38, 38] },
        { label: 'Expired', value: String(expiredCount), color: [239, 68, 68] },
        { label: 'Expiring Soon', value: String(expiringCount), color: [249, 115, 22] },
      ])

      // ─── Row 3: Old Stock Summary (matches in-page Old Stock card) ───
      if (oldStockItems.length > 0) {
        y = addSectionBanner(doc, y + 4, 'Old Stock (Dead Slow)', [217, 119, 6])
        y = addKPICards(doc, y + 2, [
          { label: 'Slow Moving', value: `${slowMoving.length} items`, color: [245, 158, 11], sublabel: '3+ months, sold <40%' },
          { label: 'Critical', value: `${criticalStock.length} items`, color: [220, 38, 38], sublabel: '6+ months, sold <80%' },
        ])

        // Small summary table for critical/slow items
        const allOld = [...slowMoving.slice(0, 5), ...criticalStock.slice(0, 5)]
        if (allOld.length > 0) {
          y = addTableSection(doc, y + 4,
            ['Item Name', 'Days in Stock', 'Qty Remained', 'Qty Sold', 'Sell Rate', 'Stock Value'],
            allOld.map(item => [
              item.name,
              `${item.daysSinceAdded}d`,
              String(item.quantity),
              String(item.totalSold),
              `${item.sellRate}%`,
              formatCurrency(item.quantity * item.buyingPrice),
            ]),
            'Old Stock Items (Top 10)'
          )
        }
      }

      finalizeReport(doc, 'stock_report.pdf')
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
        <Skeleton className="h-12" />
        <Skeleton className="h-[400px]" />
        <Skeleton className="h-[300px]" />
      </div>
    )
  }

  /* ═══════════════════════════════════════════════════════════════════════ */

  return (
    <div className="p-4 lg:p-6 space-y-5">

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ROW 1: Header — Back, Title, When Added filter, Export */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setShopPage('home')} className="h-9 w-9">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Package className="h-5 w-5 text-purple-500" />
            Stock Report
          </h1>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {/* When Added filter */}
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-gray-500" />
            <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">When Added</span>
            <Select value={addedPeriod} onValueChange={setAddedPeriod}>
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
            {addedPeriod === 'custom' && (
              <>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-semibold text-gray-500 uppercase">From</span>
                  <input type="date" value={addedFrom} onChange={(e) => setAddedFrom(e.target.value)}
                    className="h-9 px-3 text-sm border-2 border-gray-300 rounded-md focus:border-purple-500" />
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-semibold text-gray-500 uppercase">To</span>
                  <input type="date" value={addedTo} onChange={(e) => setAddedTo(e.target.value)}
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
      {/* ROW 2: Three Value Cards */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

        {/* Stock Value (Buying × Qty) */}
        <Card className="border-2 border-blue-200 shadow-md overflow-hidden">
          <div className="bg-gradient-to-r from-blue-600 to-blue-500 px-5 py-3">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Wallet className="h-4 w-4" />
              Stock Value
            </h3>
          </div>
          <CardContent className="p-5 text-center">
            <p className="text-3xl font-extrabold text-blue-700">{formatCurrency(totalStockValue)}</p>
            <p className="text-xs text-gray-500 mt-1">Buying Price × Qty ({totalItems} items)</p>
          </CardContent>
        </Card>

        {/* Sale Value (Selling × Qty) */}
        <Card className="border-2 border-emerald-200 shadow-md overflow-hidden">
          <div className="bg-gradient-to-r from-emerald-600 to-emerald-500 px-5 py-3">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <TrendingUp className="h-4 w-4" />
              Sale Value
            </h3>
          </div>
          <CardContent className="p-5 text-center">
            <p className="text-3xl font-extrabold text-emerald-700">{formatCurrency(totalSaleValue)}</p>
            <p className="text-xs text-gray-500 mt-1">Selling Price × Qty</p>
          </CardContent>
        </Card>

        {/* Profit Estimate */}
        <Card className={`border-2 shadow-md overflow-hidden ${profitEstimate >= 0 ? 'border-teal-200' : 'border-red-200'}`}>
          <div className={`bg-gradient-to-r ${profitEstimate >= 0 ? 'from-teal-600 to-teal-500' : 'from-red-600 to-red-500'} px-5 py-3`}>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <DollarSign className="h-4 w-4" />
              Profit Estimate
            </h3>
          </div>
          <CardContent className="p-5 text-center">
            <p className={`text-3xl font-extrabold ${profitEstimate >= 0 ? 'text-teal-700' : 'text-red-700'}`}>
              {formatCurrency(profitEstimate)}
            </p>
            <p className="text-xs text-gray-500 mt-1">Sale Value − Stock Value</p>
          </CardContent>
        </Card>
      </div>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ROW 3: Stock Items Table — with filter bar */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-slate-200 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-slate-800 to-slate-700 px-5 py-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Package className="h-4 w-4 text-purple-400" />
            Stock Items
          </h3>
          <Badge className="bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[10px]">
            {filteredStock.length} items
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
                placeholder="Search stock items…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 pl-9 pr-3 text-sm border-2 border-gray-200 rounded-md focus:border-purple-500 focus:ring-purple-200"
              />
            </div>
            {/* Status Filter Buttons */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mr-1">Filter:</span>
              {[
                { key: 'all', label: 'All', count: totalItems, active: 'bg-gray-800 text-white', inactive: 'bg-gray-100 text-gray-700 hover:bg-gray-200' },
                { key: 'in_stock', label: 'In Stock', icon: PackageCheck, count: totalItems - lowStockCount - outOfStockCount, active: 'bg-emerald-600 text-white', inactive: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
                { key: 'low', label: 'Low', icon: AlertTriangle, count: lowStockCount, active: 'bg-amber-600 text-white', inactive: 'bg-amber-50 text-amber-700 hover:bg-amber-100' },
                { key: 'out', label: 'Out', icon: XCircle, count: outOfStockCount, active: 'bg-red-600 text-white', inactive: 'bg-red-50 text-red-700 hover:bg-red-100' },
                { key: 'expired', label: 'Expired', count: expiredCount, active: 'bg-red-700 text-white', inactive: 'bg-red-50 text-red-700 hover:bg-red-100' },
                { key: 'expiring', label: 'Expiring', icon: HourglassIcon, count: expiringCount, active: 'bg-orange-600 text-white', inactive: 'bg-orange-50 text-orange-700 hover:bg-orange-100' },
              ].map(btn => (
                <button
                  key={btn.key}
                  onClick={() => setStatusFilter(btn.key)}
                  className={`h-8 px-3 rounded-md text-[11px] font-bold flex items-center gap-1.5 transition-colors ${statusFilter === btn.key ? btn.active : btn.inactive}`}
                >
                  {btn.icon && <btn.icon className="h-3 w-3" />}
                  {btn.label}
                  <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full ${statusFilter === btn.key ? 'bg-white/20' : 'bg-black/5'}`}>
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
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Date Added</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Item Name</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Cost Price</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Selling Price</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Qty Remained</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Status</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Threshold</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Expiry Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredStock.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-10 text-gray-400 text-sm">
                      No stock items match your filter
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredStock.map((item, idx) => {
                    const status = getItemStatus(item)
                    const expiryBadge = getExpiryBadge(item)
                    const isEven = idx % 2 === 0
                    return (
                      <TableRow
                        key={item.id}
                        className={`${isEven ? 'bg-white' : 'bg-gray-50/80'} hover:bg-purple-50/50 transition-colors`}
                      >
                        <TableCell className="text-sm font-medium text-gray-600 py-3">
                          {new Date(item.dateAdded).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </TableCell>
                        <TableCell className="text-sm font-bold text-gray-900 py-3">{item.name}</TableCell>
                        <TableCell className="text-sm font-semibold text-blue-600 text-right py-3">{formatCurrency(item.buyingPrice)}</TableCell>
                        <TableCell className="text-sm font-semibold text-teal-600 text-right py-3">{formatCurrency(item.sellingPrice)}</TableCell>
                        <TableCell className="text-sm font-bold text-center py-3 text-gray-900">{item.quantity}</TableCell>
                        <TableCell className="text-center py-3">
                          <Badge className={`${status.bg} text-[10px] font-bold border`}>{status.label}</Badge>
                        </TableCell>
                        <TableCell className="text-sm text-center py-3 text-gray-500">{item.threshold}</TableCell>
                        <TableCell className="text-sm text-left py-3">
                          {item.expiryDate
                            ? <div className="flex flex-col gap-0.5">
                                <span className="text-gray-600">{new Date(item.expiryDate).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                                {expiryBadge && <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full w-fit ${expiryBadge.bg}`}>{expiryBadge.text}</span>}
                              </div>
                            : <span className="text-gray-400">—</span>}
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
      {/* ROW 4: Old Stock (Dead Slow) Card */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-orange-200 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-orange-600 to-amber-500 px-5 py-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Skull className="h-4 w-4" />
            Old Stock (Dead Slow)
          </h3>
          <div className="flex items-center gap-2">
            <Badge className="bg-yellow-500/20 text-yellow-100 border border-yellow-500/30 text-[10px]">
              {slowMoving.length} slow (3+ mo)
            </Badge>
            <Badge className="bg-red-500/20 text-red-100 border border-red-500/30 text-[10px]">
              {criticalStock.length} critical (6+ mo)
            </Badge>
          </div>
        </div>
        <CardContent className="p-5">
          {oldStockItems.length === 0 ? (
            <div className="text-center py-8">
              <PackageOpen className="h-10 w-10 mx-auto text-gray-300 mb-2" />
              <p className="text-sm text-gray-400">No old stock items detected. All inventory is moving well!</p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Slow Moving (3+ months) */}
              {slowMoving.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <span className="h-6 w-6 rounded-full bg-amber-500 text-white flex items-center justify-center text-xs font-bold">
                      <AlertTriangle className="h-3.5 w-3.5" />
                    </span>
                    <p className="text-sm font-bold text-amber-800">Slow Moving — 3+ months, sold less than 40%</p>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-amber-200">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-gradient-to-r from-amber-100 to-amber-50 hover:bg-amber-100">
                          <TableHead className="text-[11px] font-bold text-amber-800 uppercase text-left">Item Name</TableHead>
                          <TableHead className="text-[11px] font-bold text-amber-800 uppercase text-center">Days in Stock</TableHead>
                          <TableHead className="text-[11px] font-bold text-amber-800 uppercase text-center">Qty Remained</TableHead>
                          <TableHead className="text-[11px] font-bold text-amber-800 uppercase text-center">Qty Sold</TableHead>
                          <TableHead className="text-[11px] font-bold text-amber-800 uppercase text-center">Sell Rate</TableHead>
                          <TableHead className="text-[11px] font-bold text-amber-800 uppercase text-right">Stock Value</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {slowMoving.map((item) => (
                          <TableRow key={item.id} className="bg-white hover:bg-amber-50/50 transition-colors">
                            <TableCell className="text-sm font-bold text-gray-900 py-2.5">{item.name}</TableCell>
                            <TableCell className="text-sm font-semibold text-center py-2.5 text-amber-700">{item.daysSinceAdded}d</TableCell>
                            <TableCell className="text-sm text-center py-2.5 text-gray-700">{item.quantity}</TableCell>
                            <TableCell className="text-sm text-center py-2.5 text-gray-700">{item.totalSold}</TableCell>
                            <TableCell className="text-center py-2.5">
                              <Badge className="bg-amber-100 text-amber-700 text-[10px] font-bold border border-amber-200">
                                {item.sellRate}%
                              </Badge>
                            </TableCell>
                            <TableCell className="text-sm font-bold text-right py-2.5 text-amber-800">{formatCurrency(item.quantity * item.buyingPrice)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}

              {/* Critical (6+ months) */}
              {criticalStock.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <span className="h-6 w-6 rounded-full bg-red-600 text-white flex items-center justify-center text-xs font-bold">
                      <Skull className="h-3.5 w-3.5" />
                    </span>
                    <p className="text-sm font-bold text-red-800">Critical — 6+ months, sold less than 80%</p>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-red-200">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-gradient-to-r from-red-100 to-red-50 hover:bg-red-100">
                          <TableHead className="text-[11px] font-bold text-red-800 uppercase text-left">Item Name</TableHead>
                          <TableHead className="text-[11px] font-bold text-red-800 uppercase text-center">Days in Stock</TableHead>
                          <TableHead className="text-[11px] font-bold text-red-800 uppercase text-center">Qty Remained</TableHead>
                          <TableHead className="text-[11px] font-bold text-red-800 uppercase text-center">Qty Sold</TableHead>
                          <TableHead className="text-[11px] font-bold text-red-800 uppercase text-center">Sell Rate</TableHead>
                          <TableHead className="text-[11px] font-bold text-red-800 uppercase text-right">Stock Value</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {criticalStock.map((item) => (
                          <TableRow key={item.id} className="bg-white hover:bg-red-50/50 transition-colors">
                            <TableCell className="text-sm font-bold text-gray-900 py-2.5">{item.name}</TableCell>
                            <TableCell className="text-sm font-semibold text-center py-2.5 text-red-700">{item.daysSinceAdded}d</TableCell>
                            <TableCell className="text-sm text-center py-2.5 text-gray-700">{item.quantity}</TableCell>
                            <TableCell className="text-sm text-center py-2.5 text-gray-700">{item.totalSold}</TableCell>
                            <TableCell className="text-center py-2.5">
                              <Badge className="bg-red-100 text-red-700 text-[10px] font-bold border border-red-200">
                                {item.sellRate}%
                              </Badge>
                            </TableCell>
                            <TableCell className="text-sm font-bold text-right py-2.5 text-red-800">{formatCurrency(item.quantity * item.buyingPrice)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
