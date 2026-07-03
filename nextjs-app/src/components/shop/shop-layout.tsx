'use client'

import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react'
import { useAppStore, type ShopPage } from '@/lib/store'
import { ShopSidebar } from './sidebar'
import { ShopHome } from './home'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  Sheet,
  SheetContent,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { cn } from '@/lib/utils'
import { Menu, LogOut, User, Settings, Store, AlertTriangle, RefreshCw, Sun, Moon } from 'lucide-react'
import { MIcon } from '@/components/m-icon'

/* ------------------------------------------------------------------ */
/*  Lazy-loaded page components (reduces initial compile memory)       */
/* ------------------------------------------------------------------ */

const CashSale = lazy(() =>
  import('./cash-sale').then((m) => ({ default: m.CashSale }))
)
const EditSales = lazy(() =>
  import('./edit-sales').then((m) => ({ default: m.EditSales }))
)
const Stock = lazy(() =>
  import('./stock').then((m) => ({ default: m.Stock }))
)
const Expenses = lazy(() =>
  import('./expenses').then((m) => ({ default: m.Expenses }))
)
const CreditSuppliers = lazy(() =>
  import('./credit-suppliers').then((m) => ({ default: m.CreditSuppliers }))
)
const Payments = lazy(() =>
  import('./payments').then((m) => ({ default: m.Payments }))
)
const StockPurchases = lazy(() =>
  import('./stock-purchases').then((m) => ({ default: m.StockPurchases }))
)
const AccountBalances = lazy(() =>
  import('./account-balances').then((m) => ({ default: m.AccountBalances }))
)
const SummaryReport = lazy(() =>
  import('./reports/summary-report').then((m) => ({ default: m.SummaryReport }))
)
const SalesReport = lazy(() =>
  import('./reports/sales-report').then((m) => ({ default: m.SalesReport }))
)
const ExpenseReport = lazy(() =>
  import('./reports/expense-report').then((m) => ({ default: m.ExpenseReport }))
)
const StockReport = lazy(() =>
  import('./reports/stock-report').then((m) => ({ default: m.StockReport }))
)
const CreditReport = lazy(() =>
  import('./reports/credit-report').then((m) => ({ default: m.CreditReport }))
)
const SupplierReport = lazy(() =>
  import('./reports/supplier-report').then((m) => ({ default: m.SupplierReport }))
)
const PaymentHistory = lazy(() =>
  import('./reports/payment-history').then((m) => ({ default: m.PaymentHistory }))
)
const RecoveryBin = lazy(() =>
  import('./recovery-bin').then((m) => ({ default: m.RecoveryBin }))
)
const GenerateReport = lazy(() =>
  import('./reports/generate-report').then((m) => ({ default: m.GenerateReport }))
)
const Accounts = lazy(() =>
  import('./accounts').then((m) => ({ default: m.Accounts }))
)
const ShopManagement = lazy(() =>
  import('./shop-mgmt').then((m) => ({ default: m.ShopManagement }))
)
const ShopProfile = lazy(() =>
  import('./profile').then((m) => ({ default: m.ShopProfile }))
)
const Reminders = lazy(() =>
  import('./reminders').then((m) => ({ default: m.Reminders }))
)
const RecentActivity = lazy(() =>
  import('./recent-activity').then((m) => ({ default: m.RecentActivity }))
)

/* ------------------------------------------------------------------ */
/*  Page component mapping                                             */
/* ------------------------------------------------------------------ */

