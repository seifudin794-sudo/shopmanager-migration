'use client'

import { useEffect, useState, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import { Checkbox } from '@/components/ui/checkbox'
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
  DialogDescription,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useAppStore } from '@/lib/store'
import { ALL_PERMISSIONS, SHOP_MODULES, SHOP_CATEGORIES } from '@/lib/auth'
import { toast } from '@/hooks/use-toast'
import {
  Search,
  Edit,
  Ban,
  CheckCircle,
  Key,
  Shield,
  Users,
  Plus,
  Crown,
  UserPlus,
  Filter,
  Store,
  Trash2,
  X,
  ExternalLink,
} from 'lucide-react'

interface ShopModule {
  shopId: string
  moduleId: string
  enabled: boolean
}

interface UserData {
  id: string
  username: string
  fullName: string
  role: string
  shopId: string | null
  suspended: boolean
  permissions: Record<string, number>
  shop?: { name: string; id: string; modules?: ShopModule[] } | null
  assignedShops?: Array<{ id: string; name: string }>
}

interface ShopOption {
  id: string
  name: string
  modules?: ShopModule[]
}

interface UserShopAssignment {
  id: string
  shopId: string
  shopName: string
  category?: string
  status?: string
  city?: string
}

const roleConfigs: Record<string, { label: string; bgClass: string; textClass: string }> = {
  owner: { label: 'Owner', bgClass: 'bg-sky-100', textClass: 'text-sky-700' },
  superadmin: { label: 'Super Admin', bgClass: 'bg-purple-100', textClass: 'text-purple-700' },
  admin: { label: 'Admin', bgClass: 'bg-blue-100', textClass: 'text-blue-700' },
  subadmin: { label: 'Sub-Admin', bgClass: 'bg-gray-100', textClass: 'text-gray-700' },
}

function countEnabledPermissions(permissions: Record<string, number>): { enabled: number; total: number } {
  const allPerms = ALL_PERMISSIONS.flatMap((c) => c.perms.map((p) => p.id))
  const enabled = allPerms.filter((p) => permissions[p] === 1).length
  return { enabled, total: allPerms.length }
}

