'use client'

import { useState, useEffect, useCallback } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency, formatDate } from '@/lib/auth'
import {
  AlertTriangle,
  Package,
  Clock,
  XCircle,
  CheckCircle2,
  RefreshCw,
  ShoppingBag,
  CreditCard,
  Truck,
  ArrowDown,
  ArrowUp,
  TrendingUp,
  CalendarClock,
} from 'lucide-react'

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface LowStockItem {
  id: string
  name: string
  quantity: number
  threshold: number
  deficit: number
  buyingPrice: number
  sellingPrice: number
}

interface ExpiredItem {
  id: string
  name: string
  quantity: number
  expiryDate: string
  daysExpired: number
  sellingPrice: number
}

interface ExpiringSoonItem {
  id: string
  name: string
  quantity: number
  expiryDate: string
  daysRemaining: number
  sellingPrice: number
}

interface CustomerCreditReminder {
  id: string
  type: 'credit_sale' | 'cash_credit'
  creditorName: string
  creditorPhone: string
  itemName?: string
  reason?: string
  quantity?: number
  total?: number
  amount?: number
  balance: number
  deadline: string
  daysLeft: number
  urgency: 'overdue' | 'urgent' | 'soon'
  status: string
  date: string
}

interface SupplierCreditReminder {
  id: string
  type: 'supplier'
  supplierName: string
  itemsTotalAmount: number
  itemsAmountPaid: number
  itemsBalance: number
  itemsPaymentStatus: string
  shippingCostBalance: number
  shippingPaymentStatus: string
  deadline: string
  daysLeft: number
  urgency: 'overdue' | 'urgent' | 'soon'
  purchaseDate: string
}

interface DeadlineApproachingItem {
  id: string
  type: 'Credit Sale' | 'Cash Credit' | 'Supplier'
  name: string
  amount: number
  deadline: string | null
  daysRemaining: number | null
}

interface RemindersData {
  lowStock: LowStockItem[]
  expired: ExpiredItem[]
  expiringSoon: ExpiringSoonItem[]
  customerCredits: CustomerCreditReminder[]
  supplierCredits: SupplierCreditReminder[]
  deadlineApproaching: DeadlineApproachingItem[]
  summary: {
    lowStockCount: number
    expiredCount: number
    expiringSoonCount: number
    customerCreditCount: number
    supplierCreditCount: number
    deadlineApproachingCount: number
    totalReminders: number
  }
}

type TabId = 'overview' | 'low-stock' | 'expired' | 'expiring-soon' | 'customer-credit' | 'supplier-credit' | 'deadline-approaching'

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function getUrgencyBadge(urgency: 'overdue' | 'urgent' | 'soon') {
  switch (urgency) {
    case 'overdue':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-red-100 text-red-700 border border-red-200">
          <XCircle className="h-3 w-3" />
          Overdue
        </span>
      )
    case 'urgent':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-700 border border-amber-200">
          <AlertTriangle className="h-3 w-3" />
          Urgent
        </span>
      )
    case 'soon':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-yellow-100 text-yellow-700 border border-yellow-200">
          <Clock className="h-3 w-3" />
          Due Soon
        </span>
      )
  }
}

function getDaysLabel(daysLeft: number): { text: string; color: string } {
  if (daysLeft < 0) return { text: `${Math.abs(daysLeft)} days overdue`, color: 'text-red-600 font-bold' }
  if (daysLeft === 0) return { text: 'Due today', color: 'text-red-600 font-bold' }
  if (daysLeft === 1) return { text: 'Due tomorrow', color: 'text-amber-600 font-bold' }
  return { text: `${daysLeft} days left`, color: 'text-yellow-600 font-semibold' }
}

/* ------------------------------------------------------------------ */
/*  Main Component                                                     */
/* ------------------------------------------------------------------ */

