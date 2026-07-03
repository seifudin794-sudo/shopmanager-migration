'use client'

import { useEffect, useState, useCallback } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency, formatDate } from '@/lib/auth'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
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
import {
  CreditCard,
  Plus,
  Pencil,
  Trash2,
  Banknote,
  Search,
  FileSpreadsheet,
} from 'lucide-react'
import { toast } from 'sonner'
import * as XLSX from 'xlsx'

interface CashCreditRecord {
  id: string
  creditorName: string
  amount: number
  deadline: string | null
  deductFromSales: boolean
  status: string
  balance: number
  date: string
  payments?: { id: string; amount: number; date: string }[]
}

export function CashCredit() {
  const { currentShop, hasPermission, user } = useAppStore()
  const shopId = currentShop?.id || user?.shopId

  const [cashCredits, setCashCredits] = useState<CashCreditRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [saving, setSaving] = useState(false)
  const [confirmSave, setConfirmSave] = useState<'add' | 'edit' | null>(null)

  // Add dialog state
  const [showAdd, setShowAdd] = useState(false)
  const [addCreditor, setAddCreditor] = useState('')
  const [addAmount, setAddAmount] = useState(0)
  const [addDeadline, setAddDeadline] = useState('')
  const [addDeduct, setAddDeduct] = useState(false)

  // Edit dialog state
  const [editItem, setEditItem] = useState<CashCreditRecord | null>(null)
  const [editCreditor, setEditCreditor] = useState('')
  const [editAmount, setEditAmount] = useState(0)
  const [editDeadline, setEditDeadline] = useState('')
  const [editDeduct, setEditDeduct] = useState(false)

  // Delete dialog state
  const [deleteTarget, setDeleteTarget] = useState<CashCreditRecord | null>(null)

  // Record payment dialog state
  const [payTarget, setPayTarget] = useState<CashCreditRecord | null>(null)
  const [payAmount, setPayAmount] = useState(0)

  const canCreate = hasPermission('create_cash_credit')
  const canEdit = hasPermission('edit_cash_credit')
  const canDelete = hasPermission('delete_cash_credit')
  const canPay = hasPermission('record_cash_credit_payment')
  const canViewBalances = hasPermission('view_cash_credit_balances')

  const fetchCashCredits = useCallback(async () => {
    if (!shopId) return
    try {
      const params = new URLSearchParams({ shopId })
      if (statusFilter !== 'all') params.set('status', statusFilter)
      const res = await fetch(`/api/shop/cash-credits?${params}`)
      if (res.ok) {
        const json = await res.json()
        setCashCredits(json.data || json.cashCredits || json || [])
      }
    } catch {
      // error
    }
  }, [shopId, statusFilter])

  useEffect(() => {
    setLoading(true)
    fetchCashCredits().finally(() => setLoading(false))
  }, [fetchCashCredits])

  const filtered = cashCredits.filter((c) =>
    c.creditorName.toLowerCase().includes(search.toLowerCase())
  )

  // Summary stats
  const totalBalance = cashCredits.reduce((s, c) => s + c.balance, 0)
  const totalAmount = cashCredits.reduce((s, c) => s + c.amount, 0)

  const resetAddForm = () => {
    setAddCreditor('')
    setAddAmount(0)
    setAddDeadline('')
    setAddDeduct(false)
  }

  const handleAddRequest = () => {
    const errors: string[] = []
    if (!addCreditor.trim()) errors.push('Creditor name')
    if (addAmount <= 0) errors.push('Amount')
    if (errors.length > 0) {
      toast.error(`Missing required fields: ${errors.join(', ')}`)
      return
    }
    setConfirmSave('add')
  }

  const handleAdd = async () => {
    setConfirmSave(null)
    if (!addCreditor.trim()) return
    if (addAmount <= 0) return
    if (!shopId) return
    setSaving(true)
    try {
      const res = await fetch('/api/shop/cash-credits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId,
          creditorName: addCreditor,
          amount: addAmount,
          deadline: addDeadline || null,
          deductFromSales: addDeduct,
        }),
      })
      if (res.ok) {
        toast.success('Cash credit recorded successfully')
        setShowAdd(false)
        resetAddForm()
        fetchCashCredits()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to record cash credit')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  const handleEditOpen = (cc: CashCreditRecord) => {
    setEditItem(cc)
    setEditCreditor(cc.creditorName)
    setEditAmount(cc.amount)
    setEditDeadline(cc.deadline ? cc.deadline.split('T')[0] : '')
    setEditDeduct(cc.deductFromSales)
  }

  const handleEditSaveRequest = () => {
    if (!editItem) return
    const errors: string[] = []
    if (!editCreditor.trim()) errors.push('Creditor name')
    if (editAmount <= 0) errors.push('Amount')
    if (errors.length > 0) {
      toast.error(`Missing required fields: ${errors.join(', ')}`)
      return
    }
    setConfirmSave('edit')
  }

  const handleEditSave = async () => {
    setConfirmSave(null)
    if (!editItem) return
    setSaving(true)
    try {
      const res = await fetch(`/api/shop/cash-credits/${editItem.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editItem.id,
          shopId,
          creditorName: editCreditor,
          amount: editAmount,
          deadline: editDeadline || null,
          deductFromSales: editDeduct,
        }),
      })
      if (res.ok) {
        toast.success('Cash credit updated')
        setEditItem(null)
        fetchCashCredits()
      } else {
        toast.error('Failed to update')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setSaving(true)
    try {
      const res = await fetch(`/api/shop/cash-credits?shopId=${shopId}&id=${deleteTarget.id}`, {
        method: 'DELETE',
      })
      if (res.ok) {
        toast.success('Cash credit deleted')
        setDeleteTarget(null)
        fetchCashCredits()
      } else {
        toast.error('Failed to delete')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  const handleRecordPayment = async () => {
    if (!payTarget) return
    if (payAmount <= 0) {
      toast.error('Payment amount must be greater than 0')
      return
    }
    if (payAmount > payTarget.balance) {
      toast.error('Amount exceeds outstanding balance')
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/shop/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId,
          cashCreditId: payTarget.id,
          amount: payAmount,
          date: new Date().toISOString().split('T')[0],
        }),
      })
      if (res.ok) {
        toast.success('Payment recorded successfully')
        setPayTarget(null)
        setPayAmount(0)
        fetchCashCredits()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to record payment')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  const exportExcel = () => {
    const ws = XLSX.utils.json_to_sheet(
      filtered.map((c) => ({
        Creditor: c.creditorName,
        Amount: c.amount,
        Balance: c.balance,
        'Deduct From Sales': c.deductFromSales ? 'Yes' : 'No',
        Status: c.status,
        Deadline: c.deadline ? formatDate(c.deadline) : 'N/A',
        Date: formatDate(c.date),
      }))
    )
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Cash Credit')
    XLSX.writeFile(wb, 'cash_credit_report.xlsx')
  }

  const statusBadge = (status: string) => {
    const colors: Record<string, string> = {
      unpaid: 'bg-red-100 text-red-800',
      partial: 'bg-amber-100 text-amber-800',
      paid: 'bg-green-100 text-green-800',
    }
    return colors[status] || 'bg-gray-100 text-gray-800'
  }

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <CreditCard className="h-6 w-6 text-[#e94560]" />
          Cash Credit
        </h1>
        <div className="flex gap-2">
          {canCreate && (
            <Button className="bg-[#e94560] hover:bg-[#d63850]" onClick={() => setShowAdd(true)}>
              <Plus className="h-4 w-4 mr-2" /> Add Cash Credit
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={exportExcel}>
            <FileSpreadsheet className="h-4 w-4 mr-1" /> Excel
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      {canViewBalances && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="border-0 shadow-sm">
            <CardContent className="p-4">
              <p className="text-sm text-muted-foreground">Total Loaned</p>
              <p className="text-xl font-bold text-gray-900">{formatCurrency(totalAmount)}</p>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-sm">
            <CardContent className="p-4">
              <p className="text-sm text-muted-foreground">Outstanding Balance</p>
              <p className="text-xl font-bold text-red-600">{formatCurrency(totalBalance)}</p>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-sm">
            <CardContent className="p-4">
              <p className="text-sm text-muted-foreground">Records</p>
              <p className="text-xl font-bold text-gray-900">{cashCredits.length}</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Filters */}
      <Card className="border-0 shadow-sm">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Search by creditor name..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8" />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full sm:w-40">
                <SelectValue placeholder="Filter status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="unpaid">Unpaid</SelectItem>
                <SelectItem value="partial">Partial</SelectItem>
                <SelectItem value="paid">Paid</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card className="border-0 shadow-sm">
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4 space-y-3">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto custom-scrollbar">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Creditor</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                    <TableHead>Deduct From Sales</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Deadline</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                        No cash credit records found
                      </TableCell>
                    </TableRow>
                  ) : (
                    filtered.map((cc) => (
                      <TableRow key={cc.id}>
                        <TableCell className="text-sm font-medium">{cc.creditorName}</TableCell>
                        <TableCell className="text-right text-sm">{formatCurrency(cc.amount)}</TableCell>
                        <TableCell className="text-right text-sm font-semibold text-red-600">
                          {canViewBalances ? formatCurrency(cc.balance) : '---'}
                        </TableCell>
                        <TableCell className="text-sm">
                          {cc.deductFromSales ? (
                            <Badge className="bg-blue-100 text-blue-800 text-xs">Yes</Badge>
                          ) : (
                            <Badge className="bg-gray-100 text-gray-600 text-xs">No</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge className={`${statusBadge(cc.status)} text-xs`}>{cc.status}</Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {cc.deadline ? formatDate(cc.deadline) : 'N/A'}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex gap-1 justify-end">
                            {canPay && cc.status !== 'paid' && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                title="Record Payment"
                                onClick={() => { setPayTarget(cc); setPayAmount(0) }}
                              >
                                <Banknote className="h-3.5 w-3.5 text-green-600" />
                              </Button>
                            )}
                            {canEdit && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                title="Edit"
                                onClick={() => handleEditOpen(cc)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {canDelete && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                title="Delete"
                                onClick={() => setDeleteTarget(cc)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-500" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Dialog */}
      <Dialog open={showAdd} onOpenChange={(open) => { setShowAdd(open); if (!open) resetAddForm() }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Cash Credit</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Creditor Name</Label>
              <Input value={addCreditor} onChange={(e) => setAddCreditor(e.target.value)} placeholder="Enter creditor name" />
            </div>
            <div>
              <Label>Amount</Label>
              <Input
                type="number"
                min={0}
                value={addAmount}
                onChange={(e) => setAddAmount(parseFloat(e.target.value) || 0)}
                placeholder="Enter loan amount"
              />
            </div>
            <div>
              <Label>Deadline</Label>
              <Input type="date" value={addDeadline} onChange={(e) => setAddDeadline(e.target.value)} />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="add-deduct"
                checked={addDeduct}
                onCheckedChange={(checked) => setAddDeduct(!!checked)}
              />
              <Label htmlFor="add-deduct" className="text-sm">Deduct from Sales</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowAdd(false); resetAddForm() }}>Cancel</Button>
            <Button className="bg-[#e94560] hover:bg-[#d63850]" onClick={handleAddRequest} disabled={saving}>
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={!!editItem} onOpenChange={(open) => !open && setEditItem(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Cash Credit</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Creditor Name</Label>
              <Input value={editCreditor} onChange={(e) => setEditCreditor(e.target.value)} />
            </div>
            <div>
              <Label>Amount</Label>
              <Input
                type="number"
                min={0}
                value={editAmount}
                onChange={(e) => setEditAmount(parseFloat(e.target.value) || 0)}
              />
            </div>
            <div>
              <Label>Deadline</Label>
              <Input type="date" value={editDeadline} onChange={(e) => setEditDeadline(e.target.value)} />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="edit-deduct"
                checked={editDeduct}
                onCheckedChange={(checked) => setEditDeduct(!!checked)}
              />
              <Label htmlFor="edit-deduct" className="text-sm">Deduct from Sales</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditItem(null)}>Cancel</Button>
            <Button className="bg-[#e94560] hover:bg-[#d63850]" onClick={handleEditSaveRequest} disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Save Dialog */}
      <AlertDialog open={!!confirmSave} onOpenChange={() => setConfirmSave(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmSave === 'edit' ? 'Update Cash Credit' : 'Record Cash Credit'}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmSave === 'edit'
                ? <>Update cash credit for <strong className="text-foreground">{editCreditor}</strong> ({formatCurrency(editAmount)})?</>
                : <>Record cash credit of <strong className="text-foreground">{formatCurrency(addAmount)}</strong> for <strong className="text-foreground">{addCreditor}</strong>?</>
              }
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmSave === 'edit' ? handleEditSave : handleAdd}
              className="bg-[#e94560] hover:bg-[#d63850]"
            >
              {confirmSave === 'edit' ? 'Update' : 'Save'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Cash Credit</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete the cash credit record for <strong>{deleteTarget?.creditorName}</strong> ({deleteTarget ? formatCurrency(deleteTarget.amount) : ''})? This action cannot be undone and will also remove all associated payment records.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-red-600 hover:bg-red-700" disabled={saving}>
              {saving ? 'Deleting...' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Record Payment Dialog */}
      <Dialog open={!!payTarget} onOpenChange={(open) => { if (!open) { setPayTarget(null); setPayAmount(0) } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Record Payment</DialogTitle>
          </DialogHeader>
          {payTarget && (
            <div className="space-y-4">
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="font-medium">{payTarget.creditorName}</p>
                <p className="text-sm text-muted-foreground">
                  Total Amount: <span className="font-medium">{formatCurrency(payTarget.amount)}</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  Outstanding Balance: <span className="font-semibold text-red-600">{formatCurrency(payTarget.balance)}</span>
                </p>
              </div>
              <div>
                <Label>Payment Amount</Label>
                <Input
                  type="number"
                  min={0}
                  max={payTarget.balance}
                  value={payAmount}
                  onChange={(e) => setPayAmount(parseFloat(e.target.value) || 0)}
                  autoFocus
                />
              </div>
              {payAmount > 0 && payAmount >= payTarget.balance && (
                <p className="text-sm text-green-600 font-medium">This will fully settle the balance.</p>
              )}
              {payAmount > 0 && payAmount < payTarget.balance && (
                <p className="text-sm text-amber-600">Partial payment - status will become &quot;partial&quot;.</p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => { setPayTarget(null); setPayAmount(0) }}>Cancel</Button>
            <Button
              className="bg-green-600 hover:bg-green-700"
              onClick={handleRecordPayment}
              disabled={saving || payAmount <= 0 || payAmount > (payTarget?.balance || 0)}
            >
              {saving ? 'Processing...' : 'Record Payment'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
