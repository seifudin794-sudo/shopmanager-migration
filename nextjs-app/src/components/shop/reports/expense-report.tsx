'use client'

import { useEffect, useState, useCallback } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency, formatDate } from '@/lib/auth'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
import { Bar, BarChart, XAxis, YAxis, CartesianGrid, Cell } from 'recharts'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Receipt, Calendar, DollarSign, TrendingDown, FileSpreadsheet, FileText,
  ArrowLeft, BarChart3, Repeat, ArrowUpRight, ArrowDownRight, Minus,
  Landmark, Banknote, Smartphone,
} from 'lucide-react'
import { toDateStr, todayStr, getUtcOffsetMinutes } from '@/lib/date-utils'
import { exportToExcel } from '@/lib/excel-utils'
import { toast } from 'sonner'
import { createReportDoc, addKPICards, addTableSection, addSectionBanner, finalizeReport } from '@/lib/pdf-utils'

/* ─── Types ─── */

interface ExpenseData {
  expenses: {
    id: string
    expenseType: string
    person: string
    authorizedBy: string
    reason: string
    amount: number
    paidFrom: string
    date: string
    postedByName: string
  }[]
  summary: {
    totalExpenses: number
    totalEntries: number
    dailyTotal: number
    monthlyTotal: number
    yearlyTotal: number
    oneTimeTotal: number
  }
  expenseTypeBreakdown: { type: string; total: number; count: number }[]
  expenseTrendData: { date: string; total: number; count: number }[]
  comparison: {
    period1: { total: number; count: number; dailyTotal: number; monthlyTotal: number; yearlyTotal: number; oneTimeTotal: number }
    period2: { total: number; count: number; dailyTotal: number; monthlyTotal: number; yearlyTotal: number; oneTimeTotal: number }
    difference: number
    percentChange: number
  } | null
}

/* ─── Type Colors & Labels ─── */

const TYPE_COLORS: Record<string, string> = {
  daily: '#3b82f6',
  monthly: '#8b5cf6',
  yearly: '#10b981',
  one_time: '#f59e0b',
}

const TYPE_LABELS: Record<string, string> = {
  daily: 'Daily',
  monthly: 'Monthly',
  yearly: 'Yearly',
  one_time: 'One Time',
}

const TYPE_BG: Record<string, string> = {
  daily: 'bg-blue-50 text-blue-700 border-blue-200',
  monthly: 'bg-purple-50 text-purple-700 border-purple-200',
  yearly: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  one_time: 'bg-amber-50 text-amber-700 border-amber-200',
}

const PF_LABEL: Record<string, string> = { daily_sales: 'Daily Sales', cash: 'Cash', mpesa: 'M-Pesa', bank: 'Bank' }

/* ═══════════════════════════════════════════════════════════════════════ */

