import { create } from 'zustand'

export type ViewMode = 'login' | 'owner' | 'shop'
export type OwnerPage = 'dashboard' | 'register-shop' | 'manage-shops' | 'manage-users' | 'system-status' | 'activity-log' | 'shops-info' | 'add-owner' | 'categories' | 'profile'
export type ShopPage =
  | 'home'
  | 'cash-sale'
  | 'edit-sales'
  | 'stock'
  | 'expenses'
  | 'credit-suppliers'
  | 'payments'
  | 'stock-purchases'
  | 'account-balances'
  | 'summary-report'
  | 'sales-report'
  | 'expense-report'
  | 'stock-report'
  | 'credit-report'
  | 'supplier-report'
  | 'payment-history'
  | 'recovery-bin'
  | 'reminders'
  | 'recent-activity'
  | 'generate-report'
  | 'accounts'
  | 'shop-mgmt'
  | 'profile'
  | 'reports'

export interface Permissions {
  [key: string]: number
}

export interface AuthUser {
  id: string
  username: string
  fullName: string
  role: string
  ownerType: string
  permissions: Permissions
  shopId: string | null
  suspended: boolean
  profilePhoto: string
  email?: string
  phone?: string
}

export interface ShopModuleData {
  id: string
  moduleName: string
  enabled: boolean
}

export interface ShopData {
  id: string
  name: string
  country: string
  city: string
  location: string
  subLocation: string
  category: string
  phone: string
  email: string
  currency: string
  receiptFooter?: string | null
  receiptFormat?: string | null
  receiptHeader?: string | null
  receiptMessage?: string | null
  receiptPrefix?: string
  receiptCounter?: number
  showPhoneOnReceipt?: boolean
  showEmailOnReceipt?: boolean
  logoUrl?: string | null
  lowStockThreshold?: number | null
  status: string
  subscriptionPlanId?: string | null
  subscriptionStart?: string | null
  subscriptionEnd: string | null
  subscriptionGraceEnd?: string | null
  plan?: { name: string; durationDays: number } | null
  modules?: ShopModuleData[]
  shopModules?: ShopModuleData[]
  createdAt?: string
  updatedAt?: string
}

export interface AccountBalanceData {
  id: string
  shopId: string
  cashBalance: number
  mpesaBalance: number
  bankBalance: number
}

interface AppState {
  // Auth — token is no longer stored client-side (httpOnly cookie)
  user: AuthUser | null
  isAuthenticated: boolean

  // Navigation
  currentView: ViewMode
  ownerPage: OwnerPage
  shopPage: ShopPage

  // Current shop context
  currentShop: ShopData | null

  // Multi-shop support
  myShops: ShopData[]

  // Theme
  darkMode: boolean

  // Cross-link navigation
  crossLinkSearch: string

  // Hydration
  _hydrated: boolean

  // Actions
  setUser: (user: AuthUser | null) => void
  login: (user: AuthUser) => void
  logout: () => void
  setCurrentView: (view: ViewMode) => void
  setOwnerPage: (page: OwnerPage) => void
  setShopPage: (page: ShopPage) => void
  setCurrentShop: (shop: ShopData | null) => void
  setMyShops: (shops: ShopData[]) => void
  switchShop: (shopId: string) => void
  toggleDarkMode: () => void
  hasPermission: (perm: string) => boolean
  hasModule: (moduleName: string) => boolean
  hasAnyModule: (...moduleNames: string[]) => boolean
  isFullOwner: () => boolean
  isSubOwner: () => boolean
  setCrossLinkSearch: (search: string) => void
}

export const useAppStore = create<AppState>((set, get) => ({
  // No localStorage in initial state — prevents hydration mismatch
  // Token is now stored in an httpOnly cookie, not in client state
  user: null,
  isAuthenticated: false,
  currentView: 'login',
  ownerPage: 'dashboard',
  shopPage: 'home',
  currentShop: null,
  myShops: [],
  darkMode: false,
  _hydrated: false,
  crossLinkSearch: '',

  setUser: (user) => set({ user, isAuthenticated: !!user }),
  login: (user) => {
    const view: ViewMode = user.role === 'owner' ? 'owner' : 'shop'
    set({ user, isAuthenticated: true, currentView: view, ownerPage: 'dashboard', shopPage: 'home' })
  },
  logout: () => {
    // Call the logout API to clear the httpOnly cookie and revoke the token
    fetch('/api/auth/logout', { method: 'POST' }).catch(() => {})
    if (typeof window !== 'undefined') {
      localStorage.removeItem('sm_currentShopId')
    }
    set({ user: null, isAuthenticated: false, currentView: 'login', currentShop: null, myShops: [] })
  },
  setCurrentView: (currentView) => set({ currentView }),
  setOwnerPage: (ownerPage) => set({ ownerPage, crossLinkSearch: '' }),
  setCrossLinkSearch: (crossLinkSearch) => set({ crossLinkSearch }),
  setShopPage: (shopPage) => set({ shopPage }),
  setCurrentShop: (currentShop) => set({ currentShop }),
  setMyShops: (shops) => set({ myShops: shops }),
  switchShop: (shopId) => {
    const { myShops, currentShop } = get()
    if (currentShop?.id === shopId) return
    const shop = myShops.find(s => s.id === shopId)
    if (shop) {
      if (typeof window !== 'undefined') localStorage.setItem('sm_currentShopId', shopId)
      set({ currentShop: shop })
      queueMicrotask(() => {
        window.dispatchEvent(new CustomEvent('shop-refresh'))
      })
    }
  },
  toggleDarkMode: () => {
    const { darkMode } = get()
    const newMode = !darkMode
    if (typeof window !== 'undefined') localStorage.setItem('sm_darkMode', String(newMode))
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', newMode)
    }
    set({ darkMode: newMode })
  },
  hasPermission: (perm: string) => {
    const { user } = get()
    if (!user) return false
    if (user.role === 'owner') return true
    if (user.role === 'superadmin') return true
    return user.permissions?.[perm] === 1
  },
  hasModule: (moduleName: string) => {
    const { currentShop } = get()
    if (!currentShop) return false
    const { user } = get()
    if (user?.role === 'owner') return true
    if (currentShop.shopModules && currentShop.shopModules.length > 0) {
      return currentShop.shopModules.some(m => m.moduleName === moduleName && m.enabled)
    }
    return true
  },
  hasAnyModule: (...moduleNames: string[]) => {
    const { currentShop } = get()
    if (!currentShop) return false
    const { user } = get()
    if (user?.role === 'owner') return true
    const modules = currentShop.shopModules
    if (modules && modules.length > 0) {
      return moduleNames.some(name =>
        modules.some(m => m.moduleName === name && m.enabled)
      )
    }
    return true
  },
  isFullOwner: () => {
    const { user } = get()
    return user?.role === 'owner' && user.ownerType === 'full'
  },
  isSubOwner: () => {
    const { user } = get()
    return user?.role === 'owner' && user.ownerType === 'sub'
  },
}))

/**
 * hydrateStore — Call once on client mount to restore dark mode.
 * Token is no longer stored in localStorage (httpOnly cookie handles persistence).
 */
export function hydrateStore() {
  if (typeof window === 'undefined') return
  // Clean up legacy localStorage token (no longer needed with httpOnly cookie)
  localStorage.removeItem('sm_token')
  const darkMode = localStorage.getItem('sm_darkMode') === 'true'
  useAppStore.setState({ darkMode, _hydrated: true })
}