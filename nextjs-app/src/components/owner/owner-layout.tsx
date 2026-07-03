'use client'

import { useState, lazy, Suspense } from 'react'
import { useAppStore, type OwnerPage } from '@/lib/store'
import { OwnerSidebar } from './sidebar'
import { OwnerDashboard } from './dashboard'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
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
import { Bell, Menu, LogOut, User, Settings, ShieldHalf } from 'lucide-react'

/* ------------------------------------------------------------------ */
/*  Lazy-loaded owner page components                                  */
/* ------------------------------------------------------------------ */

const RegisterShop = lazy(() =>
  import('./register-shop').then((m) => ({ default: m.RegisterShop }))
)
const ManageShops = lazy(() =>
  import('./manage-shops').then((m) => ({ default: m.ManageShops }))
)
const ManageUsers = lazy(() =>
  import('./manage-users').then((m) => ({ default: m.ManageUsers }))
)
const SystemStatus = lazy(() =>
  import('./system-status').then((m) => ({ default: m.SystemStatus }))
)
const ActivityLog = lazy(() =>
  import('./activity-log').then((m) => ({ default: m.ActivityLog }))
)
const OwnerProfile = lazy(() =>
  import('./profile').then((m) => ({ default: m.OwnerProfile }))
)
const AddOwner = lazy(() =>
  import('./add-owner').then((m) => ({ default: m.AddOwner }))
)
const ShopsInfo = lazy(() =>
  import('./shops-info').then((m) => ({ default: m.ShopsInfo }))
)
const Categories = lazy(() =>
  import('./categories').then((m) => ({ default: m.Categories }))
)

const pageComponents: Record<OwnerPage, React.ComponentType> = {
  dashboard: OwnerDashboard,
  'register-shop': RegisterShop,
  'manage-shops': ManageShops,
  'manage-users': ManageUsers,
  'system-status': SystemStatus,
  'activity-log': ActivityLog,
  profile: OwnerProfile,
  'add-owner': AddOwner,
  'shops-info': ShopsInfo,
  'categories': Categories,
}

const pageTitles: Record<OwnerPage, string> = {
  dashboard: 'Dashboard',
  'register-shop': 'Register Shop',
  'manage-shops': 'Manage Shops',
  'manage-users': 'Manage Users',
  'system-status': 'System Status',
  'activity-log': 'Activity Log',
  profile: 'Profile',
  'add-owner': 'Add Owner',
  'shops-info': 'Summary Report',
  'categories': 'Categories',
}

export function OwnerLayout() {
  const { ownerPage, user, logout, isFullOwner, isSubOwner } = useAppStore()
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  const isFull = isFullOwner()
  const isSub = isSubOwner()

  const PageComponent = pageComponents[ownerPage] || OwnerDashboard
  const initials = user?.fullName
    ? user.fullName.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)
    : user?.username?.slice(0, 2).toUpperCase() || 'OW'

  return (
    <div className="h-screen flex overflow-hidden bg-[#F0F6F7]">
      {/* Desktop Sidebar */}
      <div className="hidden lg:flex">
        <OwnerSidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
        />
      </div>

      {/* Mobile Sidebar Sheet */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="p-0 w-64 bg-[#86D7F0] border-[#1a3a4a]/10">
          <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
          <OwnerSidebar onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="h-14 bg-white border-b border-gray-200 shadow-sm flex items-center justify-between px-4 lg:px-6 shrink-0">
          <div className="flex items-center gap-3">
            {/* Mobile hamburger */}
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden text-gray-400 hover:text-gray-700 hover:bg-gray-100"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>

            <h2 className="text-lg font-semibold text-gray-900">
              {pageTitles[ownerPage]}
            </h2>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-sky-700 bg-sky-100 px-2 py-0.5 rounded-full border border-sky-200">
              {isSub ? (
                <>
                  <ShieldHalf className="h-3 w-3" />
                  Sub Owner
                </>
              ) : (
                'Owner'
              )}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Notifications */}
            <Button variant="ghost" size="icon" className="relative text-gray-400 hover:text-sky-600 hover:bg-sky-50">
              <Bell className="h-5 w-5" />
              <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-red-500" />
            </Button>

            {/* User Menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="flex items-center gap-2 px-2 hover:bg-gray-100">
                  <Avatar className="h-8 w-8 border border-sky-200">
                    <AvatarFallback className="bg-sky-100 text-sky-700 text-xs">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="hidden sm:flex flex-col items-start">
                    <span className="text-sm font-medium text-gray-900">{user?.fullName || 'Owner'}</span>
                    <span className="text-[10px] text-gray-400 uppercase tracking-wider">
                      {isSub ? 'sub owner' : 'owner'}
                    </span>
                  </div>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48 bg-white border-gray-200 shadow-lg">
                <DropdownMenuItem
                  onClick={() => useAppStore.getState().setOwnerPage('profile')}
                  className="text-gray-600 focus:text-gray-900 focus:bg-gray-50 cursor-pointer"
                >
                  <User className="h-4 w-4 mr-2 text-sky-600" />
                  Profile
                </DropdownMenuItem>
                {isFull && (
                  <DropdownMenuItem
                    onClick={() => useAppStore.getState().setOwnerPage('system-status')}
                    className="text-gray-600 focus:text-gray-900 focus:bg-gray-50 cursor-pointer"
                  >
                    <Settings className="h-4 w-4 mr-2 text-sky-600" />
                    System Status
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator className="bg-gray-100" />
                <DropdownMenuItem onClick={logout} className="text-red-600 focus:text-red-600 focus:bg-red-50 cursor-pointer">
                  <LogOut className="h-4 w-4 mr-2" />
                  Logout
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto custom-scrollbar">
          <Suspense fallback={
            <div className="flex items-center justify-center h-64">
              <div className="h-8 w-8 rounded-full border-2 border-sky-500 border-t-transparent animate-spin" />
            </div>
          }>
            <PageComponent />
          </Suspense>
        </main>
      </div>
    </div>
  )
}
