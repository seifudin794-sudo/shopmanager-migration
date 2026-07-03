'use client'

import { useState } from 'react'
import { useAppStore, type ShopPage } from '@/lib/store'
import { cn } from '@/lib/utils'
import {
  LayoutDashboard,
  FileText,
  ShoppingCart,
  Receipt,
  Package,
  HandCoins,
  Truck,
  Users,
  Store,
  Wallet,
  Recycle,
  BellRing,
  ChevronDown,
  ChevronRight,
  Activity,
} from 'lucide-react'
import { MIcon } from '@/components/m-icon'
import { ScrollArea } from '@/components/ui/scroll-area'

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface NavItem {
  label: string
  page: ShopPage
  icon: React.ReactNode
  permission?: string
  module?: string           // permission module (reports, admin_settings)
  featureModule?: string | string[]  // shop feature module(s) (item_credit, cash_credit, suppliers)
}

interface NavSection {
  title: string
  items: NavItem[]
}

/* ------------------------------------------------------------------ */
/*  Navigation structure — matches uploaded reference design           */
/* ------------------------------------------------------------------ */

const navSections: NavSection[] = [
  {
    title: 'MAIN',
    items: [
      { label: 'Home', page: 'home', icon: <LayoutDashboard className="h-[18px] w-[18px]" /> },
    ],
  },
  {
    title: 'REPORTS',
    items: [
      { label: 'Summary Report', page: 'summary-report', icon: <FileText className="h-[18px] w-[18px]" />, permission: 'view_daily_summary', module: 'reports' },
      { label: 'Sales Report', page: 'sales-report', icon: <ShoppingCart className="h-[18px] w-[18px]" />, permission: 'view_sales_report', module: 'reports' },
      { label: 'Expense Report', page: 'expense-report', icon: <Receipt className="h-[18px] w-[18px]" />, permission: 'view_expense_report', module: 'reports' },
      { label: 'Stock Report', page: 'stock-report', icon: <Package className="h-[18px] w-[18px]" />, permission: 'view_stock_report', module: 'reports' },
      { label: 'Credit Report', page: 'credit-report', icon: <HandCoins className="h-[18px] w-[18px]" />, permission: 'view_credit_report', module: 'reports', featureModule: ['item_credit', 'cash_credit'] },
      { label: 'Supplier Report', page: 'supplier-report', icon: <Truck className="h-[18px] w-[18px]" />, permission: 'view_supplier_report', module: 'reports', featureModule: 'suppliers' },
      { label: 'Payment History', page: 'payment-history', icon: <Wallet className="h-[18px] w-[18px]" />, permission: 'view_supplier_report', module: 'reports' },
    ],
  },
  {
    title: 'ADMINISTRATION',
    items: [
      { label: 'Recovery Bin', page: 'recovery-bin', icon: <Recycle className="h-[18px] w-[18px]" /> },
      { label: 'Reminders', page: 'reminders', icon: <BellRing className="h-[18px] w-[18px]" /> },
      { label: 'Recent Activity', page: 'recent-activity', icon: <Activity className="h-[18px] w-[18px]" /> },
      { label: 'Generate Full Report', page: 'generate-report', icon: <FileText className="h-[18px] w-[18px]" />, permission: 'generate_report', module: 'reports' },
      { label: 'Account Management', page: 'accounts', icon: <Users className="h-[18px] w-[18px]" />, permission: 'account_settings', module: 'admin_settings' },
    ],
  },
]

/* ------------------------------------------------------------------ */
/*  Section Header (always visible for MAIN, clickable for others)     */
/* ------------------------------------------------------------------ */

function SectionHeader({
  title,
  collapsible,
  collapsed,
  onToggle,
}: {
  title: string
  collapsible: boolean
  collapsed?: boolean
  onToggle?: () => void
}) {
  return (
    <button
      type="button"
      onClick={collapsible ? onToggle : undefined}
      className={cn(
        'flex items-center gap-2 px-3 pt-5 pb-2 w-full',
        collapsible && 'cursor-pointer group'
      )}
    >
      <div className="h-px flex-1 bg-white/10" />
      <span
        className={cn(
          'text-[10px] font-bold text-white/30 tracking-[0.15em] uppercase flex items-center gap-1',
          collapsible && 'group-hover:text-white/50 transition-colors'
        )}
      >
        {title}
        {collapsible && (
          <span className="inline-flex transition-transform duration-200 ease-in-out ml-0.5">
            {collapsed ? (
              <ChevronRight className="h-3 w-3 text-white/40" />
            ) : (
              <ChevronDown className="h-3 w-3 text-white/40" />
            )}
          </span>
        )}
      </span>
      <div className="h-px flex-1 bg-white/10" />
    </button>
  )
}

