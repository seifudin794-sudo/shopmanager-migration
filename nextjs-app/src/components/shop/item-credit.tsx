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
  FileText,
  Plus,
  Pencil,
  Trash2,
  Banknote,
  Search,
  FileSpreadsheet,
} from 'lucide-react'
import { toast } from 'sonner'
import * as XLSX from 'xlsx'

interface CreditSaleRecord {
  id: string
  creditorName: string
  itemSource: string
  itemName: string
  quantity: number
  total: number
  eachUnit: number
  deadline: string | null
  status: string
  balance: number
  extraCharges?: string
  deposit?: number
  date: string
  payments?: { id: string; amount: number; date: string }[]
}

interface StockItem {
  id: string
  name: string
  sellingPrice: number
  quantity: number
}

export function ItemCredit() {
  const { currentShop, hasPermission, user } = useAppStore()
  const shopId = currentShop?.id || user?.shopId

  const [creditSales, setCreditSales] = useState<CreditSaleRecord[]>([])
  const [stockItems, setStockItems] = useState<StockItem[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [saving, setSaving] = useState(false)
  const [confirmSave, setConfirmSave] = useState<'add' | 'edit' | null>(null)

  // Add dialog state
  const [showAdd, setShowAdd] = useState(false)
  const [addCreditor, setAddCreditor] = useState('')
  const [addSource, setAddSource] = useState('stock')
  const [addItem, setAddItem] = useState('')
  const [addQty, setAddQty] = useState(0)
  const [addEachUnit, setAddEachUnit] = useState(0)
  const [addTotal, setAddTotal] = useState(0)
  const [addDeadline, setAddDeadline] = useState('')
  const [addDeposit, setAddDeposit] = useState(0)

  // Edit dialog state
  const [editItem, setEditItem] = useState<CreditSaleRecord | null>(null)
  const [editCreditor, setEditCreditor] = useState('')
  const [editSource, setEditSource] = useState('stock')
  const [editItemName, setEditItemName] = useState('')
  const [editQty, setEditQty] = useState(0)
  const [editEachUnit, setEditEachUnit] = useState(0)
  const [editTotal, setEditTotal] = useState(0)
  const [editDeadline, setEditDeadline] = useState('')
  const [editDeposit, setEditDeposit] = useState(0)

  // Delete dialog state
  const [deleteTarget, setDeleteTarget] = useState<CreditSaleRecord | null>(null)

  // Expandable extra charges state
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set())
  const toggleExpand = (id: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // Record payment dialog state
  const [payTarget, setPayTarget] = useState<CreditSaleRecord | null>(null)
  const [payAmount, setPayAmount] = useState(0)

  const canCreate = hasPermission('create_item_credit')
  const canEdit = hasPermission('edit_item_credit')
  const canDelete = hasPermission('delete_item_credit')
  const canPay = hasPermission('record_item_credit_payment')
  const canViewBalances = hasPermission('view_item_credit_balances')

  const fetchCreditSales = useCallback(async () => {
    if (!shopId) return
    try {
      const params = new URLSearchParams({ shopId })
      if (statusFilter !== 'all') params.set('status', statusFilter)
      const res = await fetch(`/api/shop/credit?${params}`)
      if (res.ok) {
        const json = await res.json()
        setCreditSales(json.data || json.creditSales || json || [])
      }
    } catch {
      // error
    }
  }, [shopId, statusFilter])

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
    Promise.all([fetchCreditSales(), fetchStock()]).finally(() => setLoading(false))
  }, [fetchCreditSales, fetchStock])

  const filtered = creditSales.filter((c) =>
    c.creditorName.toLowerCase().includes(search.toLowerCase()) ||
    c.itemName.toLowerCase().includes(search.toLowerCase())
  )

  // Summary stats
  const totalBalance = creditSales.reduce((s, c) => {
    let ecTotal = 0
    try { const charges = JSON.parse(c.extraCharges || '[]'); ecTotal = charges.reduce((sum: number, ch: { amount?: number }) => sum + (ch.amount || 0), 0) } catch { /* ignore */ }
    return s + c.balance + ecTotal
  }, 0)
  const totalCredit = creditSales.reduce((s, c) => {
    let ecTotal = 0
    try { const charges = JSON.parse(c.extraCharges || '[]'); ecTotal = charges.reduce((sum: number, ch: { amount?: number }) => sum + (ch.amount || 0), 0) } catch { /* ignore */ }
    return s + c.total + ecTotal
  }, 0)

  const resetAddForm = () => {
    setAddCreditor('')
    setAddSource('stock')
    setAddItem('')
    setAddQty(1)
    setAddEachUnit(0)
    setAddTotal(0)
    setAddDeadline('')
    setAddDeposit(0)
  }

  const handleAddRequest = () => {
    const errors: string[] = []
    if (!addCreditor.trim()) errors.push('Creditor name')
    if (!addItem.trim()) errors.push('Item name')
    if (addTotal <= 0) errors.push('Total')
    if (addDeposit > addTotal) errors.push('Deposit cannot exceed total')
    if (errors.length > 0) {
      toast.error(`Missing required fields: ${errors.join(', ')}`)
      return
    }
    setConfirmSave('add')
  }

  const handleAdd = async () => {
    setConfirmSave(null)
    if (!addCreditor.trim()) return
    if (!addItem.trim()) return
    if (addTotal <= 0) return
    if (!shopId) return
    setSaving(true)
    try {
      const res = await fetch('/api/shop/credit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId,
          creditorName: addCreditor,
          itemSource: addSource,
          itemName: addItem,
          quantity: addQty,
          total: addTotal,
          eachUnit: addEachUnit,
          deadline: addDeadline || null,
          deposit: addDeposit,
        }),
      })
      if (res.ok) {
        const json = await res.json()
        const newRecord = json.data || json

        // If deposit > 0, automatically create a payment record
        if (addDeposit > 0 && newRecord?.id) {
          try {
            await fetch('/api/shop/payments', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                shopId,
                creditSaleId: newRecord.id,
                amount: addDeposit,
                date: new Date().toISOString().split('T')[0],
              }),
            })
          } catch {
            // payment creation failed silently
          }
        }

        toast.success('Item credit recorded successfully')
        setShowAdd(false)
        resetAddForm()
        fetchCreditSales()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to record item credit')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  const handleEditOpen = (cs: CreditSaleRecord) => {
    setEditItem(cs)
    setEditCreditor(cs.creditorName)
    setEditSource(cs.itemSource || 'stock')
    setEditItemName(cs.itemName)
    setEditQty(cs.quantity)
    setEditEachUnit(cs.eachUnit)
    setEditTotal(cs.total)
    setEditDeadline(cs.deadline ? cs.deadline.split('T')[0] : '')
    // Calculate existing deposit from payments
    const paidTotal = (cs.payments || []).reduce((s, p) => s + p.amount, 0)
    setEditDeposit(paidTotal)
  }

  const handleEditSaveRequest = () => {
    if (!editItem) return
    const errors: string[] = []
    if (!editCreditor.trim()) errors.push('Creditor name')
    if (!editItemName.trim()) errors.push('Item name')
    if (editTotal <= 0) errors.push('Total')
    if (editDeposit > editTotal) errors.push('Deposit cannot exceed total')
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
      const res = await fetch(`/api/shop/credit/${editItem.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creditorName: editCreditor,
          itemSource: editSource,
          itemName: editItemName,
          quantity: editQty,
          total: editTotal,
          eachUnit: editEachUnit,
          deadline: editDeadline || null,
          deposit: editDeposit,
        }),
      })
      if (res.ok) {
        toast.success('Item credit updated')
        setEditItem(null)
        fetchCreditSales()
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
      const res = await fetch(`/api/shop/credit?shopId=${shopId}&id=${deleteTarget.id}`, {
        method: 'DELETE',
      })
      if (res.ok) {
        toast.success('Item credit deleted')
        setDeleteTarget(null)
        fetchCreditSales()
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
          creditSaleId: payTarget.id,
          amount: payAmount,
          date: new Date().toISOString().split('T')[0],
        }),
      })
      if (res.ok) {
        toast.success('Payment recorded successfully')
        setPayTarget(null)
        setPayAmount(0)
        fetchCreditSales()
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
        Item: c.itemName,
        Quantity: c.quantity,
        'Each Unit': c.eachUnit,
        Total: c.total,
        Balance: c.balance,
        Status: c.status,
        Deadline: c.deadline ? formatDate(c.deadline) : 'N/A',
        Date: formatDate(c.date),
      }))
    )
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Item Credit')
    XLSX.writeFile(wb, 'item_credit_report.xlsx')
  }

  // Helper to parse extra charges
  const parseEC = (json?: string) => {
    try { return JSON.parse(json || '[]') as Array<{ description: string; amount: number; chargeType: string; deductFrom?: string }> } catch { return [] }
  }

  const statusBadge = (status: string) => {
    const colors: Record<string, string> = {
      unpaid: 'bg-red-100 text-red-800',
      partial: 'bg-amber-100 text-amber-800',
      paid: 'bg-green-100 text-green-800',
    }
    return colors[status] || 'bg-gray-100 text-gray-800'
  }

  // When stock item is selected in add form, auto-fill unit price
  const handleStockItemSelect = (itemName: string) => {
    setAddItem(itemName)
    const stockItem = stockItems.find((s) => s.name === itemName)
    if (stockItem) {
      setAddEachUnit(stockItem.sellingPrice)
      setAddTotal(stockItem.sellingPrice * addQty)
    }
  }

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <FileText className="h-6 w-6 text-[#e94560]" />
          Item Credit
        </h1>
        <div className="flex gap-2">
          {canCreate && (
            <Button className="bg-[#e94560] hover:bg-[#d63850]" onClick={() => setShowAdd(true)}>
              <Plus className="h-4 w-4 mr-2" /> Add Item Credit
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
              <p className="text-sm text-muted-foreground">Total Credit</p>
              <p className="text-xl font-bold text-gray-900">{formatCurrency(totalCredit)}</p>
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
              <p className="text-xl font-bold text-gray-900">{creditSales.length}</p>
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
              <Input placeholder="Search by creditor or item..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8" />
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
                    <TableHead>Item</TableHead>
                    <TableHead className="text-center">Qty</TableHead>
                    <TableHead className="text-right">Each Unit</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Deposit</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Deadline</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={10} className="text-center py-8 text-muted-foreground">
                        No item credit records found
                      </TableCell>
                    </TableRow>
                  ) : (
                    filtered.map((cs) => {
                      const ecList = parseEC(cs.extraCharges)
                      const ecTotal = ecList.reduce((s, e) => s + e.amount, 0)
                      const grandBalance = cs.balance + ecTotal
                      const isExpanded = expandedRows.has(cs.id)
                      return (
                      <>
                      <TableRow key={cs.id} className={isExpanded ? 'bg-gray-50' : ''}>
                        <TableCell className="text-sm font-medium">{cs.creditorName}</TableCell>
                        <TableCell className="text-sm">
                          <div className="flex items-center gap-1.5">
                            <span>{cs.itemName}</span>
                            {ecList.length > 0 && (
                              <button
                                onClick={() => toggleExpand(cs.id)}
                                className="inline-flex items-center justify-center h-4 w-4 rounded-full bg-[#e94560]/10 hover:bg-[#e94560]/20 transition-colors"
                                title={isExpanded ? 'Hide extra charges' : 'Show extra charges'}
                              >
                                <span className="text-[9px] font-bold text-[#e94560]">{isExpanded ? '−' : '+'}{ecList.length}</span>
                              </button>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-center text-sm">{cs.quantity}</TableCell>
                        <TableCell className="text-right text-sm">{formatCurrency(cs.eachUnit)}</TableCell>
                        <TableCell className="text-right text-sm">
                          {formatCurrency(cs.total)}
                          {ecTotal > 0 && <div className="text-[10px] text-purple-600">+ {formatCurrency(ecTotal)} EC</div>}
                        </TableCell>
                        <TableCell className="text-right text-sm">
                          {(cs.deposit || 0) > 0 ? (
                            <span className="text-emerald-600 font-medium">{formatCurrency(cs.deposit || 0)}</span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right text-sm font-semibold text-red-600">
                          {canViewBalances ? (
                            <>
                              {formatCurrency(grandBalance)}
                              {ecTotal > 0 && <div className="text-[9px] text-orange-500">incl. {formatCurrency(ecTotal)} EC</div>}
                            </>
                          ) : '---'}
                        </TableCell>
                        <TableCell>
                          <Badge className={`${statusBadge(cs.status)} text-xs`}>{cs.status}</Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {cs.deadline ? formatDate(cs.deadline) : 'N/A'}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex gap-1 justify-end">
                            {canPay && cs.status !== 'paid' && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                title="Record Payment"
                                onClick={() => { setPayTarget(cs); setPayAmount(0) }}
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
                                onClick={() => handleEditOpen(cs)}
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
                                onClick={() => setDeleteTarget(cs)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-500" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                      {/* Expanded extra charges detail row */}
                      {isExpanded && ecList.length > 0 && (
                        <TableRow key={`${cs.id}-ec`} className="bg-rose-50/40">
                          <TableCell colSpan={10} className="py-2 px-4">
                            <div className="bg-white rounded-lg border border-rose-200 p-3 space-y-1.5">
                              <p className="text-[10px] font-bold text-rose-600 uppercase tracking-wider">Extra Charges ({ecList.length}) — Total: {formatCurrency(ecTotal)}</p>
                              {ecList.map((ec, i) => (
                                <div key={i} className="flex items-center justify-between text-xs">
                                  <div className="flex items-center gap-2">
                                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold ${ec.chargeType === 'service' ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'}`}>
                                      {ec.chargeType === 'service' ? 'Service' : 'Cash'}
                                    </span>
                                    <span className="text-gray-700">{ec.description || 'Extra charge'}</span>
                                  </div>
                                  <div className="flex items-center gap-3">
                                    {ec.deductFrom && ec.deductFrom !== 'daily_sales' && (
                                      <span className="text-[10px] text-gray-400">from: {ec.deductFrom}</span>
                                    )}
                                    <span className="font-bold text-rose-600">{formatCurrency(ec.amount)}</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                      </>
                    )
                    })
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
            <DialogTitle>Add Item Credit</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Creditor Name</Label>
              <Input value={addCreditor} onChange={(e) => setAddCreditor(e.target.value)} placeholder="Enter creditor name" />
            </div>
            <div>
              <Label>Item Source</Label>
              <Select value={addSource} onValueChange={(val) => { setAddSource(val); setAddItem(''); setAddEachUnit(0); setAddTotal(0) }}>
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
                <Select value={addItem} onValueChange={handleStockItemSelect}>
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
                    setAddTotal(addEachUnit * q)
                  }}
                />
              </div>
              <div>
                <Label>Each Unit</Label>
                <Input
                  type="number"
                  min={0}
                  value={addEachUnit}
                  onChange={(e) => {
                    const u = parseFloat(e.target.value) || 0
                    setAddEachUnit(u)
                    setAddTotal(u * addQty)
                  }}
                />
              </div>
            </div>
            <div>
              <Label>Total</Label>
              <Input type="number" value={addTotal} readOnly className="bg-gray-50 font-semibold" />
            </div>
            <div>
              <Label>Deposit</Label>
              <Input
                type="number"
                min={0}
                max={addTotal}
                value={addDeposit || ''}
                onChange={(e) => setAddDeposit(Math.min(parseFloat(e.target.value) || 0, addTotal))}
                placeholder="0"
              />
              <p className="text-xs text-muted-foreground mt-1">
                Customer can pay some amount upfront. The remaining balance becomes credit.
              </p>
              {addDeposit > 0 && addDeposit < addTotal && (
                <p className="text-xs text-emerald-600 font-medium mt-0.5">
                  Balance After Deposit: KSh {addTotal - addDeposit}
                </p>
              )}
            </div>
            <div>
              <Label>Deadline</Label>
              <Input type="date" value={addDeadline} onChange={(e) => setAddDeadline(e.target.value)} />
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
            <DialogTitle>Edit Item Credit</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Creditor Name</Label>
              <Input value={editCreditor} onChange={(e) => setEditCreditor(e.target.value)} />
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
                    setEditTotal(editEachUnit * q)
                  }}
                />
              </div>
              <div>
                <Label>Each Unit</Label>
                <Input
                  type="number"
                  min={0}
                  value={editEachUnit}
                  onChange={(e) => {
                    const u = parseFloat(e.target.value) || 0
                    setEditEachUnit(u)
                    setEditTotal(u * editQty)
                  }}
                />
              </div>
            </div>
            <div>
              <Label>Total</Label>
              <Input type="number" value={editTotal} readOnly className="bg-gray-50 font-semibold" />
            </div>
            <div>
              <Label>Deposit</Label>
              <Input
                type="number"
                min={0}
                max={editTotal}
                value={editDeposit || ''}
                onChange={(e) => setEditDeposit(Math.min(parseFloat(e.target.value) || 0, editTotal))}
                placeholder="0"
              />
              <p className="text-xs text-muted-foreground mt-1">
                Customer can pay some amount upfront. The remaining balance becomes credit.
              </p>
              {editDeposit > 0 && editDeposit < editTotal && (
                <p className="text-xs text-emerald-600 font-medium mt-0.5">
                  Balance After Deposit: KSh {editTotal - editDeposit}
                </p>
              )}
            </div>
            <div>
              <Label>Deadline</Label>
              <Input type="date" value={editDeadline} onChange={(e) => setEditDeadline(e.target.value)} />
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
            <AlertDialogTitle>{confirmSave === 'edit' ? 'Update Item Credit' : 'Record Item Credit'}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmSave === 'edit'
                ? <>Update credit for <strong className="text-foreground">{editCreditor}</strong> – {editItemName} ({formatCurrency(editTotal)}){editDeposit > 0 ? <> with deposit <strong className="text-foreground">{formatCurrency(editDeposit)}</strong></> : ''}?</>
                : <>Record credit for <strong className="text-foreground">{addCreditor}</strong> – {addItem} ({formatCurrency(addTotal)}){addDeposit > 0 ? <> with deposit <strong className="text-foreground">{formatCurrency(addDeposit)}</strong></> : ''}?</>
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
            <AlertDialogTitle>Delete Item Credit</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete the credit record for <strong>{deleteTarget?.creditorName}</strong> ({deleteTarget?.itemName})? This action cannot be undone and will also remove all associated payment records.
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
                  Item: <span className="font-medium">{payTarget.itemName}</span>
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
