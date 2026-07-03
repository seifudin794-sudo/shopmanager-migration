'use client'

import { useAppStore, type OwnerPage } from '@/lib/store'
import { cn } from '@/lib/utils'
import {
  LayoutDashboard,
  Store,
  Settings,
  Users,
  ClipboardList,
  UserCircle,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Zap,
  UserPlus,
  MonitorCheck,
  BarChart3,
  Tags,
} from 'lucide-react'
import { MIcon } from '@/components/m-icon'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'

interface NavItem {
  label: string
  page: OwnerPage
  icon: React.ReactNode
  fullOnly?: boolean // Only visible for full owners
}

const navItems: NavItem[] = [
  { label: 'Dashboard', page: 'dashboard', icon: <LayoutDashboard className="h-5 w-5" /> },
  { label: 'Register New Shop', page: 'register-shop', icon: <Store className="h-5 w-5" /> },
  { label: 'Manage Shops', page: 'manage-shops', icon: <Settings className="h-5 w-5" /> },
  { label: 'Manage Users', page: 'manage-users', icon: <Users className="h-5 w-5" /> },
  { label: 'Categories', page: 'categories', icon: <Tags className="h-5 w-5" /> },
  { label: 'Summary Report', page: 'shops-info', icon: <BarChart3 className="h-5 w-5" />, fullOnly: true },
  { label: 'System Status', page: 'system-status', icon: <MonitorCheck className="h-5 w-5" />, fullOnly: true },
  { label: 'Activity Log', page: 'activity-log', icon: <ClipboardList className="h-5 w-5" />, fullOnly: true },
  { label: 'Add Owner', page: 'add-owner', icon: <UserPlus className="h-5 w-5" />, fullOnly: true },
]

interface OwnerSidebarProps {
  collapsed?: boolean
  onToggleCollapse?: () => void
  onNavigate?: () => void
}

export function OwnerSidebar({ collapsed = false, onToggleCollapse, onNavigate }: OwnerSidebarProps) {
  const { ownerPage, setOwnerPage, logout, isFullOwner } = useAppStore()
  const isFull = isFullOwner()

  const handleNav = (page: OwnerPage) => {
    setOwnerPage(page)
    onNavigate?.()
  }

  // Filter nav items based on owner type
  const visibleNavItems = navItems.filter((item) => {
    if (item.fullOnly && !isFull) return false
    return true
  })

  return (
    <div
      className={cn(
        'h-full bg-[#86D7F0] text-[#1a3a4a] flex flex-col transition-all duration-300 relative border-r border-[#1a3a4a]/10',
        collapsed ? 'w-16' : 'w-64'
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-5">
        {!collapsed ? (
          <div className="flex items-center gap-2">
            <div className="relative">
              <MIcon className="h-7 w-7 text-[#0e4d6e]" />
            </div>
            <div className="flex flex-col">
              <span className="text-lg font-bold tracking-tight text-[#1a3a4a]">
                Missanpro
              </span>
              <span className="text-[10px] font-medium uppercase tracking-[0.2em] text-[#0e4d6e]/70">
                Owner Panel
              </span>
            </div>
          </div>
        ) : (
          <MIcon className="h-7 w-7 text-[#0e4d6e] mx-auto" />
        )}
        <Button
          variant="ghost"
          size="icon"
          className="text-[#1a3a4a] hover:text-[#1a3a4a] hover:bg-white/70 h-8 w-8 absolute -right-3 top-6 rounded-full bg-white/70 border border-white/40 shadow-sm z-10 hidden lg:flex"
          onClick={onToggleCollapse}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </Button>
      </div>

      <Separator className="bg-[#1a3a4a]/10" />

      {/* Navigation */}
      <ScrollArea className="flex-1 py-2">
        <nav className="flex flex-col gap-1 px-2">
          {visibleNavItems.map((item) => {
            const isActive = ownerPage === item.page
            return (
              <button
                key={item.page}
                onClick={() => handleNav(item.page)}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200 w-full text-left relative group',
                  isActive
                    ? 'bg-white/40 text-[#0e4d6e] font-semibold'
                    : 'text-[#1a3a4a]/70 hover:bg-white/30 hover:text-[#1a3a4a]'
                )}
                title={collapsed ? item.label : undefined}
              >
                <span
                  className={cn(
                    'flex-shrink-0 transition-all duration-200',
                    isActive
                      ? 'text-[#0e4d6e]'
                      : 'text-[#1a3a4a]/50 group-hover:text-[#1a3a4a]'
                  )}
                >
                  {item.icon}
                </span>
                {!collapsed && <span>{item.label}</span>}
              </button>
            )
          })}
        </nav>
      </ScrollArea>

      {/* Bottom Section */}
      <div className="border-t border-[#1a3a4a]/10">
        <div className="flex flex-col gap-1 px-2 py-2">
          <button
            onClick={() => handleNav('profile')}
            className={cn(
              'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200 w-full text-left group',
              ownerPage === 'profile'
                ? 'bg-white/40 text-[#0e4d6e] font-semibold'
                : 'text-[#1a3a4a]/70 hover:bg-white/30 hover:text-[#1a3a4a]'
            )}
            title={collapsed ? 'Profile' : undefined}
          >
            <span className={cn('flex-shrink-0', ownerPage === 'profile' ? 'text-[#0e4d6e]' : 'text-[#1a3a4a]/50 group-hover:text-[#1a3a4a]')}>
              <UserCircle className="h-5 w-5" />
            </span>
            {!collapsed && <span>Profile</span>}
          </button>

          <button
            onClick={logout}
            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200 w-full text-left text-[#1a3a4a]/70 hover:bg-red-100 hover:text-red-700 group"
            title={collapsed ? 'Logout' : undefined}
          >
            <span className="flex-shrink-0 text-[#1a3a4a]/50 group-hover:text-red-700">
              <LogOut className="h-5 w-5" />
            </span>
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </div>

      {/* Footer */}
      {!collapsed && (
        <div className="px-4 py-3 border-t border-[#1a3a4a]/10">
          <p className="text-[10px] text-[#1a3a4a]/40">Missanpro v1.0</p>
        </div>
      )}
    </div>
  )
}
