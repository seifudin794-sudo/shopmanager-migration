'use client'

import { useEffect, useState, useCallback } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useAppStore } from '@/lib/store'
import { formatDate, formatCurrency, SUBSCRIPTION_PLANS, SHOP_CATEGORIES, SHOP_MODULES } from '@/lib/auth'
import { toast } from '@/hooks/use-toast'
import {
  Search,
  Edit,
  Ban,
  CheckCircle,
  RefreshCw,
  Plus,
  Eye,
  Store,
  DollarSign,
  Filter,
  X,
  LayoutGrid,
  Users,
  UserPlus,
  Trash2,
  ExternalLink,
} from 'lucide-react'

interface ShopModuleData {
  moduleName: string
  enabled: boolean
}

interface AssignedUser {
  id: string
  username: string
  fullName: string
  email: string
  phone: string
  role: string
  suspended: boolean
}

interface Shop {
  id: string
  name: string
  category: string
  location: string
  city: string
  phone: string
  email: string
  currency: string
  status: string
  subscriptionEnd: string | null
  subscriptionStart: string | null
  subscriptionGraceEnd: string | null
  customPrice: number
  plan: { name: string; durationDays: number } | null
  assignedUsers: AssignedUser[]
  modules: ShopModuleData[]
  createdAt: string
}

const statusConfigs: Record<string, { label: string; bgClass: string; textClass: string }> = {
  active: { label: 'Active', bgClass: 'bg-green-100', textClass: 'text-green-700' },
  expiring: { label: 'Expiring', bgClass: 'bg-amber-100', textClass: 'text-amber-700' },
  grace: { label: 'Grace Period', bgClass: 'bg-orange-100', textClass: 'text-orange-700' },
  suspended: { label: 'Suspended', bgClass: 'bg-red-100', textClass: 'text-red-700' },
}

function getCategoryIcon(categoryId: string, dbCategories?: { id: string; name: string; icon: string }[]): string {
  // Try DB categories first (match by id or name)
  if (dbCategories) {
    const dbCat = dbCategories.find((c) => c.id === categoryId || c.name.toLowerCase() === categoryId.toLowerCase())
    if (dbCat) return dbCat.icon
  }
  // Fallback to hardcoded
  const cat = SHOP_CATEGORIES.find((c) => c.id === categoryId || c.name.toLowerCase() === categoryId.toLowerCase())
  return cat?.icon || '📦'
}

function getCategoryName(categoryId: string, dbCategories?: { id: string; name: string; icon: string }[]): string {
  // Try DB categories first
  if (dbCategories) {
    const dbCat = dbCategories.find((c) => c.id === categoryId || c.name.toLowerCase() === categoryId.toLowerCase())
    if (dbCat) return dbCat.name
  }
  // Fallback to hardcoded
  const cat = SHOP_CATEGORIES.find((c) => c.id === categoryId || c.name.toLowerCase() === categoryId.toLowerCase())
  return cat?.name || categoryId
}

function getRoleBadge(role: string) {
  const configs: Record<string, { label: string; bg: string; text: string }> = {
    superadmin: { label: 'Super Admin', bg: 'bg-purple-100', text: 'text-purple-700' },
    admin: { label: 'Admin', bg: 'bg-blue-100', text: 'text-blue-700' },
    subadmin: { label: 'Sub-Admin', bg: 'bg-gray-100', text: 'text-gray-700' },
    owner: { label: 'Owner', bg: 'bg-sky-100', text: 'text-sky-700' },
  }
  const c = configs[role] || configs.subadmin
  return <span className={`inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium ${c.bg} ${c.text}`}>{c.label}</span>
}

function getStaffBreakdown(users: AssignedUser[]): string {
  const counts: Record<string, number> = {}
  users.forEach((u) => {
    const label: Record<string, string> = {
      superadmin: 'Super',
      admin: 'Admin',
      subadmin: 'Sub',
      owner: 'Owner',
    }
    const key = label[u.role] || u.role
    counts[key] = (counts[key] || 0) + 1
  })
  return Object.entries(counts)
    .map(([k, v]) => `${v} ${k}`)
    .join(', ')
}

