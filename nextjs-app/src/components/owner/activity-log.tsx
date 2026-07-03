'use client'

import { useEffect, useState, useCallback, useMemo } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAppStore } from '@/lib/store'
import { getDateRangeDates, type PeriodOption } from '@/lib/date-utils'
import {
  Users,
  MapPin,
  Store,
  LogIn,
  Clock,
  TrendingUp,
  Calendar,
} from 'lucide-react'

interface ActivityEntry {
  id: string
  date: string
  userName: string
  shopName: string
  action: string
  details: string
}

interface ActivitySummary {
  totalActivities: number
  uniqueUsersLogged: number
  uniqueShopsActive: number
  mostActiveUser: string
  todayLogins: number
  uniqueLocations: number
  mostActiveShop: string
  activitiesThisWeek: number
}

const defaultSummary: ActivitySummary = {
  totalActivities: 0,
  uniqueUsersLogged: 0,
  uniqueShopsActive: 0,
  mostActiveUser: '-',
  todayLogins: 0,
  uniqueLocations: 0,
  mostActiveShop: '-',
  activitiesThisWeek: 0,
}

interface SummaryCardConfig {
  label: string
  key: keyof ActivitySummary
  icon: React.ReactNode
  borderColor: string
  iconBg: string
  iconColor: string
  subtitle?: string
}

const summaryCards: SummaryCardConfig[] = [
  {
    label: 'People Logged In',
    key: 'uniqueUsersLogged',
    icon: <Users className="h-6 w-6" />,
    borderColor: 'border-sky-500',
    iconBg: 'bg-sky-100',
    iconColor: 'text-sky-600',
    subtitle: 'Unique users active today',
  },
  {
    label: 'Active Shops',
    key: 'uniqueShopsActive',
    icon: <Store className="h-6 w-6" />,
    borderColor: 'border-emerald-500',
    iconBg: 'bg-emerald-100',
    iconColor: 'text-emerald-600',
    subtitle: 'Shops with recent activity',
  },
  {
    label: 'Locations',
    key: 'uniqueLocations',
    icon: <MapPin className="h-6 w-6" />,
    borderColor: 'border-amber-500',
    iconBg: 'bg-amber-100',
    iconColor: 'text-amber-600',
    subtitle: 'Unique shop locations',
  },
  {
    label: 'Most Active User',
    key: 'mostActiveUser',
    icon: <TrendingUp className="h-6 w-6" />,
    borderColor: 'border-purple-500',
    iconBg: 'bg-purple-100',
    iconColor: 'text-purple-600',
    subtitle: 'User with most actions',
  },
]

const DATE_OPTIONS = [
  { label: 'Today', value: 'today' },
  { label: 'Yesterday', value: 'yesterday' },
  { label: 'This Week', value: 'this_week' },
  { label: 'Last Week', value: 'last_week' },
  { label: 'This Month', value: 'this_month' },
  { label: 'Last Month', value: 'last_month' },
  { label: 'This Year', value: 'this_year' },
  { label: 'Last Year', value: 'last_year' },
]

