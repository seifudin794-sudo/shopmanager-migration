'use client'

import { useEffect, useState, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Separator } from '@/components/ui/separator'
import { Alert, AlertDescription } from '@/components/ui/alert'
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useAppStore } from '@/lib/store'
import { toast } from '@/hooks/use-toast'
import {
  Crown,
  UserPlus,
  ShieldHalf,
  CheckCircle,
  Ban,
  Store,
  Key,
  Loader2,
  Zap,
  Users,
  ChevronDown,
  ChevronUp,
  UserCog,
  Search,
  X,
} from 'lucide-react'

interface OwnerData {
  id: string
  username: string
  fullName: string
  email: string
  phone: string
  ownerType: string
  suspended: boolean
  shopId: string | null
  shopCount: number
  shops: { id: string; name: string; status: string }[]
  createdAt: string
}

interface ShopOption {
  id: string
  name: string
  category: string
  city?: string
}

interface ShopUserData {
  userId: string
  username: string
  fullName: string
  role: string
  suspended: boolean
}

export function AddOwner() {
  const [owners, setOwners] = useState<OwnerData[]>([])
  const [shops, setShops] = useState<ShopOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const currentUser = useAppStore((s) => s.user)

  // Create owner modal
  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState({
    fullName: '',
    username: '',
    password: '',
    email: '',
    phone: '',
    ownerType: 'sub' as 'full' | 'sub',
    shopIds: [] as string[],
  })
  const [creating, setCreating] = useState(false)

  // Reset password modal
  const [resetUser, setResetUser] = useState<OwnerData | null>(null)
  const [resetPassword, setResetPassword] = useState('')
  const [resetOpen, setResetOpen] = useState(false)

  // Suspend dialog
  const [deleteUser, setDeleteUser] = useState<OwnerData | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)

  // Assign shops dialog
  const [assignOwner, setAssignOwner] = useState<OwnerData | null>(null)
  const [assignOpen, setAssignOpen] = useState(false)
  const [assignedShopIds, setAssignedShopIds] = useState<string[]>([])
  const [shopUsersMap, setShopUsersMap] = useState<Record<string, ShopUserData[]>>({})
  const [assignLoading, setAssignLoading] = useState(false)
  const [assignSaving, setAssignSaving] = useState(false)
  const [expandedShopId, setExpandedShopId] = useState<string | null>(null)
  const [assignSearch, setAssignSearch] = useState('')

  const fetchOwners = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const [ownersRes, shopsRes] = await Promise.all([
        fetch('/api/owner/owners', { }),
        fetch('/api/owner/shops', { }),
      ])
      if (ownersRes.ok) {
        const data = await ownersRes.json()
        setOwners(Array.isArray(data.data) ? data.data : [])
      }
      if (shopsRes.ok) {
        const data = await shopsRes.json()
        const shopsArr = data.data || data.shops || []
        setShops(Array.isArray(shopsArr) ? shopsArr : [])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch owners')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchOwners()
  }, [fetchOwners])

  const handleCreate = async () => {
    if (!createForm.fullName || !createForm.username || !createForm.password) {
      toast({ title: 'Error', description: 'Please fill all required fields', variant: 'destructive' })
      return
    }
    if (createForm.password.length < 6) {
      toast({ title: 'Error', description: 'Password must be at least 6 characters', variant: 'destructive' })
      return
    }
    try {
      setCreating(true)
      const payload: Record<string, unknown> = {
        fullName: createForm.fullName,
        username: createForm.username,
        password: createForm.password,
        email: createForm.email,
        phone: createForm.phone,
        ownerType: createForm.ownerType,
      }
      if (createForm.ownerType === 'sub' && createForm.shopIds.length > 0) {
        payload.shopIds = createForm.shopIds
      }

      const response = await fetch('/api/owner/owners', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Failed to create owner')
      }
      toast({
        title: 'Owner Created',
        description: `${createForm.fullName} has been created as ${createForm.ownerType === 'full' ? 'Full' : 'Sub'} Owner.`,
      })
      setCreateOpen(false)
      setCreateForm({ fullName: '', username: '', password: '', email: '', phone: '', ownerType: 'sub', shopIds: [] })
      fetchOwners()
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Failed to create owner', variant: 'destructive' })
    } finally {
      setCreating(false)
    }
  }

  const toggleShopSelection = (shopId: string) => {
    setCreateForm((prev) => ({
      ...prev,
      shopIds: prev.shopIds.includes(shopId)
        ? prev.shopIds.filter((id) => id !== shopId)
        : [...prev.shopIds, shopId],
    }))
  }

  /* ── Assign Shops Dialog Logic ── */

  const openAssignDialog = async (owner: OwnerData) => {
    setAssignOwner(owner)
    setAssignedShopIds(owner.shops.map((s) => s.id))
    setExpandedShopId(null)
    setAssignSearch('')
    setAssignOpen(true)
    setAssignLoading(true)
    setShopUsersMap({})

    try {
      // Fetch users for all shops at once via the users API
      const usersRes = await fetch('/api/owner/users')
      if (usersRes.ok) {
        const usersData = await usersRes.json()
        const users = usersData.data || usersData.users || []

        // Build reverse map: shopId → users assigned to that shop
        const map: Record<string, ShopUserData[]> = {}
        for (const user of users) {
          const assignedShops = user.assignedShops || []
          for (const shopLink of assignedShops) {
            const sid = shopLink.shopId || shopLink.id
            if (sid) {
              if (!map[sid]) map[sid] = []
              map[sid].push({
                userId: user.id,
                username: user.username,
                fullName: user.fullName,
                role: user.role,
                suspended: user.suspended,
              })
            }
          }
        }
        setShopUsersMap(map)
      }
    } catch {
      // Silent fail — user counts just won't show
    } finally {
      setAssignLoading(false)
    }
  }

  const toggleAssignShop = (shopId: string) => {
    setAssignedShopIds((prev) =>
      prev.includes(shopId)
        ? prev.filter((id) => id !== shopId)
        : [...prev, shopId]
    )
  }

  const handleAssignSave = async () => {
    if (!assignOwner) return
    setAssignSaving(true)

    try {
      const currentIds = assignOwner.shops.map((s) => s.id)
      const toAdd = assignedShopIds.filter((id) => !currentIds.includes(id))
      const toRemove = currentIds.filter((id) => !assignedShopIds.includes(id))

      let addCount = 0
      let removeCount = 0
      let errors = 0

      // Assign new shops
      for (const shopId of toAdd) {
        try {
          const res = await fetch('/api/owner/shop-users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: assignOwner.id, shopId }),
          })
          if (res.ok) addCount++
          else errors++
        } catch {
          errors++
        }
      }

      // Remove shops
      for (const shopId of toRemove) {
        try {
          const res = await fetch('/api/owner/shop-users', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: assignOwner.id, shopId }),
          })
          if (res.ok) removeCount++
          else errors++
        } catch {
          errors++
        }
      }

      if (errors > 0) {
        toast({ title: 'Partial Update', description: `${errors} change(s) failed. ${addCount} added, ${removeCount} removed.`, variant: 'destructive' })
      } else {
        toast({
          title: 'Shops Updated',
          description: toAdd.length === 0 && toRemove.length === 0
            ? 'No changes made.'
            : `${addCount} shop(s) added, ${removeCount} shop(s) removed from ${assignOwner.fullName}.`,
        })
      }

      setAssignOpen(false)
      setAssignOwner(null)
      fetchOwners()
    } catch (err) {
      toast({ title: 'Error', description: err instanceof Error ? err.message : 'Failed to update shops', variant: 'destructive' })
    } finally {
      setAssignSaving(false)
    }
  }

  const getRoleBadgeColor = (role: string) => {
    switch (role) {
      case 'superadmin': return 'bg-purple-100 border-purple-200 text-purple-700'
      case 'admin': return 'bg-sky-100 border-sky-200 text-sky-700'
      case 'subadmin': return 'bg-orange-100 border-orange-200 text-orange-700'
      default: return 'bg-gray-100 border-gray-200 text-gray-700'
    }
  }

  const lightInputClass = 'bg-gray-50 border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-sky-400 focus:ring-sky-400/20 focus:ring-offset-0'

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-gray-900 text-xl font-bold">Add Owner</h1>
          <p className="text-gray-500 text-sm mt-1">Create and manage full owners and sub owners</p>
        </div>
        <Button
          onClick={() => setCreateOpen(true)}
          className="bg-sky-600 hover:bg-sky-700 text-white rounded-lg px-4 py-2.5 font-medium shadow-sm"
        >
          <UserPlus className="h-4 w-4 mr-2" />
          Create Owner
        </Button>
      </div>

      {/* Info Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="bg-sky-50 border border-sky-200 rounded-xl">
          <CardContent className="p-4 flex items-start gap-3">
            <div className="h-10 w-10 rounded-lg bg-sky-100 flex items-center justify-center shrink-0">
              <Crown className="h-5 w-5 text-sky-600" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-sky-700">Full Owner</h3>
              <p className="text-xs text-gray-600 mt-1">
                Sees and controls <span className="font-semibold text-sky-600">all shops</span> — regardless of who created or manages them. Complete access to everything including system settings and creating other owners.
              </p>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-emerald-50 border border-emerald-200 rounded-xl">
          <CardContent className="p-4 flex items-start gap-3">
            <div className="h-10 w-10 rounded-lg bg-emerald-100 flex items-center justify-center shrink-0">
              <ShieldHalf className="h-5 w-5 text-emerald-600" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-emerald-700">Sub Owner</h3>
              <p className="text-xs text-gray-600 mt-1">
                Limited access — can only register shops, manage users in their shops, and view their own dashboard data. Cannot create other owners.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {error && (
        <Alert className="bg-red-50 border-red-200 text-red-700">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Owners Table */}
      <Card className="bg-white rounded-xl shadow-sm border border-gray-100">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium text-gray-900 flex items-center gap-2">
            <Crown className="h-4 w-4 text-sky-600" />
            Owners ({owners.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3 p-2">
              {[...Array(4)].map((_, i) => (
                <Skeleton key={i} className="h-14 w-full bg-gray-200" />
              ))}
            </div>
          ) : owners.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <Crown className="h-10 w-10 mx-auto mb-3 opacity-20" />
              <p className="text-sm">No additional owners created yet</p>
              <p className="text-xs mt-1">Click &quot;Create Owner&quot; to add one</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-gray-100 hover:bg-transparent bg-gray-50">
                    <TableHead className="text-gray-500 font-semibold text-xs uppercase tracking-wider">Name</TableHead>
                    <TableHead className="text-gray-500 font-semibold text-xs uppercase tracking-wider">Username</TableHead>
                    <TableHead className="text-gray-500 font-semibold text-xs uppercase tracking-wider">Type</TableHead>
                    <TableHead className="text-gray-500 font-semibold text-xs uppercase tracking-wider">Shops</TableHead>
                    <TableHead className="text-gray-500 font-semibold text-xs uppercase tracking-wider">Status</TableHead>
                    <TableHead className="text-gray-500 font-semibold text-xs uppercase tracking-wider text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {owners.map((owner) => {
                    const isSelf = owner.id === currentUser?.id
                    const isFull = owner.ownerType === 'full'
                    return (
                      <TableRow key={owner.id} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                        <TableCell className="font-medium text-gray-900">
                          {owner.fullName || '-'}
                          {isSelf && (
                            <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 border border-sky-200">You</span>
                          )}
                        </TableCell>
                        <TableCell className="text-gray-600">{owner.username}</TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex items-center text-xs px-2 py-0.5 rounded-full border ${
                              isFull
                                ? 'bg-sky-100 border-sky-200 text-sky-700'
                                : 'bg-emerald-100 border-emerald-200 text-emerald-700'
                            }`}
                          >
                            {isFull ? <Crown className="h-3 w-3 mr-1" /> : <ShieldHalf className="h-3 w-3 mr-1" />}
                            {isFull ? 'Full' : 'Sub'}
                          </span>
                        </TableCell>
                        <TableCell>
                          {isFull ? (
                            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border bg-sky-50 border-sky-200 text-sky-700">
                              <Crown className="h-3 w-3" />
                              All Shops
                            </span>
                          ) : (
                            <div className="flex items-center gap-1">
                              <Badge variant="outline" className="text-[10px] border-gray-200 text-gray-600 bg-gray-50">
                                {owner.shopCount} shop{owner.shopCount !== 1 ? 's' : ''}
                              </Badge>
                              {owner.shopCount > 0 && (
                                <span className="text-xs text-gray-500 max-w-[200px] truncate">
                                  ({owner.shops.map((s) => s.name).join(', ')})
                                </span>
                              )}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex items-center text-xs px-2 py-0.5 rounded-full border ${
                              owner.suspended
                                ? 'bg-red-100 border-red-200 text-red-700'
                                : 'bg-green-100 border-green-200 text-green-700'
                            }`}
                          >
                            {owner.suspended ? 'Suspended' : 'Active'}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          {!isSelf && (
                            <div className="flex justify-end gap-2">
                              {/* Sub owners get Assign Shops button; Full owners see all shops automatically */}
                              {!isFull && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openAssignDialog(owner)}
                                  title="Assign Shops"
                                  className="bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 rounded-lg gap-1.5 px-3 py-1.5"
                                >
                                  <UserCog className="h-3.5 w-3.5" />
                                  <span className="text-xs font-medium">Shops</span>
                                </Button>
                              )}
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => { setResetUser(owner); setResetOpen(true) }}
                                title="Reset Password"
                                className="bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100 rounded-lg gap-1.5 px-3 py-1.5"
                              >
                                <Key className="h-3.5 w-3.5" />
                                <span className="text-xs font-medium">Reset</span>
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => { setDeleteUser(owner); setDeleteOpen(true) }}
                                title={owner.suspended ? 'Unsuspend Owner' : 'Suspend Owner'}
                                className="bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 rounded-lg gap-1.5 px-3 py-1.5"
                              >
                                <Ban className="h-3.5 w-3.5" />
                                <span className="text-xs font-medium">{owner.suspended ? 'Unsuspend' : 'Suspend'}</span>
                              </Button>
                            </div>
                          )}
                          {isSelf && (
                            <span className="text-xs text-gray-400 italic">Your account</span>
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ═══════════════════════════════════════════════════════════
          Assign Shops Dialog
      ═══════════════════════════════════════════════════════════ */}
      <Dialog open={assignOpen} onOpenChange={(open) => { if (!open) { setAssignOpen(false); setAssignOwner(null) } }}>
        <DialogContent className="sm:max-w-2xl bg-white rounded-xl shadow-xl border border-gray-200 max-h-[85vh] flex flex-col">
          <DialogHeader className="shrink-0">
            <DialogTitle className="text-gray-900 font-semibold text-lg flex items-center gap-2">
              <UserCog className="h-5 w-5 text-emerald-600" />
              Manage Shops — {assignOwner?.fullName}
            </DialogTitle>
            <DialogDescription className="text-gray-500">
              Assign shops to this {assignOwner?.ownerType === 'full' ? 'Full' : 'Sub'} Owner. All users under each assigned shop will come under their authority.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 overflow-y-auto flex-1 min-h-0 pr-1">
            {/* Search bar */}
            {!assignLoading && shops.length > 0 && (
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                <Input
                  placeholder="Search shops by name, city, or category..."
                  value={assignSearch}
                  onChange={(e) => setAssignSearch(e.target.value)}
                  className="pl-9 bg-gray-50 border border-gray-200 text-gray-900 placeholder:text-gray-400 focus:border-emerald-400 focus:ring-emerald-400/20 focus:ring-offset-0 rounded-lg h-9 text-sm"
                />
                {assignSearch && (
                  <button
                    type="button"
                    onClick={() => setAssignSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
            {assignLoading ? (
              <div className="space-y-3 p-4">
                {[...Array(4)].map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full bg-gray-200 rounded-lg" />
                ))}
              </div>
            ) : shops.length === 0 ? (
              <div className="p-6 rounded-lg bg-gray-50 border border-gray-200 text-center">
                <Store className="h-8 w-8 mx-auto mb-2 text-gray-300" />
                <p className="text-sm text-gray-500">No shops registered yet.</p>
                <p className="text-xs text-gray-400 mt-1">Register shops first, then assign them to owners.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {shops
                  .filter((shop) => {
                    if (!assignSearch.trim()) return true
                    const q = assignSearch.toLowerCase()
                    return (
                      shop.name.toLowerCase().includes(q) ||
                      (shop.city && shop.city.toLowerCase().includes(q)) ||
                      shop.category.toLowerCase().includes(q)
                    )
                  })
                  .map((shop) => {
                  const isAssigned = assignedShopIds.includes(shop.id)
                  const usersInShop = shopUsersMap[shop.id] || []
                  const isExpanded = expandedShopId === shop.id
                  const totalUsers = usersInShop.length

                  return (
                    <div key={shop.id} className={`rounded-xl border-2 transition-all ${
                      isAssigned
                        ? 'border-emerald-400 bg-emerald-50/50'
                        : 'border-gray-200 bg-white hover:border-gray-300'
                    }`}>
                      {/* Shop Row */}
                      <button
                        type="button"
                        onClick={() => toggleAssignShop(shop.id)}
                        className="w-full flex items-center gap-3 p-3.5 text-left"
                      >
                        {/* Checkbox */}
                        <div className={`h-5 w-5 rounded-md border-2 flex items-center justify-center transition-all shrink-0 ${
                          isAssigned ? 'border-emerald-500 bg-emerald-500' : 'border-gray-300 bg-white'
                        }`}>
                          {isAssigned && <CheckCircle className="h-3.5 w-3.5 text-white" />}
                        </div>

                        {/* Shop Name + Info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <Store className={`h-4 w-4 shrink-0 ${isAssigned ? 'text-emerald-600' : 'text-gray-400'}`} />
                            <span className={`text-sm font-semibold truncate ${isAssigned ? 'text-emerald-800' : 'text-gray-900'}`}>
                              {shop.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 ml-6">
                            {shop.city && (
                              <span className="text-[11px] text-gray-400">{shop.city}</span>
                            )}
                            <Badge variant="outline" className="text-[10px] border-gray-200 text-gray-500 bg-gray-50">
                              {shop.category}
                            </Badge>
                          </div>
                        </div>

                        {/* User Count — shows when assigned */}
                        {isAssigned && totalUsers > 0 && (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setExpandedShopId(isExpanded ? null : shop.id) }}
                            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 border border-emerald-200 text-emerald-700 hover:bg-emerald-200 transition-colors shrink-0"
                          >
                            <Users className="h-3 w-3" />
                            <span className="text-[11px] font-semibold">{totalUsers} user{totalUsers !== 1 ? 's' : ''}</span>
                            {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                          </button>
                        )}

                        {/* Action indicator */}
                        {isAssigned && (
                          <div className="px-2 py-0.5 rounded bg-emerald-500 text-white text-[10px] font-semibold shrink-0">
                            Assigned
                          </div>
                        )}
                      </button>

                      {/* Expanded: Users under this shop */}
                      {isAssigned && isExpanded && totalUsers > 0 && (
                        <div className="px-4 pb-3 ml-8">
                          <div className="border-t border-emerald-200/50 pt-2">
                            <p className="text-[11px] font-semibold text-emerald-600 uppercase tracking-wider mb-2 flex items-center gap-1">
                              <Users className="h-3 w-3" />
                              Users under this shop
                            </p>
                            <div className="space-y-1.5">
                              {usersInShop.map((u) => (
                                <div key={u.userId} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white border border-emerald-100">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <div className="h-6 w-6 rounded-full bg-emerald-100 flex items-center justify-center shrink-0">
                                      <span className="text-[10px] font-bold text-emerald-700">
                                        {u.fullName.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
                                      </span>
                                    </div>
                                    <span className="text-xs font-medium text-gray-800 truncate">{u.fullName || u.username}</span>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className={`inline-flex items-center text-[10px] px-1.5 py-0.5 rounded-full border ${getRoleBadgeColor(u.role)}`}>
                                      {u.role}
                                    </span>
                                    {u.suspended && (
                                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-100 border border-red-200 text-red-600">
                                        Suspended
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                            <p className="text-[10px] text-emerald-600 mt-2 flex items-center gap-1">
                              <Zap className="h-3 w-3" />
                              All {totalUsers} user{totalUsers !== 1 ? 's' : ''} above come under {assignOwner?.fullName}&apos;s authority
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Expanded: No users */}
                      {isAssigned && isExpanded && totalUsers === 0 && (
                        <div className="px-4 pb-3 ml-8">
                          <div className="border-t border-emerald-200/50 pt-2">
                            <p className="text-xs text-gray-400 flex items-center gap-1.5">
                              <Users className="h-3.5 w-3.5" />
                              No users assigned to this shop yet
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
                {/* No results after filtering */}
                {shops.filter((shop) => {
                  if (!assignSearch.trim()) return true
                  const q = assignSearch.toLowerCase()
                  return (
                    shop.name.toLowerCase().includes(q) ||
                    (shop.city && shop.city.toLowerCase().includes(q)) ||
                    shop.category.toLowerCase().includes(q)
                  )
                }).length === 0 && (
                  <div className="p-6 rounded-lg bg-gray-50 border border-gray-200 text-center">
                    <Search className="h-8 w-8 mx-auto mb-2 text-gray-300" />
                    <p className="text-sm text-gray-500">No shops match &quot;{assignSearch}&quot;</p>
                    <button
                      type="button"
                      onClick={() => setAssignSearch('')}
                      className="mt-2 text-xs text-emerald-600 hover:text-emerald-700 underline"
                    >
                      Clear search
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="shrink-0 pt-3 border-t border-gray-100">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm text-gray-600">
                <span className="font-semibold text-emerald-700">{assignedShopIds.length}</span> of {shops.length} shops assigned
              </p>
              {assignOwner && (
                <p className="text-[11px] text-gray-400">
                  {assignOwner.ownerType === 'full' ? 'Full Owner' : 'Sub Owner'}
                </p>
              )}
            </div>
            <DialogFooter className="gap-2 sm:gap-2">
              <Button variant="outline" onClick={() => { setAssignOpen(false); setAssignOwner(null) }} className="bg-gray-100 text-gray-700 hover:bg-gray-200 border border-gray-200 rounded-lg">Cancel</Button>
              <Button
                onClick={handleAssignSave}
                disabled={assignSaving}
                className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium shadow-sm"
              >
                {assignSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <CheckCircle className="h-4 w-4 mr-2" />
                    Save Assignments
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Create Owner Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg bg-white rounded-xl shadow-xl border border-gray-200 max-h-[90vh] flex flex-col">
          <DialogHeader className="shrink-0">
            <DialogTitle className="text-gray-900 font-semibold text-lg flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-sky-600" />
              Create New Owner
            </DialogTitle>
            <DialogDescription className="text-gray-500">
              Create a full owner (complete access) or sub owner (limited to their own shops).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-5 overflow-y-auto flex-1 min-h-0 pr-1">
            {/* Owner Type Selection */}
            <div className="space-y-3">
              <Label className="text-gray-700 text-sm font-medium">Owner Type *</Label>
              <RadioGroup
                value={createForm.ownerType}
                onValueChange={(v) => setCreateForm((f) => ({ ...f, ownerType: v as 'full' | 'sub', shopIds: [] }))}
                className="grid grid-cols-1 sm:grid-cols-2 gap-3"
              >
                <label
                  htmlFor="type-full"
                  className={`relative flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-all duration-300 ${
                    createForm.ownerType === 'full'
                      ? 'border-sky-500 bg-sky-50'
                      : 'border-gray-200 hover:border-sky-300'
                  }`}
                >
                  <RadioGroupItem value="full" id="type-full" className="sr-only" />
                  <div className={`flex items-center justify-center h-10 w-10 rounded-lg shrink-0 transition-colors ${
                    createForm.ownerType === 'full' ? 'bg-sky-100 text-sky-600' : 'bg-gray-100 text-gray-500'
                  }`}>
                    <Crown className="h-5 w-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`text-sm font-medium ${createForm.ownerType === 'full' ? 'text-sky-700' : 'text-gray-700'}`}>
                        Full Owner
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5">Complete access to everything</p>
                  </div>
                </label>
                <label
                  htmlFor="type-sub"
                  className={`relative flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-all duration-300 ${
                    createForm.ownerType === 'sub'
                      ? 'border-emerald-500 bg-emerald-50'
                      : 'border-gray-200 hover:border-sky-300'
                  }`}
                >
                  <RadioGroupItem value="sub" id="type-sub" className="sr-only" />
                  <div className={`flex items-center justify-center h-10 w-10 rounded-lg shrink-0 transition-colors ${
                    createForm.ownerType === 'sub' ? 'bg-emerald-100 text-emerald-600' : 'bg-gray-100 text-gray-500'
                  }`}>
                    <ShieldHalf className="h-5 w-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`text-sm font-medium ${createForm.ownerType === 'sub' ? 'text-emerald-700' : 'text-gray-700'}`}>
                        Sub Owner
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5">Limited to own shops only</p>
                  </div>
                </label>
              </RadioGroup>
            </div>

            <Separator className="bg-gray-200" />

            {/* Personal Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-gray-700 text-sm font-medium">Full Name *</Label>
                <Input
                  placeholder="e.g. John Doe"
                  value={createForm.fullName}
                  onChange={(e) => setCreateForm((f) => ({ ...f, fullName: e.target.value }))}
                  className={lightInputClass}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-gray-700 text-sm font-medium">Username *</Label>
                <Input
                  placeholder="e.g. johndoe"
                  value={createForm.username}
                  onChange={(e) => setCreateForm((f) => ({ ...f, username: e.target.value }))}
                  className={lightInputClass}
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
                className={lightInputClass}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-gray-700 text-sm font-medium">Email</Label>
                <Input
                  type="email"
                  placeholder="Optional"
                  value={createForm.email}
                  onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
                  className={lightInputClass}
                />
              </div>
              <div className="space-y-2">
                <Label className="text-gray-700 text-sm font-medium">Phone</Label>
                <Input
                  placeholder="Optional"
                  value={createForm.phone}
                  onChange={(e) => setCreateForm((f) => ({ ...f, phone: e.target.value }))}
                  className={lightInputClass}
                />
              </div>
            </div>

            {/* Shop Assignment (only for sub owners) */}
            {createForm.ownerType === 'sub' && (
              <>
                <Separator className="bg-gray-200" />
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Store className="h-4 w-4 text-emerald-600" />
                    <Label className="text-gray-700 text-sm font-medium">Assign Shops (optional)</Label>
                  </div>
                  <p className="text-xs text-gray-500">
                    Select existing shops to assign to this sub owner. They can also register new shops themselves.
                  </p>
                  {shops.length === 0 ? (
                    <div className="p-3 rounded-lg bg-gray-50 border border-gray-200 text-sm text-gray-500">
                      No shops available. The sub owner can register their own shops.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar">
                      {shops.map((shop) => {
                        const isSelected = createForm.shopIds.includes(shop.id)
                        return (
                          <button
                            key={shop.id}
                            onClick={() => toggleShopSelection(shop.id)}
                            className={`w-full flex items-center justify-between p-3 rounded-lg border transition-all text-left ${
                              isSelected
                                ? 'border-sky-500 bg-sky-50'
                                : 'border-gray-200 hover:border-sky-300 bg-white'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <div className={`h-4 w-4 rounded border-2 flex items-center justify-center transition-colors ${
                                isSelected ? 'border-sky-500 bg-sky-500' : 'border-gray-300'
                              }`}>
                                {isSelected && <CheckCircle className="h-3 w-3 text-white" />}
                              </div>
                              <span className="text-sm text-gray-900">{shop.name}</span>
                            </div>
                            <Badge variant="outline" className="text-[10px] border-gray-200 text-gray-500 bg-gray-50">
                              {shop.category}
                            </Badge>
                          </button>
                        )
                      })}
                    </div>
                  )}
                  {createForm.shopIds.length > 0 && (
                    <p className="text-xs text-emerald-600">
                      {createForm.shopIds.length} shop{createForm.shopIds.length !== 1 ? 's' : ''} selected
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
          <DialogFooter className="shrink-0 pt-4 border-t border-gray-100">
            <Button variant="outline" onClick={() => setCreateOpen(false)} className="bg-gray-100 text-gray-700 hover:bg-gray-200 border border-gray-200 rounded-lg">Cancel</Button>
            <Button
              onClick={handleCreate}
              disabled={creating}
              className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium shadow-sm"
            >
              {creating ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Creating...
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4 mr-2" />
                  Create {createForm.ownerType === 'full' ? 'Full' : 'Sub'} Owner
                </>
              )}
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
                className={lightInputClass}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetOpen(false)} className="bg-gray-100 text-gray-700 hover:bg-gray-200 border border-gray-200 rounded-lg">Cancel</Button>
            <Button
              onClick={async () => {
                if (!resetUser || !resetPassword || resetPassword.length < 6) {
                  toast({ title: 'Error', description: 'Password must be at least 6 characters', variant: 'destructive' })
                  return
                }
                try {
                  const res = await fetch(`/api/owner/users/${resetUser.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'reset_password', newPassword: resetPassword }),
                  })
                  if (!res.ok) {
                    const data = await res.json()
                    throw new Error(data.error || 'Failed to reset password')
                  }
                  toast({ title: 'Password Reset', description: `Password for ${resetUser.fullName} has been reset.` })
                  setResetOpen(false)
                  setResetPassword('')
                } catch (err) {
                  toast({ title: 'Error', description: err instanceof Error ? err.message : 'Reset failed', variant: 'destructive' })
                }
              }}
              className="bg-amber-500 hover:bg-amber-600 text-white rounded-lg font-medium shadow-sm"
            >
              Reset Password
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Suspend/Unsuspend Owner Dialog */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent className="bg-white rounded-xl shadow-xl border border-gray-200">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-gray-900 font-semibold text-lg">
              {deleteUser?.suspended ? 'Unsuspend' : 'Suspend'} Owner - {deleteUser?.fullName}?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-gray-500">
              {deleteUser?.suspended
                ? 'This will restore their access to the system.'
                : 'This will immediately revoke their access to the system. They won\'t be able to log in.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-gray-100 text-gray-700 hover:bg-gray-200 border border-gray-200 rounded-lg">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!deleteUser) return
                try {
                  const action = deleteUser.suspended ? 'unsuspend' : 'suspend'
                  const res = await fetch(`/api/owner/users/${deleteUser.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action }),
                  })
                  if (!res.ok) {
                    const data = await res.json()
                    throw new Error(data.error || 'Action failed')
                  }
                  toast({
                    title: deleteUser.suspended ? 'Owner Unsuspended' : 'Owner Suspended',
                    description: `${deleteUser.fullName} has been ${action === 'suspend' ? 'suspended' : 'unsuspended'}.`,
                  })
                  setDeleteOpen(false)
                  fetchOwners()
                } catch (err) {
                  toast({ title: 'Error', description: err instanceof Error ? err.message : 'Action failed', variant: 'destructive' })
                }
              }}
              className={deleteUser?.suspended
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium shadow-sm'
                : 'bg-red-500 hover:bg-red-600 text-white rounded-lg font-medium shadow-sm'
              }
            >
              {deleteUser?.suspended ? 'Unsuspend' : 'Suspend'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