const pageComponents: Record<ShopPage, React.ComponentType> = {
  home: ShopHome,
  'cash-sale': CashSale,
  'edit-sales': EditSales,
  stock: Stock,
  expenses: Expenses,
  'credit-suppliers': CreditSuppliers,
  payments: Payments,
  'stock-purchases': StockPurchases,
  'account-balances': AccountBalances,
  'summary-report': SummaryReport,
  'sales-report': SalesReport,
  'expense-report': ExpenseReport,
  'stock-report': StockReport,
  'credit-report': CreditReport,
  'supplier-report': SupplierReport,
  'payment-history': PaymentHistory,
  'recovery-bin': RecoveryBin,
  reminders: Reminders,
  'recent-activity': RecentActivity,
  'generate-report': GenerateReport,
  accounts: Accounts,
  'shop-mgmt': ShopManagement,
  profile: ShopProfile,
  reports: () => null as unknown as React.ReactElement,
}

const pageTitles: Record<ShopPage, string> = {
  home: 'Dashboard',
  'cash-sale': 'Cash Sale',
  'edit-sales': 'Edit Cash Sale',
  stock: 'Add Stock',
  expenses: 'Expenses',
  'credit-suppliers': 'Add Credit Sale',
  payments: 'Payments',
  'stock-purchases': 'Stock Purchases',
  'account-balances': 'Account Balances',
  'summary-report': 'Summary Report',
  'sales-report': 'Sales Report',
  'expense-report': 'Expense Report',
  'stock-report': 'Stock Report',
  'credit-report': 'Credit Report',
  'supplier-report': 'Supplier Report',
  'payment-history': 'Payment History',
  'recovery-bin': 'Recovery Bin',
  reminders: 'Reminders',
  'recent-activity': 'Recent Activity',
  'generate-report': 'Generate Full Report',
  accounts: 'Accounts',
  'shop-mgmt': 'Shop Management',
  profile: 'Profile',
  reports: 'Reports',
}

/* ------------------------------------------------------------------ */
/*  Layout                                                             */
/* ------------------------------------------------------------------ */

