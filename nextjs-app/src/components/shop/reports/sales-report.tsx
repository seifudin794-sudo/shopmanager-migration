'use client'

import { useEffect, useState, useCallback } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency } from '@/lib/auth'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
import { Area, AreaChart, XAxis, YAxis, CartesianGrid, ResponsiveContainer } from 'recharts'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  FileSpreadsheet,
  FileText,
  Banknote,
  Smartphone,
  Landmark,
  TrendingUp,
  DollarSign,
  ShoppingCart,
  Trophy,
  AlertCircle,
  Target,
  Wallet,
  HandCoins,
} from 'lucide-react'
import { toDateStr, todayStr, getUtcOffsetMinutes } from '@/lib/date-utils'
import { exportToExcel } from '@/lib/excel-utils'
import { toast } from 'sonner'
import { createReportDoc, addKPICards, addTableSection, addSectionBanner, finalizeReport } from '@/lib/pdf-utils'

/* ─── Types ─── */

interface SalesReportData {
  summary: {
    totalRevenue: number
    totalTransactions: number
    cashTotal: number
    mpesaTotal: number
    bankTotal: number
    cashSaleTotal: number
    creditTotal: number
    daysInRange: number
    averagePerDay: number
  }
  bestSellingItems: { name: string; quantity: number; revenue: number; stockRemaining: number }[]
  worstSellingItems: { name: string; quantity: number; revenue: number; stockRemaining: number }[]
  salesTrendChartData: { date: string; total: number; count: number }[]
  aggregatedSales: {
    date: string
    itemName: string
    totalQty: number
    avgUnitPrice: number
    totalRevenue: number
    paymentModes: string[]
    stockRemaining: number
  }[]
}

/* ─── Chart Config ─── */

const trendChartConfig = {
  total: { label: 'Total Sales', color: '#6366f1' },
  count: { label: 'Transactions', color: '#f59e0b' },
} satisfies ChartConfig

/* ═══════════════════════════════════════════════════════════════════════ */

