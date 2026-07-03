'use client'

import { useEffect, useState, useCallback } from 'react'
import { useAppStore } from '@/lib/store'
import { formatDate, formatDateTime, ALL_PERMISSIONS } from '@/lib/auth'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import { Checkbox } from '@/components/ui/checkbox'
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Users, Plus, Pencil, Ban, CheckCircle, Shield, UserCheck, UserCog, Search, RotateCcw, Pause, PlayCircle } from 'lucide-react'
import { toast } from 'sonner'

interface UserRecord {
  id: string
  username: string
  fullName: string
  role: string
  suspended: boolean
  permissions: Record<string, number>
  lastLoginAt: string | null
  createdAt: string
}

const TOTAL_PERMISSIONS = ALL_PERMISSIONS.reduce((sum, cat) => sum + cat.perms.length, 0)

const roleBadgeStyle: Record<string, string> = {
  superadmin: 'bg-red-100 text-red-700 border border-red-200',
  admin: 'bg-blue-100 text-blue-700 border border-blue-200',
  subadmin: 'bg-gray-100 text-gray-700 border border-gray-200',
}

const roleIcon: Record<string, React.ReactNode> = {
  superadmin: <Shield className="h-3.5 w-3.5" />,
  admin: <UserCog className="h-3.5 w-3.5" />,
  subadmin: <UserCheck className="h-3.5 w-3.5" />,
}

function getEnabledCount(permissions: Record<string, number>): number {
  if (!permissions) return 0
  return Object.values(permissions).filter((v) => v === 1).length
}

function getInitials(user: UserRecord): string {
  return (
    user.fullName
      ?.split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || user.username.slice(0, 2).toUpperCase()
  )
}