export function ManageShops() {
  const [shops, setShops] = useState<Shop[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [cityFilter, setCityFilter] = useState('all')
  const [currentPage, setCurrentPage] = useState(1)
  const pageSize = 10

  const setOwnerPage = useAppStore((s) => s.setOwnerPage)
  const setCrossLinkSearch = useAppStore((s) => s.setCrossLinkSearch)
  const crossLinkSearch = useAppStore((s) => s.crossLinkSearch)

  // DB-sourced categories and locations for filters and edit dialog
  const [dbCategories, setDbCategories] = useState<{ id: string; name: string; icon: string }[]>([])
  const [dbLocations, setDbLocations] = useState<{ id: string; country: string; city: string }[]>([])

  // Edit modal
  const [editShop, setEditShop] = useState<Shop | null>(null)
  const [editForm, setEditForm] = useState({ name: '', category: '', location: '', city: '', phone: '', email: '', currency: 'KSh' })
  const [editModules, setEditModules] = useState<Record<string, boolean>>({})
  const [editOpen, setEditOpen] = useState(false)

  // Renew modal
  const [renewShop, setRenewShop] = useState<Shop | null>(null)
  const [renewPlan, setRenewPlan] = useState('')
  const [renewStartDate, setRenewStartDate] = useState('')
  const [renewCustomPrice, setRenewCustomPrice] = useState('')
  const [renewOpen, setRenewOpen] = useState(false)

  // View details modal
  const [viewShop, setViewShop] = useState<Shop | null>(null)
  const [viewOpen, setViewOpen] = useState(false)

  // Staff dialog state
  const [staffDialogOpen, setStaffDialogOpen] = useState(false)
  const [staffShop, setStaffShop] = useState<Shop | null>(null)
  const [staffLoading, setStaffLoading] = useState(false)

  // Add user to shop dialog state
  const [addUserDialogOpen, setAddUserDialogOpen] = useState(false)
  const [addUserShopId, setAddUserShopId] = useState('')
  const [addUserSearch, setAddUserSearch] = useState('')
  const [availableUsers, setAvailableUsers] = useState<AssignedUser[]>([])
  const [availableUsersLoading, setAvailableUsersLoading] = useState(false)
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set())
  const [assigningUsers, setAssigningUsers] = useState(false)

  const fetchShops = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const response = await fetch('/api/owner/shops')
      if (!response.ok) throw new Error('Failed to fetch shops')
      const json = await response.json()
      const shopsArr = json.data || json.shops || json
      setShops(Array.isArray(shopsArr) ? shopsArr : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchShops()
  }, [fetchShops])

  // Pick up cross-link search from other views (e.g., clicking a shop in Manage Users shops dialog)
  useEffect(() => {
    if (crossLinkSearch) {
      setSearch(crossLinkSearch)
      setCrossLinkSearch('')
    }
  }, [crossLinkSearch, setCrossLinkSearch])

  // Fetch categories and locations for dropdowns
  useEffect(() => {
    async function fetchOptions() {
      try {
        const [catRes, locRes] = await Promise.all([
          fetch('/api/owner/categories', { }),
          fetch('/api/owner/locations', { }),
        ])
        if (catRes.ok) {
          const catData = await catRes.json()
          // Map DB categories, preserving original SHOP_CATEGORIES IDs when possible
          const nameToId = new Map(SHOP_CATEGORIES.map((sc) => [sc.name.toLowerCase(), sc.id]))
          setDbCategories((catData.data || []).map((c: { id: string; name: string; icon: string }) => {
            const origId = nameToId.get(c.name.toLowerCase())
            return { id: origId || c.id, name: c.name, icon: c.icon }
          }))
        }
        if (locRes.ok) {
          const locData = await locRes.json()
          setDbLocations(locData.data || [])
        }
      } catch {
        // Silently fail — fallback below
      }
    }
    fetchOptions()
  }, [])

  // Merge DB categories with hardcoded fallback
  const allCategories = dbCategories.length > 0 ? dbCategories : SHOP_CATEGORIES
  // Unique cities from DB locations, fallback to shop-extracted cities
  const dbCityList = [...new Set(dbLocations.map((l) => l.city))].sort()

  // --- Staff management functions ---

  const handleViewStaff = async (shop: Shop) => {
    setStaffShop(shop)
    setStaffDialogOpen(true)
    // Fetch fresh staff data
    try {
      setStaffLoading(true)
      const response = await fetch(`/api/owner/shop-users?shopId=${shop.id}`)
      if (!response.ok) throw new Error('Failed to fetch staff')
      const json = await response.json()
      const usersArr = json.data || json.users || json
      const updatedShop = { ...shop, assignedUsers: Array.isArray(usersArr) ? usersArr : [] }
      setStaffShop(updatedShop)
      // Also update in the main shops list
      setShops((prev) => prev.map((s) => (s.id === shop.id ? updatedShop : s)))
    } catch {
      toast({ title: 'Error', description: 'Failed to load staff list', variant: 'destructive' })
    } finally {
      setStaffLoading(false)
    }
  }

  const handleRemoveUser = async (userId: string, shopId: string) => {
    try {
      const response = await fetch(`/api/owner/shop-users?userId=${userId}&shopId=${shopId}`, {
        method: 'DELETE',
      })
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Failed to remove user')
      }
      toast({ title: 'User Removed', description: 'User has been removed from the shop.' })
      // Refresh staff list
      if (staffShop && staffShop.id === shopId) {
        const updatedUsers = staffShop.assignedUsers.filter((u) => u.id !== userId)
        const updatedShop = { ...staffShop, assignedUsers: updatedUsers }
        setStaffShop(updatedShop)
        setShops((prev) => prev.map((s) => (s.id === shopId ? updatedShop : s)))
      }
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Failed to remove user', variant: 'destructive' })
    }
  }

  const handleOpenAddUserDialog = async (shopId: string, shopName: string) => {
    setAddUserShopId(shopId)
    setAddUserSearch('')
    setSelectedUserIds(new Set())
    setAddUserDialogOpen(true)
    setAvailableUsersLoading(true)
    try {
      const response = await fetch('/api/owner/users')
      if (!response.ok) throw new Error('Failed to fetch users')
      const json = await response.json()
      const allUsers: AssignedUser[] = Array.isArray(json.data || json.users || json) ? (json.data || json.users || json) : []
      // Filter out users already assigned to this shop
      const assignedIds = new Set(staffShop?.assignedUsers.map((u) => u.id) || [])
      setAvailableUsers(allUsers.filter((u) => !assignedIds.has(u.id)))
    } catch {
      toast({ title: 'Error', description: 'Failed to load available users', variant: 'destructive' })
    } finally {
      setAvailableUsersLoading(false)
    }
  }

  const handleToggleSelectUser = (userId: string) => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev)
      if (next.has(userId)) {
        next.delete(userId)
      } else {
        next.add(userId)
      }
      return next
    })
  }

  const handleAddUsersToShop = async () => {
    if (selectedUserIds.size === 0) {
      toast({ title: 'Error', description: 'Please select at least one user', variant: 'destructive' })
      return
    }
    setAssigningUsers(true)
    let successCount = 0
    let failCount = 0
    for (const userId of selectedUserIds) {
      try {
        const response = await fetch('/api/owner/shop-users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId, shopId: addUserShopId }),
        })
        if (!response.ok) {
          failCount++
        } else {
          successCount++
        }
      } catch {
        failCount++
      }
    }
    setAssigningUsers(false)
    if (successCount > 0) {
      toast({ title: 'Users Assigned', description: `${successCount} user(s) assigned successfully.` })
    }
    if (failCount > 0) {
      toast({ title: 'Warning', description: `${failCount} user(s) could not be assigned.`, variant: 'destructive' })
    }
    // Close add dialog and refresh staff
    setAddUserDialogOpen(false)
    setSelectedUserIds(new Set())
    if (staffShop && staffShop.id === addUserShopId) {
      // Refresh staff data
      handleViewStaff(staffShop)
    }
  }

  // --- End staff management functions ---

  // Cross-link: navigate to Manage Users with this user pre-searched
  const handleGoToUser = (username: string) => {
    setStaffDialogOpen(false)
    setStaffShop(null)
    setCrossLinkSearch(username)
    setOwnerPage('manage-users')
  }

  const handleEdit = (shop: Shop) => {
    setEditShop(shop)
    setEditForm({
      name: shop.name,
      category: shop.category || '',
      location: shop.location,
      city: shop.city || '',
      phone: shop.phone,
      email: shop.email,
      currency: shop.currency,
    })
    // Initialize modules from shop data
    const mods: Record<string, boolean> = {}
    SHOP_MODULES.forEach((m) => { mods[m.id] = m.defaultEnabled })
    if (shop.modules && Array.isArray(shop.modules)) {
      shop.modules.forEach((m) => { mods[m.moduleName] = m.enabled })
    }
    setEditModules(mods)
    setEditOpen(true)
  }

  const toggleEditModule = (moduleId: string) => {
    setEditModules((prev) => ({ ...prev, [moduleId]: !prev[moduleId] }))
  }

  const handleEditSave = async () => {
    if (!editShop) return
    try {
      const enabledModules = Object.entries(editModules)
        .filter(([, enabled]) => enabled)
        .map(([id]) => id)
      const response = await fetch(`/api/owner/shops/${editShop.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...editForm, modules: enabledModules }),
      })
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Failed to update shop')
      }
      toast({ title: 'Shop Updated', description: `${editForm.name} has been updated.` })
      setEditOpen(false)
      fetchShops()
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Failed to update shop', variant: 'destructive' })
    }
  }

  const handleToggleSuspend = async (shop: Shop) => {
    const action = shop.status === 'suspended' ? 'unsuspend' : 'suspend'
    try {
      const response = await fetch(`/api/owner/shops/${shop.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || `Failed to ${action} shop`)
      }
      toast({
        title: shop.status === 'suspended' ? 'Shop Unsuspended' : 'Shop Suspended',
        description: `${shop.name} has been ${action === 'suspend' ? 'suspended' : 'unsuspended'}.`,
      })
      fetchShops()
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Action failed', variant: 'destructive' })
    }
  }

  const handleRenew = (shop: Shop) => {
    setRenewShop(shop)
    setRenewPlan('')
    setRenewStartDate(new Date().toISOString().split('T')[0])
    setRenewCustomPrice(String(shop.customPrice || ''))
    setRenewOpen(true)
  }

  const handleRenewSave = async () => {
    if (!renewShop || !renewPlan || !renewStartDate) {
      toast({ title: 'Error', description: 'Please fill all renewal fields', variant: 'destructive' })
      return
    }
    try {
      const response = await fetch(`/api/owner/shops/${renewShop.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'renew',
          planName: renewPlan,
          startDate: renewStartDate,
          customPrice: Number(renewCustomPrice) || 0,
        }),
      })
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Failed to renew subscription')
      }
      toast({ title: 'Subscription Renewed', description: `${renewShop.name} subscription has been renewed.` })
      setRenewOpen(false)
      fetchShops()
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Renewal failed', variant: 'destructive' })
    }
  }

  const handleViewDetails = (shop: Shop) => {
    setViewShop(shop)
    setViewOpen(true)
  }

  // Extract unique cities and categories — prefer DB, fallback to shop-extracted
  const uniqueCities = dbCityList.length > 0 ? dbCityList : [...new Set(shops.map((s) => s.city).filter(Boolean))].sort()
  const uniqueCategories = allCategories.map((c) => c.id)

  const filteredShops = shops.filter((shop) => {
    const matchesSearch =
      shop.name.toLowerCase().includes(search.toLowerCase()) ||
      shop.location?.toLowerCase().includes(search.toLowerCase()) ||
      shop.city?.toLowerCase().includes(search.toLowerCase())
    const matchesStatus = statusFilter === 'all' || shop.status === statusFilter
    const matchesCategory = categoryFilter === 'all' || shop.category?.toLowerCase() === categoryFilter.toLowerCase()
    const matchesCity = cityFilter === 'all' || shop.city?.toLowerCase() === cityFilter.toLowerCase()
    return matchesSearch && matchesStatus && matchesCategory && matchesCity
  })

  const totalPages = Math.ceil(filteredShops.length / pageSize)
  const paginatedShops = filteredShops.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  const handleResetFilters = () => {
    setSearch('')
    setStatusFilter('all')
    setCategoryFilter('all')
    setCityFilter('all')
    setCurrentPage(1)
  }

  const inputClass = 'bg-gray-50 border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-sky-400 focus:ring-sky-400/20 focus:ring-offset-0'
  const selectClass = 'bg-gray-50 border border-gray-200 text-gray-900 focus:border-sky-400 focus:ring-sky-400/20 focus:ring-offset-0'

  // Filtered available users for the add user dialog
  const filteredAvailableUsers = availableUsers.filter((u) => {
    const q = addUserSearch.toLowerCase()
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    )
  })

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Manage Shops</h1>
          <p className="text-gray-500 text-sm mt-1">{shops.length} shops registered</p>
        </div>
        <Button
          onClick={() => setOwnerPage('register-shop')}
          className="bg-sky-600 hover:bg-sky-700 text-white rounded-lg px-4 py-2.5 font-medium shadow-sm"
        >
          <Plus className="h-4 w-4 mr-2" />
          Add Another Shop
        </Button>
      </div>

      {/* Filters in Colored Row */}
      <Card className="bg-gradient-to-r from-sky-50 to-sky-100/50 border-sky-200/50 rounded-xl shadow-sm overflow-hidden">
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <Filter className="h-4 w-4 text-sky-600" />
            <span className="text-xs font-semibold uppercase tracking-wider text-sky-700">Filters</span>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Search by name, location, city..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setCurrentPage(1) }}
                className={`${inputClass} pl-9 bg-white border-sky-200/60`}
              />
            </div>
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setCurrentPage(1) }}>
              <SelectTrigger className={`${selectClass} w-full sm:w-40 bg-white border-sky-200/60`}>
                <SelectValue placeholder="All Status" />
              </SelectTrigger>
              <SelectContent className="bg-white border-gray-200">
                <SelectItem value="all" className="text-gray-700">All Status</SelectItem>
                <SelectItem value="active" className="text-green-700">Active</SelectItem>
                <SelectItem value="expiring" className="text-amber-700">Expiring</SelectItem>
                <SelectItem value="grace" className="text-orange-700">Grace Period</SelectItem>
                <SelectItem value="suspended" className="text-red-700">Suspended</SelectItem>
              </SelectContent>
            </Select>
            <Select value={categoryFilter} onValueChange={(v) => { setCategoryFilter(v); setCurrentPage(1) }}>
              <SelectTrigger className={`${selectClass} w-full sm:w-44 bg-white border-sky-200/60`}>
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent className="bg-white border-gray-200">
                <SelectItem value="all" className="text-gray-700">All Categories</SelectItem>
                {allCategories.map((cat) => (
                  <SelectItem key={cat.id} value={cat.id} className="text-gray-700">
                    {cat.icon} {cat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={cityFilter} onValueChange={(v) => { setCityFilter(v); setCurrentPage(1) }}>
              <SelectTrigger className={`${selectClass} w-full sm:w-40 bg-white border-sky-200/60`}>
                <SelectValue placeholder="All Cities" />
              </SelectTrigger>
              <SelectContent className="bg-white border-gray-200">
                <SelectItem value="all" className="text-gray-700">All Cities</SelectItem>
                {uniqueCities.map((city) => (
                  <SelectItem key={city} value={city} className="text-gray-700">{city}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={handleResetFilters} className="bg-white/70 border-sky-200/60 text-sky-700 hover:bg-white hover:text-sky-800 rounded-lg shrink-0">
              <X className="h-4 w-4 mr-1" />
              Clear
            </Button>
          </div>
        </CardContent>
      </Card>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-4">
          {error}
        </div>
      )}

      {/* Shops Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-6">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full bg-gray-100" />
            ))}
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-gray-50 hover:bg-gray-50 border-b border-gray-100">
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Shop Name</TableHead>
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Category</TableHead>
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Location</TableHead>
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Plan</TableHead>
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Price</TableHead>
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Status</TableHead>
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Sub. End</TableHead>
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Staff</TableHead>
                <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
              <TableBody>
                {paginatedShops.length === 0 ? (
                  <TableRow className="hover:bg-gray-50">
                    <TableCell colSpan={9} className="text-center text-gray-500 py-12">
                      <Store className="h-8 w-8 mx-auto mb-2 text-gray-300" />
                      No shops found
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedShops.map((shop) => {
                    const sc = statusConfigs[shop.status] || statusConfigs.suspended
                    const staffCount = (shop.assignedUsers || []).length
                    return (
                      <TableRow
                        key={shop.id}
                        className="hover:bg-gray-50 border-b border-gray-100 transition-colors"
                      >
                        <TableCell className="font-medium text-gray-900">{shop.name}</TableCell>
                        <TableCell className="text-gray-600">
                          <span className="mr-1">{getCategoryIcon(shop.category, dbCategories)}</span>
                          {getCategoryName(shop.category, dbCategories)}
                        </TableCell>
                        <TableCell className="text-gray-600">
                          {[shop.city, shop.location].filter(Boolean).join(', ') || '-'}
                        </TableCell>
                        <TableCell className="text-gray-600">{shop.plan?.name || '-'}</TableCell>
                        <TableCell className="text-gray-900 font-medium">
                          {shop.customPrice > 0 ? formatCurrency(shop.customPrice) : '-'}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium ${sc.bgClass} ${sc.textClass}`}
                          >
                            {sc.label}
                          </span>
                        </TableCell>
                        <TableCell className="text-gray-600 text-sm">
                          {shop.subscriptionEnd ? formatDate(shop.subscriptionEnd) : '-'}
                        </TableCell>
                        <TableCell>
                          <button
                            onClick={() => handleViewStaff(shop)}
                            className="cursor-pointer"
                          >
                            <span
                              className={`inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium ${
                                staffCount > 0
                                  ? 'bg-teal-100 text-teal-700 hover:bg-teal-200'
                                  : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                              } transition-colors`}
                            >
                              {staffCount} staff
                            </span>
                            {staffCount > 0 && (
                              <p className="text-[10px] text-gray-400 mt-0.5 leading-tight">
                                {getStaffBreakdown(shop.assignedUsers || [])}
                              </p>
                            )}
                          </button>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleViewStaff(shop)}
                              className="h-8 w-8 p-0 bg-teal-100 text-teal-700 hover:bg-teal-200 rounded-lg"
                              title="View Staff"
                            >
                              <Users className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleViewDetails(shop)}
                              className="h-8 w-8 p-0 bg-sky-100 text-sky-700 hover:bg-sky-200 rounded-lg"
                              title="View"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleEdit(shop)}
                              className="h-8 w-8 p-0 bg-blue-100 text-blue-700 hover:bg-blue-200 rounded-lg"
                              title="Edit"
                            >
                              <Edit className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRenew(shop)}
                              className="h-8 w-8 p-0 bg-emerald-100 text-emerald-700 hover:bg-emerald-200 rounded-lg"
                              title="Renew"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                            </Button>
                            {shop.status === 'suspended' ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleToggleSuspend(shop)}
                                className="h-8 w-8 p-0 bg-green-100 text-green-700 hover:bg-green-200 rounded-lg"
                                title="Activate"
                              >
                                <CheckCircle className="h-3.5 w-3.5" />
                              </Button>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleToggleSuspend(shop)}
                                className="h-8 w-8 p-0 bg-red-100 text-red-700 hover:bg-red-200 rounded-lg"
                                title="Suspend"
                              >
                                <Ban className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={currentPage === 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="bg-white border border-gray-200 text-gray-600 hover:bg-gray-50 rounded-lg"
          >
            Previous
          </Button>
          <span className="text-sm text-gray-500">
            Page {currentPage} of {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={currentPage === totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="bg-white border border-gray-200 text-gray-600 hover:bg-gray-50 rounded-lg"
          >
            Next
          </Button>
        </div>
      )}

      {/* Edit Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] bg-white rounded-xl shadow-xl border border-gray-200">
          <DialogHeader>
            <DialogTitle className="text-gray-900 font-semibold text-lg">Edit Shop - {editShop?.name}</DialogTitle>
          </DialogHeader>
          <ScrollArea className="max-h-[70vh] pr-4">
            <div className="space-y-5">
              {/* Shop Details */}
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-gray-700 text-sm font-medium">Shop Name</Label>
                  <Input value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} className={inputClass} />
                </div>
                <div className="space-y-2">
                  <Label className="text-gray-700 text-sm font-medium">Category</Label>
                  <Select value={editForm.category} onValueChange={(v) => setEditForm((f) => ({ ...f, category: v }))}>
                    <SelectTrigger className={selectClass}>
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent className="bg-white border border-gray-200">
                      {allCategories.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id} className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">
                          {cat.icon} {cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-gray-700 text-sm font-medium">City</Label>
                    {dbCityList.length > 0 ? (
                      <Select value={editForm.city} onValueChange={(v) => setEditForm((f) => ({ ...f, city: v }))}>
                        <SelectTrigger className={selectClass}>
                          <SelectValue placeholder="Select city" />
                        </SelectTrigger>
                        <SelectContent className="bg-white border border-gray-200">
                          {dbCityList.map((c) => (
                            <SelectItem key={c} value={c} className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">{c}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input value={editForm.city} onChange={(e) => setEditForm((f) => ({ ...f, city: e.target.value }))} className={inputClass} />
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label className="text-gray-700 text-sm font-medium">Location</Label>
                    <Input value={editForm.location} onChange={(e) => setEditForm((f) => ({ ...f, location: e.target.value }))} className={inputClass} />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-gray-700 text-sm font-medium">Phone</Label>
                    <Input value={editForm.phone} onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))} className={inputClass} />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-gray-700 text-sm font-medium">Email</Label>
                    <Input value={editForm.email} onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))} className={inputClass} />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label className="text-gray-700 text-sm font-medium">Currency</Label>
                  <Select value={editForm.currency} onValueChange={(v) => setEditForm((f) => ({ ...f, currency: v }))}>
                    <SelectTrigger className={selectClass}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-white border border-gray-200">
                      {['KSh', 'USD', 'TZS', 'UGX', 'RWF', 'EUR', 'GBP'].map((c) => (
                        <SelectItem key={c} value={c} className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Separator className="bg-gray-100" />

              {/* Modules Access */}
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <LayoutGrid className="h-5 w-5 text-sky-600" />
                  <h3 className="font-semibold text-sky-600 text-sm uppercase tracking-wider">Modules Access</h3>
                </div>
                <p className="text-xs text-gray-500">Toggle which modules this shop can access. Enable more to upgrade the shop.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {SHOP_MODULES.map((mod) => (
                    <div
                      key={mod.id}
                      className={`p-3 rounded-xl border transition-all duration-300 ${
                        editModules[mod.id]
                          ? 'bg-sky-50 border-sky-200'
                          : 'bg-gray-50 border-gray-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex-1 mr-3">
                          <p className={`text-sm font-medium ${editModules[mod.id] ? 'text-sky-700' : 'text-gray-600'}`}>
                            {mod.name}
                          </p>
                          <p className="text-[11px] text-gray-500 mt-0.5">{mod.description}</p>
                        </div>
                        <Switch
                          checked={editModules[mod.id] || false}
                          onCheckedChange={() => toggleEditModule(mod.id)}
                          className="data-[state=checked]:bg-sky-600 data-[state=unchecked]:bg-gray-300"
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between text-xs text-gray-500 px-1">
                  <span>{Object.values(editModules).filter(Boolean).length} of {SHOP_MODULES.length} modules enabled</span>
                </div>
              </div>
            </div>
          </ScrollArea>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)} className="bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg">Cancel</Button>
            <Button
              onClick={handleEditSave}
              className="bg-sky-600 hover:bg-sky-700 text-white rounded-lg"
            >
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Renew Dialog */}
      <Dialog open={renewOpen} onOpenChange={setRenewOpen}>
        <DialogContent className="sm:max-w-md bg-white rounded-xl shadow-xl border border-gray-200">
          <DialogHeader>
            <DialogTitle className="text-gray-900 font-semibold text-lg">Renew Subscription - {renewShop?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label className="text-gray-700 text-sm font-medium">Subscription Plan</Label>
              <Select value={renewPlan} onValueChange={setRenewPlan}>
                <SelectTrigger className={selectClass}>
                  <SelectValue placeholder="Select a plan" />
                </SelectTrigger>
                <SelectContent className="bg-white border border-gray-200">
                  {SUBSCRIPTION_PLANS.map((plan) => (
                    <SelectItem key={plan.name} value={plan.name} className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">
                      {plan.name} ({plan.durationDays} days)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="text-gray-700 text-sm font-medium">Start Date</Label>
              <Input type="date" value={renewStartDate} onChange={(e) => setRenewStartDate(e.target.value)} className={inputClass} />
            </div>
            <div className="space-y-2">
              <Label className="text-gray-700 text-sm font-medium flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-emerald-600" />
                Price to Charge Client
              </Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                placeholder="e.g. 1500"
                value={renewCustomPrice}
                onChange={(e) => setRenewCustomPrice(e.target.value)}
                className={inputClass}
              />
              <p className="text-xs text-gray-500">Set the amount to charge this client for renewal</p>
            </div>
            {renewPlan && (
              <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-700">
                Plan: <strong>{renewPlan}</strong> — Duration: {SUBSCRIPTION_PLANS.find((p) => p.name === renewPlan)?.durationDays || 0} days
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenewOpen(false)} className="bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg">Cancel</Button>
            <Button
              onClick={handleRenewSave}
              className="bg-sky-600 hover:bg-sky-700 text-white rounded-lg"
            >
              <RefreshCw className="h-4 w-4 mr-2" />
              Renew Subscription
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Details Dialog */}
      <Dialog open={viewOpen} onOpenChange={setViewOpen}>
        <DialogContent className="sm:max-w-md bg-white rounded-xl shadow-xl border border-gray-200">
          <DialogHeader>
            <DialogTitle className="text-gray-900 font-semibold text-lg flex items-center gap-2">
              <Store className="h-5 w-5 text-sky-600" />
              {viewShop?.name}
            </DialogTitle>
          </DialogHeader>
          {viewShop && (
            <div className="space-y-3">
              {[
                ['Category', `${getCategoryIcon(viewShop.category, dbCategories)} ${getCategoryName(viewShop.category, dbCategories)}`],
                ['Phone', viewShop.phone || '-'],
                ['Email', viewShop.email || '-'],
                ['Location', [viewShop.city, viewShop.location].filter(Boolean).join(', ') || '-'],
                ['Currency', viewShop.currency],
                ['Plan', viewShop.plan?.name || '-'],
                ['Price Charged', viewShop.customPrice > 0 ? formatCurrency(viewShop.customPrice) : '-'],
                ['Status', viewShop.status],
                ['Subscription End', viewShop.subscriptionEnd ? formatDate(viewShop.subscriptionEnd) : '-'],
                ['Created', viewShop.createdAt ? formatDate(viewShop.createdAt) : '-'],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between items-center py-2 border-b border-gray-100">
                  <span className="text-sm text-gray-500">{label}</span>
                  <span className={`text-sm ${label === 'Price Charged' ? 'text-gray-900 font-medium' : 'text-gray-900'}`}>{value}</span>
                </div>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => setViewOpen(false)} className="bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg" variant="outline">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Staff Dialog */}
      <Dialog open={staffDialogOpen} onOpenChange={(open) => { setStaffDialogOpen(open); if (!open) setStaffShop(null) }}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] bg-white rounded-xl shadow-xl border border-gray-200">
          <DialogHeader>
            <DialogTitle className="text-gray-900 font-semibold text-lg flex items-center gap-2">
              <Store className="h-5 w-5 text-teal-600" />
              Staff - {staffShop?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="max-h-[70vh] overflow-y-auto">
            {staffLoading ? (
              <div className="space-y-3 p-4">
                {[...Array(3)].map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full bg-gray-100" />
                ))}
              </div>
            ) : staffShop && staffShop.assignedUsers.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow className="bg-gray-50 hover:bg-gray-50 border-b border-gray-100">
                    <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Name</TableHead>
                    <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Username</TableHead>
                    <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Role</TableHead>
                    <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Status</TableHead>
                    <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {staffShop.assignedUsers.map((user) => (
                    <TableRow key={user.id} className="hover:bg-gray-50 border-b border-gray-100">
                      <TableCell className="font-medium text-gray-900">
                        <button
                          onClick={() => handleGoToUser(user.username)}
                          className="inline-flex items-center gap-1.5 hover:text-teal-600 transition-colors cursor-pointer"
                          title={`View ${user.fullName} in Manage Users`}
                        >
                          {user.fullName || '-'}
                          <ExternalLink className="h-3 w-3 text-gray-300 hover:text-teal-500" />
                        </button>
                      </TableCell>
                      <TableCell className="text-gray-600">{user.username}</TableCell>
                      <TableCell>{getRoleBadge(user.role)}</TableCell>
                      <TableCell>
                        {user.suspended ? (
                          <span className="inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700">Suspended</span>
                        ) : (
                          <span className="inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium bg-green-100 text-green-700">Active</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveUser(user.id, staffShop!.id)}
                          className="h-8 w-8 p-0 bg-red-100 text-red-700 hover:bg-red-200 rounded-lg"
                          title="Remove"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                <Users className="h-10 w-10 mb-3 text-gray-300" />
                <p className="text-sm font-medium">No staff assigned</p>
                <p className="text-xs text-gray-400 mt-1">Add users to manage this shop</p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                if (staffShop) {
                  handleOpenAddUserDialog(staffShop.id, staffShop.name)
                }
              }}
              className="bg-teal-100 text-teal-700 hover:bg-teal-200 border-teal-200 rounded-lg"
            >
              <UserPlus className="h-4 w-4 mr-2" />
              Add User
            </Button>
            <Button variant="outline" onClick={() => setStaffDialogOpen(false)} className="bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add User to Shop Dialog */}
      <Dialog open={addUserDialogOpen} onOpenChange={(open) => { setAddUserDialogOpen(open); if (!open) { setSelectedUserIds(new Set()); setAddUserSearch('') } }}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] bg-white rounded-xl shadow-xl border border-gray-200">
          <DialogHeader>
            <DialogTitle className="text-gray-900 font-semibold text-lg flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-teal-600" />
              Add User to {staffShop?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Search users by name, username, email, role..."
                value={addUserSearch}
                onChange={(e) => setAddUserSearch(e.target.value)}
                className={`${inputClass} pl-9`}
              />
            </div>

            {/* Selected count */}
            {selectedUserIds.size > 0 && (
              <div className="bg-teal-50 border border-teal-200 rounded-lg px-3 py-2 text-sm text-teal-700">
                <strong>{selectedUserIds.size}</strong> user(s) selected
              </div>
            )}

            {/* User list */}
            <div className="max-h-[50vh] overflow-y-auto border border-gray-200 rounded-lg">
              {availableUsersLoading ? (
                <div className="space-y-3 p-4">
                  {[...Array(3)].map((_, i) => (
                    <Skeleton key={i} className="h-10 w-full bg-gray-100" />
                  ))}
                </div>
              ) : filteredAvailableUsers.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-gray-400">
                  <Users className="h-8 w-8 mb-2 text-gray-300" />
                  <p className="text-sm font-medium">No unassigned users found</p>
                  <p className="text-xs text-gray-400 mt-1">All users are already assigned to this shop</p>
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {filteredAvailableUsers.map((user) => (
                    <label
                      key={user.id}
                      className={`flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors ${
                        selectedUserIds.has(user.id) ? 'bg-teal-50' : 'hover:bg-gray-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedUserIds.has(user.id)}
                        onChange={() => handleToggleSelectUser(user.id)}
                        className="h-4 w-4 rounded border-gray-300 text-teal-600 focus:ring-teal-500"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 truncate">{user.fullName || '-'}</p>
                        <p className="text-xs text-gray-500 truncate">@{user.username} · {user.email || 'No email'}</p>
                      </div>
                      {getRoleBadge(user.role)}
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddUserDialogOpen(false)} className="bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg">
              Cancel
            </Button>
            <Button
              onClick={handleAddUsersToShop}
              disabled={assigningUsers || selectedUserIds.size === 0}
              className="bg-teal-600 hover:bg-teal-700 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {assigningUsers ? (
                <>
                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                  Assigning...
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4 mr-2" />
                  Assign Selected ({selectedUserIds.size})
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
