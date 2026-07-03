'use client'

import { useEffect, useState, useCallback } from 'react'
import { useAppStore } from '@/lib/store'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Activity,
  ShoppingCart,
  Package,
  Receipt,
  Truck,
  CreditCard,
  DollarSign,
  UserPlus,
  User,
  Settings,
  Trash2,
  RefreshCw,
  Clock,
  ClipboardList,
} from 'lucide-react'

interface ActivityEntry {
  id: string
  action: string
  details: string
  date: string
  userName: string
  userRole: string
}

// Map action strings to icons and colors
function getActivityMeta(action: string) {
  const a = action.toLowerCase()
  if (a.includes('sale') || a.includes('cash_sale')) return { icon: ShoppingCart, color: 'text-emerald-600 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-500/10', label: 'Sale' }
  if (a.includes('stock_add') || a.includes('add_stock') || a.includes('stock_updated') || a.includes('stock_update')) return { icon: Package, color: 'text-blue-600 bg-blue-50 dark:text-blue-400 dark:bg-blue-500/10', label: 'Stock' }
  if (a.includes('expense')) return { icon: Receipt, color: 'text-red-600 bg-red-50 dark:text-red-400 dark:bg-red-500/10', label: 'Expense' }
  if (a.includes('stock_purchase') || a.includes('supplier')) return { icon: Truck, color: 'text-orange-600 bg-orange-50 dark:text-orange-400 dark:bg-orange-500/10', label: 'Purchase' }
  if (a.includes('credit_sale') || a.includes('item_credit')) return { icon: CreditCard, color: 'text-purple-600 bg-purple-50 dark:text-purple-400 dark:bg-purple-500/10', label: 'Credit Sale' }
  if (a.includes('cash_credit') || a.includes('cash_disbursement')) return { icon: DollarSign, color: 'text-amber-600 bg-amber-50 dark:text-amber-400 dark:bg-amber-500/10', label: 'Cash Credit' }
  if (a.includes('payment')) return { icon: DollarSign, color: 'text-teal-600 bg-teal-50 dark:text-teal-400 dark:bg-teal-500/10', label: 'Payment' }
  if (a.includes('login')) return { icon: User, color: 'text-green-600 bg-green-50 dark:text-green-400 dark:bg-green-500/10', label: 'Login' }
  if (a.includes('user_create') || a.includes('user_created')) return { icon: UserPlus, color: 'text-indigo-600 bg-indigo-50 dark:text-indigo-400 dark:bg-indigo-500/10', label: 'User' }
  if (a.includes('shop') || a.includes('change_shop')) return { icon: Settings, color: 'text-gray-600 bg-gray-50 dark:text-gray-400 dark:bg-gray-500/10', label: 'Settings' }
  if (a.includes('delete') || a.includes('recovery')) return { icon: Trash2, color: 'text-rose-600 bg-rose-50 dark:text-rose-400 dark:bg-rose-500/10', label: 'Deleted' }
  if (a.includes('stock_edit') || a.includes('sale_edit') || a.includes('edit')) return { icon: RefreshCw, color: 'text-sky-600 bg-sky-50 dark:text-sky-400 dark:bg-sky-500/10', label: 'Edit' }
  if (a.includes('backup')) return { icon: ClipboardList, color: 'text-cyan-600 bg-cyan-50 dark:text-cyan-400 dark:bg-cyan-500/10', label: 'Backup' }
  return { icon: Activity, color: 'text-gray-600 bg-gray-50 dark:text-gray-400 dark:bg-gray-500/10', label: 'Activity' }
}

function formatActivityDate(dateStr: string): string {
  try {
    const d = new Date(dateStr)
    const now = new Date()
    const diffMs = now.getTime() - d.getTime()
    const diffMins = Math.floor(diffMs / 60000)
    const diffHours = Math.floor(diffMs / 3600000)
    const diffDays = Math.floor(diffMs / 86400000)

    if (diffMins < 1) return 'Just now'
    if (diffMins < 60) return `${diffMins}m ago`
    if (diffHours < 24) return `${diffHours}h ago`
    if (diffDays < 7) return `${diffDays}d ago`

    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }) + ' — ' + d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
  } catch {
    return dateStr
  }
}