export function ManageUsers() {
  const [users, setUsers] = useState<UserData[]>([])
  const [shops, setShops] = useState<ShopOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [shopFilter, setShopFilter] = useState('all')
  const [roleFilter, setRoleFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [cityFilter, setCityFilter] = useState('all')
  const [isSubOwnerView, setIsSubOwnerView] = useState(false)

  const currentUser = useAppStore((s) => s.user)
  const isFullOwner = useAppStore((s) => s.isFullOwner)()
  const isSubOwner = useAppStore((s) => s.isSubOwner)()
  const crossLinkSearch = useAppStore((s) => s.crossLinkSearch)
  const setCrossLinkSearch = useAppStore((s) => s.setCrossLinkSearch)
  const setOwnerPage = useAppStore((s) => s.setOwnerPage)

  // DB-sourced categories and locations for filters
  const [dbCategories, setDbCategories] = useState<{ id: string; name: string; icon: string }[]>([])
  const [dbLocations, setDbLocations] = useState<{ id: string; country: string; city: string }[]>([])

  // Create user modal
  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState({
    fullName: '',
    username: '',
    password: '',
    email: '',
    phone: '',
    role: '',
    shopId: '',
  })
  const [creating, setCreating] = useState(false)

  // Edit modal
  const [editOpen, setEditOpen] = useState(false)
  const [editUser, setEditUser] = useState<UserData | null>(null)
  const [editForm, setEditForm] = useState({
    fullName: '',
    role: '',
    shopId: '',
    permissions: {} as Record<string, number>,
  })

  // Reset password modal
  const [resetUser, setResetUser] = useState<UserData | null>(null)
  const [resetPassword, setResetPassword] = useState('')
  const [resetOpen, setResetOpen] = useState(false)

  // Manage Shops dialog state
  const [shopsDialogOpen, setShopsDialogOpen] = useState(false)
  const [shopsDialogUser, setShopsDialogUser] = useState<UserData | null>(null)
  const [userShopsLoading, setUserShopsLoading] = useState(false)
  const [userAssignedShops, setUserAssignedShops] = useState<UserShopAssignment[]>([])

  // Add Shop to User dialog state
  const [addShopToUserDialogOpen, setAddShopToUserDialogOpen] = useState(false)
  const [addShopSearch, setAddShopSearch] = useState('')
  const [selectedShopIds, setSelectedShopIds] = useState<Set<string>>(new Set())

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const response = await fetch('/api/owner/users')
      if (!response.ok) throw new Error('Failed to fetch users')
      const json = await response.json()
      const payload = json.data || json
      const usersArr = payload.users || json.users || []
      const shopsArr = payload.shops || json.shops || []
      setUsers(Array.isArray(usersArr) ? usersArr : [])
      if (Array.isArray(shopsArr)) setShops(shopsArr)
      // Check if this is a sub-owner view (API tells us)
      if (payload.isSubOwner === true || json.isSubOwner === true) {
        setIsSubOwnerView(true)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchUsers()
  }, [fetchUsers])

  // Fetch categories and locations for filters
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
        // Silently fail
      }
    }
    fetchOptions()
  }, [])

  // Pick up cross-link search from other views (e.g., clicking a user in Manage Shops staff dialog)
  useEffect(() => {
    if (crossLinkSearch) {
      setSearch(crossLinkSearch)
      setCrossLinkSearch('')
    }
  }, [crossLinkSearch, setCrossLinkSearch])

  const allCategories = dbCategories.length > 0 ? dbCategories : []
  const dbCityList = [...new Set(dbLocations.map((l) => l.city))].sort()

  const handleCreate = async () => {
    if (!createForm.fullName || !createForm.username || !createForm.password || !createForm.role) {
      toast({ title: 'Error', description: 'Please fill all required fields', variant: 'destructive' })
      return
    }
    if (createForm.role !== 'owner' && !createForm.shopId) {
      toast({ title: 'Error', description: 'Please select a shop for non-owner roles', variant: 'destructive' })
      return
    }
    if (createForm.password.length < 6) {
      toast({ title: 'Error', description: 'Password must be at least 6 characters', variant: 'destructive' })
      return
    }
    try {
      setCreating(true)
      const payload: Record<string, string> = {
        fullName: createForm.fullName,
        username: createForm.username,
        password: createForm.password,
        role: createForm.role,
        email: createForm.email,
        phone: createForm.phone,
      }
      if (createForm.role !== 'owner' && createForm.shopId) {
        payload.shopId = createForm.shopId
      }

      const response = await fetch('/api/owner/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Failed to create user')
      }
      toast({
        title: createForm.role === 'owner' ? 'Owner Created' : 'User Created',
        description: `${createForm.fullName} has been created successfully.`,
      })
      setCreateOpen(false)
      setCreateForm({ fullName: '', username: '', password: '', email: '', phone: '', role: '', shopId: '' })
      fetchUsers()
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Failed to create user', variant: 'destructive' })
    } finally {
      setCreating(false)
    }
  }

  const handleEdit = (user: UserData) => {
    setEditUser(user)
    setEditForm({
      fullName: user.fullName,
      role: user.role,
      shopId: user.shopId || '',
      permissions: { ...user.permissions },
    })
    setEditOpen(true)
  }

  const handleEditSave = async () => {
    if (!editUser) return
    try {
      const response = await fetch(`/api/owner/users/${editUser.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      })
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Failed to update user')
      }
      toast({ title: 'User Updated', description: `${editForm.fullName} has been updated.` })
      setEditOpen(false)
      fetchUsers()
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Failed to update user', variant: 'destructive' })
    }
  }

  const handleToggleSuspend = async (user: UserData) => {
    const action = user.suspended ? 'unsuspend' : 'suspend'
    try {
      const response = await fetch(`/api/owner/users/${user.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || `Failed to ${action} user`)
      }
      toast({
        title: user.suspended ? 'User Unsuspended' : 'User Suspended',
        description: `${user.fullName} has been ${action === 'suspend' ? 'suspended' : 'unsuspended'}.`,
      })
      fetchUsers()
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Action failed', variant: 'destructive' })
    }
  }

  const handleResetPassword = async () => {
    if (!resetUser || !resetPassword || resetPassword.length < 6) {
      toast({ title: 'Error', description: 'Password must be at least 6 characters', variant: 'destructive' })
      return
    }
    try {
      const response = await fetch(`/api/owner/users/${resetUser.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_password', newPassword: resetPassword }),
      })
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Failed to reset password')
      }
      toast({ title: 'Password Reset', description: `Password for ${resetUser.fullName} has been reset.` })
      setResetOpen(false)
      setResetPassword('')
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Reset failed', variant: 'destructive' })
    }
  }

  const togglePermission = (perm: string) => {
    setEditForm((f) => ({
      ...f,
      permissions: {
        ...f.permissions,
        [perm]: f.permissions[perm] === 1 ? 0 : 1,
      },
    }))
  }

  const toggleCategoryAll = (perms: { id: string }[], checked: boolean) => {
    setEditForm((f) => {
      const updated = { ...f.permissions }
      perms.forEach((p) => {
        updated[p.id] = checked ? 1 : 0
      })
      return { ...f, permissions: updated }
    })
  }

  const isCategoryAllChecked = (perms: { id: string }[]) => {
    return perms.length > 0 && perms.every((p) => editForm.permissions[p.id] === 1)
  }

  // Get the modules enabled for the edit user's shop
  const getShopModules = (shopId: string | null): string[] => {
    if (!shopId) return SHOP_MODULES.map((m) => m.id)
    const shop = shops.find((s) => s.id === shopId)
    if (shop?.modules) {
      return shop.modules.filter((m) => m.enabled).map((m) => m.moduleId)
    }
    return SHOP_MODULES.map((m) => m.id)
  }

  const editUserShopModules = getShopModules(editForm.shopId || null)

  // Filter permission categories based on user's shop modules
  const filteredPermissionCategories = ALL_PERMISSIONS.filter((cat) =>
    editUserShopModules.includes(cat.module) || editForm.role === 'owner'
  )

  // ── Shop Management Functions ──

  const fetchUserShops = async (userId: string) => {
    try {
      setUserShopsLoading(true)
      const response = await fetch(`/api/owner/shop-users?userId=${userId}`)
      if (!response.ok) throw new Error('Failed to fetch user shops')
      const json = await response.json()
      setUserAssignedShops(json.data || [])
    } catch (err) {
      toast({ title: 'Error', description: 'Failed to load user shops', variant: 'destructive' })
      setUserAssignedShops([])
    } finally {
      setUserShopsLoading(false)
    }
  }

  const handleManageShops = (user: UserData) => {
    setShopsDialogUser(user)
    setShopsDialogOpen(true)
    fetchUserShops(user.id)
  }

  // Cross-link: navigate to Manage Shops with this shop pre-searched
  const handleGoToShop = (shopName: string) => {
    setShopsDialogOpen(false)
    setShopsDialogUser(null)
    setCrossLinkSearch(shopName)
    setOwnerPage('manage-shops')
  }

  const handleRemoveShopFromUser = async (shopId: string) => {
    if (!shopsDialogUser) return
    try {
      const response = await fetch(`/api/owner/shop-users?userId=${shopsDialogUser.id}&shopId=${shopId}`, {
        method: 'DELETE',
      })
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Failed to remove shop')
      }
      const data = await response.json()
      toast({ title: 'Shop Removed', description: data.message || 'Shop has been removed from user.' })
      fetchUserShops(shopsDialogUser.id)
      fetchUsers()
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Failed to remove shop', variant: 'destructive' })
    }
  }

  const handleOpenAddShopDialog = () => {
    setAddShopSearch('')
    setSelectedShopIds(new Set())
    setAddShopToUserDialogOpen(true)
  }

  const handleToggleSelectShop = (shopId: string) => {
    setSelectedShopIds((prev) => {
      const next = new Set(prev)
      if (next.has(shopId)) {
        next.delete(shopId)
      } else {
        next.add(shopId)
      }
      return next
    })
  }

  const handleAddShopsToUser = async () => {
    if (!shopsDialogUser || selectedShopIds.size === 0) return
    const ids = Array.from(selectedShopIds)
    let successCount = 0
    let failCount = 0

    for (const shopId of ids) {
      try {
        const response = await fetch('/api/owner/shop-users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: shopsDialogUser.id, shopId }),
        })
        if (response.ok) {
          successCount++
        } else {
          failCount++
        }
      } catch {
        failCount++
      }
    }

    if (successCount > 0) {
      toast({ title: 'Shops Assigned', description: `${successCount} shop${successCount > 1 ? 's' : ''} assigned to ${shopsDialogUser.fullName}.` })
    }
    if (failCount > 0) {
      toast({ title: 'Some Failed', description: `${failCount} shop${failCount > 1 ? 's' : ''} could not be assigned.`, variant: 'destructive' })
    }

    setAddShopToUserDialogOpen(false)
    setSelectedShopIds(new Set())
    fetchUserShops(shopsDialogUser.id)
    fetchUsers()
  }

  // ── End Shop Management Functions ──

  const filteredUsers = users.filter((user) => {
    const matchesSearch =
      user.username.toLowerCase().includes(search.toLowerCase()) ||
      user.fullName.toLowerCase().includes(search.toLowerCase())
    const matchesRole = roleFilter === 'all' || user.role === roleFilter
    const matchesShop = shopFilter === 'all' || user.shopId === shopFilter
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' && !user.suspended) ||
      (statusFilter === 'suspended' && user.suspended)
    const matchesCategory = categoryFilter === 'all' ||
      (user.shop as any)?.category?.toLowerCase() === categoryFilter.toLowerCase()
    // Note: city filter not applicable for users since API doesn't return shop city
    // The filter UI is still shown for consistency
    return matchesSearch && matchesRole && matchesShop && matchesStatus && matchesCategory
  })

  // Available shops for the Add Shop dialog (not already assigned to user)
  const assignedShopIds = new Set(userAssignedShops.map((s) => s.shopId))
  const allShopsList = shops.filter((s) => !assignedShopIds.has(s.id))
  const filteredAvailableShops = addShopSearch
    ? allShopsList.filter((s) => s.name.toLowerCase().includes(addShopSearch.toLowerCase()))
    : allShopsList

  const inputClass = 'bg-gray-50 border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-sky-400 focus:ring-sky-400/20 focus:ring-offset-0'
  const selectClass = 'bg-gray-50 border border-gray-200 text-gray-900 focus:border-sky-400 focus:ring-sky-400/20 focus:ring-offset-0'

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Manage Users</h1>
          <p className="text-gray-500 text-sm mt-1">{users.length} users total</p>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={() => {
              // Sub owners cannot create owner roles
              const defaultRole = isSubOwner || isSubOwnerView ? 'superadmin' : ''
              setCreateForm({ fullName: '', username: '', password: '', email: '', phone: '', role: defaultRole, shopId: '' })
              setCreateOpen(true)
            }}
            className="bg-sky-600 hover:bg-sky-700 text-white rounded-lg px-4 py-2.5 font-medium shadow-sm"
          >
            <UserPlus className="h-4 w-4 mr-2" />
            Add User
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="bg-gradient-to-r from-sky-50 to-sky-100/50 border-sky-200/50 rounded-xl shadow-sm overflow-hidden">
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <Filter className="h-4 w-4 text-sky-600" />
            <span className="text-xs font-semibold uppercase tracking-wider text-sky-700">Filters</span>
          </div>
          <div className="flex flex-col sm:flex-row flex-wrap gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            placeholder="Search users..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={`${inputClass} pl-9`}
          />
        </div>
        <Select value={shopFilter} onValueChange={setShopFilter}>
          <SelectTrigger className={`${selectClass} w-full sm:w-44`}>
            <SelectValue placeholder="All Shops" />
          </SelectTrigger>
          <SelectContent className="bg-white border border-gray-200">
            <SelectItem value="all" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">All Shops</SelectItem>
            <SelectItem value="none" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">No Shop</SelectItem>
            {shops.map((s) => (
              <SelectItem key={s.id} value={s.id} className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">{s.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={roleFilter} onValueChange={setRoleFilter}>
          <SelectTrigger className={`${selectClass} w-full sm:w-44`}>
            <SelectValue placeholder="All Roles" />
          </SelectTrigger>
          <SelectContent className="bg-white border border-gray-200">
            <SelectItem value="all" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">All Roles</SelectItem>
            <SelectItem value="superadmin" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">Super Admin</SelectItem>
            <SelectItem value="admin" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">Admin</SelectItem>
            <SelectItem value="subadmin" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">Sub-Admin</SelectItem>
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className={`${selectClass} w-full sm:w-40 bg-white border-sky-200/60`}>
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent className="bg-white border border-gray-200">
            <SelectItem value="all" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">All Statuses</SelectItem>
            <SelectItem value="active" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">Active</SelectItem>
            <SelectItem value="suspended" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">Suspended</SelectItem>
          </SelectContent>
        </Select>
        {allCategories.length > 0 && (
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className={`${selectClass} w-full sm:w-44 bg-white border-sky-200/60`}>
              <SelectValue placeholder="All Categories" />
            </SelectTrigger>
            <SelectContent className="bg-white border border-gray-200">
              <SelectItem value="all" className="text-gray-700">All Categories</SelectItem>
              {allCategories.map((cat) => (
                <SelectItem key={cat.id} value={cat.id} className="text-gray-700">{cat.icon} {cat.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {dbCityList.length > 0 && (
          <Select value={cityFilter} onValueChange={setCityFilter}>
            <SelectTrigger className={`${selectClass} w-full sm:w-40 bg-white border-sky-200/60`}>
              <SelectValue placeholder="All Cities" />
            </SelectTrigger>
            <SelectContent className="bg-white border border-gray-200">
              <SelectItem value="all" className="text-gray-700">All Cities</SelectItem>
              {dbCityList.map((c) => (
                <SelectItem key={c} value={c} className="text-gray-700">{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
          </div>
        </CardContent>
      </Card>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-4">
          {error}
        </div>
      )}

      {/* Users Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-6">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full bg-gray-100" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-gray-50 hover:bg-gray-50 border-b border-gray-100">
                  <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Name</TableHead>
                  <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Username</TableHead>
                  <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Role</TableHead>
                  <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Shop</TableHead>
                  <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Shops</TableHead>
                  <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Status</TableHead>
                  <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Permissions</TableHead>
                  <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredUsers.length === 0 ? (
                  <TableRow className="hover:bg-gray-50">
                    <TableCell colSpan={8} className="text-center text-gray-500 py-12">
                      <Users className="h-8 w-8 mx-auto mb-2 text-gray-300" />
                      No users found
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredUsers.map((user) => {
                    const rc = roleConfigs[user.role] || roleConfigs.subadmin
                    const permCount = countEnabledPermissions(user.permissions)
                    const isSelf = user.id === currentUser?.id
                    return (
                      <TableRow
                        key={user.id}
                        className="hover:bg-gray-50 border-b border-gray-100 transition-colors"
                      >
                        <TableCell className="font-medium text-gray-900">
                          {user.fullName || '-'}
                          {isSelf && (
                            <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 font-medium">You</span>
                          )}
                        </TableCell>
                        <TableCell className="text-gray-600">{user.username}</TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium ${rc.bgClass} ${rc.textClass}`}
                          >
                            {user.role === 'owner' && <Crown className="h-3 w-3 mr-1" />}
                            {rc.label}
                          </span>
                        </TableCell>
                        <TableCell className="text-gray-600">{user.shop?.name || '-'}</TableCell>
                        <TableCell>
                          {user.assignedShops && user.assignedShops.length > 0 ? (
                            <div className="flex items-center gap-1 flex-wrap">
                              {user.assignedShops.slice(0, 2).map((shop) => (
                                <button
                                  key={shop.id}
                                  onClick={() => handleManageShops(user)}
                                  className="inline-flex items-center text-[10px] px-1.5 py-0.5 rounded-full font-medium bg-teal-100 text-teal-700 hover:bg-teal-200 transition-colors cursor-pointer"
                                >
                                  {shop.name}
                                </button>
                              ))}
                              {user.assignedShops.length > 2 && (
                                <button
                                  onClick={() => handleManageShops(user)}
                                  className="inline-flex items-center text-[10px] px-1.5 py-0.5 rounded-full font-medium bg-teal-50 text-teal-600 hover:bg-teal-100 transition-colors cursor-pointer"
                                >
                                  +{user.assignedShops.length - 2} more
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-300">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium ${
                              user.suspended
                                ? 'bg-red-100 text-red-700'
                                : 'bg-green-100 text-green-700'
                            }`}
                          >
                            {user.suspended ? 'Suspended' : 'Active'}
                          </span>
                        </TableCell>
                        <TableCell className="text-gray-600">
                          <span className="text-xs">
                            <span className="text-sky-600 font-medium">{permCount.enabled}</span>
                            <span className="text-gray-400">/{permCount.total}</span>
                            <span className="text-gray-400 ml-1">enabled</span>
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end flex-wrap gap-1.5">
                            {!isSelf && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleManageShops(user)}
                                  className="h-8 w-8 p-0 bg-teal-100 text-teal-700 hover:bg-teal-200 rounded-lg"
                                  title="Manage Shops"
                                >
                                  <Store className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleEdit(user)}
                                  className="bg-blue-100 text-blue-700 hover:bg-blue-200 rounded-lg px-3 py-2 text-xs font-medium"
                                >
                                  <Edit className="h-3.5 w-3.5 mr-1" />
                                  Edit
                                </Button>
                                {user.suspended ? (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleToggleSuspend(user)}
                                    className="bg-green-100 text-green-700 hover:bg-green-200 rounded-lg px-3 py-2 text-xs font-medium"
                                  >
                                    <CheckCircle className="h-3.5 w-3.5 mr-1" />
                                    Activate
                                  </Button>
                                ) : (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleToggleSuspend(user)}
                                    className="bg-red-100 text-red-700 hover:bg-red-200 rounded-lg px-3 py-2 text-xs font-medium"
                                  >
                                    <Ban className="h-3.5 w-3.5 mr-1" />
                                    Suspend
                                  </Button>
                                )}
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => { setResetUser(user); setResetOpen(true) }}
                                  className="bg-amber-100 text-amber-700 hover:bg-amber-200 rounded-lg px-3 py-2 text-xs font-medium"
                                >
                                  <Key className="h-3.5 w-3.5 mr-1" />
                                  Reset
                                </Button>
                              </>
                            )}
                            {isSelf && (
                              <span className="text-xs text-gray-400 italic">Your account</span>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      {/* Create User Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md bg-white rounded-xl shadow-xl border border-gray-200">
          <DialogHeader>
            <DialogTitle className="text-gray-900 font-semibold text-lg flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-sky-600" />
              {createForm.role === 'owner' ? 'Create New Owner' : 'Create New User'}
            </DialogTitle>
            <DialogDescription className="text-gray-500 text-sm">
              {createForm.role === 'owner'
                ? 'Create a new owner who can register shops and manage users across the system.'
                : 'Create a new user and assign them to a shop with a specific role.'
              }
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-gray-700 text-sm font-medium">Full Name *</Label>
                <Input
                  placeholder="e.g. John Doe"
                  value={createForm.fullName}
                  onChange={(e) => setCreateForm((f) => ({ ...f, fullName: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-gray-700 text-sm font-medium">Username *</Label>
                <Input
                  placeholder="e.g. johndoe"
                  value={createForm.username}
                  onChange={(e) => setCreateForm((f) => ({ ...f, username: e.target.value }))}
                  className={inputClass}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label className="text-gray-700 text-sm font-medium">Password *</Label>
              <Input
                type="password"
                placeholder="Minimum 6 characters"
                value={createForm.password}
                onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div className="space-y-2">
              <Label className="text-gray-700 text-sm font-medium">Role *</Label>
              <Select value={createForm.role} onValueChange={(v) => setCreateForm((f) => ({ ...f, role: v, shopId: v === 'owner' ? '' : f.shopId }))}>
                <SelectTrigger className={selectClass}>
                  <SelectValue placeholder="Select role" />
                </SelectTrigger>
                <SelectContent className="bg-white border border-gray-200">
                  <SelectItem value="superadmin" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">
                    Super Admin — Full shop access
                  </SelectItem>
                  <SelectItem value="admin" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">
                    Admin — Standard shop access
                  </SelectItem>
                  <SelectItem value="subadmin" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">
                    Sub-Admin — Limited access
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            {createForm.role && createForm.role !== 'owner' && (
              <div className="space-y-2">
                <Label className="text-gray-700 text-sm font-medium">Assign to Shop *</Label>
                <Select value={createForm.shopId} onValueChange={(v) => setCreateForm((f) => ({ ...f, shopId: v }))}>
                  <SelectTrigger className={selectClass}>
                    <SelectValue placeholder="Select shop" />
                  </SelectTrigger>
                  <SelectContent className="bg-white border border-gray-200">
                    {shops.map((s) => (
                      <SelectItem key={s.id} value={s.id} className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">{s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-gray-700 text-sm font-medium">Email</Label>
                <Input
                  type="email"
                  placeholder="Optional"
                  value={createForm.email}
                  onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-gray-700 text-sm font-medium">Phone</Label>
                <Input
                  placeholder="Optional"
                  value={createForm.phone}
                  onChange={(e) => setCreateForm((f) => ({ ...f, phone: e.target.value }))}
                  className={inputClass}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)} className="bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg">Cancel</Button>
            <Button
              onClick={handleCreate}
              disabled={creating}
              className="bg-sky-600 hover:bg-sky-700 text-white rounded-lg"
            >
              {creating ? 'Creating...' : createForm.role === 'owner' ? 'Create Owner' : 'Create User'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] bg-white rounded-xl shadow-xl border border-gray-200">
          <DialogHeader>
            <DialogTitle className="text-gray-900 font-semibold text-lg flex items-center gap-2">
              <Edit className="h-5 w-5 text-sky-600" />
              Edit User - {editUser?.username}
            </DialogTitle>
          </DialogHeader>
          <ScrollArea className="max-h-[70vh] pr-4">
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="text-gray-700 text-sm font-medium">Full Name</Label>
                  <Input value={editForm.fullName} onChange={(e) => setEditForm((f) => ({ ...f, fullName: e.target.value }))} className={inputClass} />
                </div>
                <div className="space-y-2">
                  <Label className="text-gray-700 text-sm font-medium">Role</Label>
                  <Select value={editForm.role} onValueChange={(v) => setEditForm((f) => ({ ...f, role: v, shopId: v === 'owner' ? '' : f.shopId }))}>
                    <SelectTrigger className={selectClass}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-white border border-gray-200">
                      <SelectItem value="owner" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">👑 Owner</SelectItem>
                      <SelectItem value="superadmin" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">Super Admin</SelectItem>
                      <SelectItem value="admin" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">Admin</SelectItem>
                      <SelectItem value="subadmin" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">Sub-Admin</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {editForm.role !== 'owner' && (
                <div className="space-y-2">
                  <Label className="text-gray-700 text-sm font-medium">Assigned Shop</Label>
                  <Select value={editForm.shopId || 'none'} onValueChange={(v) => setEditForm((f) => ({ ...f, shopId: v === 'none' ? '' : v }))}>
                    <SelectTrigger className={selectClass}>
                      <SelectValue placeholder="Select shop" />
                    </SelectTrigger>
                    <SelectContent className="bg-white border border-gray-200">
                      <SelectItem value="none" className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">No Shop</SelectItem>
                      {shops.map((s) => (
                        <SelectItem key={s.id} value={s.id} className="text-gray-700 focus:bg-gray-50 focus:text-gray-900">{s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <Separator className="bg-gray-100" />

              {/* Permissions Grid */}
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <Shield className="h-5 w-5 text-sky-600" />
                  <h3 className="font-semibold text-sky-600 text-sm uppercase tracking-wider">Permissions</h3>
                </div>

                {filteredPermissionCategories.map((category) => (
                  <div
                    key={category.category}
                    className="border border-gray-100 rounded-lg p-3 space-y-2 bg-gray-50"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="font-medium text-sm text-gray-700">{category.category}</h4>
                      <div className="flex items-center gap-2">
                        <Label className="text-xs text-gray-500 cursor-pointer">Toggle All</Label>
                        <Switch
                          checked={isCategoryAllChecked(category.perms)}
                          onCheckedChange={(checked) => toggleCategoryAll(category.perms, checked)}
                          className="data-[state=checked]:bg-sky-600 data-[state=unchecked]:bg-gray-300"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {category.perms.map((perm) => (
                        <div key={perm.id} className="flex items-center gap-2">
                          <Switch
                            checked={editForm.permissions[perm.id] === 1}
                            onCheckedChange={() => togglePermission(perm.id)}
                            className="data-[state=checked]:bg-sky-600 data-[state=unchecked]:bg-gray-300 scale-75"
                          />
                          <Label className="text-xs text-gray-600 cursor-pointer">
                            {perm.id.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())}
                          </Label>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

                {filteredPermissionCategories.length === 0 && (
                  <div className="text-center py-4 text-gray-500 text-sm">
                    No modules enabled for this shop. Assign a shop to see available permissions.
                  </div>
                )}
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

      {/* Reset Password Dialog */}
      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent className="sm:max-w-md bg-white rounded-xl shadow-xl border border-gray-200">
          <DialogHeader>
            <DialogTitle className="text-gray-900 font-semibold text-lg flex items-center gap-2">
              <Key className="h-5 w-5 text-amber-600" />
              Reset Password - {resetUser?.username}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label className="text-gray-700 text-sm font-medium">New Password</Label>
              <Input
                type="password"
                placeholder="Minimum 6 characters"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetOpen(false)} className="bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg">Cancel</Button>
            <Button
              onClick={handleResetPassword}
              className="bg-amber-600 hover:bg-amber-700 text-white rounded-lg"
            >
              Reset Password
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manage Shops Dialog */}
      <Dialog open={shopsDialogOpen} onOpenChange={(open) => { if (!open) { setShopsDialogOpen(false); setShopsDialogUser(null) } }}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] bg-white rounded-xl shadow-xl border border-gray-200 flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-gray-900 font-semibold text-lg flex items-center gap-2">
              <Store className="h-5 w-5 text-teal-600" />
              Shops - {shopsDialogUser?.fullName}
            </DialogTitle>
            <DialogDescription className="text-gray-500 text-sm">
              Manage which shops this user has access to
            </DialogDescription>
          </DialogHeader>

          {userShopsLoading ? (
            <div className="flex-1 flex items-center justify-center py-8">
              <div className="space-y-3 w-full px-4">
                <Skeleton className="h-10 w-full bg-gray-100" />
                <Skeleton className="h-10 w-full bg-gray-100" />
                <Skeleton className="h-10 w-full bg-gray-100" />
              </div>
            </div>
          ) : userAssignedShops.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-gray-400">
              <Store className="h-10 w-10 mb-3 text-gray-300" />
              <p className="text-sm font-medium text-gray-400">No shops assigned</p>
              <p className="text-xs text-gray-400 mt-1">Click &quot;Add Shop&quot; to assign shops to this user</p>
            </div>
          ) : (
            <div className="flex-1 min-h-0">
              <ScrollArea className="max-h-[70vh]">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-gray-50 hover:bg-gray-50 border-b border-gray-100">
                      <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Shop Name</TableHead>
                      <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider">City</TableHead>
                      <TableHead className="text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {userAssignedShops.map((shop) => (
                      <TableRow key={shop.id} className="hover:bg-gray-50 border-b border-gray-100">
                        <TableCell className="font-medium text-gray-900 text-sm">
                          <button
                            onClick={() => handleGoToShop(shop.shopName)}
                            className="inline-flex items-center gap-1.5 hover:text-teal-600 transition-colors cursor-pointer"
                            title={`View ${shop.shopName} in Manage Shops`}
                          >
                            {shop.shopName}
                            <ExternalLink className="h-3 w-3 text-gray-300 hover:text-teal-500" />
                          </button>
                        </TableCell>
                        <TableCell className="text-gray-500 text-sm">{shop.city || '—'}</TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRemoveShopFromUser(shop.shopId)}
                            className="h-8 w-8 p-0 bg-red-100 text-red-700 hover:bg-red-200 rounded-lg"
                            title="Remove Shop"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollArea>
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-gray-100 mt-2 shrink-0">
            <Button
              variant="outline"
              onClick={handleOpenAddShopDialog}
              className="bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100 rounded-lg font-medium"
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Shop
            </Button>
            <Button variant="outline" onClick={() => { setShopsDialogOpen(false); setShopsDialogUser(null) }} className="bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg">
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Add Shop to User Dialog */}
      <Dialog open={addShopToUserDialogOpen} onOpenChange={(open) => { if (!open) setAddShopToUserDialogOpen(false) }}>
        <DialogContent className="sm:max-w-md max-h-[90vh] bg-white rounded-xl shadow-xl border border-gray-200 flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-gray-900 font-semibold text-lg flex items-center gap-2">
              <Plus className="h-5 w-5 text-teal-600" />
              Add Shop to {shopsDialogUser?.fullName}
            </DialogTitle>
            <DialogDescription className="text-gray-500 text-sm">
              Select shops to assign to this user
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Search shops..."
                value={addShopSearch}
                onChange={(e) => setAddShopSearch(e.target.value)}
                className={`${inputClass} pl-9`}
              />
            </div>

            <ScrollArea className="max-h-[70vh]">
              {filteredAvailableShops.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-gray-400">
                  <Store className="h-8 w-8 mb-2 text-gray-300" />
                  <p className="text-sm text-gray-400">
                    {addShopSearch ? 'No shops match your search' : 'All shops are already assigned'}
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  {filteredAvailableShops.map((shop) => {
                    const isSelected = selectedShopIds.has(shop.id)
                    return (
                      <button
                        key={shop.id}
                        onClick={() => handleToggleSelectShop(shop.id)}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border transition-colors text-left cursor-pointer ${
                          isSelected
                            ? 'bg-teal-50 border-teal-200 text-teal-800'
                            : 'bg-white border-gray-100 text-gray-700 hover:bg-gray-50 hover:border-gray-200'
                        }`}
                      >
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => handleToggleSelectShop(shop.id)}
                          className="data-[state=checked]:bg-teal-600 data-[state=checked]:border-teal-600"
                        />
                        <span className="text-sm font-medium">{shop.name}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </ScrollArea>
          </div>

          <DialogFooter className="shrink-0 pt-4 border-t border-gray-100">
            <Button variant="outline" onClick={() => setAddShopToUserDialogOpen(false)} className="bg-gray-100 text-gray-700 hover:bg-gray-200 rounded-lg">Cancel</Button>
            <Button
              onClick={handleAddShopsToUser}
              disabled={selectedShopIds.size === 0}
              className="bg-teal-600 hover:bg-teal-700 text-white rounded-lg"
            >
              {selectedShopIds.size > 0
                ? `Assign Selected (${selectedShopIds.size})`
                : 'Select Shops'
              }
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
