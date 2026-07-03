'use client'

import { useEffect, useState, useCallback } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAppStore } from '@/lib/store'
import { formatCurrency } from '@/lib/auth'
import { getDateRange, PeriodOption } from '@/lib/date-utils'
import { Package, Banknote, Calendar, X } from 'lucide-react'

interface ShopsInfoData {
  totalShops: number
  totalUniqueItems: number
  totalStockQuantity: number
  totalCashSales: number
  totalSalesCount: number
}

const DATE_PRESETS: { value: PeriodOption; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'this_week', label: 'This Week' },
  { value: 'last_week', label: 'Last Week' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'this_year', label: 'This Year' },
  { value: 'last_year', label: 'Last Year' },
]

export function ShopsInfo() {

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [data, setData] = useState<ShopsInfoData | null>(null)

  const [datePreset, setDatePreset] = useState<PeriodOption>('today')
  const defaultRange = getDateRange('today')
  const [startDate, setStartDate] = useState(defaultRange.dateFrom)
  const [endDate, setEndDate] = useState(defaultRange.dateTo)

  const fetchData = useCallback(
    async (start?: string, end?: string) => {
      try {
        setLoading(true)
        setError(null)

        const params = new URLSearchParams()
        if (start) params.set('startDate', start)
        if (end) params.set('endDate', end)

        const response = await fetch(`/api/owner/shops-info?${params.toString()}`)
        if (!response.ok) throw new Error('Failed to fetch shops info')
        const json = await response.json()
        setData(json.data)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred')
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    fetchData(startDate, endDate)
  }, [fetchData, startDate, endDate])

  const handlePresetChange = (value: PeriodOption) => {
    setDatePreset(value)
    const range = getDateRange(value)
    setStartDate(range.dateFrom)
    setEndDate(range.dateTo)
  }

  const handleClear = () => {
    setDatePreset('today')
    const range = getDateRange('today')
    setStartDate(range.dateFrom)
    setEndDate(range.dateTo)
  }

  const lightSelectClass =
    'bg-gray-50 border border-gray-200 text-gray-900 focus:border-sky-400 focus:ring-sky-400/20 focus:ring-offset-0'

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-gray-900 text-xl font-bold">Summary Report</h1>
        <p className="text-gray-500 text-sm mt-1">
          Track your system&apos;s stock and sales across all shops
        </p>
      </div>

      {/* Date Filter Row */}
      <Card className="bg-gradient-to-r from-sky-50 to-sky-100/50 border-sky-200/50 rounded-xl shadow-sm overflow-hidden">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row items-end sm:items-center gap-3">
            <div className="space-y-1.5 w-full sm:w-48">
              <Label className="text-sky-700 text-xs font-medium flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                Date Range
              </Label>
              <Select
                value={datePreset}
                onValueChange={(v) => handlePresetChange(v as PeriodOption)}
              >
                <SelectTrigger className={`${lightSelectClass} bg-white border-sky-200/60`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-white border-gray-200">
                  {DATE_PRESETS.map((p) => (
                    <SelectItem
                      key={p.value}
                      value={p.value}
                      className="text-gray-700 focus:bg-gray-50 focus:text-gray-900"
                    >
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button
              onClick={handleClear}
              variant="outline"
              className="bg-white/70 border-sky-200/60 text-sky-700 hover:bg-white hover:text-sky-800 rounded-lg text-sm shrink-0"
            >
              <X className="h-4 w-4 mr-1.5" />
              Reset
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Error */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700">
          {error}
        </div>
      )}

      {/* Summary Cards - 4 cards in 2x2 grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Total Stock Items Card */}
        <Card className="bg-white rounded-xl shadow-sm border border-gray-100 border-l-4 border-l-sky-500">
          <CardContent className="p-6">
            <div className="flex items-start justify-between">
              <div className="space-y-2">
                <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                  Total Stock Items
                </p>
                {loading ? (
                  <Skeleton className="h-9 w-28 bg-gray-200" />
                ) : (
                  <p className="text-gray-900 font-bold text-3xl">
                    {data?.totalUniqueItems.toLocaleString() ?? '—'}
                  </p>
                )}
                <p className="text-sm text-gray-600">unique items across all shops</p>
              </div>
              <div className="flex items-center justify-center h-12 w-12 rounded-lg bg-sky-100">
                <Package className="h-6 w-6 text-sky-600" />
              </div>
            </div>
            <div className="mt-4 pt-4 border-t border-gray-200">
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-500">Total Quantity in Stock</span>
                {loading ? (
                  <Skeleton className="h-5 w-16 bg-gray-200" />
                ) : (
                  <span className="text-sm font-semibold text-sky-600">
                    {data?.totalStockQuantity.toLocaleString() ?? '—'}
                  </span>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Total Cash Sales Card */}
        <Card className="bg-white rounded-xl shadow-sm border border-gray-100 border-l-4 border-l-emerald-500">
          <CardContent className="p-6">
            <div className="flex items-start justify-between">
              <div className="space-y-2">
                <p className="text-xs font-medium uppercase tracking-wider text-gray-500">
                  Total Cash Sales
                </p>
                {loading ? (
                  <Skeleton className="h-9 w-36 bg-gray-200" />
                ) : (
                  <p className="text-gray-900 font-bold text-3xl">
                    {data ? formatCurrency(data.totalCashSales) : '—'}
                  </p>
                )}
                <p className="text-sm text-gray-600">cash sales only (no credit)</p>
              </div>
              <div className="flex items-center justify-center h-12 w-12 rounded-lg bg-emerald-100">
                <Banknote className="h-6 w-6 text-emerald-600" />
              </div>
            </div>
            <div className="mt-4 pt-4 border-t border-gray-200">
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-500">Total Transactions</span>
                {loading ? (
                  <Skeleton className="h-5 w-16 bg-gray-200" />
                ) : (
                  <span className="text-sm font-semibold text-emerald-600">
                    {data?.totalSalesCount.toLocaleString() ?? '—'}
                  </span>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