export function ExpenseReport() {
  const { currentShop, user, setShopPage } = useAppStore()
  const shopId = currentShop?.id || user?.shopId

  const [data, setData] = useState<ExpenseData | null>(null)
  const [loading, setLoading] = useState(true)

  // ─── Main filters ───
  const [datePeriod, setDatePeriod] = useState('today')
  const [customDateFrom, setCustomDateFrom] = useState(() => toDateStr(new Date(new Date().getFullYear(), new Date().getMonth(), 1)))
  const [customDateTo, setCustomDateTo] = useState(() => todayStr())
  const [typeFilter, setTypeFilter] = useState('all')

  // ─── Comparison filters ───
  const [cmpDate1, setCmpDate1] = useState('this_week')
  const [cmpType1, setCmpType1] = useState('all')
  const [cmpDate2, setCmpDate2] = useState('last_week')
  const [cmpType2, setCmpType2] = useState('all')
  const [comparison, setComparison] = useState<ExpenseData['comparison']>(null)
  const [cmpLoading, setCmpLoading] = useState(false)

  // ─── Date helpers (using shared toDateStr) ───
  const getDateRange = (period: string, fromDate?: string, toDate?: string) => {
    const now = new Date()
    switch (period) {
      case 'today': { const d = toDateStr(now); return { dateFrom: d, dateTo: d } }
      case 'yesterday': { const yd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1); return { dateFrom: toDateStr(yd), dateTo: toDateStr(yd) } }
      case 'this_week': { const day = now.getDay(); const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((day + 6) % 7)); return { dateFrom: toDateStr(monday), dateTo: toDateStr(now) } }
      case 'last_week': { const day = now.getDay(); const thisMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((day + 6) % 7)); const lastMonday = new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - 7); const lastSunday = new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - 1); return { dateFrom: toDateStr(lastMonday), dateTo: toDateStr(lastSunday) } }
      case 'this_month': { const first = new Date(now.getFullYear(), now.getMonth(), 1); return { dateFrom: toDateStr(first), dateTo: toDateStr(now) } }
      case 'last_month': { const first = new Date(now.getFullYear(), now.getMonth() - 1, 1); const last = new Date(now.getFullYear(), now.getMonth(), 0); return { dateFrom: toDateStr(first), dateTo: toDateStr(last) } }
      case 'this_year': return { dateFrom: `${now.getFullYear()}-01-01`, dateTo: toDateStr(now) }
      case 'last_year': return { dateFrom: `${now.getFullYear() - 1}-01-01`, dateTo: `${now.getFullYear() - 1}-12-31` }
      case 'custom': return { dateFrom: fromDate || toDateStr(now), dateTo: toDate || toDateStr(now) }
      default: return { dateFrom: toDateStr(now), dateTo: toDateStr(now) }
    }
  }

  const { dateFrom, dateTo } = getDateRange(datePeriod, customDateFrom, customDateTo)

  // ─── Fetch main data ───
  const fetchData = useCallback(async () => {
    if (!shopId) return
    setLoading(true)
    try {
      const utcOffset = -getUtcOffsetMinutes()
      const params = new URLSearchParams({ shopId, dateFrom, dateTo, utcOffset: String(utcOffset) })
      if (typeFilter !== 'all') params.set('expenseType', typeFilter)
      const res = await fetch(`/api/shop/reports/expenses?${params}`, { })
      if (res.ok) { const json = await res.json(); setData(json.data || null) }
    } catch { /* */ } finally { setLoading(false) }
  }, [shopId, dateFrom, dateTo, typeFilter])

  // ─── Fetch comparison ───
  const fetchComparison = useCallback(async () => {
    if (!shopId) return
    setCmpLoading(true)
    try {
      const utcOffset = -getUtcOffsetMinutes()
      const range1 = getDateRange(cmpDate1)
      const range2 = getDateRange(cmpDate2)
      const params = new URLSearchParams({
        shopId, utcOffset: String(utcOffset),
        cmpDateFrom1: range1.dateFrom, cmpDateTo1: range1.dateTo, cmpType1,
        cmpDateFrom2: range2.dateFrom, cmpDateTo2: range2.dateTo, cmpType2,
      })
      const res = await fetch(`/api/shop/reports/expenses?${params}`, { })
      if (res.ok) { const json = await res.json(); setComparison(json.data?.comparison || null) }
    } catch { /* */ } finally { setCmpLoading(false) }
  }, [shopId, cmpDate1, cmpDate2, cmpType1, cmpType2])

  useEffect(() => { fetchData() }, [fetchData])
  useEffect(() => { const h = () => fetchData(); window.addEventListener('shop-refresh', h); return () => window.removeEventListener('shop-refresh', h) }, [fetchData])

  // ─── Chart data ───
  const barChartData = (data?.expenseTypeBreakdown || []).map(item => ({
    name: TYPE_LABELS[item.type] || item.type,
    fullName: item.type,
    amount: item.total,
    count: item.count,
    fill: TYPE_COLORS[item.type] || '#6b7280',
  }))

  const chartConfig = barChartData.reduce((acc, item) => {
    acc[item.fullName] = { label: item.name, color: item.fill }
    return acc
  }, {} as ChartConfig)

  // ─── Filtered expenses for records table ───
  const filteredExpenses = typeFilter === 'all'
    ? (data?.expenses || [])
    : (data?.expenses || []).filter(e => e.expenseType === typeFilter)

  // ─── Export ───
  const exportExcel = () => {
    if (!data) return
    exportToExcel({
      data: filteredExpenses.map(e => ({
        Date: formatDate(e.date), Type: TYPE_LABELS[e.expenseType] || e.expenseType,
        Reason: e.reason, Person: e.person || '-', Amount: e.amount,
        'Paid From': PF_LABEL[e.paidFrom] || e.paidFrom || '-',
      })),
      sheetName: 'Expense Report',
      filename: 'expense_report',
    })
  }

  const exportPDF = () => {
    if (!data) return
    const toastId = toast.loading('Generating PDF...')
    try {
      const s = data.summary
      const doc = createReportDoc('Expense Report', `Period: ${dateFrom} to ${dateTo}`)

      // ─── Row 1: Summary Cards (matches in-page Row 1) ───
      let y = addKPICards(doc, 40, [
        { label: 'Total Expenses', value: formatCurrency(s?.totalExpenses || 0), color: [220, 38, 38], sublabel: `${s?.totalEntries || 0} entries` },
        { label: 'Daily', value: formatCurrency(s?.dailyTotal || 0), color: [59, 130, 246], sublabel: 'Recurring daily' },
        { label: 'Monthly', value: formatCurrency(s?.monthlyTotal || 0), color: [139, 92, 246], sublabel: 'Monthly bills' },
        { label: 'Yearly', value: formatCurrency(s?.yearlyTotal || 0), color: [16, 185, 129], sublabel: 'Annual costs' },
        { label: 'One Time', value: formatCurrency(s?.oneTimeTotal || 0), color: [245, 158, 11], sublabel: 'Occasional' },
      ])

      // ─── Row 2: Expense Type Breakdown (summary table, not records) ───
      const breakdown = data?.expenseTypeBreakdown || []
      if (breakdown.length > 0) {
        y = addTableSection(doc, y + 4,
          ['Expense Type', 'Total Amount', 'Count'],
          breakdown.map(item => [
            TYPE_LABELS[item.type] || item.type,
            formatCurrency(item.total),
            String(item.count),
          ]),
          'Expenses by Type'
        )
      }

      // ─── Row 3: Comparison Results (if available) ───
      if (comparison) {
        y = addSectionBanner(doc, y + 4, 'Period Comparison', [55, 48, 163])
        y = addKPICards(doc, y + 2, [
          { label: 'Period 1 Total', value: formatCurrency(comparison.period1.total), color: [59, 130, 246], sublabel: `${comparison.period1.count} entries` },
          { label: 'Period 2 Total', value: formatCurrency(comparison.period2.total), color: [139, 92, 246], sublabel: `${comparison.period2.count} entries` },
          { label: 'Difference', value: (comparison.difference > 0 ? '+' : '') + formatCurrency(comparison.difference), color: comparison.difference > 0 ? [220, 38, 38] : comparison.difference < 0 ? [16, 185, 129] : [100, 116, 139], sublabel: `${comparison.percentChange > 0 ? '+' : ''}${comparison.percentChange.toFixed(1)}% change` },
        ])
      }

      finalizeReport(doc, 'expense_report.pdf')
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
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-28" />)}
        </div>
        <Skeleton className="h-[350px]" />
        <Skeleton className="h-[200px]" />
        <Skeleton className="h-[400px]" />
      </div>
    )
  }

  const summary = data?.summary

  /* ═══════════════════════════════════════════════════════════════════════ */

  return (
    <div className="p-4 lg:p-6 space-y-5">

      {/* ─── Header ─── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setShopPage('home')} className="h-9 w-9">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Receipt className="h-5 w-5 text-red-500" />
            Expense Report
          </h1>
        </div>
        <div className="flex items-center gap-3">
          {/* Date Dropdown */}
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-gray-500" />
            <Select value={datePeriod} onValueChange={setDatePeriod}>
              <SelectTrigger className="h-9 w-[160px] border-2 border-red-400 text-sm font-semibold focus:ring-red-200">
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
          {/* Type Filter */}
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="h-9 w-[130px] border-2 border-purple-400 text-sm font-semibold focus:ring-purple-200">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              <SelectItem value="daily">Daily</SelectItem>
              <SelectItem value="monthly">Monthly</SelectItem>
              <SelectItem value="yearly">Yearly</SelectItem>
              <SelectItem value="one_time">One Time</SelectItem>
            </SelectContent>
          </Select>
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
      {/* ROW 1: 5 Summary Cards */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">

        {/* Total Expenses */}
        <Card className="border-2 border-red-200 shadow-md overflow-hidden">
          <div className="bg-gradient-to-r from-red-600 to-red-500 px-4 py-2.5">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <DollarSign className="h-3.5 w-3.5" /> Total Expenses
            </h3>
          </div>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-extrabold text-red-700">{formatCurrency(summary?.totalExpenses || 0)}</p>
            <p className="text-[10px] text-gray-500 mt-1">{summary?.totalEntries || 0} entries</p>
          </CardContent>
        </Card>

        {/* Daily */}
        <Card className="border-2 border-blue-200 shadow-md overflow-hidden">
          <div className="bg-gradient-to-r from-blue-600 to-blue-500 px-4 py-2.5">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <TrendingDown className="h-3.5 w-3.5" /> Daily
            </h3>
          </div>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-extrabold text-blue-700">{formatCurrency(summary?.dailyTotal || 0)}</p>
            <p className="text-[10px] text-gray-500 mt-1">Recurring daily</p>
          </CardContent>
        </Card>

        {/* Monthly */}
        <Card className="border-2 border-purple-200 shadow-md overflow-hidden">
          <div className="bg-gradient-to-r from-purple-600 to-purple-500 px-4 py-2.5">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Landmark className="h-3.5 w-3.5" /> Monthly
            </h3>
          </div>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-extrabold text-purple-700">{formatCurrency(summary?.monthlyTotal || 0)}</p>
            <p className="text-[10px] text-gray-500 mt-1">Monthly bills</p>
          </CardContent>
        </Card>

        {/* Yearly */}
        <Card className="border-2 border-emerald-200 shadow-md overflow-hidden">
          <div className="bg-gradient-to-r from-emerald-600 to-emerald-500 px-4 py-2.5">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" /> Yearly
            </h3>
          </div>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-extrabold text-emerald-700">{formatCurrency(summary?.yearlyTotal || 0)}</p>
            <p className="text-[10px] text-gray-500 mt-1">Annual costs</p>
          </CardContent>
        </Card>

        {/* One Time */}
        <Card className="border-2 border-amber-200 shadow-md overflow-hidden">
          <div className="bg-gradient-to-r from-amber-600 to-amber-500 px-4 py-2.5">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Banknote className="h-3.5 w-3.5" /> One Time
            </h3>
          </div>
          <CardContent className="p-4 text-center">
            <p className="text-2xl font-extrabold text-amber-700">{formatCurrency(summary?.oneTimeTotal || 0)}</p>
            <p className="text-[10px] text-gray-500 mt-1">Occasional</p>
          </CardContent>
        </Card>
      </div>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ROW 2: Bar Chart — Expenses by Type */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-slate-200 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-slate-800 to-slate-700 px-5 py-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-red-400" />
            Expenses by Type
          </h3>
          <Badge className="bg-red-500/20 text-red-300 border border-red-500/30 text-[10px]">
            {barChartData.length} types
          </Badge>
        </div>
        <CardContent className="p-4">
          {barChartData.length > 0 ? (
            <ChartContainer config={chartConfig} className="h-[300px] w-full">
              <BarChart data={barChartData} layout="vertical" margin={{ left: 20, right: 20 }}>
                <defs>
                  {barChartData.map((entry, idx) => (
                    <linearGradient key={idx} id={`barGrad${idx}`} x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor={entry.fill} stopOpacity={0.9} />
                      <stop offset="100%" stopColor={entry.fill} stopOpacity={0.7} />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                <XAxis type="number" fontSize={11} tickLine={false} axisLine={false} tick={{ fill: '#64748b' }}
                  tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                <YAxis type="category" dataKey="name" fontSize={12} tickLine={false} axisLine={false} width={80} tick={{ fill: '#374151', fontWeight: 600 }} />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      formatter={((value: any, _name: any, item: any) => (
                        <div className="flex flex-col gap-1">
                          <span className="font-bold">{formatCurrency(value as number)}</span>
                          <span className="text-xs text-muted-foreground">{item.payload.count} entries</span>
                        </div>
                      ))}
                      labelFormatter={(label) => `📂 ${label}`}
                    />
                  }
                  cursor={{ fill: 'rgba(100,116,139,0.08)' }}
                />
                <Bar dataKey="amount" radius={[0, 8, 8, 0]} isAnimationActive={true} animationDuration={1200} animationEasing="ease-out"
                  barSize={32}>
                  {barChartData.map((entry, idx) => (
                    <Cell key={idx} fill={`url(#barGrad${idx})`} className="hover:opacity-80 transition-opacity cursor-pointer" />
                  ))}
                </Bar>
              </BarChart>
            </ChartContainer>
          ) : (
            <div className="h-[300px] flex items-center justify-center text-gray-400 text-sm">No expense data available</div>
          )}
        </CardContent>
      </Card>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ROW 3: Comparison Section */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-indigo-200 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-indigo-700 to-indigo-600 px-5 py-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Repeat className="h-4 w-4" />
            Comparison
          </h3>
          <Button
            size="sm"
            className="bg-white/20 hover:bg-white/30 text-white border border-white/30 font-semibold"
            onClick={fetchComparison}
            disabled={cmpLoading}
          >
            {cmpLoading ? 'Loading...' : 'Compare'}
          </Button>
        </div>
        <CardContent className="p-5">
          {/* Two sides */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
            {/* Period 1 */}
            <div className="rounded-lg border-2 border-blue-200 bg-blue-50/50 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <span className="h-6 w-6 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold">1</span>
                <p className="text-sm font-bold text-blue-800">Period 1</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Select value={cmpDate1} onValueChange={setCmpDate1}>
                  <SelectTrigger className="h-9 border-2 border-blue-300 text-xs font-semibold">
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
                  </SelectContent>
                </Select>
                <Select value={cmpType1} onValueChange={setCmpType1}>
                  <SelectTrigger className="h-9 border-2 border-blue-300 text-xs font-semibold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    <SelectItem value="daily">Daily</SelectItem>
                    <SelectItem value="monthly">Monthly</SelectItem>
                    <SelectItem value="yearly">Yearly</SelectItem>
                    <SelectItem value="one_time">One Time</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Period 2 */}
            <div className="rounded-lg border-2 border-purple-200 bg-purple-50/50 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <span className="h-6 w-6 rounded-full bg-purple-600 text-white flex items-center justify-center text-xs font-bold">2</span>
                <p className="text-sm font-bold text-purple-800">Period 2</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Select value={cmpDate2} onValueChange={setCmpDate2}>
                  <SelectTrigger className="h-9 border-2 border-purple-300 text-xs font-semibold">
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
                  </SelectContent>
                </Select>
                <Select value={cmpType2} onValueChange={setCmpType2}>
                  <SelectTrigger className="h-9 border-2 border-purple-300 text-xs font-semibold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    <SelectItem value="daily">Daily</SelectItem>
                    <SelectItem value="monthly">Monthly</SelectItem>
                    <SelectItem value="yearly">Yearly</SelectItem>
                    <SelectItem value="one_time">One Time</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Comparison Results */}
          {comparison ? (
            <div className="space-y-4">
              {/* Two total cards + diff */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <div className="rounded-lg border-2 border-blue-300 bg-blue-50 p-4 text-center">
                  <p className="text-xs font-bold text-blue-600 uppercase">Period 1 Total</p>
                  <p className="text-xl font-extrabold text-blue-800 mt-1">{formatCurrency(comparison.period1.total)}</p>
                  <p className="text-[10px] text-gray-500 mt-0.5">{comparison.period1.count} entries</p>
                </div>
                <div className="rounded-lg border-2 border-purple-300 bg-purple-50 p-4 text-center">
                  <p className="text-xs font-bold text-purple-600 uppercase">Period 2 Total</p>
                  <p className="text-xl font-extrabold text-purple-800 mt-1">{formatCurrency(comparison.period2.total)}</p>
                  <p className="text-[10px] text-gray-500 mt-0.5">{comparison.period2.count} entries</p>
                </div>
                <div className={`rounded-lg border-2 p-4 text-center ${comparison.difference > 0 ? 'border-red-300 bg-red-50' : comparison.difference < 0 ? 'border-emerald-300 bg-emerald-50' : 'border-gray-300 bg-gray-50'}`}>
                  <p className="text-xs font-bold text-gray-600 uppercase">Difference</p>
                  <p className={`text-xl font-extrabold mt-1 flex items-center justify-center gap-1 ${comparison.difference > 0 ? 'text-red-700' : comparison.difference < 0 ? 'text-emerald-700' : 'text-gray-700'}`}>
                    {comparison.difference > 0 ? <ArrowUpRight className="h-5 w-5" /> : comparison.difference < 0 ? <ArrowDownRight className="h-5 w-5" /> : <Minus className="h-5 w-5" />}
                    {formatCurrency(Math.abs(comparison.difference))}
                  </p>
                  <p className={`text-[10px] mt-0.5 ${comparison.percentChange > 0 ? 'text-red-600' : comparison.percentChange < 0 ? 'text-emerald-600' : 'text-gray-500'}`}>
                    {comparison.percentChange > 0 ? '+' : ''}{comparison.percentChange.toFixed(1)}% change
                  </p>
                </div>
              </div>

              {/* Per-type comparison cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(['daily', 'monthly', 'yearly', 'one_time'] as const).map(type => {
                  const typeKey = type === 'one_time' ? 'oneTimeTotal' : `${type}Total`
                  const p1 = (comparison.period1 as Record<string, number>)[typeKey] || 0
                  const p2 = (comparison.period2 as Record<string, number>)[typeKey] || 0
                  const diff = p2 - p1
                  return (
                    <div key={type} className={`rounded-lg border p-3 text-center ${TYPE_BG[type]}`}>
                      <p className="text-[10px] font-bold uppercase">{TYPE_LABELS[type]}</p>
                      <div className="flex items-center justify-center gap-2 mt-1.5">
                        <div>
                          <p className="text-xs text-gray-500">P1</p>
                          <p className="text-sm font-bold">{formatCurrency(p1)}</p>
                        </div>
                        <span className="text-gray-400">vs</span>
                        <div>
                          <p className="text-xs text-gray-500">P2</p>
                          <p className="text-sm font-bold">{formatCurrency(p2)}</p>
                        </div>
                      </div>
                      <p className={`text-[10px] font-semibold mt-1 ${diff > 0 ? 'text-red-600' : diff < 0 ? 'text-emerald-600' : 'text-gray-500'}`}>
                        {diff > 0 ? '+' : ''}{formatCurrency(diff)}
                      </p>
                    </div>
                  )
                })}
              </div>
            </div>
          ) : (
            <div className="text-center py-8 text-gray-400 text-sm">
              <Repeat className="h-8 w-8 mx-auto mb-2 opacity-40" />
              Select periods above and click <strong>Compare</strong> to see results
            </div>
          )}
        </CardContent>
      </Card>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* ROW 4: All Expense Records Table */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      <Card className="border-2 border-slate-200 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-slate-800 to-slate-700 px-5 py-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Receipt className="h-4 w-4 text-red-400" />
            Expense Records
          </h3>
          <Badge className="bg-red-500/20 text-red-300 border border-red-500/30 text-[10px]">
            {filteredExpenses.length} records
          </Badge>
        </div>
        <CardContent className="p-4">
          <div className="overflow-x-auto rounded-lg border border-gray-200">
            <Table>
              <TableHeader>
                <TableRow className="bg-gradient-to-r from-slate-700 to-slate-600 hover:bg-slate-700">
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Date</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Reason</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Type</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-left">Person</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-right">Amount</TableHead>
                  <TableHead className="text-[11px] font-bold text-white uppercase tracking-wider text-center">Paid From</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredExpenses.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-gray-400 text-sm">No expenses found for this period</TableCell>
                  </TableRow>
                ) : (
                  filteredExpenses.map((e, idx) => {
                    const isEven = idx % 2 === 0
                    const typeColor = TYPE_COLORS[e.expenseType] || '#6b7280'
                    return (
                      <TableRow key={e.id} className={`${isEven ? 'bg-white' : 'bg-gray-50'} hover:bg-red-50/50 transition-colors`}>
                        <TableCell className="text-sm font-medium text-gray-700 py-3">
                          {formatDate(e.date)}
                        </TableCell>
                        <TableCell className="text-sm font-bold text-gray-900 py-3">{e.reason || '-'}</TableCell>
                        <TableCell className="text-center py-3">
                          <Badge className={`${TYPE_BG[e.expenseType] || 'bg-gray-100 text-gray-700'} text-[10px] font-bold border`}>
                            {TYPE_LABELS[e.expenseType] || e.expenseType}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm text-gray-600 py-3">{e.person || '-'}</TableCell>
                        <TableCell className="text-sm font-bold text-red-600 text-right py-3">-{formatCurrency(e.amount)}</TableCell>
                        <TableCell className="text-sm text-gray-600 text-center py-3">{PF_LABEL[e.paidFrom] || e.paidFrom || '-'}</TableCell>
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
