'use client'

import { useEffect, useState, useCallback } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency } from '@/lib/auth'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { toDateStr, todayStr, getUtcOffsetMinutes } from '@/lib/date-utils'
import {
  Calendar,
  ArrowLeft,
  ShoppingCart,
  Receipt,
  TrendingDown,
  Banknote,
  Smartphone,
  Landmark,
  HandCoins,
  AlertTriangle,
  Clock,
  Package,
  Calculator,
  Minus,
  Equal,
} from 'lucide-react'

interface DailySummaryData {
  sales: {
    cashTotal: number
    mpesaTotal: number
    bankTotal: number
    total: number
  }
  deductions: {
    expense: number
    cashCredit: number
    supplier: number
    creditExtra: number
    total: number
  }
  netSales: number
  lowStock: { name: string; quantity: number }[]
  expiringSoon: { name: string; daysLeft: number }[]
}

export function SummaryReport() {
  const { currentShop, user, setShopPage } = useAppStore()
  const shopId = currentShop?.id || user?.shopId

  const [data, setData] = useState<DailySummaryData | null>(null)
  const [loading, setLoading] = useState(true)
  const [datePeriod, setDatePeriod] = useState('today')
  const [selectedDate, setSelectedDate] = useState(() => todayStr())

  // Returns { dateFrom, dateTo } in YYYY-MM-DD format
  const getDateRange = () => {
    const now = new Date()
    switch (datePeriod) {
      case 'today': {
        const d = toDateStr(now)
        return { dateFrom: d, dateTo: d }
      }
      case 'yesterday': {
        const yd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
        const d = toDateStr(yd)
        return { dateFrom: d, dateTo: d }
      }
      case '2_days_ago': {
        const dd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2)
        const d = toDateStr(dd)
        return { dateFrom: d, dateTo: d }
      }
      case '3_days_ago': {
        const dd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3)
        const d = toDateStr(dd)
        return { dateFrom: d, dateTo: d }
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
        const today = toDateStr(now)
        return { dateFrom: toDateStr(first), dateTo: today }
      }
      case 'custom':
        return { dateFrom: selectedDate, dateTo: selectedDate }
      default:
        return { dateFrom: toDateStr(now), dateTo: toDateStr(now) }
    }
  }

  const { dateFrom, dateTo } = getDateRange()

  const fetchData = useCallback(async () => {
    if (!shopId) return
    setLoading(true)
    try {
      // Send UTC offset so backend can map local dates to correct UTC range
      const utcOffset = -getUtcOffsetMinutes()
      const params = new URLSearchParams({ shopId, dateFrom, dateTo, utcOffset: String(utcOffset) })
      const res = await fetch(`/api/shop/daily-summary?${params}`)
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

  useEffect(() => {
    fetchData()
  }, [fetchData])

  useEffect(() => {
    const handler = () => fetchData()
    window.addEventListener('shop-refresh', handler)
    return () => window.removeEventListener('shop-refresh', handler)
  }, [fetchData])

  if (loading) {
    return (
      <div className="p-4 lg:p-6 space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-12 w-48" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-48" />)}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 lg:p-6 space-y-5">
      {/* Header with Back Button + Date Picker */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setShopPage('home')} className="h-9 w-9">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Calculator className="h-5 w-5 text-[#10b981]" />
            Daily Summary
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-gray-500" />
          <Select
            value={datePeriod}
            onValueChange={setDatePeriod}
          >
            <SelectTrigger className="h-9 w-[160px] border-2 border-emerald-400 text-sm font-semibold focus:ring-emerald-200">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="yesterday">Yesterday</SelectItem>
              <SelectItem value="2_days_ago">2 Days Ago</SelectItem>
              <SelectItem value="3_days_ago">3 Days Ago</SelectItem>
              <SelectItem value="last_week">Last Week</SelectItem>
              <SelectItem value="this_month">This Month</SelectItem>
              <SelectItem value="custom">Custom Date</SelectItem>
            </SelectContent>
          </Select>
          {datePeriod === 'custom' && (
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="h-9 px-3 text-sm border-2 border-gray-300 rounded-md focus:border-emerald-500 focus:ring-emerald-200"
            />
          )}
        </div>
      </div>

      {/* Row 1: Three Big Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

        {/* Card 1: Total Sales */}
        <Card className="border-2 border-emerald-200 shadow-sm overflow-hidden">
          <div className="bg-emerald-500 px-4 py-2.5">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <ShoppingCart className="h-4 w-4" />
              TOTAL SALES
            </h3>
          </div>
          <CardContent className="p-4 space-y-3">
            {/* Payment method breakdown */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm text-gray-600">
                  <Banknote className="h-4 w-4 text-emerald-500" /> Cash
                </span>
                <span className="font-bold text-gray-900">{formatCurrency(data?.sales.cashTotal || 0)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm text-gray-600">
                  <Smartphone className="h-4 w-4 text-blue-500" /> M-Pesa
                </span>
                <span className="font-bold text-gray-900">{formatCurrency(data?.sales.mpesaTotal || 0)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm text-gray-600">
                  <Landmark className="h-4 w-4 text-purple-500" /> Bank
                </span>
                <span className="font-bold text-gray-900">{formatCurrency(data?.sales.bankTotal || 0)}</span>
              </div>
            </div>
            <div className="border-t border-gray-200 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-gray-700">Total</span>
                <span className="text-lg font-bold text-emerald-700">{formatCurrency(data?.sales.total || 0)}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Card 2: Deductions from Daily Sales */}
        <Card className="border-2 border-red-200 shadow-sm overflow-hidden">
          <div className="bg-red-500 px-4 py-2.5">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <TrendingDown className="h-4 w-4" />
              DEDUCTIONS (FROM DAILY SALES)
            </h3>
          </div>
          <CardContent className="p-4 space-y-3">
            <div className="space-y-2">
              {data?.deductions.expense ? (
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-sm text-gray-600">
                    <Receipt className="h-4 w-4 text-red-500" /> Expense
                  </span>
                  <span className="font-bold text-red-600">{formatCurrency(data.deductions.expense)}</span>
                </div>
              ) : null}
              {data?.deductions.cashCredit ? (
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-sm text-gray-600">
                    <HandCoins className="h-4 w-4 text-amber-500" /> Cash Credit
                  </span>
                  <span className="font-bold text-red-600">{formatCurrency(data.deductions.cashCredit)}</span>
                </div>
              ) : null}
              {data?.deductions.supplier ? (
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-sm text-gray-600">
                    <Package className="h-4 w-4 text-orange-500" /> Supplier
                  </span>
                  <span className="font-bold text-red-600">{formatCurrency(data.deductions.supplier)}</span>
                </div>
              ) : null}
              {data?.deductions.creditExtra ? (
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-sm text-gray-600">
                    <HandCoins className="h-4 w-4 text-violet-500" /> Credit Extra
                  </span>
                  <span className="font-bold text-red-600">{formatCurrency(data.deductions.creditExtra)}</span>
                </div>
              ) : null}
              {(!data?.deductions.expense && !data?.deductions.cashCredit && !data?.deductions.supplier && !data?.deductions.creditExtra) && (
                <p className="text-sm text-gray-400 text-center py-2">No deductions today</p>
              )}
            </div>
            <div className="border-t border-gray-200 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-gray-700">Total Deductions</span>
                <span className="text-lg font-bold text-red-600">{formatCurrency(data?.deductions.total || 0)}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Card 3: Net Sales */}
        <Card className="border-2 border-gray-300 shadow-sm overflow-hidden">
          <div className="bg-gray-700 px-4 py-2.5">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Calculator className="h-4 w-4" />
              NET SALES
            </h3>
          </div>
          <CardContent className="p-4 space-y-4">
            {/* Visual breakdown: Sales - Deductions = Net */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Total Sales</span>
                <span className="font-bold text-emerald-700">{formatCurrency(data?.sales.total || 0)}</span>
              </div>
              <div className="flex items-center justify-center">
                <Minus className="h-4 w-4 text-gray-400" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Deductions</span>
                <span className="font-bold text-red-600">{formatCurrency(data?.deductions.total || 0)}</span>
              </div>
              <div className="flex items-center justify-center">
                <Equal className="h-4 w-4 text-gray-400" />
              </div>
            </div>
            <div className="bg-emerald-50 border-2 border-emerald-300 rounded-xl p-4 text-center">
              <p className="text-xs font-semibold text-emerald-600 uppercase tracking-wide">Net Sales</p>
              <p className="text-2xl font-extrabold text-emerald-700 mt-1">{formatCurrency(data?.netSales || 0)}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Row 2: Low Stock + Expiring Soon */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

        {/* Low Stock Items */}
        <Card className="border-2 border-amber-200 shadow-sm overflow-hidden">
          <div className="bg-amber-500 px-4 py-2.5">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              LOW STOCK ITEMS
            </h3>
          </div>
          <CardContent className="p-4">
            {(data?.lowStock || []).length === 0 ? (
              <p className="text-center py-6 text-sm text-gray-400">All items are well stocked ✓</p>
            ) : (
              <div className="max-h-52 overflow-y-auto custom-scrollbar space-y-2">
                {data?.lowStock.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between p-2.5 rounded-lg bg-amber-50 border border-amber-100">
                    <span className="text-sm font-semibold text-gray-800 truncate flex-1">{item.name}</span>
                    <Badge className="bg-red-100 text-red-700 text-xs font-bold border border-red-200 shrink-0 ml-2">
                      Qty: {item.quantity}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Expiring Soon */}
        <Card className="border-2 border-orange-200 shadow-sm overflow-hidden">
          <div className="bg-orange-500 px-4 py-2.5">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Clock className="h-4 w-4" />
              EXPIRING SOON
            </h3>
          </div>
          <CardContent className="p-4">
            {(data?.expiringSoon || []).length === 0 ? (
              <p className="text-center py-6 text-sm text-gray-400">No items expiring soon ✓</p>
            ) : (
              <div className="max-h-52 overflow-y-auto custom-scrollbar space-y-2">
                {data?.expiringSoon.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between p-2.5 rounded-lg bg-orange-50 border border-orange-100">
                    <span className="text-sm font-semibold text-gray-800 truncate flex-1">{item.name}</span>
                    <Badge className={`${item.daysLeft <= 3 ? 'bg-red-100 text-red-700 border-red-200' : item.daysLeft <= 7 ? 'bg-orange-100 text-orange-700 border-orange-200' : 'bg-yellow-100 text-yellow-700 border-yellow-200'} text-xs font-bold border shrink-0 ml-2`}>
                      {item.daysLeft}d left
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
