'use client'

import { useEffect, useState, useCallback } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/auth'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Package,
  Plus,
  Pencil,
  History,
  Search,
  Trash2,
  ChevronDown,
  ChevronUp,
  PackageX,
  AlertTriangle,
  Clock,
  CalendarClock,
  Timer,
  ArrowRightLeft,
  TrendingUp,
  X,
  User,
  ArrowLeft,
} from 'lucide-react'
import { toast } from 'sonner'

interface StockItem {
  id: string
  name: string
  buyingPrice: number
  sellingPrice: number
  quantity: number
  threshold: number
  expiryDate: string | null
  expiryReminder: string
  expiryReminderDate: string | null
  dateAdded: string
  updatedAt: string
}

interface StockHistoryEntry {
  id: string
  action: string
  quantity: number
  previousValues: string
  details: string
  date: string
  editedBy?: string
  editedByName?: string
}

type StatusFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock' | 'expired' | 'expiring_soon'

const EXPIRY_REMINDER_OPTIONS = [
  { value: '1_week', label: '1 Week', color: 'bg-orange-500' },
  { value: '2_weeks', label: '2 Weeks', color: 'bg-amber-500' },
  { value: '3_weeks', label: '3 Weeks', color: 'bg-yellow-500' },
  { value: '1_month', label: '1 Month', color: 'bg-emerald-500' },
  { value: '3_months', label: '3 Months', color: 'bg-teal-500' },
  { value: 'custom', label: 'Custom Date', color: 'bg-violet-500' },
]