export function SalesReport() {
  const { currentShop, user, setShopPage } = useAppStore()
  const shopId = currentShop?.id || user?.shopId

  const [data, setData] = useState<SalesReportData | null>(null)
  const [loading, setLoading] = useState(true)
  const [datePeriod, setDatePeriod] = useState('today')
  const [customDateFrom, setCustomDateFrom] = useState(() => toDateStr(new Date(new Date().getFullYear(), new Date().getMonth(), 1)))
  const [customDateTo, setCustomDateTo] = useState(() => todayStr())

  const getDateRange = () => {
    const now = new Date()
    switch (datePeriod) {
      case 'today': {
        const d = toDateStr(now)
        return { dateFrom: d, dateTo: d }
      }
      case 'yesterday': {
        const yd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
        return { dateFrom: toDateStr(yd), dateTo: toDateStr(yd) }
      }
      case 'this_week': {
        const day = now.getDay()
        const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((day + 6) % 7))
        return { dateFrom: toDateStr(monday), dateTo: toDateStr(now) }
      }
      case 'last_week': {
        const day = now.getDay()
        const thisMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((day + 6) % 7))
        const lastMonday = new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - 7)
        const lastSunday = new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - 1)
        return { dateFrom: toDateStr(lastMonday), dateTo: toDateStr(lastSunday) }
      }
      case 'this_month': {
        const first = new Date(now.getFullYear(), now.getMonth(), 1)
        return { dateFrom: toDateStr(first), dateTo: toDateStr(now) }
      }
      case 'last_month': {
        const first = new Date(now.getFullYear(), now.getMonth() - 1, 1)
        const last = new Date(now.getFullYear(), now.getMonth(), 0)
        return { dateFrom: toDateStr(first), dateTo: toDateStr(last) }
      }
      case 'this_year':
        return { dateFrom: `${now.getFullYear()}-01-01`, dateTo: toDateStr(now) }
      case 'custom':
        return { dateFrom: customDateFrom, dateTo: customDateTo }
      default:
        return { dateFrom: toDateStr(now), dateTo: toDateStr(now) }
    }
  }

  const { dateFrom, dateTo } = getDateRange()

  const fetchData = useCallback(async () => {
    if (!shopId) return
    setLoading(true)
    try {
      const utcOffset = -getUtcOffsetMinutes()
      const params = new URLSearchParams({ shopId, dateFrom, dateTo, utcOffset: String(utcOffset) })
      const res = await fetch(`/api/shop/reports/sales?${params}`)
      if (res.ok) {
        const json = await res.json()
        setData(json.data || null)
      }
    } catch {
      // error
    } finally {
      setLoading(false)
    }
  }, [shopId, dateFrom, dateTo])

  // Reset custom dates when switching away from custom
  useEffect(() => {
    if (datePeriod !== 'custom') {
      const now = new Date()
      const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
      setCustomDateFrom(toDateStr(firstOfMonth))
      setCustomDateTo(todayStr())
    }
  }, [datePeriod])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  useEffect(() => {
    const handler = () => fetchData()
    window.addEventListener('shop-refresh', handler)
    return () => window.removeEventListener('shop-refresh', handler)
  }, [fetchData])

  // ─── Chart data with formatted labels ───
  const trendData = (data?.salesTrendChartData || []).map(d => ({
    ...d,
    date: d.date ? new Date(d.date).toLocaleDateString('en-KE', { month: 'short', day: 'numeric' }) : d.date,
  }))

  // ─── Export functions ───
  const exportExcel = () => {
    if (!data) return
    exportToExcel({
      data: data.aggregatedSales.map((s) => ({
        Date: s.date,
        Item: s.itemName,
        'Total Qty': s.totalQty,
        'Qty Remaining': s.stockRemaining,
        'Unit Price': s.avgUnitPrice,
        'Total Revenue': s.totalRevenue,
      })),
      sheetName: 'Sales Report',
      filename: 'sales_report',
    })
  }

  const exportPDF = () => {
    if (!data) return
    const toastId = toast.loading('Generating PDF...')
    try {
      const doc = createReportDoc('Sales Report', `Period: ${dateFrom} to ${dateTo}`)

      // ─── Row 1: Total Sales + Average Per Day (matches in-page Row 1) ───
      let y = addKPICards(doc, 40, [
        { label: 'Total Sales (Cash + Credit)', value: formatCurrency(totalRevenue), color: [79, 70, 229], sublabel: `${totalTransactions} transactions · ${daysInRange} days` },
        { label: 'Average Per Day', value: formatCurrency(averagePerDay), color: [5, 150, 105] },
        { label: 'Cash Sales', value: formatCurrency(cashSaleTotal), color: [16, 185, 129] },
        { label: 'Credit Sales', value: formatCurrency(creditTotal), color: [245, 158, 11] },
      ])

      // ─── Row 2: Payment Method Breakdown (matches in-page sub-cards) ───
      y = addSectionBanner(doc, y + 2, 'Payment Method Breakdown', [51, 65, 85])
      y = addKPICards(doc, y + 2, [
        { label: 'Cash', value: formatCurrency(cashTotal), color: [5, 150, 105] },
        { label: 'M-Pesa', value: formatCurrency(mpesaTotal), color: [14, 165, 233] },
        { label: 'Bank', value: formatCurrency(bankTotal), color: [139, 92, 246] },
      ])

      // ─── Row 3: Best Selling Items (summary only, not all records) ───
      const bestItems = data?.bestSellingItems || []
      if (bestItems.length > 0) {
        y = addTableSection(doc, y + 4,
          ['#', 'Item Name', 'Qty Sold', 'Qty Remained', 'Revenue'],
          bestItems.slice(0, 10).map((item, idx) => [
            String(idx + 1),
            item.name,
            String(item.quantity),
            String(item.stockRemaining),
            formatCurrency(item.revenue),
          ]),
          'Best Selling Items'
        )
      }

      // ─── Row 4: Lowest Selling Items (summary only, not all records) ───
      const worstItems = data?.worstSellingItems || []
      if (worstItems.length > 0) {
        y = addTableSection(doc, y + 4,
          ['#', 'Item Name', 'Qty Sold', 'Qty Remained', 'Revenue'],
          worstItems.slice(0, 10).map((item, idx) => [
            String(idx + 1),
            item.name,
            String(item.quantity),
            String(item.stockRemaining),
            formatCurrency(item.revenue),
          ]),
          'Lowest Selling Items'
        )
      }

      finalizeReport(doc, 'sales_report.pdf')
      toast.success('PDF downloaded successfully', { id: toastId })
    } catch (err) {
      toast.error('Failed to generate PDF', { id: toastId })
    }
  }

  // ─── Summary values ───
  const totalRevenue = data?.summary?.totalRevenue || 0
  const averagePerDay = data?.summary?.averagePerDay || 0
  const daysInRange = data?.summary?.daysInRange || 1
  const totalTransactions = data?.summary?.totalTransactions || 0
  const cashTotal = data?.summary?.cashTotal || 0
  const mpesaTotal = data?.summary?.mpesaTotal || 0
  const bankTotal = data?.summary?.bankTotal || 0
  const cashSaleTotal = data?.summary?.cashSaleTotal || 0
  const creditTotal = data?.summary?.creditTotal || 0

  /* ═══════════════════════════════════════════════════════════════════════ */

  if (loading) {
    return (
      <div className="p-4 lg:p-6 space-y-5">
        <Skeleton className="h-10 w-72" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[...Array(2)].map((_, i) => <Skeleton key={i} className="h-44" />)}
        </div>
        <Skeleton className="h-[350px]" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
        </div>
        <Skeleton className="h-[400px]" />
      </div>
    )
  }

  return (
    <div className="p-4 lg:p-6 space-y-5">
      {/* ─── Header ─── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setShopPage('home')} className="h-9 w-9">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-indigo-500" />
            Sales Report
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-gray-500" />
            <Select value={datePeriod} onValueChange={setDatePeriod}>
              <SelectTrigger className="h-9 w-[160px] border-2 border-indigo-400 text-sm font-semibold focus:ring-indigo-200">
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
                <SelectItem value="custom">Custom Date</SelectItem>
              </SelectContent>
            </Select>
            {datePeriod === 'custom' && (
              <>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-semibold text-gray-500 uppercase">From</span>
                  <input
                    type="date"
                    value={customDateFrom}
                    onChange={(e) => setCustomDateFrom(e.target.value)}
                    className="h-9 px-3 text-sm border-2 border-gray-300 rounded-md focus:border-indigo-500 focus:ring-indigo-200"
                  />
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-semibold text-gray-500 uppercase">To</span>
                  <input
                    type="date"
                    value={customDateTo}
                    onChange={(e) => setCustomDateTo(e.target.value)}
                    className="h-9 px-3 text-sm border-2 border-gray-300 rounded-md focus:border-indigo-500 focus:ring-indigo-200"
                  />
                </div>
              </>
            )}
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
      {/* ROW 1: Total Sales Card (with payment methods) + Average Per Day */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

        {/* Card 1: TOTAL SALES (Cash + Credit) */}
        <Card className="border-2 border-indigo-200 shadow-md overflow-hidden">
          <div className="bg-gradient-to-r from-indigo-600 to-indigo-500 px-5 py-3">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <DollarSign className="h-4 w-4" />
              Total Sales (Cash + Credit)
            </h3>
          </div>
          <CardContent className="p-5 space-y-4">
            {/* Big total */}
            <div className="text-center">
              <p className="text-3xl font-extrabold text-indigo-700">{formatCurrency(totalRevenue)}</p>
              <p className="text-xs text-gray-500 mt-1">{totalTransactions} transactions • {daysInRange} day{daysInRange > 1 ? 's' : ''}</p>
            </div>
            {/* Cash Sale Total + Credit Sale Total side by side */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-emerald-50 rounded-lg p-3 border border-emerald-100">
                <div className="flex items-center gap-1.5 mb-1">
                  <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                  <p className="text-[10px] font-bold text-emerald-600 uppercase">Cash Sales</p>
                </div>
                <p className="text-base font-extrabold text-emerald-700">{formatCurrency(cashSaleTotal)}</p>
              </div>
              <div className="bg-orange-50 rounded-lg p-3 border border-orange-100">
                <div className="flex items-center gap-1.5 mb-1">
                  <HandCoins className="h-3.5 w-3.5 text-orange-600" />
                  <p className="text-[10px] font-bold text-orange-600 uppercase">Credit Sales</p>
                </div>
                <p className="text-base font-extrabold text-orange-700">{formatCurrency(creditTotal)}</p>
              </div>
            </div>
            {/* Payment method breakdown for cash sales only */}
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-emerald-50/60 rounded-lg p-2.5 text-center border border-emerald-100">
                <Banknote className="h-3.5 w-3.5 text-emerald-600 mx-auto" />
                <p className="text-[9px] font-semibold text-emerald-600 uppercase mt-0.5">Cash</p>
                <p className="text-xs font-bold text-emerald-700 mt-0.5">{formatCurrency(cashTotal)}</p>
              </div>
              <div className="bg-blue-50/60 rounded-lg p-2.5 text-center border border-blue-100">
                <Smartphone className="h-3.5 w-3.5 text-blue-600 mx-auto" />
                <p className="text-[9px] font-semibold text-blue-600 uppercase mt-0.5">M-Pesa</p>
                <p className="text-xs font-bold text-blue-700 mt-0.5">{formatCurrency(mpesaTotal)}</p>
              </div>
              <div className="bg-purple-50/60 rounded-lg p-2.5 text-center border border-purple-100">
                <Landmark className="h-3.5 w-3.5 text-purple-600 mx-auto" />
                <p className="text-[9px] font-semibold text-purple-600 uppercase mt-0.5">Bank</p>
                <p className="text-xs font-bold text-purple-700 mt-0.5">{formatCurrency(bankTotal)}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Card 2: Average Per Day */}
        <Card className="border-2 border-teal-200 shadow-md overflow-hidden">
          <div className="bg-gradient-to-r from-teal-600 to-teal-500 px-5 py-3">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Target className="h-4 w-4" />
              Average Per Day
            </h3>
          </div>
          <CardContent className="p-5 flex flex-col items-center justify-center h-[calc(100%-44px)]">
            <p className="text-3xl font-extrabold text-teal-700">{formatCurrency(averagePerDay)}</p>
          </CardContent>
        </Card>
      </div>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ROW 2: Sales Trend Over Time — Beautiful Area Chart */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-indigo-100 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-slate-800 to-slate-700 px-5 py-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-indigo-400" />
            Sales Trend Over Time
          </h3>
          <Badge className="bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-[10px]">
            {trendData.length} data points
          </Badge>
        </div>
        <CardContent className="p-4">
          {trendData.length === 0 ? (
            <div className="h-[300px] flex items-center justify-center">
              <p className="text-gray-400 text-sm">No trend data for this period</p>
            </div>
          ) : (
            <ChartContainer config={trendChartConfig} className="h-[300px] w-full">
              <AreaChart data={trendData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="trendGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
                    <stop offset="50%" stopColor="#818cf8" stopOpacity={0.15} />
                    <stop offset="100%" stopColor="#a5b4fc" stopOpacity={0.02} />
                  </linearGradient>
                  <filter id="glow">
                    <feGaussianBlur stdDeviation="2" result="coloredBlur" />
                    <feMerge>
                      <feMergeNode in="coloredBlur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="date"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: '#64748b' }}
                />
                <YAxis
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: '#64748b' }}
                  tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      formatter={((value: any) => [formatCurrency(value as number), 'Total Sales'] as [string, string])}
                      labelFormatter={(label) => `📅 ${label}`}
                    />
                  }
                />
                <Area
                  type="monotone"
                  dataKey="total"
                  stroke="#6366f1"
                  strokeWidth={3}
                  fill="url(#trendGradient)"
                  dot={{ r: 4, fill: '#6366f1', stroke: '#fff', strokeWidth: 2, filter: 'url(#glow)' }}
                  activeDot={{ r: 6, fill: '#4f46e5', stroke: '#fff', strokeWidth: 2 }}
                  isAnimationActive={true}
                  animationDuration={1500}
                  animationEasing="ease-in-out"
                />
              </AreaChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ROW 3: Best Selling Items Table + Lowest Selling Items Table */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

        {/* Best Selling Items Table */}
        <Card className="border-2 border-amber-200 shadow-md overflow-hidden">
          <div className="bg-gradient-to-r from-amber-600 to-amber-500 px-5 py-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Trophy className="h-4 w-4" />
              Best Selling Items
            </h3>
            <Badge className="bg-amber-500/20 text-amber-200 border border-amber-500/30 text-[10px]">
              {(data?.bestSellingItems || []).length} items
            </Badge>
          </div>
          <CardContent className="p-4">
            {(data?.bestSellingItems || []).length === 0 ? (
              <p className="text-center py-8 text-sm text-gray-400">No sales data</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-amber-200">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-gradient-to-r from-amber-100 to-amber-50 hover:bg-amber-100">
                      <TableHead className="text-[11px] font-bold text-amber-800 uppercase tracking-wider text-left">#</TableHead>
                      <TableHead className="text-[11px] font-bold text-amber-800 uppercase tracking-wider text-left">Item Name</TableHead>
                      <TableHead className="text-[11px] font-bold text-amber-800 uppercase tracking-wider text-center">Qty Sold</TableHead>
                      <TableHead className="text-[11px] font-bold text-amber-800 uppercase tracking-wider text-center">Qty Remained</TableHead>
                      <TableHead className="text-[11px] font-bold text-amber-800 uppercase tracking-wider text-right">KSH</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(data?.bestSellingItems || []).map((item, idx) => (
                      <TableRow
                        key={item.name}
                        className={idx % 2 === 0 ? 'bg-white hover:bg-amber-50' : 'bg-amber-50/50 hover:bg-amber-50'}
                      >
                        <TableCell className="text-xs font-bold text-amber-600 py-2.5">{idx + 1}</TableCell>
                        <TableCell className="text-sm font-bold text-gray-900 py-2.5">{item.name}</TableCell>
                        <TableCell className="text-sm font-semibold text-center py-2.5 text-amber-700">{item.quantity}</TableCell>
                        <TableCell className="text-sm text-center py-2.5 text-gray-600">{item.stockRemaining}</TableCell>
                        <TableCell className="text-sm font-bold text-right py-2.5 text-amber-800">{formatCurrency(item.revenue)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Lowest Selling Items Table */}
        <Card className="border-2 border-rose-200 shadow-md overflow-hidden">
          <div className="bg-gradient-to-r from-rose-600 to-rose-500 px-5 py-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <AlertCircle className="h-4 w-4" />
              Lowest Selling Items
            </h3>
            <Badge className="bg-rose-500/20 text-rose-200 border border-rose-500/30 text-[10px]">
              {(data?.worstSellingItems || []).length} items
            </Badge>
          </div>
          <CardContent className="p-4">
            {(data?.worstSellingItems || []).length === 0 ? (
              <p className="text-center py-8 text-sm text-gray-400">No sales data</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-rose-200">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-gradient-to-r from-rose-100 to-rose-50 hover:bg-rose-100">
                      <TableHead className="text-[11px] font-bold text-rose-800 uppercase tracking-wider text-left">#</TableHead>
                      <TableHead className="text-[11px] font-bold text-rose-800 uppercase tracking-wider text-left">Item Name</TableHead>
                      <TableHead className="text-[11px] font-bold text-rose-800 uppercase tracking-wider text-center">Qty Sold</TableHead>
                      <TableHead className="text-[11px] font-bold text-rose-800 uppercase tracking-wider text-center">Qty Remained</TableHead>
                      <TableHead className="text-[11px] font-bold text-rose-800 uppercase tracking-wider text-right">KSH</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(data?.worstSellingItems || []).map((item, idx) => (
                      <TableRow
                        key={item.name}
                        className={idx % 2 === 0 ? 'bg-white hover:bg-rose-50' : 'bg-rose-50/50 hover:bg-rose-50'}
                      >
                        <TableCell className="text-xs font-bold text-rose-600 py-2.5">{idx + 1}</TableCell>
                        <TableCell className="text-sm font-bold text-gray-900 py-2.5">{item.name}</TableCell>
                        <TableCell className="text-sm font-semibold text-center py-2.5 text-rose-700">{item.quantity}</TableCell>
                        <TableCell className="text-sm text-center py-2.5 text-gray-600">{item.stockRemaining}</TableCell>
                        <TableCell className="text-sm font-bold text-right py-2.5 text-rose-800">{formatCurrency(item.revenue)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ROW 4: Sale Records Table (aggregated by date + item) */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-slate-200 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-slate-800 to-slate-700 px-5 py-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-emerald-400" />
            Sale Records
          </h3>
          <Badge className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px]">
            {(data?.aggregatedSales || []).length} records
          </Badge>
        </div>
        <CardContent className="p-4">
          <div className="overflow-x-auto rounded-lg border border-gray-200">
            <Table>
              <TableHeader>
                <TableRow className="bg-gradient-to-r from-slate-700 to-slate-600 hover:bg-slate-700">
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Date</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Item Name</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Qty</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Qty Remained</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Unit Price</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(data?.aggregatedSales || []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-gray-400 text-sm">
                      No sales records for this period
                    </TableCell>
                  </TableRow>
                ) : (
                  (data?.aggregatedSales || []).map((row, idx) => {
                    const isEven = idx % 2 === 0
                    return (
                      <TableRow
                        key={`${row.date}-${row.itemName}`}
                        className={`${isEven ? 'bg-white' : 'bg-gray-50'} hover:bg-indigo-50 transition-colors`}
                      >
                        <TableCell className="text-sm font-medium text-gray-700 py-3">
                          {new Date(row.date).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </TableCell>
                        <TableCell className="text-sm font-bold text-gray-900 py-3">{row.itemName}</TableCell>
                        <TableCell className="text-sm font-semibold text-gray-700 text-center py-3">{row.totalQty}</TableCell>
                        <TableCell className="text-sm text-center py-3 text-gray-600">{row.stockRemaining}</TableCell>
                        <TableCell className="text-sm text-gray-600 text-right py-3">{formatCurrency(row.avgUnitPrice)}</TableCell>
                        <TableCell className="text-sm font-bold text-indigo-700 text-right py-3">{formatCurrency(row.totalRevenue)}</TableCell>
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
