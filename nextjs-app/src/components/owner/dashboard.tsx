'use client'

import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/lib/store'
import { formatCurrency } from '@/lib/auth'
import {
  Store,
  CheckCircle,
  Clock,
  XCircle,
  Users,
  DollarSign,
  Plus,
  UserCog,
  Settings,
  ClipboardList,
  BarChart3,
} from 'lucide-react'

interface DashboardMetrics {
  totalShops: number
  activeShops: number
  suspendedShops: number
  expiringSoon: number
  inGracePeriod: number
  addedThisMonth: number
  totalUsers: number
  suspendedUsers: number
  totalRevenue: number
}

const defaultMetrics: DashboardMetrics = {
  totalShops: 0,
  activeShops: 0,
  suspendedShops: 0,
  expiringSoon: 0,
  inGracePeriod: 0,
  addedThisMonth: 0,
  totalUsers: 0,
  suspendedUsers: 0,
  totalRevenue: 0,
}

interface MetricCardConfig {
  label: string
  key: keyof DashboardMetrics
  icon: React.ReactNode
  borderColor: string
  iconBg: string
  iconColor: string
  isCurrency?: boolean
}

const metricCards: MetricCardConfig[] = [
  { label: 'Total Shops', key: 'totalShops', icon: <Store className="h-6 w-6" />, borderColor: 'border-sky-500', iconBg: 'bg-sky-100', iconColor: 'text-sky-600' },
  { label: 'Active Shops', key: 'activeShops', icon: <CheckCircle className="h-6 w-6" />, borderColor: 'border-green-500', iconBg: 'bg-green-100', iconColor: 'text-green-600' },
  { label: 'Expiring Soon', key: 'expiringSoon', icon: <Clock className="h-6 w-6" />, borderColor: 'border-amber-500', iconBg: 'bg-amber-100', iconColor: 'text-amber-600' },
  { label: 'Suspended', key: 'suspendedShops', icon: <XCircle className="h-6 w-6" />, borderColor: 'border-red-500', iconBg: 'bg-red-100', iconColor: 'text-red-600' },
  { label: 'Total Users', key: 'totalUsers', icon: <Users className="h-6 w-6" />, borderColor: 'border-purple-500', iconBg: 'bg-purple-100', iconColor: 'text-purple-600' },
  { label: 'Revenue', key: 'totalRevenue', icon: <DollarSign className="h-6 w-6" />, borderColor: 'border-emerald-500', iconBg: 'bg-emerald-100', iconColor: 'text-emerald-600', isCurrency: true },
]

interface QuickAction {
  label: string
  icon: React.ReactNode
  color: string
  bg: string
  page: string
  permission?: string
  fullOnly?: boolean
}

const quickActions: QuickAction[] = [
  { label: 'Register Shop', icon: <Plus className="h-5 w-5" />, color: 'text-white', bg: 'bg-sky-600 hover:bg-sky-700', page: 'register-shop' },
  { label: 'Manage Shops', icon: <Settings className="h-5 w-5" />, color: 'text-white', bg: 'bg-emerald-600 hover:bg-emerald-700', page: 'manage-shops' },
  { label: 'Manage Users', icon: <UserCog className="h-5 w-5" />, color: 'text-white', bg: 'bg-purple-600 hover:bg-purple-700', page: 'manage-users' },
  { label: 'Categories', icon: <BarChart3 className="h-5 w-5" />, color: 'text-white', bg: 'bg-teal-600 hover:bg-teal-700', page: 'categories' },
  { label: 'Summary Report', icon: <BarChart3 className="h-5 w-5" />, color: 'text-white', bg: 'bg-teal-600 hover:bg-teal-700', page: 'shops-info', fullOnly: true },
  { label: 'Activity Log', icon: <ClipboardList className="h-5 w-5" />, color: 'text-white', bg: 'bg-amber-600 hover:bg-amber-700', page: 'activity-log', fullOnly: true },
]

export function OwnerDashboard() {
  const [metrics, setMetrics] = useState<DashboardMetrics>(defaultMetrics)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const user = useAppStore((s) => s.user)
  const isFullOwner = useAppStore((s) => s.isFullOwner)
  const isFull = isFullOwner()
  const setOwnerPage = useAppStore((s) => s.setOwnerPage)

  useEffect(() => {
    async function fetchDashboard() {
      try {
        setLoading(true)
        setError(null)
        const dashRes = await fetch('/api/owner/dashboard', { })
        if (dashRes.ok) {
          const json = await dashRes.json()
          const data = json.data || json
          setMetrics({ ...defaultMetrics, ...data })
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred')
      } finally {
        setLoading(false)
      }
    }
    fetchDashboard()
  }, [])

  if (error) {
    return (
      <div className="p-6">
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-600">
          {error}
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* Welcome Message */}
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-sky-500 to-sky-600 p-6">
        <div className="relative z-10">
          <h1 className="text-2xl lg:text-3xl font-bold text-white">
            Welcome back, <span className="text-white/90">{user?.fullName || 'Owner'}</span>
          </h1>
          <p className="text-white/80 mt-1 text-sm">
            Your Missanpro system at a glance. All systems operational.
          </p>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 lg:gap-4">
        {metricCards.map((card) => (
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
                <Skeleton className="h-7 w-16 bg-gray-100" />
              ) : (
                <p className="text-xl lg:text-2xl font-bold text-gray-900">
                  {card.isCurrency
                    ? formatCurrency(metrics[card.key] as number)
                    : (metrics[card.key] as number).toLocaleString()}
                </p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {quickActions
          .filter((action) => !action.fullOnly || isFull)
          .map((action) => (
          <Button
            key={action.page}
            onClick={() => setOwnerPage(action.page as 'register-shop')}
            className={`${action.bg} ${action.color} rounded-xl px-4 py-4 text-sm font-medium shadow-sm h-auto flex flex-col items-center justify-center gap-2`}
          >
            <span>{action.icon}</span>
            <span>{action.label}</span>
          </Button>
        ))}
      </div>
    </div>
  )
}