export function Stock() {
  const { currentShop, hasPermission, user, setShopPage } = useAppStore()
  const shopId = currentShop?.id || user?.shopId

  const [stock, setStock] = useState<StockItem[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')

  // Add stock form (collapsible)
  const [showAddForm, setShowAddForm] = useState(false)
  const [addName, setAddName] = useState('')
  const [addBuying, setAddBuying] = useState(0)
  const [addSelling, setAddSelling] = useState(0)
  const [addQty, setAddQty] = useState(0)
  const [addThreshold, setAddThreshold] = useState(0)
  const [addDate, setAddDate] = useState(new Date().toISOString().split('T')[0])
  const [addExpiryDate, setAddExpiryDate] = useState('')
  const [addExpiryReminder, setAddExpiryReminder] = useState('')
  const [addCustomReminderDate, setAddCustomReminderDate] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmSave, setConfirmSave] = useState<'add' | 'edit' | null>(null)

  // Edit modal
  const [editItem, setEditItem] = useState<StockItem | null>(null)
  const [editName, setEditName] = useState('')
  const [editBuying, setEditBuying] = useState(0)
  const [editSelling, setEditSelling] = useState(0)
  const [editQuantity, setEditQuantity] = useState(0)
  const [editThreshold, setEditThreshold] = useState(0)
  const [editExpiryDate, setEditExpiryDate] = useState('')
  const [editExpiryReminder, setEditExpiryReminder] = useState('')
  const [editCustomReminderDate, setEditCustomReminderDate] = useState('')

  // Delete confirmation
  const [deleteItem, setDeleteItem] = useState<StockItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Add quantity modal
  const [addQtyItem, setAddQtyItem] = useState<StockItem | null>(null)
  const [additionalQty, setAdditionalQty] = useState(0)

  // History modal
  const [historyItem, setHistoryItem] = useState<StockItem | null>(null)
  const [historyData, setHistoryData] = useState<StockHistoryEntry[]>([])
  const [historyDateFrom, setHistoryDateFrom] = useState('')
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyTab, setHistoryTab] = useState<'quantity' | 'edited'>('quantity')

  const canAdd = hasPermission('add_product')
  const canEdit = hasPermission('edit_product')
  const canDelete = hasPermission('delete_product')

  const fetchStock = useCallback(async () => {
    if (!shopId) return
    setLoading(true)
    try {
      const res = await fetch(`/api/shop/stock?shopId=${shopId}`)
      if (res.ok) {
        const json = await res.json()
        setStock(json.data || json.stock || json || [])
      }
    } catch {
      // error
    } finally {
      setLoading(false)
    }
  }, [shopId])

  useEffect(() => {
    fetchStock()
  }, [fetchStock])

  // Listen for shop-refresh event
  useEffect(() => {
    const handler = () => fetchStock()
    window.addEventListener('shop-refresh', handler)
    return () => window.removeEventListener('shop-refresh', handler)
  }, [fetchStock])

  // Stats calculations
  const now = new Date()
  const twoWeeksFromNow = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000)

  const inStockCount = stock.filter(s => s.quantity > s.threshold).length
  const lowStockCount = stock.filter(s => s.quantity > 0 && s.quantity <= s.threshold).length
  const outOfStockCount = stock.filter(s => s.quantity <= 0).length
  const expiredCount = stock.filter(s => {
    if (!s.expiryDate) return false
    return new Date(s.expiryDate) < now
  }).length
  const expiringSoonCount = stock.filter(s => {
    if (!s.expiryDate) return false
    const expDate = new Date(s.expiryDate)
    return expDate >= now && expDate <= twoWeeksFromNow
  }).length

  // Filtered stock
  const filtered = stock.filter((s) => {
    const matchesSearch = s.name.toLowerCase().includes(search.toLowerCase())
    let matchesStatus = true
    if (statusFilter === 'in_stock') matchesStatus = s.quantity > s.threshold
    else if (statusFilter === 'low_stock') matchesStatus = s.quantity > 0 && s.quantity <= s.threshold
    else if (statusFilter === 'out_of_stock') matchesStatus = s.quantity <= 0
    else if (statusFilter === 'expired') {
      matchesStatus = s.expiryDate ? new Date(s.expiryDate) < now : false
    }
    else if (statusFilter === 'expiring_soon') {
      if (!s.expiryDate) return false
      const expDate = new Date(s.expiryDate)
      matchesStatus = expDate >= now && expDate <= twoWeeksFromNow
    }
    return matchesSearch && matchesStatus
  })

  const getStockStatus = (item: StockItem) => {
    if (item.quantity <= 0) return { label: 'Out of Stock', color: 'bg-red-100 text-red-800' }
    if (item.quantity <= item.threshold) return { label: 'Low Stock', color: 'bg-amber-100 text-amber-800' }
    // Check expiry
    if (item.expiryDate) {
      const expDate = new Date(item.expiryDate)
      if (expDate < now) return { label: 'Expired', color: 'bg-red-100 text-red-800' }
      if (expDate <= twoWeeksFromNow) return { label: 'Expiring Soon', color: 'bg-orange-100 text-orange-800' }
    }
    return { label: 'In Stock', color: 'bg-emerald-100 text-emerald-800' }
  }

  const getExpiryBadge = (item: StockItem) => {
    if (!item.expiryDate) return null
    const expDate = new Date(item.expiryDate)
    if (expDate < now) {
      return <Badge className="bg-red-500 text-white text-[10px] px-1.5 py-0">EXPIRED</Badge>
    }
    const daysLeft = Math.ceil((expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    if (daysLeft <= 14) {
      return <Badge className="bg-orange-500 text-white text-[10px] px-1.5 py-0">{daysLeft}d left</Badge>
    }
    return <Badge className="bg-emerald-500 text-white text-[10px] px-1.5 py-0">{daysLeft}d left</Badge>
  }

  const getQtyColor = (item: StockItem) => {
    if (item.quantity <= 0) return 'text-red-600 font-bold'
    if (item.quantity <= item.threshold) return 'text-amber-600 font-bold'
    return 'text-emerald-600 font-bold'
  }

  const handleAddStockRequest = () => {
    const errors: string[] = []
    if (!addName.trim()) errors.push('Item name')
    if (addSelling <= 0) errors.push('Selling price')
    if (addQty <= 0) errors.push('Quantity')
    if (errors.length > 0) {
      toast.error(`Missing required fields: ${errors.join(', ')}`)
      return
    }
    setConfirmSave('add')
  }

  const handleAddStock = async () => {
    setConfirmSave(null)
    if (!addName.trim()) return
    if (!shopId) return
    setSaving(true)
    try {
      const res = await fetch('/api/shop/stock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId,
          name: addName,
          buyingPrice: addBuying,
          sellingPrice: addSelling,
          quantity: addQty,
          threshold: addThreshold,
          dateAdded: addDate,
          expiryDate: addExpiryDate || null,
          expiryReminder: addExpiryReminder || null,
          expiryReminderDate: addExpiryReminder === 'custom' ? addCustomReminderDate || null : null,
        }),
      })
      if (res.ok) {
        toast.success('Stock item added successfully')
        setShowAddForm(false)
        resetAddForm()
        fetchStock()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to add stock')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  const resetAddForm = () => {
    setAddName('')
    setAddBuying(0)
    setAddSelling(0)
    setAddQty(0)
    setAddThreshold(5)
    setAddDate(new Date().toISOString().split('T')[0])
    setAddExpiryDate('')
    setAddExpiryReminder('')
    setAddCustomReminderDate('')
  }

  const handleEditOpen = (item: StockItem) => {
    setEditItem(item)
    setEditName(item.name)
    setEditBuying(item.buyingPrice)
    setEditSelling(item.sellingPrice)
    setEditQuantity(item.quantity)
    setEditThreshold(item.threshold)
    setEditExpiryDate(item.expiryDate ? item.expiryDate.split('T')[0] : '')
    setEditExpiryReminder(item.expiryReminder || '')
    setEditCustomReminderDate(item.expiryReminderDate ? item.expiryReminderDate.split('T')[0] : '')
  }

  const handleEditSaveRequest = () => {
    if (!editItem) return
    const errors: string[] = []
    if (!editName.trim()) errors.push('Item name')
    if (editSelling <= 0) errors.push('Selling price')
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
      const res = await fetch(`/api/shop/stock/${editItem.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'edit',
          name: editName,
          buyingPrice: editBuying,
          sellingPrice: editSelling,
          quantity: editQuantity,
          threshold: editThreshold,
          expiryDate: editExpiryDate || null,
          expiryReminder: editExpiryReminder || null,
          expiryReminderDate: editExpiryReminder === 'custom' ? editCustomReminderDate || null : null,
        }),
      })
      if (res.ok) {
        toast.success('Stock item updated')
        setEditItem(null)
        fetchStock()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to update')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteItem) return
    setDeleting(true)
    try {
      const res = await fetch(`/api/shop/stock/${deleteItem.id}?shopId=${shopId}`, {
        method: 'DELETE',
      })
      if (res.ok) {
        toast.success(`${deleteItem.name} deleted`)
        setDeleteItem(null)
        fetchStock()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to delete')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setDeleting(false)
    }
  }

  const handleAddQuantity = async () => {
    if (!addQtyItem) return
    if (additionalQty <= 0) {
      toast.error('Quantity must be positive')
      return
    }
    setSaving(true)
    try {
      const res = await fetch(`/api/shop/stock/${addQtyItem.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add', quantity: additionalQty }),
      })
      if (res.ok) {
        toast.success(`Added ${additionalQty} units to ${addQtyItem.name}`)
        setAddQtyItem(null)
        setAdditionalQty(0)
        fetchStock()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to add quantity')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  const fetchHistory = async (item: StockItem) => {
    setHistoryItem(item)
    setHistoryTab('quantity')
    setHistoryLoading(true)
    try {
      const params = new URLSearchParams({ shopId: shopId!, stockId: item.id })
      if (historyDateFrom) params.set('dateFrom', historyDateFrom)
      const res = await fetch(`/api/shop/stock-history?${params}`)
      if (res.ok) {
        const json = await res.json()
        setHistoryData(json.data || json.history || json || [])
      }
    } catch {
      // error
    } finally {
      setHistoryLoading(false)
    }
  }

  // Parse previousValues for history display
  const parsePreviousValues = (pv: string): Record<string, unknown> | null => {
    if (!pv) return null
    try {
      return JSON.parse(pv)
    } catch {
      return null
    }
  }

  // Filter history for quantity tab and edited tab
  const quantityHistory = historyData.filter(h => ['addition', 'sale', 'return'].includes(h.action))
  const editedHistory = historyData.filter(h => h.action === 'edit')

  // Parse edit history to get before/after pairs
  const getEditChanges = (entry: StockHistoryEntry) => {
    const prev = parsePreviousValues(entry.previousValues)
    if (!prev) return []

    const labelMap: Record<string, string> = {
      name: 'Name',
      buyingPrice: 'Buying Price',
      sellingPrice: 'Selling Price',
      threshold: 'Threshold',
      quantity: 'Quantity',
      expiryDate: 'Expiry Date',
      expiryReminder: 'Reminder',
    }

    // Map previousValues keys to the abbreviations used in the details string
    const detailKeyMap: Record<string, string[]> = {
      buyingPrice: ['buying'],
      sellingPrice: ['selling'],
      name: ['name'],
      threshold: ['threshold'],
      quantity: ['quantity'],
      expiryDate: ['expiry'],
      expiryReminder: ['reminder'],
    }

    const changes: { field: string; label: string; before: string; after: string }[] = []
    const detailsParts = entry.details.split(',').map(p => p.trim())

    for (const [key, val] of Object.entries(prev)) {
      const label = labelMap[key] || key
      let afterVal = '—'

      // Search using both the full key and the abbreviation
      const searchTerms = detailKeyMap[key] || [key]
      const matchDetail = detailsParts.find(p =>
        searchTerms.some(term => p.toLowerCase().includes(term.toLowerCase())) && p.includes('→')
      )
      if (matchDetail) {
        const afterPart = matchDetail.split('→').pop()?.trim()
        if (afterPart) {
          // Format currency for price fields in after value
          afterVal = key.includes('Price') ? formatCurrency(Number(afterPart)) : afterPart
        }
      }

      const beforeVal = key.includes('Price') ? formatCurrency(Number(val)) : String(val || '—')

      if (afterVal !== '—') {
        changes.push({ field: key, label, before: beforeVal, after: afterVal })
      }
    }
    return changes
  }

  return (
    <div className="p-4 lg:p-6 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setShopPage('home')} className="h-9 w-9">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Package className="h-6 w-6 text-[#e94560]" />
            Stock Management
          </h1>
        </div>
        {canAdd && (
          <Button className="bg-[#e94560] hover:bg-[#d63850]" onClick={() => setShowAddForm(!showAddForm)}>
            <Plus className="h-4 w-4 mr-2" /> Add Stock
          </Button>
        )}
      </div>

      {/* Summary Cards - Clickable Filters */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div
          className={`rounded-xl shadow-sm border-2 p-4 cursor-pointer transition-all duration-200 hover:scale-[1.02] hover:shadow-md ${statusFilter === 'all' ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-200' : 'border-gray-200 bg-white hover:border-blue-300'}`}
          onClick={() => setStatusFilter('all')}
        >
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
              <Package className="h-4 w-4 text-blue-600" />
            </div>
            <span className={`text-xs font-semibold ${statusFilter === 'all' ? 'text-blue-700' : 'text-muted-foreground'}`}>Total Items</span>
          </div>
          <p className={`text-2xl font-bold mt-1 ${statusFilter === 'all' ? 'text-blue-700' : 'text-gray-900'}`}>{stock.length}</p>
        </div>

        <div
          className={`rounded-xl shadow-sm border-2 p-4 cursor-pointer transition-all duration-200 hover:scale-[1.02] hover:shadow-md ${statusFilter === 'low_stock' ? 'border-amber-500 bg-amber-50 ring-2 ring-amber-200' : 'border-gray-200 bg-white hover:border-amber-300'}`}
          onClick={() => setStatusFilter(statusFilter === 'low_stock' ? 'all' : 'low_stock')}
        >
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
            </div>
            <span className={`text-xs font-semibold ${statusFilter === 'low_stock' ? 'text-amber-700' : 'text-muted-foreground'}`}>Low Stock</span>
          </div>
          <p className={`text-2xl font-bold mt-1 ${statusFilter === 'low_stock' ? 'text-amber-700' : 'text-gray-900'}`}>{lowStockCount}</p>
        </div>

        <div
          className={`rounded-xl shadow-sm border-2 p-4 cursor-pointer transition-all duration-200 hover:scale-[1.02] hover:shadow-md ${statusFilter === 'out_of_stock' ? 'border-red-500 bg-red-50 ring-2 ring-red-200' : 'border-gray-200 bg-white hover:border-red-300'}`}
          onClick={() => setStatusFilter(statusFilter === 'out_of_stock' ? 'all' : 'out_of_stock')}
        >
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-red-100 flex items-center justify-center">
              <PackageX className="h-4 w-4 text-red-600" />
            </div>
            <span className={`text-xs font-semibold ${statusFilter === 'out_of_stock' ? 'text-red-700' : 'text-muted-foreground'}`}>Out of Stock</span>
          </div>
          <p className={`text-2xl font-bold mt-1 ${statusFilter === 'out_of_stock' ? 'text-red-700' : 'text-gray-900'}`}>{outOfStockCount}</p>
        </div>

        <div
          className={`rounded-xl shadow-sm border-2 p-4 cursor-pointer transition-all duration-200 hover:scale-[1.02] hover:shadow-md ${statusFilter === 'expired' ? 'border-rose-600 bg-rose-50 ring-2 ring-rose-200' : 'border-gray-200 bg-white hover:border-rose-400'}`}
          onClick={() => setStatusFilter(statusFilter === 'expired' ? 'all' : 'expired')}
        >
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-rose-100 flex items-center justify-center">
              <X className="h-4 w-4 text-rose-600" />
            </div>
            <span className={`text-xs font-semibold ${statusFilter === 'expired' ? 'text-rose-700' : 'text-muted-foreground'}`}>Expired</span>
          </div>
          <p className={`text-2xl font-bold mt-1 ${statusFilter === 'expired' ? 'text-rose-700' : 'text-gray-900'}`}>{expiredCount}</p>
        </div>

        <div
          className={`rounded-xl shadow-sm border-2 p-4 cursor-pointer transition-all duration-200 hover:scale-[1.02] hover:shadow-md ${statusFilter === 'expiring_soon' ? 'border-orange-500 bg-orange-50 ring-2 ring-orange-200' : 'border-gray-200 bg-white hover:border-orange-300'}`}
          onClick={() => setStatusFilter(statusFilter === 'expiring_soon' ? 'all' : 'expiring_soon')}
        >
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-orange-100 flex items-center justify-center">
              <CalendarClock className="h-4 w-4 text-orange-600" />
            </div>
            <span className={`text-xs font-semibold ${statusFilter === 'expiring_soon' ? 'text-orange-700' : 'text-muted-foreground'}`}>Expiring Soon</span>
          </div>
          <p className={`text-2xl font-bold mt-1 ${statusFilter === 'expiring_soon' ? 'text-orange-700' : 'text-gray-900'}`}>{expiringSoonCount}</p>
        </div>
      </div>

      {/* Add Stock Form */}
      {canAdd && showAddForm && (
        <Card className="border-2 border-[#e94560]/30 shadow-md overflow-hidden">
          <div
            className="cursor-pointer hover:bg-[#e94560]/5 transition-colors py-3 px-4 bg-gradient-to-r from-[#e94560]/10 to-transparent flex items-center justify-between"
            onClick={() => setShowAddForm(false)}
          >
            <h3 className="text-sm font-bold text-[#e94560] flex items-center gap-2">
              <Plus className="h-4 w-4" />
              Add New Stock Item
            </h3>
            <ChevronUp className="h-4 w-4 text-[#e94560]" />
          </div>
          <CardContent className="px-4 pb-4 pt-2">
                <div className="space-y-4">
                  {/* Item Name */}
                  <div>
                    <Label className="text-sm font-semibold text-gray-700">Item Name</Label>
                    <Input
                      value={addName}
                      onChange={(e) => setAddName(e.target.value)}
                      placeholder="Enter item name"
                      className="border-2 border-emerald-400 focus:border-emerald-600 focus:ring-emerald-200"
                    />
                  </div>

                  {/* Price row */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label className="text-sm font-semibold text-gray-700">Buying Price (KSh)</Label>
                      <Input
                        type="number"
                        value={addBuying || ''}
                        onChange={(e) => setAddBuying(parseFloat(e.target.value) || 0)}
                        placeholder="0.00"
                        className="border-2 border-blue-400 focus:border-blue-600 focus:ring-blue-200"
                      />
                    </div>
                    <div>
                      <Label className="text-sm font-semibold text-gray-700">Selling Price (KSh)</Label>
                      <Input
                        type="number"
                        value={addSelling || ''}
                        onChange={(e) => setAddSelling(parseFloat(e.target.value) || 0)}
                        placeholder="0.00"
                        className="border-2 border-teal-400 focus:border-teal-600 focus:ring-teal-200"
                      />
                    </div>
                  </div>

                  {/* Qty / Threshold / Date */}
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <Label className="text-sm font-semibold text-gray-700">Quantity</Label>
                      <Input
                        type="number"
                        min={0}
                        value={addQty || ''}
                        onChange={(e) => setAddQty(parseInt(e.target.value) || 0)}
                        placeholder="0"
                        className="border-2 border-amber-400 focus:border-amber-600 focus:ring-amber-200"
                      />
                    </div>
                    <div>
                      <Label className="text-sm font-semibold text-gray-700">Threshold</Label>
                      <Input
                        type="number"
                        min={0}
                        value={addThreshold || ''}
                        onChange={(e) => setAddThreshold(parseInt(e.target.value) || 0)}
                        className="border-2 border-orange-400 focus:border-orange-600 focus:ring-orange-200"
                      />
                    </div>
                    <div>
                      <Label className="text-sm font-semibold text-gray-700">Date Added</Label>
                      <Input
                        type="date"
                        value={addDate}
                        onChange={(e) => setAddDate(e.target.value)}
                        className="border-2 border-gray-400 focus:border-gray-600 focus:ring-gray-200"
                      />
                    </div>
                  </div>

                  {/* Profit display */}
                  {addBuying > 0 && addSelling > 0 && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-sm">
                      <span className="text-emerald-700">Profit per unit: </span>
                      <span className="font-bold text-emerald-800">{formatCurrency(addSelling - addBuying)}</span>
                    </div>
                  )}

                  {/* Expiry Section - Highlighted */}
                  <div className="bg-gradient-to-r from-orange-50 to-rose-50 border-2 border-orange-300 rounded-xl p-4 space-y-4">
                    <div className="flex items-center gap-2 mb-1">
                      <Timer className="h-5 w-5 text-orange-600" />
                      <h3 className="font-bold text-orange-800">Expiry Tracking</h3>
                    </div>

                    {/* Expiry Date */}
                    <div>
                      <Label className="text-sm font-bold text-orange-700">Expiry Date</Label>
                      <Input
                        type="date"
                        value={addExpiryDate}
                        onChange={(e) => setAddExpiryDate(e.target.value)}
                        className="border-2 border-orange-400 focus:border-orange-600 focus:ring-orange-200 bg-white"
                      />
                    </div>

                    {/* Expiry Reminder */}
                    {addExpiryDate && (
                      <div>
                        <Label className="text-sm font-bold text-orange-700">Reminder Before Expiry</Label>
                        <p className="text-xs text-orange-600 mb-2">Get reminded before this item expires</p>
                        <div className="grid grid-cols-3 gap-2">
                          {EXPIRY_REMINDER_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => setAddExpiryReminder(opt.value)}
                              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border-2 text-xs font-semibold transition-all ${
                                addExpiryReminder === opt.value
                                  ? `${opt.color} text-white border-transparent shadow-md scale-105`
                                  : 'bg-white border-gray-300 text-gray-700 hover:border-orange-400 hover:shadow-sm'
                              }`}
                            >
                              <Clock className="h-3.5 w-3.5" />
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        {/* Custom reminder date */}
                        {addExpiryReminder === 'custom' && (
                          <div className="mt-3">
                            <Label className="text-sm font-bold text-violet-700">Custom Reminder Date</Label>
                            <Input
                              type="date"
                              value={addCustomReminderDate}
                              onChange={(e) => setAddCustomReminderDate(e.target.value)}
                              min={new Date().toISOString().split('T')[0]}
                              max={addExpiryDate}
                              className="border-2 border-violet-400 focus:border-violet-600 focus:ring-violet-200 bg-white"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Action buttons */}
                  <div className="flex justify-end gap-2 pt-2">
                    <Button variant="outline" size="sm" onClick={() => { setShowAddForm(false); resetAddForm() }}>Cancel</Button>
                    <Button className="bg-[#e94560] hover:bg-[#d63850]" size="sm" onClick={handleAddStockRequest} disabled={saving}>
                      {saving ? 'Saving...' : 'Add Item'}
                    </Button>
                  </div>
                </div>
              </CardContent>
          </Card>
      )}

      {/* Search & Filter Bar */}
      <Card className="border-0 shadow-sm">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search stock items..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">Filter:</span>
              {([
                { value: 'all' as StatusFilter, label: 'All', activeBg: 'bg-gray-700' },
                { value: 'in_stock' as StatusFilter, label: 'In Stock', activeBg: 'bg-emerald-700' },
                { value: 'low_stock' as StatusFilter, label: 'Low', activeBg: 'bg-amber-700' },
                { value: 'out_of_stock' as StatusFilter, label: 'Out', activeBg: 'bg-red-700' },
                { value: 'expired' as StatusFilter, label: 'Expired', activeBg: 'bg-rose-700' },
                { value: 'expiring_soon' as StatusFilter, label: 'Expiring', activeBg: 'bg-orange-700' },
              ]).map((f) => (
                <Button
                  key={f.value}
                  size="sm"
                  className={`h-8 text-xs font-bold transition-all ${
                    statusFilter === f.value
                      ? `${f.activeBg} text-white shadow-md scale-105`
                      : 'bg-white text-gray-600 border-2 border-gray-300 hover:border-gray-400'
                  }`}
                  onClick={() => setStatusFilter(f.value)}
                >
                  {f.label}
                </Button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Stock List - Table Format */}
      {loading ? (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-lg" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center mb-4">
            <PackageX className="h-8 w-8 text-gray-400" />
          </div>
          <h3 className="text-lg font-semibold text-gray-700">No stock items found</h3>
          <p className="text-sm text-muted-foreground mt-1">
            {search || statusFilter !== 'all' ? 'Try adjusting your search or filters' : 'Add your first stock item to get started'}
          </p>
        </div>
      ) : (
        <Card className="shadow-sm border">
          <div className="max-h-[500px] overflow-x-auto overflow-y-auto custom-scrollbar">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="bg-gray-800 text-white font-bold text-xs uppercase tracking-wider sticky top-0 z-10">Date Added</TableHead>
                  <TableHead className="bg-gray-800 text-white font-bold text-xs uppercase tracking-wider sticky top-0 z-10">Item Name</TableHead>
                  <TableHead className="bg-blue-100 text-blue-800 font-bold text-xs uppercase tracking-wider sticky top-0 z-10">Buying</TableHead>
                  <TableHead className="bg-teal-100 text-teal-800 font-bold text-xs uppercase tracking-wider sticky top-0 z-10">Selling</TableHead>
                  <TableHead className="bg-amber-100 text-amber-800 font-bold text-xs uppercase tracking-wider text-center sticky top-0 z-10">Qty</TableHead>
                  <TableHead className="bg-emerald-100 text-emerald-800 font-bold text-xs uppercase tracking-wider sticky top-0 z-10">Status</TableHead>
                  <TableHead className="bg-orange-100 text-orange-800 font-bold text-xs uppercase tracking-wider text-center sticky top-0 z-10">Threshold</TableHead>
                  <TableHead className="bg-orange-100 text-orange-800 font-bold text-xs uppercase tracking-wider sticky top-0 z-10">Expiry</TableHead>
                  <TableHead className="bg-gray-100 text-gray-800 font-bold text-xs uppercase tracking-wider text-center sticky top-0 z-10 min-w-[140px]">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((item) => {
                  const status = getStockStatus(item)
                  const expiryBadge = getExpiryBadge(item)
                  return (
                    <TableRow key={item.id} className="hover:bg-gray-50 transition-colors">
                      {/* Date Added */}
                      <TableCell className="py-2">
                        <span className="text-xs text-gray-500 font-medium whitespace-nowrap">{formatDate(item.dateAdded)}</span>
                      </TableCell>
                      {/* Name */}
                      <TableCell className="py-2">
                        <span className="font-bold text-gray-900">{item.name}</span>
                      </TableCell>
                      {/* Buying */}
                      <TableCell className="py-2">
                        <span className="text-blue-700 font-medium text-sm">{formatCurrency(item.buyingPrice)}</span>
                      </TableCell>
                      {/* Selling */}
                      <TableCell className="py-2">
                        <span className="text-teal-700 font-medium text-sm">{formatCurrency(item.sellingPrice)}</span>
                      </TableCell>
                      {/* Qty */}
                      <TableCell className="py-2 text-center">
                        <span className={getQtyColor(item)}>{item.quantity}</span>
                      </TableCell>
                      {/* Status */}
                      <TableCell className="py-2">
                        <Badge className={`${status.color} text-xs font-semibold`}>{status.label}</Badge>
                      </TableCell>
                      {/* Threshold */}
                      <TableCell className="py-2 text-center text-sm text-gray-600 font-medium">{item.threshold}</TableCell>
                      {/* Expiry */}
                      <TableCell className="py-2">
                        {item.expiryDate ? (
                          <div className="flex items-center gap-1">
                            <span className="text-xs text-gray-600">{formatDate(item.expiryDate)}</span>
                            {expiryBadge}
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">—</span>
                        )}
                      </TableCell>
                      {/* Actions */}
                      <TableCell className="py-2">
                        <div className="flex items-center justify-center gap-0.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                            title="Add Quantity"
                            onClick={() => {
                              setAddQtyItem(item)
                              setAdditionalQty(0)
                            }}
                          >
                            <Plus className="h-4 w-4" />
                          </Button>
                          {canEdit && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 w-8 p-0 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                              title="Edit"
                              onClick={() => handleEditOpen(item)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0 text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50"
                            title="History"
                            onClick={() => fetchHistory(item)}
                          >
                            <History className="h-4 w-4" />
                          </Button>
                          {canDelete && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 w-8 p-0 text-red-600 hover:text-red-700 hover:bg-red-50"
                              title="Delete"
                              onClick={() => setDeleteItem(item)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteItem} onOpenChange={(open) => !open && setDeleteItem(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-700">
              <Trash2 className="h-5 w-5" />
              Delete Stock Item
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to delete <strong>{deleteItem?.name}</strong>? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {deleteItem && (
            <div className="bg-red-50 rounded-lg p-3 text-sm">
              <p className="text-red-800">Item: <strong>{deleteItem.name}</strong></p>
              <p className="text-red-700">Current quantity: <strong>{deleteItem.quantity}</strong></p>
              <p className="text-red-700">Selling price: <strong>{formatCurrency(deleteItem.sellingPrice)}</strong></p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteItem(null)} disabled={deleting}>Cancel</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting ? 'Deleting...' : 'Delete Item'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Stock Modal */}
      <Dialog open={!!editItem} onOpenChange={(open) => !open && setEditItem(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[#e94560]">
              <Pencil className="h-5 w-5" />
              Edit Stock Item
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label className="text-sm font-semibold">Item Name</Label>
              <Input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="border-2 border-emerald-400 focus:border-emerald-600"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-sm font-semibold">Buying Price</Label>
                <Input
                  type="number"
                  value={editBuying || ''}
                  onChange={(e) => setEditBuying(parseFloat(e.target.value) || 0)}
                  className="border-2 border-blue-400 focus:border-blue-600"
                />
              </div>
              <div>
                <Label className="text-sm font-semibold">Selling Price</Label>
                <Input
                  type="number"
                  value={editSelling || ''}
                  onChange={(e) => setEditSelling(parseFloat(e.target.value) || 0)}
                  className="border-2 border-teal-400 focus:border-teal-600"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-sm font-semibold">Quantity</Label>
                <Input
                  type="number"
                  min={0}
                  value={editQuantity || ''}
                  onChange={(e) => setEditQuantity(parseInt(e.target.value) || 0)}
                  className="border-2 border-[#e94560] focus:border-[#e94560] font-bold"
                />
              </div>
              <div>
                <Label className="text-sm font-semibold">Threshold</Label>
              <Input
                type="number"
                min={0}
                value={editThreshold || ''}
                onChange={(e) => setEditThreshold(parseInt(e.target.value) || 0)}
                className="border-2 border-orange-400 focus:border-orange-600"
              />
            </div>
            </div>

            {/* Expiry Section in Edit */}
            <div className="bg-gradient-to-r from-orange-50 to-rose-50 border-2 border-orange-300 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Timer className="h-4 w-4 text-orange-600" />
                <h3 className="font-bold text-orange-800 text-sm">Expiry Tracking</h3>
              </div>
              <div>
                <Label className="text-sm font-bold text-orange-700">Expiry Date</Label>
                <Input
                  type="date"
                  value={editExpiryDate}
                  onChange={(e) => setEditExpiryDate(e.target.value)}
                  className="border-2 border-orange-400 focus:border-orange-600 bg-white"
                />
              </div>
              {editExpiryDate && (
                <div>
                  <Label className="text-sm font-bold text-orange-700">Reminder Before Expiry</Label>
                  <div className="grid grid-cols-3 gap-2 mt-1">
                    {EXPIRY_REMINDER_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setEditExpiryReminder(opt.value)}
                        className={`flex items-center gap-1 px-2 py-1.5 rounded-lg border-2 text-[11px] font-semibold transition-all ${
                          editExpiryReminder === opt.value
                            ? `${opt.color} text-white border-transparent shadow-md`
                            : 'bg-white border-gray-300 text-gray-700 hover:border-orange-400'
                        }`}
                      >
                        <Clock className="h-3 w-3" />
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {editExpiryReminder === 'custom' && (
                    <div className="mt-2">
                      <Label className="text-sm font-bold text-violet-700">Custom Reminder Date</Label>
                      <Input
                        type="date"
                        value={editCustomReminderDate}
                        onChange={(e) => setEditCustomReminderDate(e.target.value)}
                        max={editExpiryDate}
                        className="border-2 border-violet-400 focus:border-violet-600 bg-white"
                      />
                    </div>
                  )}
                </div>
              )}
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
            <AlertDialogTitle>{confirmSave === 'edit' ? 'Update Stock Item' : 'Add Stock Item'}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmSave === 'edit'
                ? <>Update <strong className="text-foreground">{editName}</strong> (Buy: {formatCurrency(editBuying)}, Sell: {formatCurrency(editSelling)}, Qty: {editItem?.quantity || 0})?</>
                : <>Add <strong className="text-foreground">{addName}</strong> (Buy: {formatCurrency(addBuying)}, Sell: {formatCurrency(addSelling)}, Qty: {addQty})?</>
              }
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmSave === 'edit' ? handleEditSave : handleAddStock}
              className="bg-[#e94560] hover:bg-[#d63850]"
            >
              {confirmSave === 'edit' ? 'Update' : 'Add Item'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Add Quantity Modal */}
      <Dialog open={!!addQtyItem} onOpenChange={(open) => !open && setAddQtyItem(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-700">
              <Plus className="h-5 w-5" />
              Add Quantity
            </DialogTitle>
          </DialogHeader>
          {addQtyItem && (
            <div className="space-y-4">
              <div className="bg-emerald-50 rounded-lg p-3 border border-emerald-200">
                <p className="font-medium text-emerald-900">{addQtyItem.name}</p>
                <p className="text-sm text-emerald-700">Current quantity: <span className="font-bold">{addQtyItem.quantity}</span></p>
              </div>
              <div>
                <Label className="text-sm font-semibold">Additional Quantity</Label>
                <Input
                  type="number"
                  min={0}
                  value={additionalQty || ''}
                  onChange={(e) => setAdditionalQty(parseInt(e.target.value) || 0)}
                  autoFocus
                  className="border-2 border-emerald-400 focus:border-emerald-600"
                />
              </div>
              {additionalQty > 0 && (
                <div className="bg-blue-50 rounded-lg p-3 border border-blue-200">
                  <p className="text-sm text-blue-700">
                    New total: <span className="font-bold text-blue-800">{addQtyItem.quantity + additionalQty}</span>
                  </p>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddQtyItem(null)}>Cancel</Button>
            <Button className="bg-emerald-600 hover:bg-emerald-700" onClick={handleAddQuantity} disabled={saving}>
              {saving ? 'Adding...' : 'Add Quantity'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Stock History Modal — Two Tabs */}
      <Dialog open={!!historyItem} onOpenChange={(open) => !open && setHistoryItem(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-indigo-700">
              <History className="h-5 w-5" />
              Stock History — {historyItem?.name}
            </DialogTitle>
          </DialogHeader>

          {/* Tab Buttons */}
          <div className="flex items-center gap-2 mt-1">
            <Button
              size="sm"
              className={`text-xs font-bold transition-all ${
                historyTab === 'quantity'
                  ? 'bg-[#e94560] text-white shadow-md'
                  : 'bg-white text-gray-600 border-2 border-gray-300 hover:border-gray-400'
              }`}
              onClick={() => setHistoryTab('quantity')}
            >
              <TrendingUp className="h-3.5 w-3.5 mr-1" />
              Quantity History ({quantityHistory.length})
            </Button>
            <Button
              size="sm"
              className={`text-xs font-bold transition-all ${
                historyTab === 'edited'
                  ? 'bg-[#e94560] text-white shadow-md'
                  : 'bg-white text-gray-600 border-2 border-gray-300 hover:border-gray-400'
              }`}
              onClick={() => setHistoryTab('edited')}
            >
              <Pencil className="h-3.5 w-3.5 mr-1" />
              Edited History ({editedHistory.length})
            </Button>
          </div>

          {/* Date Filter */}
          <div className="flex gap-2">
            <Input
              type="date"
              value={historyDateFrom}
              onChange={(e) => setHistoryDateFrom(e.target.value)}
              className="flex-1"
              placeholder="Filter from date..."
            />
            <Button variant="outline" size="sm" onClick={() => historyItem && fetchHistory(historyItem)}>
              Filter
            </Button>
          </div>

          {/* Tab Content */}
          {historyLoading ? (
            <div className="space-y-2">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : historyTab === 'quantity' ? (
            /* Quantity History Tab */
            quantityHistory.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mb-3">
                  <PackageX className="h-6 w-6 text-gray-400" />
                </div>
                <p className="text-sm text-muted-foreground">No quantity history found</p>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-72 overflow-y-auto custom-scrollbar rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="bg-gray-100 text-gray-800 font-bold text-xs uppercase tracking-wider sticky top-0">Date</TableHead>
                      <TableHead className="bg-gray-100 text-gray-800 font-bold text-xs uppercase tracking-wider sticky top-0">Action</TableHead>
                      <TableHead className="bg-gray-100 text-gray-800 font-bold text-xs uppercase tracking-wider text-center sticky top-0">Quantity</TableHead>
                      <TableHead className="bg-gray-100 text-gray-800 font-bold text-xs uppercase tracking-wider sticky top-0">Details</TableHead>
                      <TableHead className="bg-gray-100 text-gray-800 font-bold text-xs uppercase tracking-wider sticky top-0">Edited By</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {quantityHistory.map((h) => (
                      <TableRow key={h.id} className="hover:bg-gray-50">
                        <TableCell className="py-2 text-xs text-gray-600 whitespace-nowrap">{formatDateTime(h.date)}</TableCell>
                        <TableCell className="py-2">
                          <Badge className={
                            h.action === 'addition' ? 'bg-emerald-100 text-emerald-800 text-xs font-semibold' :
                            h.action === 'sale' ? 'bg-blue-100 text-blue-800 text-xs font-semibold' :
                            'bg-amber-100 text-amber-800 text-xs font-semibold'
                          }>
                            {h.action === 'addition' ? 'Addition' : h.action === 'sale' ? 'Sale' : 'Return'}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-2 text-center">
                          <span className={`font-bold text-sm ${
                            h.action === 'sale' ? 'text-red-600' : 'text-emerald-600'
                          }`}>
                            {h.action === 'sale' ? `-${h.quantity}` : `+${h.quantity}`}
                          </span>
                        </TableCell>
                        <TableCell className="py-2 text-xs text-gray-600">{h.details}</TableCell>
                        <TableCell className="py-2">
                          {h.editedByName ? (
                            <div className="flex items-center gap-1">
                              <User className="h-3 w-3 text-gray-400" />
                              <span className="text-xs text-gray-700 font-medium">{h.editedByName}</span>
                            </div>
                          ) : (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )
          ) : (
            /* Edited History Tab */
            editedHistory.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mb-3">
                  <PackageX className="h-6 w-6 text-gray-400" />
                </div>
                <p className="text-sm text-muted-foreground">No edit history found</p>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-72 overflow-y-auto custom-scrollbar rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="bg-gray-100 text-gray-800 font-bold text-xs uppercase tracking-wider sticky top-0">Date</TableHead>
                      <TableHead className="bg-gray-100 text-gray-800 font-bold text-xs uppercase tracking-wider sticky top-0">Field Changed</TableHead>
                      <TableHead className="bg-red-100 text-red-800 font-bold text-xs uppercase tracking-wider sticky top-0">Before</TableHead>
                      <TableHead className="bg-emerald-100 text-emerald-800 font-bold text-xs uppercase tracking-wider sticky top-0">After</TableHead>
                      <TableHead className="bg-gray-100 text-gray-800 font-bold text-xs uppercase tracking-wider sticky top-0">Edited By</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {editedHistory.map((h) => {
                      const changes = getEditChanges(h)
                      return changes.length === 0 ? (
                        <TableRow key={h.id} className="hover:bg-gray-50">
                          <TableCell className="py-2 text-xs text-gray-600 whitespace-nowrap">{formatDateTime(h.date)}</TableCell>
                          <TableCell className="py-2 text-xs text-gray-400" colSpan={3}>No field changes recorded</TableCell>
                          <TableCell className="py-2">
                            {h.editedByName ? (
                              <div className="flex items-center gap-1">
                                <User className="h-3 w-3 text-gray-400" />
                                <span className="text-xs text-gray-700 font-medium">{h.editedByName}</span>
                              </div>
                            ) : (
                              <span className="text-xs text-gray-400">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ) : (
                        changes.map((change, idx) => (
                          <TableRow key={`${h.id}-${idx}`} className="hover:bg-gray-50">
                            {idx === 0 ? (
                              <TableCell className="py-2 text-xs text-gray-600 whitespace-nowrap" rowSpan={changes.length}>
                                {formatDateTime(h.date)}
                              </TableCell>
                            ) : null}
                            <TableCell className="py-2">
                              <Badge className="bg-gray-100 text-gray-800 text-xs font-semibold">{change.label}</Badge>
                            </TableCell>
                            <TableCell className="py-2">
                              <span className="text-red-600 line-through text-xs font-mono">{change.before}</span>
                            </TableCell>
                            <TableCell className="py-2">
                              <span className="text-emerald-600 font-bold text-xs font-mono">{change.after}</span>
                            </TableCell>
                            {idx === 0 ? (
                              <TableCell className="py-2" rowSpan={changes.length}>
                                {h.editedByName ? (
                                  <div className="flex items-center gap-1">
                                    <User className="h-3 w-3 text-gray-400" />
                                    <span className="text-xs text-gray-700 font-medium">{h.editedByName}</span>
                                  </div>
                                ) : (
                                  <span className="text-xs text-gray-400">—</span>
                                )}
                              </TableCell>
                            ) : null}
                          </TableRow>
                        ))
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            )
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