export function Reminders() {
  const { currentShop, user } = useAppStore()
  const shopId = currentShop?.id || user?.shopId
  const [data, setData] = useState<RemindersData | null>(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<TabId>('overview')
  const [error, setError] = useState<string | null>(null)

  const fetchReminders = useCallback(async () => {
    if (!shopId) {
      setLoading(false)
      setError('No shop selected. Please select a shop first.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/shop/reminders?shopId=${shopId}`)
      const json = await res.json()
      if (json.success) {
        setData(json.data)
      } else {
        setError(json.error || 'Failed to load reminders')
      }
    } catch (err) {
      setError('Network error. Please check your connection and try again.')
      console.error('Reminders fetch error:', err)
    } finally {
      setLoading(false)
    }
  }, [shopId])

  useEffect(() => {
    fetchReminders()
  }, [fetchReminders])

  // Listen for refresh events
  useEffect(() => {
    const handler = () => fetchReminders()
    window.addEventListener('shop-refresh', handler)
    return () => window.removeEventListener('shop-refresh', handler)
  }, [fetchReminders])

  /* ─── Tabs config ─── */
  const tabs: { id: TabId; label: string; icon: React.ReactNode; count: number }[] = [
    { id: 'overview', label: 'Overview', icon: <TrendingUp className="h-4 w-4" />, count: 0 },
    { id: 'low-stock', label: 'Low Stock', icon: <ArrowDown className="h-4 w-4" />, count: data?.summary.lowStockCount || 0 },
    { id: 'expired', label: 'Expired', icon: <XCircle className="h-4 w-4" />, count: data?.summary.expiredCount || 0 },
    { id: 'expiring-soon', label: 'Expiring Soon', icon: <Clock className="h-4 w-4" />, count: data?.summary.expiringSoonCount || 0 },
    { id: 'customer-credit', label: 'Customer Credit', icon: <CreditCard className="h-4 w-4" />, count: data?.summary.customerCreditCount || 0 },
    { id: 'supplier-credit', label: 'Supplier Credit', icon: <Truck className="h-4 w-4" />, count: data?.summary.supplierCreditCount || 0 },
    { id: 'deadline-approaching', label: 'Deadline Approaching', icon: <CalendarClock className="h-4 w-4" />, count: data?.summary.deadlineApproachingCount || 0 },
  ]

  /* ─── Loading state ─── */
  if (loading && !data) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[400px]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 rounded-full border-3 border-[#e94560] border-t-transparent animate-spin" />
          <p className="text-sm text-gray-500">Loading reminders...</p>
        </div>
      </div>
    )
  }

  /* ─── Error state ─── */
  if (error) {
    return (
      <div className="p-6">
        <div className="flex flex-col items-center justify-center min-h-[300px] gap-4">
          <div className="h-16 w-16 rounded-full bg-red-100 flex items-center justify-center">
            <AlertTriangle className="h-8 w-8 text-red-500" />
          </div>
          <p className="text-gray-600 text-sm">{error}</p>
          <button
            onClick={fetchReminders}
            className="flex items-center gap-2 px-4 py-2 bg-[#e94560] text-white rounded-lg text-sm font-medium hover:bg-[#d63a55] transition-colors"
          >
            <RefreshCw className="h-4 w-4" />
            Retry
          </button>
        </div>
      </div>
    )
  }

  if (!data) return null

  return (
    <div className="p-4 md:p-6 space-y-6">
      {/* ─── Header ─── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-gray-900">Reminders</h1>
          <p className="text-sm text-gray-500 mt-1">
            Track low stock, expiring items, and upcoming credit deadlines
          </p>
        </div>
        <button
          onClick={fetchReminders}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2.5 bg-[#1e293b] text-white rounded-lg text-sm font-medium hover:bg-[#334155] transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* ─── Summary Cards ─── */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 md:gap-4">
          <SummaryCard
            title="Low Stock"
            count={data.summary.lowStockCount}
            icon={<ArrowDown className="h-5 w-5" />}
            color="orange"
            onClick={() => setActiveTab('low-stock')}
          />
          <SummaryCard
            title="Expired"
            count={data.summary.expiredCount}
            icon={<XCircle className="h-5 w-5" />}
            color="red"
            onClick={() => setActiveTab('expired')}
          />
          <SummaryCard
            title="Expiring Soon"
            count={data.summary.expiringSoonCount}
            icon={<Clock className="h-5 w-5" />}
            color="yellow"
            onClick={() => setActiveTab('expiring-soon')}
          />
          <SummaryCard
            title="Customer Credit"
            count={data.summary.customerCreditCount}
            icon={<CreditCard className="h-5 w-5" />}
            color="purple"
            onClick={() => setActiveTab('customer-credit')}
          />
          <SummaryCard
            title="Supplier Credit"
            count={data.summary.supplierCreditCount}
            icon={<Truck className="h-5 w-5" />}
            color="blue"
            onClick={() => setActiveTab('supplier-credit')}
          />
          <SummaryCard
            title="Deadline Approaching"
            count={data.summary.deadlineApproachingCount}
            icon={<CalendarClock className="h-5 w-5" />}
            color="teal"
            onClick={() => setActiveTab('deadline-approaching')}
          />
        </div>
      )}

      {/* ─── Tabs ─── */}
      <div className="border-b border-gray-200">
        <div className="flex gap-1 overflow-x-auto pb-px scrollbar-hide">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-3 md:px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors border-b-2 -mb-px ${
                activeTab === tab.id
                  ? 'border-[#e94560] text-[#e94560]'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              {tab.icon}
              <span className="hidden sm:inline">{tab.label}</span>
              {tab.id !== 'overview' && (
                <span
                  className={`inline-flex items-center justify-center h-5 min-w-[20px] px-1.5 rounded-full text-xs font-bold ${
                    tab.count > 0
                      ? activeTab === tab.id
                        ? 'bg-[#e94560] text-white'
                        : 'bg-gray-100 text-gray-700'
                      : 'bg-gray-100 text-gray-400'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ─── Tab Content ─── */}
      <div className="min-h-[300px]">
        {activeTab === 'overview' && <OverviewTab data={data} setActiveTab={setActiveTab} />}
        {activeTab === 'low-stock' && <LowStockTab items={data.lowStock} />}
        {activeTab === 'expired' && <ExpiredTab items={data.expired} />}
        {activeTab === 'expiring-soon' && <ExpiringSoonTab items={data.expiringSoon} />}
        {activeTab === 'customer-credit' && <CustomerCreditTab items={data.customerCredits} />}
        {activeTab === 'supplier-credit' && <SupplierCreditTab items={data.supplierCredits} />}
        {activeTab === 'deadline-approaching' && <DeadlineApproachingTab items={data.deadlineApproaching} />}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Summary Card                                                        */
/* ------------------------------------------------------------------ */

function SummaryCard({
  title,
  count,
  icon,
  color,
  onClick,
}: {
  title: string
  count: number
  icon: React.ReactNode
  color: string
  onClick: () => void
}) {
  const colorMap: Record<string, { bg: string; iconBg: string; border: string }> = {
    orange: { bg: 'bg-orange-50', iconBg: 'bg-orange-100 text-orange-600', border: 'hover:border-orange-200' },
    red: { bg: 'bg-red-50', iconBg: 'bg-red-100 text-red-600', border: 'hover:border-red-200' },
    yellow: { bg: 'bg-yellow-50', iconBg: 'bg-yellow-100 text-yellow-600', border: 'hover:border-yellow-200' },
    purple: { bg: 'bg-purple-50', iconBg: 'bg-purple-100 text-purple-600', border: 'hover:border-purple-200' },
    blue: { bg: 'bg-blue-50', iconBg: 'bg-blue-100 text-blue-600', border: 'hover:border-blue-200' },
    teal: { bg: 'bg-teal-50', iconBg: 'bg-teal-100 text-teal-600', border: 'hover:border-teal-200' },
  }

  const c = colorMap[color] || colorMap.orange

  return (
    <button
      onClick={onClick}
      className={`relative flex flex-col items-start gap-3 p-4 rounded-xl border border-gray-100 ${c.bg} ${c.border} transition-all duration-200 text-left group cursor-pointer`}
    >
      <div className={`flex items-center justify-center h-10 w-10 rounded-lg ${c.iconBg}`}>
        {icon}
      </div>
      <div>
        <p className="text-2xl font-bold text-gray-900">{count}</p>
        <p className="text-xs font-medium text-gray-500 mt-0.5">{title}</p>
      </div>
      {count > 0 && (
        <div className="absolute top-2 right-2 h-2.5 w-2.5 rounded-full bg-[#e94560] animate-pulse" />
      )}
    </button>
  )
}

/* ------------------------------------------------------------------ */
/*  Overview Tab                                                        */
/* ------------------------------------------------------------------ */

function OverviewTab({ data, setActiveTab }: { data: RemindersData; setActiveTab: (tab: TabId) => void }) {
  const totalReminders = data.summary.totalReminders

  if (totalReminders === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-4">
        <div className="h-20 w-20 rounded-full bg-green-100 flex items-center justify-center">
          <CheckCircle2 className="h-10 w-10 text-green-500" />
        </div>
        <div className="text-center">
          <h3 className="text-lg font-bold text-gray-900">All Clear!</h3>
          <p className="text-sm text-gray-500 mt-1">No reminders at this time. Everything looks good.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Quick overview list */}
      {data.lowStock.length > 0 && (
        <QuickSection
          title="Low Stock Items"
          count={data.lowStock.length}
          color="orange"
          icon={<ArrowDown className="h-4 w-4" />}
          onClick={() => setActiveTab('low-stock')}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {data.lowStock.slice(0, 4).map((item) => (
              <div key={item.id} className="flex items-center justify-between p-3 bg-orange-50 rounded-lg border border-orange-100">
                <div className="flex items-center gap-3">
                  <div className="h-8 w-8 rounded-lg bg-orange-100 flex items-center justify-center">
                    <Package className="h-4 w-4 text-orange-600" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-gray-900">{item.name}</p>
                    <p className="text-xs text-gray-500">Threshold: {item.threshold}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-orange-600">{item.quantity}</p>
                  <p className="text-xs text-gray-400">remaining</p>
                </div>
              </div>
            ))}
          </div>
        </QuickSection>
      )}

      {data.expired.length > 0 && (
        <QuickSection
          title="Expired Items"
          count={data.expired.length}
          color="red"
          icon={<XCircle className="h-4 w-4" />}
          onClick={() => setActiveTab('expired')}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {data.expired.slice(0, 4).map((item) => (
              <div key={item.id} className="flex items-center justify-between p-3 bg-red-50 rounded-lg border border-red-100">
                <div className="flex items-center gap-3">
                  <div className="h-8 w-8 rounded-lg bg-red-100 flex items-center justify-center">
                    <XCircle className="h-4 w-4 text-red-600" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-gray-900">{item.name}</p>
                    <p className="text-xs text-gray-500">Qty: {item.quantity}</p>
                  </div>
                </div>
                <p className="text-xs font-bold text-red-600">
                  {item.daysExpired} day{item.daysExpired !== 1 ? 's' : ''} ago
                </p>
              </div>
            ))}
          </div>
        </QuickSection>
      )}

      {data.customerCredits.length > 0 && (
        <QuickSection
          title="Customer Credit Deadlines"
          count={data.customerCredits.length}
          color="purple"
          icon={<CreditCard className="h-4 w-4" />}
          onClick={() => setActiveTab('customer-credit')}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {data.customerCredits.slice(0, 4).map((item) => {
              const days = getDaysLabel(item.daysLeft)
              return (
                <div key={item.id} className="flex items-center justify-between p-3 bg-purple-50 rounded-lg border border-purple-100">
                  <div className="flex items-center gap-3">
                    <div className="h-8 w-8 rounded-lg bg-purple-100 flex items-center justify-center">
                      <CreditCard className="h-4 w-4 text-purple-600" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-gray-900">{item.creditorName}</p>
                      <p className="text-xs text-gray-500">
                        {item.type === 'credit_sale' ? item.itemName : item.reason}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className={`text-xs ${days.color}`}>{days.text}</p>
                    <p className="text-xs text-gray-400 mt-0.5">Bal: {formatCurrency(item.balance)}</p>
                  </div>
                </div>
              )
            })}
          </div>
        </QuickSection>
      )}

      {data.supplierCredits.length > 0 && (
        <QuickSection
          title="Supplier Credit Deadlines"
          count={data.supplierCredits.length}
          color="blue"
          icon={<Truck className="h-4 w-4" />}
          onClick={() => setActiveTab('supplier-credit')}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {data.supplierCredits.slice(0, 4).map((item) => {
              const days = getDaysLabel(item.daysLeft)
              return (
                <div key={item.id} className="flex items-center justify-between p-3 bg-blue-50 rounded-lg border border-blue-100">
                  <div className="flex items-center gap-3">
                    <div className="h-8 w-8 rounded-lg bg-blue-100 flex items-center justify-center">
                      <Truck className="h-4 w-4 text-blue-600" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-gray-900">{item.supplierName}</p>
                      <p className="text-xs text-gray-500">Items: {item.itemsPaymentStatus}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className={`text-xs ${days.color}`}>{days.text}</p>
                    <p className="text-xs text-gray-400 mt-0.5">Bal: {formatCurrency(item.itemsBalance)}</p>
                  </div>
                </div>
              )
            })}
          </div>
        </QuickSection>
      )}
    </div>
  )
}

function QuickSection({
  title,
  count,
  color,
  icon,
  onClick,
  children,
}: {
  title: string
  count: number
  color: string
  icon: React.ReactNode
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <div className="rounded-xl border border-gray-100 bg-white overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 bg-gray-50 border-b border-gray-100">
        <div className="flex items-center gap-2">
          <span className={`h-5 w-5 rounded flex items-center justify-center text-xs icon-${color}`}>{icon}</span>
          <h3 className="text-sm font-bold text-gray-900">{title}</h3>
          <span className="px-2 py-0.5 rounded-full bg-gray-200 text-xs font-bold text-gray-600">{count}</span>
        </div>
        <button
          onClick={onClick}
          className="text-xs font-medium text-[#e94560] hover:text-[#d63a55] transition-colors"
        >
          View All →
        </button>
      </div>
      <div className="p-3">{children}</div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Low Stock Tab                                                       */
/* ------------------------------------------------------------------ */

function LowStockTab({ items }: { items: LowStockItem[] }) {
  if (items.length === 0) {
    return <EmptyState icon={<Package className="h-8 w-8" />} title="No Low Stock Items" description="All stock items are above their threshold levels." />
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="text-left px-4 py-3 font-semibold text-gray-600">#</th>
              <th className="text-left px-4 py-3 font-semibold text-gray-600">Item Name</th>
              <th className="text-center px-4 py-3 font-semibold text-gray-600">Qty</th>
              <th className="text-center px-4 py-3 font-semibold text-gray-600">Threshold</th>
              <th className="text-center px-4 py-3 font-semibold text-gray-600">Deficit</th>
              <th className="text-right px-4 py-3 font-semibold text-gray-600">Selling Price</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {items.map((item, idx) => (
              <tr key={item.id} className="hover:bg-orange-50/50 transition-colors">
                <td className="px-4 py-3 text-gray-400 text-xs">{idx + 1}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <div className="h-8 w-8 rounded-lg bg-orange-100 flex items-center justify-center shrink-0">
                      <ShoppingBag className="h-4 w-4 text-orange-600" />
                    </div>
                    <span className="font-medium text-gray-900">{item.name}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-center">
                  <span className="inline-flex items-center justify-center h-7 min-w-[32px] px-2 rounded-full bg-red-100 text-red-700 font-bold text-xs">
                    {item.quantity}
                  </span>
                </td>
                <td className="px-4 py-3 text-center text-gray-600">{item.threshold}</td>
                <td className="px-4 py-3 text-center">
                  <span className="inline-flex items-center gap-1 text-orange-600 font-bold text-xs">
                    <ArrowDown className="h-3 w-3" />
                    -{item.deficit}
                  </span>
                </td>
                <td className="px-4 py-3 text-right font-medium text-gray-700">{formatCurrency(item.sellingPrice)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Expired Tab                                                         */
/* ------------------------------------------------------------------ */

function ExpiredTab({ items }: { items: ExpiredItem[] }) {
  if (items.length === 0) {
    return <EmptyState icon={<XCircle className="h-8 w-8" />} title="No Expired Items" description="No stock items have passed their expiry date." />
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="text-left px-4 py-3 font-semibold text-gray-600">#</th>
              <th className="text-left px-4 py-3 font-semibold text-gray-600">Item Name</th>
              <th className="text-center px-4 py-3 font-semibold text-gray-600">Qty</th>
              <th className="text-left px-4 py-3 font-semibold text-gray-600">Expiry Date</th>
              <th className="text-center px-4 py-3 font-semibold text-gray-600">Days Expired</th>
              <th className="text-right px-4 py-3 font-semibold text-gray-600">Selling Price</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {items.map((item, idx) => (
              <tr key={item.id} className="hover:bg-red-50/50 transition-colors">
                <td className="px-4 py-3 text-gray-400 text-xs">{idx + 1}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <div className="h-8 w-8 rounded-lg bg-red-100 flex items-center justify-center shrink-0">
                      <XCircle className="h-4 w-4 text-red-600" />
                    </div>
                    <span className="font-medium text-gray-900">{item.name}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-center font-medium">{item.quantity}</td>
                <td className="px-4 py-3 text-gray-600">{formatDate(item.expiryDate)}</td>
                <td className="px-4 py-3 text-center">
                  <span className="inline-flex items-center justify-center h-7 min-w-[48px] px-2 rounded-full bg-red-100 text-red-700 font-bold text-xs">
                    {item.daysExpired}d
                  </span>
                </td>
                <td className="px-4 py-3 text-right font-medium text-gray-700">{formatCurrency(item.sellingPrice)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Expiring Soon Tab                                                    */
/* ------------------------------------------------------------------ */

function ExpiringSoonTab({ items }: { items: ExpiringSoonItem[] }) {
  if (items.length === 0) {
    return <EmptyState icon={<Clock className="h-8 w-8" />} title="No Items Expiring Soon" description="No stock items are expiring within the next 7 days." />
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="text-left px-4 py-3 font-semibold text-gray-600">#</th>
              <th className="text-left px-4 py-3 font-semibold text-gray-600">Item Name</th>
              <th className="text-center px-4 py-3 font-semibold text-gray-600">Qty</th>
              <th className="text-left px-4 py-3 font-semibold text-gray-600">Expiry Date</th>
              <th className="text-center px-4 py-3 font-semibold text-gray-600">Days Left</th>
              <th className="text-right px-4 py-3 font-semibold text-gray-600">Selling Price</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {items.map((item, idx) => (
              <tr key={item.id} className="hover:bg-yellow-50/50 transition-colors">
                <td className="px-4 py-3 text-gray-400 text-xs">{idx + 1}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <div className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                      item.daysRemaining <= 2 ? 'bg-red-100' : item.daysRemaining <= 4 ? 'bg-amber-100' : 'bg-yellow-100'
                    }`}>
                      <Clock className={`h-4 w-4 ${
                        item.daysRemaining <= 2 ? 'text-red-600' : item.daysRemaining <= 4 ? 'text-amber-600' : 'text-yellow-600'
                      }`} />
                    </div>
                    <span className="font-medium text-gray-900">{item.name}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-center font-medium">{item.quantity}</td>
                <td className="px-4 py-3 text-gray-600">{formatDate(item.expiryDate)}</td>
                <td className="px-4 py-3 text-center">
                  <span className={`inline-flex items-center justify-center h-7 min-w-[48px] px-2 rounded-full font-bold text-xs ${
                    item.daysRemaining <= 2
                      ? 'bg-red-100 text-red-700'
                      : item.daysRemaining <= 4
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-yellow-100 text-yellow-700'
                  }`}>
                    {item.daysRemaining}d
                  </span>
                </td>
                <td className="px-4 py-3 text-right font-medium text-gray-700">{formatCurrency(item.sellingPrice)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Customer Credit Tab                                                 */
/* ------------------------------------------------------------------ */

function CustomerCreditTab({ items }: { items: CustomerCreditReminder[] }) {
  if (items.length === 0) {
    return <EmptyState icon={<CreditCard className="h-8 w-8" />} title="No Customer Credit Deadlines" description="No customer credits are due or approaching their deadline." />
  }

  return (
    <div className="space-y-4">
      {/* Summary bar */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <div className="rounded-lg bg-red-50 border border-red-100 p-3 text-center">
          <p className="text-xs font-medium text-red-500 mb-1">Overdue</p>
          <p className="text-lg font-bold text-red-700">{items.filter((i) => i.urgency === 'overdue').length}</p>
        </div>
        <div className="rounded-lg bg-amber-50 border border-amber-100 p-3 text-center">
          <p className="text-xs font-medium text-amber-500 mb-1">Urgent (≤3 days)</p>
          <p className="text-lg font-bold text-amber-700">{items.filter((i) => i.urgency === 'urgent').length}</p>
        </div>
        <div className="rounded-lg bg-yellow-50 border border-yellow-100 p-3 text-center hidden md:block">
          <p className="text-xs font-medium text-yellow-500 mb-1">Due Soon (≤7 days)</p>
          <p className="text-lg font-bold text-yellow-700">{items.filter((i) => i.urgency === 'soon').length}</p>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="text-left px-4 py-3 font-semibold text-gray-600">#</th>
                <th className="text-left px-4 py-3 font-semibold text-gray-600">Creditor</th>
                <th className="text-left px-4 py-3 font-semibold text-gray-600">Details</th>
                <th className="text-right px-4 py-3 font-semibold text-gray-600">Balance</th>
                <th className="text-left px-4 py-3 font-semibold text-gray-600">Deadline</th>
                <th className="text-center px-4 py-3 font-semibold text-gray-600">Days Left</th>
                <th className="text-center px-4 py-3 font-semibold text-gray-600">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {items.map((item, idx) => {
                const days = getDaysLabel(item.daysLeft)
                return (
                  <tr key={item.id} className={`transition-colors ${
                    item.urgency === 'overdue' ? 'hover:bg-red-50/50' : item.urgency === 'urgent' ? 'hover:bg-amber-50/50' : 'hover:bg-purple-50/50'
                  }`}>
                    <td className="px-4 py-3 text-gray-400 text-xs">{idx + 1}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                          item.urgency === 'overdue' ? 'bg-red-100' : item.urgency === 'urgent' ? 'bg-amber-100' : 'bg-purple-100'
                        }`}>
                          <CreditCard className={`h-4 w-4 ${
                            item.urgency === 'overdue' ? 'text-red-600' : item.urgency === 'urgent' ? 'text-amber-600' : 'text-purple-600'
                          }`} />
                        </div>
                        <div>
                          <p className="font-medium text-gray-900">{item.creditorName}</p>
                          {item.creditorPhone && <p className="text-xs text-gray-400">{item.creditorPhone}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-gray-100 text-xs font-medium">
                        {item.type === 'credit_sale' ? 'Credit Sale' : 'Cash Credit'}
                      </span>
                      <p className="text-xs text-gray-400 mt-1">
                        {item.type === 'credit_sale' ? `${item.itemName} × ${item.quantity}` : item.reason}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <p className="font-bold text-gray-900">{formatCurrency(item.balance)}</p>
                      <p className="text-xs text-gray-400">of {formatCurrency(item.total || item.amount || 0)}</p>
                    </td>
                    <td className="px-4 py-3 text-gray-600">{formatDate(item.deadline)}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={`text-xs font-bold ${days.color}`}>{days.text}</span>
                    </td>
                    <td className="px-4 py-3 text-center">{getUrgencyBadge(item.urgency)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Supplier Credit Tab                                                 */
/* ------------------------------------------------------------------ */

function SupplierCreditTab({ items }: { items: SupplierCreditReminder[] }) {
  if (items.length === 0) {
    return <EmptyState icon={<Truck className="h-8 w-8" />} title="No Supplier Credit Deadlines" description="No supplier credits are due or approaching their deadline." />
  }

  return (
    <div className="space-y-4">
      {/* Summary bar */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <div className="rounded-lg bg-red-50 border border-red-100 p-3 text-center">
          <p className="text-xs font-medium text-red-500 mb-1">Overdue</p>
          <p className="text-lg font-bold text-red-700">{items.filter((i) => i.urgency === 'overdue').length}</p>
        </div>
        <div className="rounded-lg bg-amber-50 border border-amber-100 p-3 text-center">
          <p className="text-xs font-medium text-amber-500 mb-1">Urgent (≤3 days)</p>
          <p className="text-lg font-bold text-amber-700">{items.filter((i) => i.urgency === 'urgent').length}</p>
        </div>
        <div className="rounded-lg bg-yellow-50 border border-yellow-100 p-3 text-center hidden md:block">
          <p className="text-xs font-medium text-yellow-500 mb-1">Due Soon (≤7 days)</p>
          <p className="text-lg font-bold text-yellow-700">{items.filter((i) => i.urgency === 'soon').length}</p>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="text-left px-4 py-3 font-semibold text-gray-600">#</th>
                <th className="text-left px-4 py-3 font-semibold text-gray-600">Supplier</th>
                <th className="text-right px-4 py-3 font-semibold text-gray-600">Items Balance</th>
                <th className="text-center px-4 py-3 font-semibold text-gray-600">Items Status</th>
                <th className="text-right px-4 py-3 font-semibold text-gray-600">Shipping Balance</th>
                <th className="text-center px-4 py-3 font-semibold text-gray-600">Shipping Status</th>
                <th className="text-left px-4 py-3 font-semibold text-gray-600">Deadline</th>
                <th className="text-center px-4 py-3 font-semibold text-gray-600">Days Left</th>
                <th className="text-center px-4 py-3 font-semibold text-gray-600">Urgency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {items.map((item, idx) => {
                const days = getDaysLabel(item.daysLeft)
                return (
                  <tr key={item.id} className={`transition-colors ${
                    item.urgency === 'overdue' ? 'hover:bg-red-50/50' : item.urgency === 'urgent' ? 'hover:bg-amber-50/50' : 'hover:bg-blue-50/50'
                  }`}>
                    <td className="px-4 py-3 text-gray-400 text-xs">{idx + 1}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                          item.urgency === 'overdue' ? 'bg-red-100' : item.urgency === 'urgent' ? 'bg-amber-100' : 'bg-blue-100'
                        }`}>
                          <Truck className={`h-4 w-4 ${
                            item.urgency === 'overdue' ? 'text-red-600' : item.urgency === 'urgent' ? 'text-amber-600' : 'text-blue-600'
                          }`} />
                        </div>
                        <span className="font-medium text-gray-900">{item.supplierName || 'N/A'}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <p className="font-bold text-gray-900">{formatCurrency(item.itemsBalance)}</p>
                      <p className="text-xs text-gray-400">of {formatCurrency(item.itemsTotalAmount)}</p>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <StatusBadge status={item.itemsPaymentStatus} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <p className="font-medium text-gray-700">{formatCurrency(item.shippingCostBalance)}</p>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <StatusBadge status={item.shippingPaymentStatus} />
                    </td>
                    <td className="px-4 py-3 text-gray-600">{formatDate(item.deadline)}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={`text-xs font-bold ${days.color}`}>{days.text}</span>
                    </td>
                    <td className="px-4 py-3 text-center">{getUrgencyBadge(item.urgency)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Deadline Approaching Tab                                           */
/* ------------------------------------------------------------------ */

function DeadlineApproachingTab({ items }: { items: DeadlineApproachingItem[] }) {
  if (items.length === 0) {
    return <EmptyState icon={<CalendarClock className="h-8 w-8" />} title="No Deadlines Approaching" description="No credit or supplier deadlines are within the next 7 days." />
  }

  return (
    <div className="space-y-4">
      {/* Summary bar */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <div className="rounded-lg bg-teal-50 border border-teal-100 p-3 text-center">
          <p className="text-xs font-medium text-teal-500 mb-1">Total Items</p>
          <p className="text-lg font-bold text-teal-700">{items.length}</p>
        </div>
        <div className="rounded-lg bg-amber-50 border border-amber-100 p-3 text-center">
          <p className="text-xs font-medium text-amber-500 mb-1">With Deadline</p>
          <p className="text-lg font-bold text-amber-700">{items.filter((i) => i.deadline).length}</p>
        </div>
        <div className="rounded-lg bg-orange-50 border border-orange-100 p-3 text-center hidden md:block">
          <p className="text-xs font-medium text-orange-500 mb-1">No Deadline</p>
          <p className="text-lg font-bold text-orange-700">{items.filter((i) => !i.deadline).length}</p>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="text-left px-4 py-3 font-semibold text-gray-600">#</th>
                <th className="text-left px-4 py-3 font-semibold text-gray-600">Name</th>
                <th className="text-left px-4 py-3 font-semibold text-gray-600">Type</th>
                <th className="text-right px-4 py-3 font-semibold text-gray-600">Amount / Balance</th>
                <th className="text-left px-4 py-3 font-semibold text-gray-600">Deadline</th>
                <th className="text-center px-4 py-3 font-semibold text-gray-600">Days Remaining</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {items.map((item, idx) => {
                const typeColors: Record<string, string> = {
                  'Credit Sale': 'bg-purple-100 text-purple-700',
                  'Cash Credit': 'bg-amber-100 text-amber-700',
                  'Supplier': 'bg-orange-100 text-orange-700',
                }
                return (
                  <tr key={item.id} className="transition-colors hover:bg-teal-50/50">
                    <td className="px-4 py-3 text-gray-400 text-xs">{idx + 1}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="h-8 w-8 rounded-lg bg-teal-100 flex items-center justify-center shrink-0">
                          {item.type === 'Supplier'
                            ? <Truck className="h-4 w-4 text-teal-600" />
                            : <CreditCard className="h-4 w-4 text-teal-600" />
                          }
                        </div>
                        <span className="font-medium text-gray-900">{item.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${typeColors[item.type] || 'bg-gray-100 text-gray-600'}`}>
                        {item.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <p className="font-bold text-gray-900">{formatCurrency(item.amount)}</p>
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      {item.deadline ? formatDate(item.deadline) : <span className="text-gray-400">—</span>}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {item.daysRemaining !== null ? (
                        <span className={`text-xs font-bold ${
                          item.daysRemaining <= 1 ? 'text-red-600' : item.daysRemaining <= 3 ? 'text-amber-600' : 'text-teal-600'
                        }`}>
                          {item.daysRemaining} day{item.daysRemaining !== 1 ? 's' : ''}
                        </span>
                      ) : (
                        <span className="text-xs text-gray-400">N/A</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Shared Components                                                    */
/* ------------------------------------------------------------------ */

function EmptyState({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 gap-3">
      <div className="h-16 w-16 rounded-full bg-gray-100 flex items-center justify-center text-gray-400">
        {icon}
      </div>
      <div className="text-center">
        <h3 className="text-base font-bold text-gray-900">{title}</h3>
        <p className="text-sm text-gray-500 mt-1">{description}</p>
      </div>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    unpaid: 'bg-red-100 text-red-700 border-red-200',
    partial: 'bg-amber-100 text-amber-700 border-amber-200',
    paid: 'bg-green-100 text-green-700 border-green-200',
  }

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold border ${map[status] || 'bg-gray-100 text-gray-600 border-gray-200'}`}>
      {status}
    </span>
  )
}