export function ShopLayout() {
  const { shopPage, user, currentShop, logout, myShops, darkMode, toggleDarkMode, setMyShops, setCurrentShop } = useAppStore()

  /* Apply dark class to document on mount and when darkMode changes */
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  }, [darkMode])

  /* Load shops if not loaded yet (e.g. owner switching from owner view) */
  const shopsLoadedRef = useRef(false)
  useEffect(() => {
    if (shopsLoadedRef.current) return
    // Skip if page.tsx already loaded shops and set the correct shop
    if (myShops.length > 0 && currentShop) {
      shopsLoadedRef.current = true
      return
    }
    shopsLoadedRef.current = true
    let cancelled = false
    async function loadShops() {
      try {

        const res = await fetch('/api/shop/my-shops')
        if (res.ok && !cancelled) {
          const data = await res.json()
          const shops = data.data || data.shops || []
          if (Array.isArray(shops) && shops.length > 0 && !cancelled) {
            setMyShops(shops)
            // Only set shop if not already set by page.tsx
            if (!useAppStore.getState().currentShop) {
              // CRITICAL: Respect persisted shop ID from localStorage
              const persistedId = typeof window !== 'undefined' ? localStorage.getItem('sm_currentShopId') : null
              const currentUser = useAppStore.getState().user
              const primaryShop = shops.find((s: { id: string }) => s.id === persistedId) || shops.find((s: { id: string }) => s.id === currentUser?.shopId) || shops[0]
              setCurrentShop(primaryShop)
            }
          }
        }
      } catch {
        // Shop load failed, continue anyway
      }
    }
    loadShops()
    return () => { cancelled = true }
  }, []) // Run only once on mount
  const [mobileOpen, setMobileOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const PageComponent = pageComponents[shopPage] || ShopHome
  const initials = user?.fullName
    ? user.fullName.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)
    : user?.username?.slice(0, 2).toUpperCase() || 'SH'

  const showSubscriptionWarning =
    currentShop?.status === 'expiring' || currentShop?.status === 'grace'

  /* Dispatch a custom event that pages can listen to for data refresh */
  const handleRefresh = useCallback(() => {
    setRefreshing(true)
    window.dispatchEvent(new CustomEvent('shop-refresh'))
    // Brief visual feedback
    setTimeout(() => setRefreshing(false), 800)
  }, [])

  return (
    <div className="h-screen flex overflow-hidden bg-[#f8fafc] dark:bg-[#1a2332]">
      {/* Desktop Sidebar */}
      <div className="hidden lg:flex shrink-0 h-full">
        <ShopSidebar />
      </div>

      {/* Mobile Sidebar Sheet */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="p-0 w-60 bg-[#1e293b] border-0">
          <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
          <ShopSidebar onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Top Bar */}
        <header className="h-14 bg-white dark:bg-[#1e293b] border-b border-gray-200 dark:border-white/10 flex items-center justify-between px-4 lg:px-6 shrink-0">
          {/* Left: Hamburger + Title + Subtitle */}
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden shrink-0 h-9 w-9"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="hidden sm:flex h-7 w-7 items-center justify-center rounded-md bg-[#e94560] shrink-0">
                <MIcon className="h-4 w-4 text-white" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-gray-900 dark:text-white truncate leading-tight">
                  Missanpro<span className="mx-1.5 text-gray-300 dark:text-gray-600">·</span>{pageTitles[shopPage]}
                </h2>
              </div>
            </div>
          </div>

          {/* Right: Shop name + Refresh + Bell + User */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Shop Name Pill — click goes to shop settings */}
            <button
              type="button"
              onClick={() => useAppStore.getState().setShopPage('shop-mgmt')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#e94560]/10 hover:bg-[#e94560]/20 transition-colors border-0 outline-none text-sm font-semibold text-gray-800 dark:text-gray-200 cursor-pointer"
            >
              <Store className="h-3.5 w-3.5 text-[#e94560]" />
              <span className="max-w-[140px] truncate">{currentShop?.name || 'Shop'}</span>
            </button>

            {/* Theme Toggle */}
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
              onClick={toggleDarkMode}
              title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>

            {/* Refresh Button */}
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-gray-500 hover:text-gray-700"
              onClick={handleRefresh}
              title="Refresh data"
            >
              <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
            </Button>

            {/* User Menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="flex items-center gap-2 px-2 h-9">
                  <Avatar className="h-7 w-7">
                    <AvatarImage src={user?.profilePhoto} />
                    <AvatarFallback className="bg-[#1e293b] text-white text-xs">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="hidden md:flex flex-col items-start">
                    <span className="text-sm font-medium leading-tight">{user?.fullName || 'User'}</span>
                    <span className="text-[11px] text-muted-foreground leading-tight">{user?.role || 'admin'}</span>
                  </div>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem
                  onClick={() => useAppStore.getState().setShopPage('profile')}
                >
                  <User className="h-4 w-4 mr-2" />
                  Profile
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => useAppStore.getState().setShopPage('shop-mgmt')}
                >
                  <Settings className="h-4 w-4 mr-2" />
                  Shop Settings
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={logout} className="text-red-600 focus:text-red-600">
                  <LogOut className="h-4 w-4 mr-2" />
                  Logout
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Subscription Warning */}
        {showSubscriptionWarning && (
          <div className="px-4 pt-3">
            <Alert className="border-amber-400 bg-amber-50 py-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <AlertDescription className="text-amber-800 text-sm">
                {currentShop?.status === 'expiring'
                  ? 'Your subscription is expiring soon. Renew to avoid service interruption.'
                  : 'Subscription expired. You are in the grace period. Renew now to restore full access.'}
              </AlertDescription>
            </Alert>
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto custom-scrollbar bg-[#f8fafc] dark:bg-[#0f1923]">
          <Suspense fallback={
            <div className="flex items-center justify-center h-64">
              <div className="h-8 w-8 rounded-full border-2 border-[#2c5282] border-t-transparent animate-spin" />
            </div>
          }>
            <PageComponent />
          </Suspense>
        </main>
      </div>
    </div>
  )
}
