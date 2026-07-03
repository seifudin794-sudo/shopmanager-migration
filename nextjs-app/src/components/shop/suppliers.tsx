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
  Truck,
  Plus,
  Pencil,
  Trash2,
  Banknote,
  Search,
  FileSpreadsheet,
} from 'lucide-react'
import { toast } from 'sonner'
import { exportToExcel } from '@/lib/excel-utils'

interface SupplierRecord {
  id: string
  supplierName: string
  itemSource: string
  itemName: string
  quantity: number
  costPerUnit: number
  totalCost: number
  amountPaid: number
  balance: number
  date: string
  payments?: { id: string; amount: number; date: string; deductFromSales: boolean }[]
}

interface StockItem {
  id: string
  name: string
  sellingPrice: number
  quantity: number
}

export function Suppliers() {
  const { currentShop, hasPermission, user } = useAppStore()
  const shopId = currentShop?.id || user?.shopId

  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([])
  const [stockItems, setStockItems] = useState<StockItem[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmSave, setConfirmSave] = useState<'add' | 'edit' | null>(null)

  // Add dialog state
  const [showAdd, setShowAdd] = useState(false)
  const [addName, setAddName] = useState('')
  const [addSource, setAddSource] = useState('stock')
  const [addItem, setAddItem] = useState('')
  const [addQty, setAddQty] = useState(0)
  const [addCost, setAddCost] = useState(0)
  const [addTotal, setAddTotal] = useState(0)
  const [addPaid, setAddPaid] = useState(0)
  const [addBalance, setAddBalance] = useState(0)

  // Edit dialog state
  const [editRecord, setEditRecord] = useState<SupplierRecord | null>(null)
  const [editName, setEditName] = useState('')
  const [editSource, setEditSource] = useState('stock')
  const [editItemName, setEditItemName] = useState('')
  const [editQty, setEditQty] = useState(0)
  const [editCost, setEditCost] = useState(0)
  const [editTotal, setEditTotal] = useState(0)
  const [editPaid, setEditPaid] = useState(0)

  // Delete dialog state
  const [deleteTarget, setDeleteTarget] = useState<SupplierRecord | null>(null)

  // Record payment dialog state
  const [payTarget, setPayTarget] = useState<SupplierRecord | null>(null)
  const [payAmount, setPayAmount] = useState(0)
  const [payDeductFromSales, setPayDeductFromSales] = useState(false)

  const canAdd = hasPermission('add_supplier')
  const canEdit = hasPermission('edit_supplier')
  const canDelete = hasPermission('delete_supplier')
  const canPay = hasPermission('record_supplier_payment')
  const canViewBalances = hasPermission('view_supplier_balances')

  const fetchSuppliers = useCallback(async () => {
    if (!shopId) return
    try {
      const res = await fetch(`/api/shop/suppliers?shopId=${shopId}`)
      if (res.ok) {
        const json = await res.json()
        setSuppliers(json.data || json.suppliers || json || [])
      }
    } catch {
      // error
    }
  }, [shopId])

  const fetchStock = useCallback(async () => {
    if (!shopId) return
    try {
      const res = await fetch(`/api/shop/stock?shopId=${shopId}`)
      if (res.ok) {
        const json = await res.json()
        setStockItems(json.data || json.stock || json || [])
      }
    } catch {
      // error
    }
  }, [shopId])

  useEffect(() => {
    setLoading(true)
    Promise.all([fetchSuppliers(), fetchStock()]).finally(() => setLoading(false))
  }, [fetchSuppliers, fetchStock])

  const filtered = suppliers.filter((s) =>
    s.supplierName.toLowerCase().includes(search.toLowerCase()) ||
    s.itemName.toLowerCase().includes(search.toLowerCase())
  )

  // Summary stats
  const totalCost = suppliers.reduce((s, c) => s + c.totalCost, 0)
  const totalPaid = suppliers.reduce((s, c) => s + c.amountPaid, 0)
  const totalBalance = suppliers.reduce((s, c) => s + c.balance, 0)

  const resetAddForm = () => {
    setAddName('')
    setAddSource('stock')
    setAddItem('')
    setAddQty(1)
    setAddCost(0)
    setAddTotal(0)
    setAddPaid(0)
    setAddBalance(0)
  }

  const recalcAdd = (qty: number, cost: number, paid: number) => {
    const total = qty * cost
    setAddTotal(total)
    setAddBalance(total - paid)
  }

  const handleAddRequest = () => {
    const errors: string[] = []
    if (!addName.trim()) errors.push('Supplier name')
    if (!addItem.trim()) errors.push('Item name')
    if (addTotal <= 0) errors.push('Total cost')
    if (errors.length > 0) {
      toast.error(`Missing required fields: ${errors.join(', ')}`)
      return
    }
    setConfirmSave('add')
  }

  const handleAdd = async () => {
    setConfirmSave(null)
    if (!addName.trim()) return
    if (!addItem.trim()) return
    if (addTotal <= 0) return
    if (!shopId) return
    setSaving(true)
    try {
      const res = await fetch('/api/shop/suppliers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId,
          supplierName: addName,
          itemSource: addSource,
          itemName: addItem,
          quantity: addQty,
          costPerUnit: addCost,
          totalCost: addTotal,
          amountPaid: addPaid,
        }),
      })
      if (res.ok) {
        toast.success('Supplier record added successfully')
        setShowAdd(false)
        resetAddForm()
        fetchSuppliers()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to add supplier')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  const handleEditOpen = (sup: SupplierRecord) => {
    setEditRecord(sup)
    setEditName(sup.supplierName)
    setEditSource(sup.itemSource || 'stock')
    setEditItemName(sup.itemName)
    setEditQty(sup.quantity)
    setEditCost(sup.costPerUnit)
    setEditTotal(sup.totalCost)
    setEditPaid(sup.amountPaid)
  }

  const handleEditSaveRequest = () => {
    if (!editRecord) return
    const errors: string[] = []
    if (!editName.trim()) errors.push('Supplier name')
    if (!editItemName.trim()) errors.push('Item name')
    if (editTotal <= 0) errors.push('Total cost')
    if (errors.length > 0) {
      toast.error(`Missing required fields: ${errors.join(', ')}`)
      return
    }
    setConfirmSave('edit')
  }

  const handleEditSave = async () => {
    setConfirmSave(null)
    if (!editRecord) return
    setSaving(true)
    try {
      const res = await fetch(`/api/shop/suppliers/${editRecord.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editRecord.id,
          shopId,
          supplierName: editName,
          itemSource: editSource,
          itemName: editItemName,
          quantity: editQty,
          costPerUnit: editCost,
          totalCost: editTotal,
          amountPaid: editPaid,
        }),
      })
      if (res.ok) {
        toast.success('Supplier record updated')
        setEditRecord(null)
        fetchSuppliers()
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
      const res = await fetch(`/api/shop/suppliers?shopId=${shopId}&id=${deleteTarget.id}`, {
        method: 'DELETE',
      })
      if (res.ok) {
        toast.success('Supplier record deleted')
        setDeleteTarget(null)
        fetchSuppliers()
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
          supplierId: payTarget.id,
          amount: payAmount,
          date: new Date().toISOString().split('T')[0],
          deductFromSales: payDeductFromSales,
        }),
      })
      if (res.ok) {
        toast.success('Payment recorded successfully')
        setPayTarget(null)
        setPayAmount(0)
        setPayDeductFromSales(false)
        fetchSuppliers()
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
    exportToExcel({
      data: filtered.map((s) => ({
        Supplier: s.supplierName,
        Item: s.itemName,
        Quantity: s.quantity,
        'Cost/Unit': s.costPerUnit,
        'Total Cost': s.totalCost,
        'Amount Paid': s.amountPaid,
        Balance: s.balance,
        Date: formatDate(s.date),
      })),
      sheetName: 'Suppliers',
      filename: 'suppliers_report',
    })
  }

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <Truck className="h-6 w-6 text-[#e94560]" />
          Suppliers
        </h1>
        <div className="flex gap-2">
          {canAdd && (
            <Button className="bg-[#e94560] hover:bg-[#d63850]" onClick={() => setShowAdd(true)}>
              <Plus className="h-4 w-4 mr-2" /> Add Supplier
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={exportExcel}>
            <FileSpreadsheet className="h-4 w-4 mr-1" /> Excel
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      {canViewBalances && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <Card className="border-0 shadow-sm">
            <CardContent className="p-4">
              <p className="text-sm text-muted-foreground">Total Cost</p>
              <p className="text-xl font-bold text-gray-900">{formatCurrency(totalCost)}</p>
            </CardContent>
          </Card>
          <Card className="border-0 shadow-sm">
            <CardContent className="p-4">
              <p className="text-sm text-muted-foreground">Total Paid</p>
              <p className="text-xl font-bold text-green-600">{formatCurrency(totalPaid)}</p>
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
              <p className="text-xl font-bold text-gray-900">{suppliers.length}</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Filters */}
      <Card className="border-0 shadow-sm">
        <CardContent className="p-4">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Search by supplier or item name..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8" />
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
                    <TableHead>Supplier</TableHead>
                    <TableHead>Item</TableHead>
                    <TableHead className="text-center">Qty</TableHead>
                    <TableHead className="text-right">Cost/Unit</TableHead>
                    <TableHead className="text-right">Total Cost</TableHead>
                    <TableHead className="text-right">Amount Paid</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                        No supplier records found
                      </TableCell>
                    </TableRow>
                  ) : (
                    filtered.map((sup) => (
                      <TableRow key={sup.id}>
                        <TableCell className="text-sm font-medium">{sup.supplierName}</TableCell>
                        <TableCell className="text-sm">{sup.itemName}</TableCell>
                        <TableCell className="text-center text-sm">{sup.quantity}</TableCell>
                        <TableCell className="text-right text-sm">{formatCurrency(sup.costPerUnit)}</TableCell>
                        <TableCell className="text-right text-sm">{formatCurrency(sup.totalCost)}</TableCell>
                        <TableCell className="text-right text-sm">{formatCurrency(sup.amountPaid)}</TableCell>
                        <TableCell className="text-right text-sm font-semibold text-red-600">
                          {canViewBalances ? formatCurrency(sup.balance) : '---'}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex gap-1 justify-end">
                            {canPay && sup.balance > 0 && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                title="Record Payment"
                                onClick={() => { setPayTarget(sup); setPayAmount(0); setPayDeductFromSales(false) }}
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
                                onClick={() => handleEditOpen(sup)}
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
                                onClick={() => setDeleteTarget(sup)}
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
            <DialogTitle>Add Supplier</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Supplier Name</Label>
              <Input value={addName} onChange={(e) => setAddName(e.target.value)} placeholder="Enter supplier name" />
            </div>
            <div>
              <Label>Item Source</Label>
              <Select value={addSource} onValueChange={(val) => { setAddSource(val); setAddItem(''); setAddCost(0); recalcAdd(addQty, 0, addPaid) }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="stock">From Stock</SelectItem>
                  <SelectItem value="custom">Custom</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {addSource === 'stock' ? (
              <div>
                <Label>Item Name</Label>
                <Select
                  value={addItem}
                  onValueChange={(itemName) => {
                    setAddItem(itemName)
                    const stockItem = stockItems.find((s) => s.name === itemName)
                    if (stockItem) {
                      setAddCost(stockItem.sellingPrice)
                      recalcAdd(addQty, stockItem.sellingPrice, addPaid)
                    }
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Select item from stock" /></SelectTrigger>
                  <SelectContent>
                    {stockItems.map((s) => (
                      <SelectItem key={s.id} value={s.name}>{s.name} ({s.quantity} in stock)</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div>
                <Label>Item Name</Label>
                <Input value={addItem} onChange={(e) => setAddItem(e.target.value)} placeholder="Enter item name" />
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Quantity</Label>
                <Input
                  type="number"
                  min={0}
                  value={addQty || ''}
                  onChange={(e) => {
                    const q = parseInt(e.target.value) || 0
                    setAddQty(q)
                    recalcAdd(q, addCost, addPaid)
                  }}
                />
              </div>
              <div>
                <Label>Cost Per Unit</Label>
                <Input
                  type="number"
                  min={0}
                  value={addCost}
                  onChange={(e) => {
                    const c = parseFloat(e.target.value) || 0
                    setAddCost(c)
                    recalcAdd(addQty, c, addPaid)
                  }}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Total Cost</Label>
                <Input type="number" value={addTotal} readOnly className="bg-gray-50 font-semibold" />
              </div>
              <div>
                <Label>Amount Paid</Label>
                <Input
                  type="number"
                  min={0}
                  value={addPaid}
                  onChange={(e) => {
                    const p = parseFloat(e.target.value) || 0
                    setAddPaid(p)
                    setAddBalance(addTotal - p)
                  }}
                />
              </div>
            </div>
            <div>
              <Label>Balance</Label>
              <Input type="number" value={addBalance} readOnly className={`font-semibold ${addBalance > 0 ? 'text-red-600' : 'text-green-600'}`} />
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
      <Dialog open={!!editRecord} onOpenChange={(open) => !open && setEditRecord(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Supplier</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Supplier Name</Label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div>
              <Label>Item Source</Label>
              <Select value={editSource} onValueChange={setEditSource}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="stock">From Stock</SelectItem>
                  <SelectItem value="custom">Custom</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {editSource === 'stock' ? (
              <div>
                <Label>Item Name</Label>
                <Select value={editItemName} onValueChange={setEditItemName}>
                  <SelectTrigger><SelectValue placeholder="Select item" /></SelectTrigger>
                  <SelectContent>
                    {stockItems.map((s) => (
                      <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div>
                <Label>Item Name</Label>
                <Input value={editItemName} onChange={(e) => setEditItemName(e.target.value)} />
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Quantity</Label>
                <Input
                  type="number"
                  min={0}
                  value={editQty || ''}
                  onChange={(e) => {
                    const q = parseInt(e.target.value) || 0
                    setEditQty(q)
                    setEditTotal(q * editCost)
                  }}
                />
              </div>
              <div>
                <Label>Cost Per Unit</Label>
                <Input
                  type="number"
                  min={0}
                  value={editCost}
                  onChange={(e) => {
                    const c = parseFloat(e.target.value) || 0
                    setEditCost(c)
                    setEditTotal(editQty * c)
                  }}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Total Cost</Label>
                <Input type="number" value={editTotal} readOnly className="bg-gray-50 font-semibold" />
              </div>
              <div>
                <Label>Amount Paid</Label>
                <Input
                  type="number"
                  min={0}
                  value={editPaid}
                  onChange={(e) => setEditPaid(parseFloat(e.target.value) || 0)}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditRecord(null)}>Cancel</Button>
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
            <AlertDialogTitle>{confirmSave === 'edit' ? 'Update Supplier' : 'Add Supplier'}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmSave === 'edit'
                ? <>Update supplier record for <strong className="text-foreground">{editName}</strong> – {editItemName} ({formatCurrency(editTotal)})?</>
                : <>Add supplier record for <strong className="text-foreground">{addName}</strong> – {addItem} ({formatCurrency(addTotal)})?</>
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
            <AlertDialogTitle>Delete Supplier Record</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete the supplier record for <strong>{deleteTarget?.supplierName}</strong> ({deleteTarget?.itemName})? This action cannot be undone and will also remove all associated payment records.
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
      <Dialog open={!!payTarget} onOpenChange={(open) => { if (!open) { setPayTarget(null); setPayAmount(0); setPayDeductFromSales(false) } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Record Supplier Payment</DialogTitle>
          </DialogHeader>
          {payTarget && (
            <div className="space-y-4">
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="font-medium">{payTarget.supplierName}</p>
                <p className="text-sm text-muted-foreground">
                  Item: <span className="font-medium">{payTarget.itemName}</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  Total Cost: <span className="font-medium">{formatCurrency(payTarget.totalCost)}</span>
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
              <div className="flex items-center gap-2">
                <Checkbox
                  id="pay-deduct"
                  checked={payDeductFromSales}
                  onCheckedChange={(checked) => setPayDeductFromSales(!!checked)}
                />
                <Label htmlFor="pay-deduct" className="text-sm">Deduct from Sales</Label>
              </div>
              {payAmount > 0 && payAmount >= payTarget.balance && (
                <p className="text-sm text-green-600 font-medium">This will fully settle the balance.</p>
              )}
              {payAmount > 0 && payAmount < payTarget.balance && (
                <p className="text-sm text-amber-600">Partial payment - remaining balance will be {formatCurrency(payTarget.balance - payAmount)}.</p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => { setPayTarget(null); setPayAmount(0); setPayDeductFromSales(false) }}>Cancel</Button>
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