function formatActionLabel(action: string): string {
  // Convert snake_case action to readable label
  return action
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export function RecentActivity() {
  const { currentShop, user } = useAppStore()
  const shopId = currentShop?.id || user?.shopId

  const [activities, setActivities] = useState<ActivityEntry[]>([])
  const [loading, setLoading] = useState(true)

  const fetchActivities = useCallback(async () => {
    if (!shopId) return
    setLoading(true)
    try {
      const res = await fetch(`/api/shop/activity-log?shopId=${shopId}`)
      if (res.ok) {
        const json = await res.json()
        setActivities(json.data || [])
      }
    } catch {
      // error
    } finally {
      setLoading(false)
    }
  }, [shopId])

  useEffect(() => {
    fetchActivities()
  }, [fetchActivities])

  // Listen for refresh
  useEffect(() => {
    const handler = () => fetchActivities()
    window.addEventListener('shop-refresh', handler)
    return () => window.removeEventListener('shop-refresh', handler)
  }, [fetchActivities])

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center h-10 w-10 rounded-xl bg-[#e94560]/10">
            <Activity className="h-5 w-5 text-[#e94560]" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Recent Activity</h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Last 20 activities in your shop — view only
            </p>
          </div>
        </div>
        <button
          onClick={fetchActivities}
          disabled={loading}
          className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Activity List */}
      <Card className="shadow-sm rounded-xl dark:bg-white/5 dark:border-white/10">
        <CardHeader className="pb-3 border-b dark:border-white/10">
          <CardTitle className="text-base font-semibold flex items-center gap-2 dark:text-white">
            <Clock className="h-4 w-4 text-[#e94560]" />
            Activity Feed
            {!loading && (
              <span className="text-xs font-normal text-gray-400 dark:text-gray-500">
                ({activities.length} of 20)
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-2">
          {loading ? (
            <div className="space-y-4 p-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-start gap-3">
                  <Skeleton className="h-10 w-10 rounded-full shrink-0" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-3/4 rounded" />
                    <Skeleton className="h-3 w-1/2 rounded" />
                  </div>
                  <Skeleton className="h-3 w-16 rounded shrink-0" />
                </div>
              ))}
            </div>
          ) : activities.length === 0 ? (
            <div className="py-12 text-center">
              <div className="flex items-center justify-center h-14 w-14 rounded-full bg-gray-100 dark:bg-white/5 mx-auto mb-4">
                <Activity className="h-7 w-7 text-gray-300 dark:text-gray-600" />
              </div>
              <p className="text-sm font-medium text-gray-500 dark:text-gray-400">No activity yet</p>
              <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                Activities will appear here as you use the system
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-white/5">
              {activities.map((entry) => {
                const meta = getActivityMeta(entry.action)
                const Icon = meta.icon

                return (
                  <div
                    key={entry.id}
                    className="flex items-start gap-3 py-3 px-1 group"
                  >
                    {/* Icon */}
                    <div className={`flex items-center justify-center h-9 w-9 rounded-full shrink-0 ${meta.color}`}>
                      <Icon className="h-4 w-4" />
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-gray-900 dark:text-white leading-tight">
                            {formatActionLabel(entry.action)}
                          </p>
                          {entry.details && (
                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 truncate">
                              {entry.details}
                            </p>
                          )}
                          <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">
                            by {entry.userName}
                            {entry.userRole && (
                              <span className="ml-1 px-1.5 py-0.5 rounded bg-gray-100 dark:bg-white/5 text-gray-400 dark:text-gray-500 text-[10px] font-medium">
                                {entry.userRole}
                              </span>
                            )}
                          </p>
                        </div>
                        <span className="text-[11px] text-gray-400 dark:text-gray-500 whitespace-nowrap shrink-0 mt-0.5">
                          {formatActivityDate(entry.date)}
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