export function ActivityLog() {
  const [summary, setSummary] = useState<ActivitySummary>(defaultSummary)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dateFilter, setDateFilter] = useState('today')

  const { dateFrom, dateTo } = useMemo(() => {
    const range = getDateRangeDates(dateFilter as PeriodOption)
    return {
      dateFrom: range.from.toISOString(),
      dateTo: range.to.toISOString(),
    }
  }, [dateFilter])

  const fetchActivitySummary = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const range = getDateRangeDates(dateFilter as PeriodOption)
      const response = await fetch(`/api/owner/activity-log?dateFrom=${range.from.toISOString()}&dateTo=${range.to.toISOString()}`)
      if (!response.ok) throw new Error('Failed to fetch activity log')
      const data = await response.json()
      const entries: ActivityEntry[] = data.data?.entries || data.entries || []

      // Calculate summary
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      const weekAgo = new Date(today)
      weekAgo.setDate(weekAgo.getDate() - 7)

      const loginEntries = entries.filter((e) =>
        e.action.toLowerCase().includes('login')
      )
      const todayLoginEntries = loginEntries.filter((e) => new Date(e.date) >= today)
      const weekEntries = entries.filter((e) => new Date(e.date) >= weekAgo)

      const uniqueUsers = [...new Set(loginEntries.map((e) => e.userName))]
      const uniqueShops = [...new Set(entries.map((e) => e.shopName))]
      const uniqueLocations = [...new Set(
        entries.filter((e) => e.shopName !== '-').map((e) => e.shopName)
      )]

      // Most active user
      const userCounts: Record<string, number> = {}
      entries.forEach((e) => {
        if (e.userName && e.userName !== 'System') {
          userCounts[e.userName] = (userCounts[e.userName] || 0) + 1
        }
      })
      const mostActiveUser = Object.entries(userCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '-'

      // Most active shop
      const shopCounts: Record<string, number> = {}
      entries.forEach((e) => {
        if (e.shopName && e.shopName !== '-') {
          shopCounts[e.shopName] = (shopCounts[e.shopName] || 0) + 1
        }
      })
      const mostActiveShop = Object.entries(shopCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '-'

      setSummary({
        totalActivities: entries.length,
        uniqueUsersLogged: uniqueUsers.length,
        uniqueShopsActive: uniqueShops.length,
        mostActiveUser,
        todayLogins: todayLoginEntries.length,
        uniqueLocations: uniqueLocations.length,
        mostActiveShop,
        activitiesThisWeek: weekEntries.length,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setLoading(false)
    }
  }, [dateFilter])

  useEffect(() => {
    fetchActivitySummary()
  }, [fetchActivitySummary])

  if (error) {
    return (
      <div className="p-6">
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700">
          {error}
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 lg:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-gray-900 text-xl font-bold">Activity Overview</h1>
          <p className="text-gray-500 text-sm mt-1">System activity summary at a glance</p>
        </div>
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-gray-400" />
          <Select
            value={dateFilter}
            onValueChange={setDateFilter}
          >
            <SelectTrigger className="w-[180px] bg-gray-50 border border-gray-200 text-gray-900 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-white border-gray-200">
              {DATE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value} className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {summaryCards.map((card) => (
          <Card
            key={card.key}
            className={`bg-white rounded-xl shadow-sm border border-gray-100 border-l-4 ${card.borderColor} hover:shadow-md transition-shadow`}
          >
            <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-4">
              <CardTitle className="text-[10px] lg:text-xs font-medium text-gray-500 uppercase tracking-wider">
                {card.label}
              </CardTitle>
              <div className={`rounded-full p-2 ${card.iconBg}`}>
                <span className={card.iconColor}>
                  {card.icon}
                </span>
              </div>
            </CardHeader>
            <CardContent className="pb-4 px-4">
              {loading ? (
                <Skeleton className="h-7 w-24 bg-gray-100" />
              ) : (
                <>
                  <p className="text-xl lg:text-2xl font-bold text-gray-900 truncate">
                    {typeof summary[card.key] === 'number'
                      ? (summary[card.key] as number).toLocaleString()
                      : String(summary[card.key])}
                  </p>
                  {card.subtitle && (
                    <p className="text-xs text-gray-400 mt-1">{card.subtitle}</p>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Additional Stats Row */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
          <CardContent className="pt-4 pb-4 px-4 flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-teal-100 shrink-0">
              <LogIn className="h-5 w-5 text-teal-600" />
            </div>
            <div>
              {loading ? (
                <Skeleton className="h-5 w-12 bg-gray-100" />
              ) : (
                <p className="text-lg font-bold text-gray-900">{summary.todayLogins}</p>
              )}
              <p className="text-[10px] text-gray-400 uppercase tracking-wider">Logins Today</p>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
          <CardContent className="pt-4 pb-4 px-4 flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-orange-100 shrink-0">
              <Clock className="h-5 w-5 text-orange-600" />
            </div>
            <div>
              {loading ? (
                <Skeleton className="h-5 w-12 bg-gray-100" />
              ) : (
                <p className="text-lg font-bold text-gray-900">{summary.activitiesThisWeek}</p>
              )}
              <p className="text-[10px] text-gray-400 uppercase tracking-wider">Activities This Week</p>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
          <CardContent className="pt-4 pb-4 px-4 flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-pink-100 shrink-0">
              <Store className="h-5 w-5 text-pink-600" />
            </div>
            <div>
              {loading ? (
                <Skeleton className="h-5 w-16 bg-gray-100" />
              ) : (
                <p className="text-lg font-bold text-gray-900 truncate">{summary.mostActiveShop}</p>
              )}
              <p className="text-[10px] text-gray-400 uppercase tracking-wider">Most Active Shop</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