/* ------------------------------------------------------------------ */
/*  Sidebar Component                                                  */
/* ------------------------------------------------------------------ */

interface ShopSidebarProps {
  onNavigate?: () => void
}

export function ShopSidebar({ onNavigate }: ShopSidebarProps) {
  const { shopPage, setShopPage, hasPermission, hasModule, hasAnyModule, user } = useAppStore()

  /* Collapsible section state — MAIN is never collapsible */
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(
    new Set()
  )

  const toggleSection = (title: string) => {
    setCollapsedSections((prev) => {
      const next = new Set(prev)
      if (next.has(title)) {
        next.delete(title)
      } else {
        next.add(title)
      }
      return next
    })
  }

  const handleNavigate = (page: ShopPage) => {
    setShopPage(page)
    onNavigate?.()
  }

  const isItemVisible = (item: NavItem) => {
    if (!item.permission) return true
    // Check permission module (reports, admin_settings)
    if (item.module && !hasModule(item.module)) return false
    // Check shop feature module (item_credit, cash_credit, suppliers)
    if (item.featureModule) {
      if (Array.isArray(item.featureModule)) {
        if (!hasAnyModule(...item.featureModule)) return false
      } else {
        if (!hasModule(item.featureModule)) return false
      }
    }
    return hasPermission(item.permission)
  }

  const roleLabel = user?.role
    ? user.role.charAt(0).toUpperCase() + user.role.slice(1)
    : 'Admin'

  /* MAIN section is never collapsible; REPORTS and ADMINISTRATION are */
  const isCollapsible = (title: string) => title !== 'MAIN'

  return (
    <div className="h-full w-60 bg-[#1e293b] text-white flex flex-col overflow-hidden">
      {/* Logo Area */}
      <div className="flex items-center gap-3 px-4 py-5 border-b border-white/10 shrink-0">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#e94560] shrink-0">
          <MIcon className="h-5 w-5 text-white" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold text-white leading-tight">Missanpro</p>
          <p className="text-[11px] text-white/40 leading-tight mt-0.5">{roleLabel}</p>
        </div>
      </div>

      {/* Navigation */}
      <ScrollArea className="flex-1 overflow-hidden py-1">
        <nav className="flex flex-col gap-0.5 px-2">
          {navSections.map((section) => {
            const visibleItems = section.items.filter(isItemVisible)
            if (visibleItems.length === 0) return null

            const collapsible = isCollapsible(section.title)
            const collapsed = collapsible && collapsedSections.has(section.title)

            return (
              <div key={section.title}>
                <SectionHeader
                  title={section.title}
                  collapsible={collapsible}
                  collapsed={collapsed}
                  onToggle={() => toggleSection(section.title)}
                />

                {/* Collapsible content wrapper with max-height transition */}
                <div
                  className={cn(
                    'transition-all duration-300 ease-in-out overflow-hidden',
                    collapsed ? 'max-h-0 opacity-0' : 'max-h-[2000px] opacity-100'
                  )}
                >
                  {visibleItems.map((item) => {
                    const isActive = shopPage === item.page
                    return (
                      <button
                        key={item.page}
                        onClick={() => handleNavigate(item.page)}
                        className={cn(
                          'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-150 w-full text-left',
                          isActive
                            ? 'bg-white/10 text-white'
                            : 'text-white/60 hover:bg-white/5 hover:text-white'
                        )}
                      >
                        <span className="shrink-0">{item.icon}</span>
                        <span>{item.label}</span>
                        {isActive && (
                          <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#e94560] shrink-0" />
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </nav>
      </ScrollArea>
    </div>
  )
}