export function Accounts() {
  const { currentShop, hasPermission, user, myShops } = useAppStore()
  const shopId = currentShop?.id || user?.shopId

  const [users, setUsers] = useState<UserRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')

  // Add user form
  const [showAddForm, setShowAddForm] = useState(false)
  const [addUsername, setAddUsername] = useState('')
  const [addPassword, setAddPassword] = useState('')
  const [addFullName, setAddFullName] = useState('')
  const [addRole, setAddRole] = useState('subadmin')
  const [addPermissions, setAddPermissions] = useState<Record<string, number>>({})
  const [addShopIds, setAddShopIds] = useState<string[]>(shopId ? [shopId] : [])
  const [saving, setSaving] = useState(false)

  // Determine available roles and max permissions based on creator's role
  const creatorPermissions = user?.permissions || {}
  const canCreateAdmin = hasPermission('create_admin')
  const canCreateSubAdmin = hasPermission('create_sub_admin')

  // Default role: admin if available, else subadmin
  const defaultRole = canCreateAdmin ? 'admin' : 'subadmin'

  // Edit user
  const [editUser, setEditUser] = useState<UserRecord | null>(null)
  const [editFullName, setEditFullName] = useState('')
  const [editRole, setEditRole] = useState('subadmin')
  const [editPermissions, setEditPermissions] = useState<Record<string, number>>({})

  // Reset password
  const [resetUser, setResetUser] = useState<UserRecord | null>(null)
  const [resetPassword, setResetPassword] = useState('')

  // Suspend confirmation
  const [suspendTarget, setSuspendTarget] = useState<UserRecord | null>(null)

  const canCreate = canCreateAdmin || canCreateSubAdmin
  const canEdit = hasPermission('edit_sub_admin') || hasPermission('edit_admin')

  const fetchUsers = useCallback(async () => {
    if (!shopId) return
    setLoading(true)
    try {
      const res = await fetch(`/api/shop/accounts?shopId=${shopId}`)
      if (res.ok) {
        const json = await res.json()
        setUsers(json.data || json.users || json || [])
      }
    } catch {
      // error
    } finally {
      setLoading(false)
    }
  }, [shopId])

  useEffect(() => {
    fetchUsers()
  }, [fetchUsers])

  // Listen for shop-refresh event
  useEffect(() => {
    const handler = () => fetchUsers()
    window.addEventListener('shop-refresh', handler)
    return () => window.removeEventListener('shop-refresh', handler)
  }, [fetchUsers])

  // Toggle a permission, but only if the creator has it
  const togglePermission = (
    setPermissions: (p: Record<string, number>) => void,
    permissions: Record<string, number>,
    permId: string
  ) => {
    // Creator must have this permission to grant it
    if (user?.role === 'superadmin' || creatorPermissions[permId] === 1) {
      setPermissions({
        ...permissions,
        [permId]: permissions[permId] === 1 ? 0 : 1,
      })
    }
  }

  const canTogglePermission = (permId: string): boolean => {
    if (user?.role === 'superadmin') return true
    return creatorPermissions[permId] === 1
  }

  const toggleShopAssignment = (shopIdToAdd: string) => {
    setAddShopIds((prev) =>
      prev.includes(shopIdToAdd)
        ? prev.filter((id) => id !== shopIdToAdd)
        : [...prev, shopIdToAdd]
    )
  }

  const handleAddUser = async () => {
    if (!addUsername || !addPassword || !addFullName) {
      toast.error('All fields are required')
      return
    }
    if (addShopIds.length === 0) {
      toast.error('Please select at least one shop')
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/shop/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId: addShopIds[0], // Primary shop
          shopIds: addShopIds, // Multi-shop assignment
          username: addUsername,
          password: addPassword,
          fullName: addFullName,
          role: addRole,
          permissions: addPermissions,
        }),
      })
      if (res.ok) {
        toast.success('User created successfully')
        setShowAddForm(false)
        resetAddForm()
        fetchUsers()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to create user')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  const resetAddForm = () => {
    setAddUsername('')
    setAddPassword('')
    setAddFullName('')
    setAddRole(defaultRole)
    setAddPermissions({})
    setAddShopIds(shopId ? [shopId] : [])
  }

  const handleEditOpen = (u: UserRecord) => {
    setEditUser(u)
    setEditFullName(u.fullName)
    setEditRole(u.role)
    setEditPermissions(u.permissions || {})
  }

  const handleEditSave = async () => {
    if (!editUser) return
    setSaving(true)
    try {
      const res = await fetch(`/api/shop/accounts/${editUser.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: editFullName,
          role: editRole,
          permissions: editPermissions,
        }),
      })
      if (res.ok) {
        toast.success('User updated')
        setEditUser(null)
        fetchUsers()
      } else {
        toast.error('Failed to update user')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  const handleToggleSuspend = async (u: UserRecord) => {
    try {
      const res = await fetch(`/api/shop/accounts/${u.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ suspended: !u.suspended }),
      })
      if (res.ok) {
        toast.success(u.suspended ? 'User unsuspended' : 'User suspended')
        fetchUsers()
      } else {
        toast.error('Failed to update user')
      }
    } catch {
      toast.error('Network error')
    }
  }

  const handleResetPassword = async () => {
    if (!resetUser || !resetPassword) {
      toast.error('Please enter a new password')
      return
    }
    setSaving(true)
    try {
      const res = await fetch(`/api/shop/accounts/${resetUser.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resetPassword: true, newPassword: resetPassword }),
      })
      if (res.ok) {
        toast.success('Password reset successfully')
        setResetUser(null)
        setResetPassword('')
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to reset password')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  const filteredUsers = users.filter((u) => {
    if (!searchQuery) return true
    const q = searchQuery.toLowerCase()
    return (
      u.username.toLowerCase().includes(q) ||
      u.fullName.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    )
  })

  // Stats
  const superadminCount = users.filter((u) => u.role === 'superadmin').length
  const adminCount = users.filter((u) => u.role === 'admin').length
  const subadminCount = users.filter((u) => u.role === 'subadmin').length
  const activeCount = users.filter((u) => !u.suspended).length
  const suspendedCount = users.filter((u) => u.suspended).length

  const PermissionsGrid = ({
    permissions,
    onToggle,
    maxPermissions,
  }: {
    permissions: Record<string, number>
    onToggle: (permId: string) => void
    maxPermissions?: Record<string, number>
  }) => (
    <div className="space-y-3 max-h-64 overflow-y-auto custom-scrollbar">
      {ALL_PERMISSIONS.map((cat) => (
        <div key={cat.category}>
          <p className="text-sm font-semibold text-gray-700 mb-1">{cat.category}</p>
          <div className="grid grid-cols-2 gap-1">
            {cat.perms.map((perm) => {
              const isAvailable = !maxPermissions || maxPermissions[perm.id] === 1
              const isChecked = permissions[perm.id] === 1
              return (
                <label key={perm.id} className={`flex items-center gap-2 text-sm ${isAvailable ? 'cursor-pointer' : 'opacity-40 cursor-not-allowed'}`}>
                  <Checkbox
                    checked={isChecked}
                    disabled={!isAvailable}
                    onCheckedChange={() => onToggle(perm.id)}
                  />
                  <span className="text-xs" title={perm.description}>{perm.label}</span>
                </label>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <Users className="h-6 w-6 text-[#e94560]" />
          Accounts
        </h1>
        {canCreate && (
          <Button className="bg-[#e94560] hover:bg-[#d63850]" onClick={() => setShowAddForm(true)}>
            <Plus className="h-4 w-4 mr-2" /> Add User
          </Button>
        )}
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="rounded-lg shadow-sm border-l-4 border-l-[#e94560] p-3 bg-white">
          <p className="text-xs text-gray-500">Total Users</p>
          <p className="text-xl font-bold text-gray-900">{users.length}</p>
        </div>
        <div className="rounded-lg shadow-sm border-l-4 border-l-red-500 p-3 bg-white">
          <p className="text-xs text-gray-500">Super Admins</p>
          <p className="text-xl font-bold text-red-600">{superadminCount}</p>
        </div>
        <div className="rounded-lg shadow-sm border-l-4 border-l-blue-500 p-3 bg-white">
          <p className="text-xs text-gray-500">Admins</p>
          <p className="text-xl font-bold text-blue-600">{adminCount}</p>
        </div>
        <div className="rounded-lg shadow-sm border-l-4 border-l-emerald-500 p-3 bg-white">
          <p className="text-xs text-gray-500">Active</p>
          <p className="text-xl font-bold text-emerald-600">{activeCount}</p>
        </div>
        <div className="rounded-lg shadow-sm border-l-4 border-l-amber-500 p-3 bg-white">
          <p className="text-xs text-gray-500">Suspended</p>
          <p className="text-xl font-bold text-amber-600">{suspendedCount}</p>
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <Input
          placeholder="Search users by name, username, or role..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-9"
        />
      </div>

      {/* Users Table */}
      <Card className="shadow-sm rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-4 space-y-3">
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-10 w-full rounded-lg" />
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="text-center py-12">
            <Users className="h-12 w-12 mx-auto text-gray-300 mb-3" />
            <p className="text-gray-500 font-medium">No users found</p>
            <p className="text-sm text-gray-400">Add a user to get started</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-gray-50/80 hover:bg-gray-50/80">
                  <TableHead className="font-semibold text-gray-700">User</TableHead>
                  <TableHead className="font-semibold text-gray-700">Status</TableHead>
                  <TableHead className="font-semibold text-gray-700">Permissions</TableHead>
                  <TableHead className="font-semibold text-gray-700">Last Login</TableHead>
                  {canEdit && <TableHead className="font-semibold text-gray-700 text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredUsers.map((u) => {
                  const enabled = getEnabledCount(u.permissions)
                  return (
                    <TableRow key={u.id} className={u.suspended ? 'opacity-60' : ''}>
                      {/* User column */}
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
                            <span className="text-xs font-bold text-gray-600">{getInitials(u)}</span>
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-gray-900 text-sm">{u.username}</span>
                              <Badge className={`${roleBadgeStyle[u.role] || 'bg-gray-100 text-gray-700'} text-[10px] px-2 py-0.5 rounded-full font-medium flex items-center gap-1`}>
                                {roleIcon[u.role]}
                                {u.role}
                              </Badge>
                            </div>
                            <p className="text-xs text-gray-500 mt-0.5">{u.fullName}</p>
                          </div>
                        </div>
                      </TableCell>

                      {/* Status column */}
                      <TableCell>
                        {u.suspended ? (
                          <Badge className="bg-red-100 text-red-700 border border-red-200 text-xs px-2.5 py-0.5 rounded-full font-medium">
                            Suspended
                          </Badge>
                        ) : (
                          <Badge className="bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs px-2.5 py-0.5 rounded-full font-medium">
                            Active
                          </Badge>
                        )}
                      </TableCell>

                      {/* Permissions column */}
                      <TableCell>
                        <span className="text-sm text-gray-700 font-medium">{enabled}/{TOTAL_PERMISSIONS}</span>
                        <span className="text-xs text-gray-400 ml-1">enabled</span>
                      </TableCell>

                      {/* Last Login column */}
                      <TableCell>
                        <span className="text-sm text-gray-600 dark:text-gray-400">
                          {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : (
                            <span className="text-gray-400 dark:text-gray-500">Never</span>
                          )}
                        </span>
                      </TableCell>

                      {/* Actions column */}
                      {canEdit && (
                        <TableCell>
                          <div className="flex items-center justify-end gap-1">
                            {/* Edit */}
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 w-8 p-0 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                              onClick={() => handleEditOpen(u)}
                              title="Edit user"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>

                            {/* Suspend / Unsuspend */}
                            <Button
                              variant="ghost"
                              size="sm"
                              className={`h-8 w-8 p-0 ${
                                u.suspended
                                  ? 'text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50'
                                  : 'text-red-500 hover:text-red-600 hover:bg-red-50'
                              }`}
                              onClick={() => setSuspendTarget(u)}
                              title={u.suspended ? 'Unsuspend user' : 'Suspend user'}
                            >
                              {u.suspended ? (
                                <PlayCircle className="h-3.5 w-3.5" />
                              ) : (
                                <Pause className="h-3.5 w-3.5" />
                              )}
                            </Button>

                            {/* Reset Password */}
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 w-8 p-0 text-amber-600 hover:text-amber-700 hover:bg-amber-50"
                              onClick={() => {
                                setResetUser(u)
                                setResetPassword('')
                              }}
                              title="Reset password"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      {/* Add User Dialog */}
      <Dialog open={showAddForm} onOpenChange={setShowAddForm}>
        <DialogContent className="max-w-lg max-h-[90vh] flex flex-col">
          <DialogHeader className="shrink-0">
            <DialogTitle>Add User</DialogTitle>
            <DialogDescription>Create a new user account and assign to shop(s).</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 overflow-y-auto flex-1 min-h-0">
            <div>
              <Label>Username</Label>
              <Input value={addUsername} onChange={(e) => setAddUsername(e.target.value)} placeholder="Username" />
            </div>
            <div>
              <Label>Password</Label>
              <Input type="password" value={addPassword} onChange={(e) => setAddPassword(e.target.value)} placeholder="Password" />
            </div>
            <div>
              <Label>Full Name</Label>
              <Input value={addFullName} onChange={(e) => setAddFullName(e.target.value)} placeholder="Full name" />
            </div>
            <div>
              <Label>Role</Label>
              <Select value={addRole} onValueChange={(v) => { setAddRole(v); setAddPermissions({}) }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {canCreateAdmin && <SelectItem value="admin">Admin</SelectItem>}
                  {canCreateSubAdmin && <SelectItem value="subadmin">Sub-Admin</SelectItem>}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-gray-400 mt-1">
                {canCreateAdmin && canCreateSubAdmin
                  ? 'Admin gets more permissions; Sub-Admin gets limited access.'
                  : canCreateAdmin
                    ? 'You can only create Admin accounts.'
                    : 'You can only create Sub-Admin accounts.'}
              </p>
            </div>

            {/* Shop Assignment (for multi-shop users) */}
            {myShops.length > 1 && (
              <div>
                <Label className="text-sm font-medium">Assign to Shops</Label>
                <p className="text-[11px] text-gray-400 mb-2">Select which shops this user can access.</p>
                <div className="space-y-1.5 max-h-36 overflow-y-auto custom-scrollbar">
                  {myShops.map((shop) => {
                    const isSelected = addShopIds.includes(shop.id)
                    return (
                      <button
                        key={shop.id}
                        type="button"
                        onClick={() => toggleShopAssignment(shop.id)}
                        className={`w-full flex items-center justify-between p-2.5 rounded-lg border text-left text-sm transition-all ${
                          isSelected
                            ? 'border-[#e94560] bg-[#e94560]/5 text-gray-900'
                            : 'border-gray-200 hover:border-gray-300 bg-white text-gray-600'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <div className={`h-4 w-4 rounded border-2 flex items-center justify-center transition-colors ${
                            isSelected ? 'border-[#e94560] bg-[#e94560]' : 'border-gray-300'
                          }`}>
                            {isSelected && <CheckCircle className="h-2.5 w-2.5 text-white" />}
                          </div>
                          <span>{shop.name}</span>
                        </div>
                        <span className="text-[10px] text-gray-400 uppercase">{shop.category}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div>
              <Label className="text-sm font-medium">Permissions</Label>
              <PermissionsGrid
                permissions={addPermissions}
                onToggle={(permId) => togglePermission(setAddPermissions, addPermissions, permId)}
                maxPermissions={creatorPermissions}
              />
            </div>
          </div>
          <DialogFooter className="shrink-0 pt-3 border-t border-gray-100">
            <Button variant="outline" onClick={() => setShowAddForm(false)}>Cancel</Button>
            <Button className="bg-[#e94560] hover:bg-[#d63850]" onClick={handleAddUser} disabled={saving}>{saving ? 'Creating...' : 'Create User'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit User Dialog */}
      <Dialog open={!!editUser} onOpenChange={(open) => !open && setEditUser(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] flex flex-col">
          <DialogHeader className="shrink-0">
            <DialogTitle>Edit User</DialogTitle>
            <DialogDescription>Update user details and permissions.</DialogDescription>
          </DialogHeader>
          {editUser && (
            <div className="space-y-4 overflow-y-auto flex-1 min-h-0">
              <div>
                <Label>Username</Label>
                <Input value={editUser.username} readOnly className="bg-gray-50" />
              </div>
              <div>
                <Label>Full Name</Label>
                <Input value={editFullName} onChange={(e) => setEditFullName(e.target.value)} />
              </div>
              <div>
                <Label>Role</Label>
                <Select value={editRole} onValueChange={setEditRole}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {canCreateAdmin && <SelectItem value="admin">Admin</SelectItem>}
                    {canCreateSubAdmin && <SelectItem value="subadmin">Sub-Admin</SelectItem>}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-sm font-medium">Permissions</Label>
                <PermissionsGrid
                  permissions={editPermissions}
                  onToggle={(permId) => togglePermission(setEditPermissions, editPermissions, permId)}
                  maxPermissions={creatorPermissions}
                />
              </div>
            </div>
          )}
          <DialogFooter className="shrink-0 pt-3 border-t border-gray-100">
            <Button variant="outline" onClick={() => setEditUser(null)}>Cancel</Button>
            <Button className="bg-[#e94560] hover:bg-[#d63850]" onClick={handleEditSave} disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog open={!!resetUser} onOpenChange={(open) => !open && setResetUser(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Reset Password</DialogTitle>
            <DialogDescription>
              Set a new password for <span className="font-semibold text-gray-900">{resetUser?.fullName || resetUser?.username}</span>
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>New Password</Label>
              <Input
                type="password"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="Enter new password"
                className="mt-1.5 h-11"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetUser(null)}>Cancel</Button>
            <Button className="bg-amber-500 hover:bg-amber-600 text-white" onClick={handleResetPassword} disabled={saving || !resetPassword}>
              {saving ? 'Resetting...' : 'Reset Password'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Suspend / Unsuspend Confirmation */}
      <AlertDialog open={!!suspendTarget} onOpenChange={(open) => !open && setSuspendTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {suspendTarget?.suspended ? 'Unsuspend User' : 'Suspend User'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to {suspendTarget?.suspended ? 'unsuspend' : 'suspend'}{' '}
              <span className="font-semibold">{suspendTarget?.fullName || suspendTarget?.username}</span>?
              {suspendTarget?.suspended
                ? ' They will regain access to their account.'
                : ' They will lose access to their account until unsuspended.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setSuspendTarget(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={suspendTarget?.suspended ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'}
              onClick={() => {
                if (suspendTarget) {
                  handleToggleSuspend(suspendTarget)
                  setSuspendTarget(null)
                }
              }}
            >
              {suspendTarget?.suspended ? 'Unsuspend' : 'Suspend'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
