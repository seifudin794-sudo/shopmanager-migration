'use client'

import { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency, formatDate } from '@/lib/auth'
import type { AccountBalances, EditHistoryRecord } from '@/lib/types'
import { getBal } from '@/lib/account-utils'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Truck, Plus, Pencil, Trash2, ArrowLeft, X, Package,
  Banknote, Smartphone, Landmark, Calendar, ChevronDown,
  AlertCircle, History, FileUp, Upload, FileText, Clock,
  Download,
} from 'lucide-react'
import { toast } from 'sonner'
import { getDateRange, periodOptions, periodLabels, type PeriodOption, todayStr } from '@/lib/date-utils'

// ─── Types ───

interface PurchaseItem {
  name: string
  qty: number
  totalPrice: number
}

interface ItemPayment {
  paidFrom: string // cash, mpesa, bank
  amount: number
}

interface StockPurchaseRecord {
  id: string
  shopId: string
  purchaseDate: string
  deadline: string | null
  supplierName: string
  items: string // JSON array of PurchaseItem
  itemsTotalAmount: number
  itemsPayments: string // JSON array of ItemPayment
  itemsAmountPaid: number
  itemsBalance: number
  itemsPaymentStatus: string
  invoiceReceipt: string
  shippingReceipt?: string
  shippingCostName: string
  shippingCostAmount: number
  shippingCostPaidFrom: string
  shippingCostAmountPaid: number
  shippingCostBalance: number
  shippingPaymentStatus: string
  recordedBy: string
  recordedByName: string
  createdAt: string
  updatedAt: string
  editHistory?: EditHistoryRecord[]
  payments?: StockPurchasePaymentRecord[]
}

interface StockPurchasePaymentRecord {
  id: string
  paymentType: string
  amount: number
  paymentMode: string
  date: string
}

/* ─── Period helpers (from @/lib/date-utils) ─── */

// ─── Helpers ───

function parseJSON<T>(json: string, fallback: T): T {
  try { return JSON.parse(json || '[]') as T } catch { return fallback }
}

function paymentStatusBadge(status: string) {
  switch (status) {
    case 'paid': return { label: 'Paid', bg: 'bg-emerald-100 text-emerald-800', border: '#10b981' }
    case 'partial': return { label: 'Partial', bg: 'bg-amber-100 text-amber-800', border: '#f59e0b' }
    default: return { label: 'Unpaid', bg: 'bg-red-100 text-red-800', border: '#ef4444' }
  }
}

function paidFromLabel(account: string): string {
  switch (account) {
    case 'mpesa': return 'M-Pesa'
    case 'bank': return 'Bank'
    case 'cash': return 'Cash'
    default: return account
  }
}

function paidFromIcon(account: string) {
  switch (account) {
    case 'cash': return <Banknote className="h-3.5 w-3.5 text-emerald-600" />
    case 'mpesa': return <Smartphone className="h-3.5 w-3.5 text-blue-600" />
    case 'bank': return <Landmark className="h-3.5 w-3.5 text-purple-600" />
    default: return null
  }
}

// ─── Component ───

export function StockPurchases() {
  const { currentShop, hasPermission, user, setShopPage } = useAppStore()
  const shopId = currentShop?.id || user?.shopId
  const shopName = currentShop?.name || 'Shop'

  // Data
  const [purchases, setPurchases] = useState<StockPurchaseRecord[]>([])
  const [accountBalances, setAccountBalances] = useState<AccountBalances | null>(null)
  const [loading, setLoading] = useState(true)

  // Form toggle
  const [showAddForm, setShowAddForm] = useState(false)
  const [addFormMode, setAddFormMode] = useState<'full' | 'stock_only' | 'shipping_only' | null>(null)

  // Filters
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodOption>('today')
  const [periodDropdownOpen, setPeriodDropdownOpen] = useState(false)
  const [customDateFrom, setCustomDateFrom] = useState('')
  const [customDateTo, setCustomDateTo] = useState('')
  const [computedDateFrom, setComputedDateFrom] = useState('')
  const [computedDateTo, setComputedDateTo] = useState('')
  const [userFilter, setUserFilter] = useState('all')
  const periodDropdownRef = useRef<HTMLDivElement>(null)

  // Add form fields
  const [addPurchaseDate, setAddPurchaseDate] = useState(todayStr())
  const [addDeadline, setAddDeadline] = useState('')
  const [addSupplierName, setAddSupplierName] = useState('')
  const [addItems, setAddItems] = useState<PurchaseItem[]>([{ name: '', qty: 1, totalPrice: 0 }])
  const [addItemsPayments, setAddItemsPayments] = useState<ItemPayment[]>([{ paidFrom: 'cash', amount: 0 }])
  const [addInvoiceReceipt, setAddInvoiceReceipt] = useState('')
  const [addShippingCostName, setAddShippingCostName] = useState('')
  const [addShippingCostAmount, setAddShippingCostAmount] = useState(0)
  const [addShippingPaidFrom, setAddShippingPaidFrom] = useState('cash')
  const [addShippingAmountPaid, setAddShippingAmountPaid] = useState(0)
  const [addShippingReceipt, setAddShippingReceipt] = useState('')
  const [uploadingFile, setUploadingFile] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirmSave, setConfirmSave] = useState(false)

  // Edit dialog
  const [editPurchase, setEditPurchase] = useState<StockPurchaseRecord | null>(null)
  const [editSection, setEditSection] = useState<'items' | 'shipping'>('items')
  const [editPurchaseDate, setEditPurchaseDate] = useState('')
  const [editDeadline, setEditDeadline] = useState('')
  const [editSupplierName, setEditSupplierName] = useState('')
  const [editItems, setEditItems] = useState<PurchaseItem[]>([{ name: '', qty: 1, totalPrice: 0 }])
  const [editItemsPayments, setEditItemsPayments] = useState<ItemPayment[]>([{ paidFrom: 'cash', amount: 0 }])
  const [editInvoiceReceipt, setEditInvoiceReceipt] = useState('')
  const [editShippingCostName, setEditShippingCostName] = useState('')
  const [editShippingCostAmount, setEditShippingCostAmount] = useState(0)
  const [editShippingPaidFrom, setEditShippingPaidFrom] = useState('cash')
  const [editShippingAmountPaid, setEditShippingAmountPaid] = useState(0)
  const [editUploadingFile, setEditUploadingFile] = useState(false)

  // Delete dialog
  const [deleteTarget, setDeleteTarget] = useState<StockPurchaseRecord | null>(null)

  // Receipt preview dialog
  const [receiptPreviewOpen, setReceiptPreviewOpen] = useState(false)
  const [receiptPreviewType, setReceiptPreviewType] = useState<'invoice' | 'shipping'>('invoice')
  const [receiptPreviewPath, setReceiptPreviewPath] = useState('')

  // History dialog
  const [historyTarget, setHistoryTarget] = useState<StockPurchaseRecord | null>(null)
  const [historyRecords, setHistoryRecords] = useState<EditHistoryRecord[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)

  const canAdd = hasPermission('add_product') || hasPermission('receive_stock')
  const canEdit = hasPermission('edit_product') || hasPermission('receive_stock')
  const canDelete = hasPermission('delete_product')

  // ─── Computed: add form ───
  const addItemsTotal = useMemo(() => addItems.reduce((s, i) => s + (Number(i.totalPrice) || 0), 0), [addItems])
  const addItemsPaid = useMemo(() => addItemsPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0), [addItemsPayments])
  const addItemsBalance = useMemo(() => addItemsTotal - addItemsPaid, [addItemsTotal, addItemsPaid])
  const addItemsStatus = useMemo(() => {
    if (addItemsPaid >= addItemsTotal && addItemsTotal > 0) return 'paid'
    if (addItemsPaid > 0) return 'partial'
    return 'unpaid'
  }, [addItemsPaid, addItemsTotal])
  const addShippingBalance = useMemo(() => addShippingCostAmount - addShippingAmountPaid, [addShippingCostAmount, addShippingAmountPaid])
  const addShippingStatus = useMemo(() => {
    if (addShippingAmountPaid >= addShippingCostAmount && addShippingCostAmount > 0) return 'paid'
    if (addShippingAmountPaid > 0) return 'partial'
    return 'unpaid'
  }, [addShippingAmountPaid, addShippingCostAmount])

  // ─── Computed: edit purchase type (for badge display) ───
  const editPurchaseType = useMemo(() => {
    if (!editPurchase) return 'items' as const
    const hasItems = editPurchase.itemsTotalAmount > 0
    const hasShipping = editPurchase.shippingCostAmount > 0
    if (hasItems && hasShipping) return 'full' as const
    if (hasItems && !hasShipping) return 'items' as const
    if (!hasItems && hasShipping) return 'shipping' as const
    return 'items' as const
  }, [editPurchase])

  // ─── Computed: edit form ───
  const editItemsTotal = useMemo(() => editItems.reduce((s, i) => s + (Number(i.totalPrice) || 0), 0), [editItems])
  const editItemsPaid = useMemo(() => editItemsPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0), [editItemsPayments])
  const editItemsBalance = useMemo(() => editItemsTotal - editItemsPaid, [editItemsTotal, editItemsPaid])
  const editItemsStatus = useMemo(() => {
    if (editItemsPaid >= editItemsTotal && editItemsTotal > 0) return 'paid'
    if (editItemsPaid > 0) return 'partial'
    return 'unpaid'
  }, [editItemsPaid, editItemsTotal])
  const editShippingBalance = useMemo(() => editShippingCostAmount - editShippingAmountPaid, [editShippingCostAmount, editShippingAmountPaid])
  const editShippingStatus = useMemo(() => {
    if (editShippingAmountPaid >= editShippingCostAmount && editShippingCostAmount > 0) return 'paid'
    if (editShippingAmountPaid > 0) return 'partial'
    return 'unpaid'
  }, [editShippingAmountPaid, editShippingCostAmount])

  // ─── Unique users from purchases for filter ───
  const uniqueUsers = useMemo(() => {
    const userMap = new Map<string, string>()
    purchases.forEach((p) => {
      if (p.recordedBy && p.recordedByName) {
        userMap.set(p.recordedBy, p.recordedByName)
      }
    })
    return Array.from(userMap.entries()).map(([id, name]) => ({ id, name }))
  }, [purchases])

  // ─── Compute date range ───
  useEffect(() => {
    const range = getDateRange(selectedPeriod, customDateFrom, customDateTo)
    setComputedDateFrom(range.dateFrom)
    setComputedDateTo(range.dateTo)
  }, [selectedPeriod, customDateFrom, customDateTo])

  // ─── Close period dropdown on outside click ───
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (periodDropdownRef.current && !periodDropdownRef.current.contains(e.target as Node)) setPeriodDropdownOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // ─── Fetch purchases ───
  const fetchPurchases = useCallback(async () => {
    if (!shopId) return
    setLoading(true)
    try {
      const params = new URLSearchParams({ shopId })
      if (computedDateFrom) params.set('dateFrom', computedDateFrom)
      if (computedDateTo) params.set('dateTo', computedDateTo)
      const res = await fetch(`/api/shop/stock-purchases?${params}`)
      if (res.ok) {
        const json = await res.json()
        setPurchases(json.data || [])
      }
    } catch {
      // ignore
    } finally {
      setLoading(false)
    }
  }, [shopId, computedDateFrom, computedDateTo])

  // ─── Fetch account balances ───
  const fetchAccountBalances = useCallback(async () => {
    if (!shopId) return
    try {
      const res = await fetch(`/api/shop/accounts-balances?shopId=${shopId}`)
      if (res.ok) {
        const json = await res.json()
        const d = json.data
        setAccountBalances({
          cashBalance: d.cashBalance || 0,
          mpesaBalance: d.mpesaBalance || 0,
          bankBalance: d.bankBalance || 0,
        })
      }
    } catch {
      // ignore
    }
  }, [shopId])

  useEffect(() => {
    fetchPurchases()
    fetchAccountBalances()
  }, [fetchPurchases, fetchAccountBalances])

  // ─── File upload handler ───
  const handleFileUpload = async (file: File, isEdit = false): Promise<string | null> => {
    // Validate file type
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf']
    if (!allowedTypes.includes(file.type)) {
      toast.error('Only image and PDF files are allowed')
      return null
    }
    if (isEdit) setEditUploadingFile(true)
    else setUploadingFile(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const res = await fetch('/api/shop/upload', {
        method: 'POST',
        body: formData,
      })
      if (res.ok) {
        const json = await res.json()
        return json.data?.filePath || json.filePath || ''
      }
      toast.error('File upload failed')
      return null
    } catch {
      toast.error('File upload failed')
      return null
    } finally {
      if (isEdit) setEditUploadingFile(false)
      else setUploadingFile(false)
    }
  }

  // ─── Add form: item handlers ───
  const addAddItem = () => setAddItems([...addItems, { name: '', qty: 1, totalPrice: 0 }])
  const removeAddItem = (idx: number) => { if (addItems.length <= 1) return; setAddItems(addItems.filter((_, i) => i !== idx)) }
  const updateAddItem = (idx: number, field: keyof PurchaseItem, value: string | number) => {
    const updated = [...addItems]
    const item = { ...updated[idx] }
    if (field === 'name') item.name = value as string
    else if (field === 'qty') item.qty = Math.max(1, Number(value) || 0)
    else if (field === 'totalPrice') item.totalPrice = Math.max(0, Number(value) || 0)
    updated[idx] = item
    setAddItems(updated)
  }

  // ─── Add form: payment handlers ───
  const addAddPayment = () => setAddItemsPayments([...addItemsPayments, { paidFrom: 'cash', amount: 0 }])
  const removeAddPayment = (idx: number) => { if (addItemsPayments.length <= 1) return; setAddItemsPayments(addItemsPayments.filter((_, i) => i !== idx)) }
  const updateAddPayment = (idx: number, field: keyof ItemPayment, value: string | number) => {
    const updated = [...addItemsPayments]
    const payment = { ...updated[idx] }
    if (field === 'paidFrom') payment.paidFrom = value as string
    else if (field === 'amount') payment.amount = Math.max(0, Number(value) || 0)
    updated[idx] = payment
    setAddItemsPayments(updated)
  }

  // ─── Reset add form ───
  const resetAddForm = () => {
    setAddFormMode(null)
    setAddPurchaseDate(todayStr())
    setAddDeadline('')
    setAddSupplierName('')
    setAddItems([{ name: '', qty: 1, totalPrice: 0 }])
    setAddItemsPayments([{ paidFrom: 'cash', amount: 0 }])
    setAddInvoiceReceipt('')
    setAddShippingCostName('')
    setAddShippingCostAmount(0)
    setAddShippingPaidFrom('cash')
    setAddShippingAmountPaid(0)
    setAddShippingReceipt('')
  }

  // ─── Validate balance for payments ───
  const validatePayments = (payments: ItemPayment[]): boolean => {
    const accountTotals: Record<string, number> = {}
    payments.forEach((p) => {
      if (p.amount > 0) {
        accountTotals[p.paidFrom] = (accountTotals[p.paidFrom] || 0) + p.amount
      }
    })
    for (const [account, total] of Object.entries(accountTotals)) {
      if (total > getBal(account, accountBalances)) {
        toast.error(`Insufficient ${paidFromLabel(account)} balance. Available: ${formatCurrency(getBal(account, accountBalances))}`)
        return false
      }
    }
    return true
  }

  const validateSinglePayment = (account: string, amount: number): boolean => {
    if (amount > 0 && amount > getBal(account, accountBalances)) {
      toast.error(`Insufficient ${paidFromLabel(account)} balance. Available: ${formatCurrency(getBal(account, accountBalances))}`)
      return false
    }
    return true
  }

  // ─── Validate add form ───
  const validateAddForm = (): string[] => {
    const errors: string[] = []
    if (!addSupplierName.trim()) errors.push(addFormMode === 'shipping_only' ? 'Carrier name' : 'Supplier name')
    if (!addPurchaseDate) errors.push('Purchase date')
    if (addFormMode !== 'shipping_only') {
      const validItems = addItems.filter((i) => i.name.trim() && i.qty > 0 && i.totalPrice > 0)
      if (validItems.length === 0) errors.push('At least one item with name, quantity, and total price')
    }
    return errors
  }

  const handleSaveRequest = () => {
    const errors = validateAddForm()
    if (errors.length > 0) {
      toast.error(`Missing required fields: ${errors.join(', ')}`)
      return
    }
    if (addFormMode !== 'shipping_only') {
      if (!validatePayments(addItemsPayments)) return
    }
    if (addFormMode !== 'stock_only' && addShippingCostAmount > 0) {
      if (!validateSinglePayment(addShippingPaidFrom, addShippingAmountPaid)) return
    }
    setConfirmSave(true)
  }

  // ─── Handle save (add) ───
  const handleSave = async () => {
    setConfirmSave(false)
    if (!addSupplierName.trim()) { toast.error(addFormMode === 'shipping_only' ? 'Carrier name is required' : 'Supplier name is required'); return }
    if (!addPurchaseDate) { toast.error('Purchase date is required'); return }

    const isShippingOnly = addFormMode === 'shipping_only'
    const isStockOnly = addFormMode === 'stock_only'

    // Validate items (not for shipping_only)
    if (!isShippingOnly) {
      const validItems = addItems.filter((i) => i.name.trim() && i.qty > 0 && i.totalPrice > 0)
      if (validItems.length === 0) { toast.error('Add at least one item with name, quantity, and total price'); return }
    }

    // Validate shipping (not for stock_only)
    if (!isStockOnly) {
      if (addShippingCostAmount > 0 && !validateSinglePayment(addShippingPaidFrom, addShippingAmountPaid)) return
    }

    // Validate item payments (not for shipping_only)
    if (!isShippingOnly) {
      if (!validatePayments(addItemsPayments)) return
    }

    if (!shopId) return
    setSaving(true)
    try {
      const validItems = addItems.filter((i) => i.name.trim() && i.qty > 0 && i.totalPrice > 0)
      const res = await fetch('/api/shop/stock-purchases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId,
          purchaseDate: addPurchaseDate,
          deadline: addDeadline || null,
          supplierName: addSupplierName.trim(),
          items: isShippingOnly ? [] : validItems.map((i) => ({ name: i.name.trim(), qty: i.qty, totalPrice: i.totalPrice })),
          itemsPayments: isShippingOnly ? [] : addItemsPayments.filter((p) => p.amount > 0),
          invoiceReceipt: isShippingOnly ? '' : addInvoiceReceipt,
          shippingCostName: isStockOnly ? '' : addShippingCostName.trim(),
          shippingCostAmount: isStockOnly ? 0 : addShippingCostAmount,
          shippingCostPaidFrom: isStockOnly ? 'cash' : addShippingPaidFrom,
          shippingCostAmountPaid: isStockOnly ? 0 : addShippingAmountPaid,
          shippingReceipt: addFormMode === 'full' ? addShippingReceipt : addFormMode === 'shipping_only' ? addInvoiceReceipt : '',
          recordedBy: user?.id,
          recordedByName: user?.fullName || user?.username,
        }),
      })
      if (res.ok) {
        toast.success('Stock purchase recorded successfully')
        setShowAddForm(false)
        resetAddForm()
        fetchPurchases()
        fetchAccountBalances()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to record purchase')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  // ─── Edit: open dialog ───
  const handleEditOpen = (purchase: StockPurchaseRecord, section: 'items' | 'shipping' = 'items') => {
    setEditPurchase(purchase)
    setEditSection(section)
    setEditPurchaseDate(purchase.purchaseDate ? purchase.purchaseDate.split('T')[0] : '')
    setEditDeadline(purchase.deadline ? purchase.deadline.split('T')[0] : '')
    setEditSupplierName(purchase.supplierName)
    setEditItems(parseJSON<PurchaseItem[]>(purchase.items, [{ name: '', qty: 1, totalPrice: 0 }]))
    setEditItemsPayments(parseJSON<ItemPayment[]>(purchase.itemsPayments, [{ paidFrom: 'cash', amount: 0 }]))
    if (parseJSON<ItemPayment[]>(purchase.itemsPayments, []).length === 0) {
      setEditItemsPayments([{ paidFrom: 'cash', amount: 0 }])
    }
    setEditInvoiceReceipt(purchase.invoiceReceipt || '')
    setEditShippingCostName(purchase.shippingCostName || '')
    setEditShippingCostAmount(purchase.shippingCostAmount || 0)
    setEditShippingPaidFrom(purchase.shippingCostPaidFrom || 'cash')
    setEditShippingAmountPaid(purchase.shippingCostAmountPaid || 0)
  }

  // ─── Edit: item handlers ───
  const addEditItem = () => setEditItems([...editItems, { name: '', qty: 1, totalPrice: 0 }])
  const removeEditItem = (idx: number) => { if (editItems.length <= 1) return; setEditItems(editItems.filter((_, i) => i !== idx)) }
  const updateEditItem = (idx: number, field: keyof PurchaseItem, value: string | number) => {
    const updated = [...editItems]
    const item = { ...updated[idx] }
    if (field === 'name') item.name = value as string
    else if (field === 'qty') item.qty = Math.max(1, Number(value) || 0)
    else if (field === 'totalPrice') item.totalPrice = Math.max(0, Number(value) || 0)
    updated[idx] = item
    setEditItems(updated)
  }

  // ─── Edit: payment handlers ───
  const addEditPayment = () => setEditItemsPayments([...editItemsPayments, { paidFrom: 'cash', amount: 0 }])
  const removeEditPayment = (idx: number) => { if (editItemsPayments.length <= 1) return; setEditItemsPayments(editItemsPayments.filter((_, i) => i !== idx)) }
  const updateEditPayment = (idx: number, field: keyof ItemPayment, value: string | number) => {
    const updated = [...editItemsPayments]
    const payment = { ...updated[idx] }
    if (field === 'paidFrom') payment.paidFrom = value as string
    else if (field === 'amount') payment.amount = Math.max(0, Number(value) || 0)
    updated[idx] = payment
    setEditItemsPayments(updated)
  }

  const handleEditSaveRequest = () => {
    if (!editPurchase) return
    const errors: string[] = []
    if (!editSupplierName.trim()) errors.push('Supplier name')
    if (editSection === 'items') {
      const validItems = editItems.filter((i) => i.name.trim() && i.qty > 0 && i.totalPrice > 0)
      if (validItems.length === 0) errors.push('At least one item')
    }
    if (errors.length > 0) {
      toast.error(`Missing required fields: ${errors.join(', ')}`)
      return
    }
    if (editSection === 'items' && !validatePayments(editItemsPayments)) return
    if (editSection === 'shipping' && editShippingCostAmount > 0 && !validateSinglePayment(editShippingPaidFrom, editShippingAmountPaid)) return
    setConfirmSave(true)
  }

  // ─── Handle save (edit) ───
  const handleEditSave = async () => {
    setConfirmSave(false)
    if (!editPurchase) return
    if (!editSupplierName.trim()) { toast.error('Supplier name is required'); return }

    // Validate based on edit section
    const hasItemsSection = editSection === 'items'
    const hasShippingSection = editSection === 'shipping'

    if (hasItemsSection) {
      const validItems = editItems.filter((i) => i.name.trim() && i.qty > 0 && i.totalPrice > 0)
      if (validItems.length === 0) { toast.error('Add at least one item'); return }
    }

    // Validate item payments
    if (hasItemsSection) {
      if (!validatePayments(editItemsPayments)) return
    }

    // Validate shipping payment
    if (hasShippingSection && editShippingCostAmount > 0 && !validateSinglePayment(editShippingPaidFrom, editShippingAmountPaid)) return

    setSaving(true)
    try {
      // Build payload based on section
      const payload: Record<string, unknown> = {
        shopId,
        purchaseDate: editPurchaseDate,
        deadline: editDeadline || null,
        supplierName: editSupplierName.trim(),
      }

      if (hasItemsSection) {
        const validItems = editItems.filter((i) => i.name.trim() && i.qty > 0 && i.totalPrice > 0)
        payload.items = validItems.map((i) => ({ name: i.name.trim(), qty: i.qty, totalPrice: i.totalPrice }))
        payload.itemsPayments = editItemsPayments.filter((p) => p.amount > 0)
        payload.invoiceReceipt = editInvoiceReceipt
      }

      if (hasShippingSection) {
        payload.shippingCostName = editShippingCostName.trim()
        payload.shippingCostAmount = editShippingCostAmount
        payload.shippingCostPaidFrom = editShippingPaidFrom
        payload.shippingCostAmountPaid = editShippingAmountPaid
      }

      payload.recordedBy = editPurchase.recordedBy
      payload.recordedByName = editPurchase.recordedByName

      const res = await fetch(`/api/shop/stock-purchases/${editPurchase.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (res.ok) {
        toast.success('Stock purchase updated successfully')
        setEditPurchase(null)
        fetchPurchases()
        fetchAccountBalances()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to update purchase')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  // ─── Handle delete ───
  const handleDelete = async () => {
    if (!deleteTarget) return
    setSaving(true)
    try {
      const res = await fetch(`/api/shop/stock-purchases/${deleteTarget.id}?shopId=${shopId}`, {
        method: 'DELETE',
      })
      if (res.ok) {
        toast.success('Stock purchase deleted')
        setDeleteTarget(null)
        fetchPurchases()
        fetchAccountBalances()
      } else {
        toast.error('Failed to delete')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  // ─── History ───
  const handleOpenHistory = async (purchase: StockPurchaseRecord) => {
    setHistoryTarget(purchase)
    setHistoryLoading(true)
    try {
      const res = await fetch(`/api/shop/stock-purchases/history?shopId=${shopId}&stockPurchaseId=${purchase.id}`)
      if (res.ok) {
        const json = await res.json()
        setHistoryRecords(json.data || [])
      }
    } catch {
      // ignore
    } finally {
      setHistoryLoading(false)
    }
  }

  // ─── Filter purchases by user ───
  const filteredPurchases = useMemo(() => {
    if (userFilter === 'all') return purchases
    return purchases.filter((p) => p.recordedBy === userFilter)
  }, [purchases, userFilter])

  // ─── Paid From Select (reused) ───
  const PaidFromSelect = ({ value, onValueChange, className }: { value: string; onValueChange: (v: string) => void; className?: string }) => (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger className={className || 'w-full'}>
        <SelectValue placeholder="Select source" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="cash">
          <span className="flex items-center gap-2"><Banknote className="h-3.5 w-3.5 text-emerald-600" /> Cash ({formatCurrency(getBal('cash', accountBalances))})</span>
        </SelectItem>
        <SelectItem value="mpesa">
          <span className="flex items-center gap-2"><Smartphone className="h-3.5 w-3.5 text-blue-600" /> M-Pesa ({formatCurrency(getBal('mpesa', accountBalances))})</span>
        </SelectItem>
        <SelectItem value="bank">
          <span className="flex items-center gap-2"><Landmark className="h-3.5 w-3.5 text-purple-600" /> Bank ({formatCurrency(getBal('bank', accountBalances))})</span>
        </SelectItem>
      </SelectContent>
    </Select>
  )

  /* ═══════════════════════════════════════════════════════════════════════ */
  /*  RENDER                                                                */
  /* ═══════════════════════════════════════════════════════════════════════ */

  return (
    <div className="min-h-screen flex flex-col p-4 lg:p-6 space-y-4">

      {/* ═══ HEADER ═══ */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setShopPage('home')} className="h-9 w-9">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Truck className="h-5 w-5 sm:h-6 sm:w-6 text-[#e94560]" />
              Stock Purchases
            </h1>
            <p className="text-sm text-muted-foreground">Shop: {shopName}</p>
          </div>
        </div>
        {canAdd && !showAddForm && (
          <div className="flex items-center gap-2 flex-wrap">
            <Button className="bg-[#e94560] hover:bg-[#d63850]" onClick={() => { setAddFormMode('full'); setShowAddForm(true) }}>
              <Plus className="h-4 w-4 mr-2" /> Add Stock Purchase
            </Button>
            <Button className="bg-blue-600 hover:bg-blue-700" onClick={() => { setAddFormMode('stock_only'); setShowAddForm(true) }}>
              <Package className="h-4 w-4 mr-2" /> Stock Only
            </Button>
            <Button className="bg-orange-500 hover:bg-orange-600" onClick={() => { setAddFormMode('shipping_only'); setShowAddForm(true) }}>
              <Truck className="h-4 w-4 mr-2" /> Shipping Only
            </Button>
          </div>
        )}
        {canAdd && showAddForm && (
          <Button className="bg-gray-600 hover:bg-gray-700" onClick={() => { setShowAddForm(false); resetAddForm() }}>
            <X className="h-4 w-4 mr-2" /> Cancel
          </Button>
        )}
      </div>

      {/* ═══ ADD STOCK PURCHASE — INLINE FORM ═══ */}
      {canAdd && showAddForm && (
        <Card className="border-0 shadow-sm overflow-hidden">
          {/* Dark header */}
          <div className="bg-[#1a1a2e] text-white px-4 py-3 flex items-center justify-between">
            <span className="text-sm font-bold flex items-center gap-2"><Plus className="h-4 w-4" /> {addFormMode === 'stock_only' ? 'Add Stock Only' : addFormMode === 'shipping_only' ? 'Add Shipping Only' : 'Add Stock Purchase'}</span>
            <Button variant="ghost" size="icon" className="h-7 w-7 text-white hover:bg-white/20" onClick={() => { setShowAddForm(false); resetAddForm() }}>
              <X className="h-4 w-4" />
            </Button>
          </div>
          <CardContent className="p-4 space-y-6">

            {/* ─── Section 1: Purchase Details ─── */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold text-[#e94560] uppercase tracking-wider flex items-center gap-2">
                <Package className="h-4 w-4 text-[#e94560]" /> Purchase Details
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs font-bold text-[#e94560] uppercase tracking-wider">Date <span className="text-red-500">*</span></Label>
                  <Input type="date" value={addPurchaseDate} onChange={(e) => setAddPurchaseDate(e.target.value)} className="mt-1 border-2 border-[#e94560] bg-[#e94560]/5 font-medium" />
                </div>
                <div>
                  <Label className="text-xs font-bold text-[#e94560] uppercase tracking-wider">Deadline</Label>
                  <Input type="date" value={addDeadline} onChange={(e) => setAddDeadline(e.target.value)} className="mt-1 border-2 border-[#e94560] bg-[#e94560]/5 font-medium" />
                </div>
                <div>
                  <Label className="text-xs font-bold text-[#e94560] uppercase tracking-wider">{addFormMode === 'shipping_only' ? 'Carrier / Shipping Company' : 'Supplier Name'} <span className="text-red-500">*</span></Label>
                  <Input value={addSupplierName} onChange={(e) => setAddSupplierName(e.target.value)} placeholder={addFormMode === 'shipping_only' ? 'e.g. G4S, DHL, ABC Transport' : 'e.g. ABC Suppliers'} className="mt-1 border-2 border-[#e94560] bg-[#e94560]/5 font-medium" />
                </div>
              </div>
            </div>

            {addFormMode !== 'shipping_only' && (
              <>
                <Separator />

                {/* ─── Section 2: Items ─── */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-blue-700 uppercase tracking-wider flex items-center gap-2">
                    <Package className="h-4 w-4 text-blue-600" /> Items
                  </h3>
                  <div className="space-y-2">
                    {/* Header row - hidden on mobile */}
                    <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-xs font-bold text-blue-700 uppercase tracking-wider px-1">
                      <span className="col-span-5">Name</span>
                      <span className="col-span-2">Quantity</span>
                      <span className="col-span-3">Total Price</span>
                      <span className="col-span-1" />
                    </div>
                    {addItems.map((item, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <div className="sm:col-span-5">
                          <Label className="sm:hidden text-xs font-bold text-blue-700 uppercase tracking-wider">Name</Label>
                          <Input placeholder="Item name" value={item.name} onChange={(e) => updateAddItem(idx, 'name', e.target.value)} className="border-2 border-blue-400 bg-blue-50/50 font-medium" />
                        </div>
                        <div className="sm:col-span-2">
                          <Label className="sm:hidden text-xs font-bold text-blue-700 uppercase tracking-wider">Quantity</Label>
                          <Input type="number" min={1} value={item.qty} onChange={(e) => updateAddItem(idx, 'qty', e.target.value)} className="border-2 border-blue-400 bg-blue-50/50 font-medium" />
                        </div>
                        <div className="sm:col-span-3">
                          <Label className="sm:hidden text-xs font-bold text-blue-700 uppercase tracking-wider">Total Price</Label>
                          <Input type="number" min={0} value={item.totalPrice || ''} onChange={(e) => updateAddItem(idx, 'totalPrice', e.target.value)} placeholder="0.00" className="border-2 border-blue-400 bg-blue-50/50 font-medium" />
                        </div>
                        <div className="sm:col-span-1 flex justify-end">
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => removeAddItem(idx)} disabled={addItems.length <= 1}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <Button variant="outline" size="sm" className="text-[#e94560] border-[#e94560]/30 hover:bg-[#e94560]/5" onClick={addAddItem}>
                    <Plus className="h-4 w-4 mr-1" /> Add Item
                  </Button>

                  {/* Items Total */}
                  <div className="bg-emerald-600 text-white rounded-lg px-4 py-2.5 flex items-center justify-between">
                    <span className="font-semibold text-sm">Items Total</span>
                    <span className="font-bold text-lg">{formatCurrency(addItemsTotal)}</span>
                  </div>
                </div>

                <Separator />

                {/* ─── Section 3: Invoice/Receipt Upload ─── */}
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide flex items-center gap-2">
                    <FileUp className="h-4 w-4 text-[#e94560]" /> Invoice / Receipt
                  </h3>
                  {addInvoiceReceipt ? (
                    <div className="flex items-center gap-3 bg-gray-50 border rounded-lg p-3">
                      <FileText className="h-5 w-5 text-gray-500 shrink-0" />
                      <span className="text-sm text-gray-700 truncate flex-1">{addInvoiceReceipt.split('/').pop()}</span>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:bg-red-50" onClick={() => setAddInvoiceReceipt('')}>
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <div>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        className="hidden"
                        id="add-invoice-upload"
                        onChange={async (e) => {
                          const file = e.target.files?.[0]
                          if (file) {
                            const path = await handleFileUpload(file)
                            if (path) setAddInvoiceReceipt(path)
                          }
                          e.target.value = ''
                        }}
                      />
                      <Button
                        variant="outline"
                        className="w-full border-dashed border-2 border-gray-300 hover:border-[#e94560] hover:bg-[#e94560]/5"
                        disabled={uploadingFile}
                        onClick={() => document.getElementById('add-invoice-upload')?.click()}
                      >
                        {uploadingFile ? (
                          <span className="flex items-center gap-2">
                            <span className="h-4 w-4 border-2 border-gray-300 border-t-[#e94560] rounded-full animate-spin" />
                            Uploading...
                          </span>
                        ) : (
                          <>
                            <Upload className="h-4 w-4 mr-2" /> Upload Invoice / Receipt (Image or PDF)
                          </>
                        )}
                      </Button>
                    </div>
                  )}
                </div>

                <Separator />

                {/* ─── Section 4: Payment for Items ─── */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-emerald-700 uppercase tracking-wider flex items-center gap-2">
                    <Banknote className="h-4 w-4 text-emerald-600" /> Payment for Items
                  </h3>
                  <div className="space-y-2">
                    {/* Header - hidden on mobile */}
                    <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-xs font-bold text-emerald-700 uppercase tracking-wider px-1">
                      <span className="col-span-6">Paid From</span>
                      <span className="col-span-4">Amount</span>
                      <span className="col-span-1" />
                    </div>
                    {addItemsPayments.map((payment, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <div className="sm:col-span-6">
                          <Label className="sm:hidden text-xs font-bold text-emerald-700 uppercase tracking-wider">Paid From</Label>
                          <PaidFromSelect value={payment.paidFrom} onValueChange={(v) => updateAddPayment(idx, 'paidFrom', v)} className="border-2 border-emerald-400 bg-emerald-50/50 font-medium" />
                        </div>
                        <div className="sm:col-span-4">
                          <Label className="sm:hidden text-xs font-bold text-emerald-700 uppercase tracking-wider">Amount</Label>
                          <Input type="number" min={0} value={payment.amount || ''} onChange={(e) => updateAddPayment(idx, 'amount', e.target.value)} placeholder="0.00" className="border-2 border-emerald-400 bg-emerald-50/50 font-medium" />
                        </div>
                        <div className="sm:col-span-1 flex justify-end">
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => removeAddPayment(idx)} disabled={addItemsPayments.length <= 1}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <Button variant="outline" size="sm" className="text-[#e94560] border-[#e94560]/30 hover:bg-[#e94560]/5" onClick={addAddPayment}>
                    <Plus className="h-4 w-4 mr-1" /> Add Payment
                  </Button>

                  {/* Payment summary */}
                  <div className="bg-gray-50 rounded-lg p-4 space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Items Total</span>
                      <span className="font-medium">{formatCurrency(addItemsTotal)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Total Items Paid</span>
                      <span className="font-medium text-emerald-700">{formatCurrency(addItemsPaid)}</span>
                    </div>
                    <Separator />
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-gray-900">Items Balance</span>
                      <div className="flex items-center gap-2">
                        <span className={`font-bold ${addItemsBalance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                          {formatCurrency(addItemsBalance)}
                        </span>
                        <Badge className={`${paymentStatusBadge(addItemsStatus).bg} text-xs`}>
                          {paymentStatusBadge(addItemsStatus).label}
                        </Badge>
                      </div>
                    </div>
                  </div>
                </div>

                <Separator />
              </>
            )}

            {addFormMode !== 'stock_only' && (
              <>
                <Separator />

                {/* ─── Section 5: Shipping & Other Costs ─── */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-orange-700 uppercase tracking-wider flex items-center gap-2">
                    <Truck className="h-4 w-4 text-orange-600" /> Shipping & Other Costs
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs font-bold text-orange-700 uppercase tracking-wider">Cost Name</Label>
                      <Input value={addShippingCostName} onChange={(e) => setAddShippingCostName(e.target.value)} placeholder="e.g. Transport" className="mt-1 border-2 border-orange-400 bg-orange-50/50 font-medium" />
                    </div>
                    <div>
                      <Label className="text-xs font-bold text-orange-700 uppercase tracking-wider">Total Amount</Label>
                      <Input type="number" min={0} value={addShippingCostAmount || ''} onChange={(e) => setAddShippingCostAmount(Math.max(0, parseFloat(e.target.value) || 0))} placeholder="0.00" className="mt-1 border-2 border-orange-400 bg-orange-50/50 font-medium" />
                    </div>
                  </div>

                  {/* Shipping Receipt Upload — only in full mode */}
                  {addFormMode === 'full' && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-2">
                        <FileUp className="h-4 w-4 text-orange-500" /> Shipping Receipt
                      </h4>
                      {addShippingReceipt ? (
                        <div className="flex items-center gap-3 bg-orange-50 border border-orange-200 rounded-lg p-3">
                          <FileText className="h-5 w-5 text-orange-500 shrink-0" />
                          <span className="text-sm text-gray-700 truncate flex-1">{addShippingReceipt.split('/').pop()}</span>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:bg-red-50" onClick={() => setAddShippingReceipt('')}>
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      ) : (
                        <div>
                          <input
                            type="file"
                            accept="image/*,.pdf"
                            className="hidden"
                            id="add-shipping-receipt-upload"
                            onChange={async (e) => {
                              const file = e.target.files?.[0]
                              if (file) {
                                const path = await handleFileUpload(file)
                                if (path) setAddShippingReceipt(path)
                              }
                              e.target.value = ''
                            }}
                          />
                          <Button
                            variant="outline"
                            className="w-full border-dashed border-2 border-orange-200 hover:border-orange-400 hover:bg-orange-50/50"
                            disabled={uploadingFile}
                            onClick={() => document.getElementById('add-shipping-receipt-upload')?.click()}
                          >
                            {uploadingFile ? (
                              <span className="flex items-center gap-2">
                                <span className="h-4 w-4 border-2 border-orange-200 border-t-orange-500 rounded-full animate-spin" />
                                Uploading...
                              </span>
                            ) : (
                              <>
                                <Upload className="h-4 w-4 mr-2" /> Upload Shipping Receipt (Image or PDF)
                              </>
                            )}
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs font-bold text-orange-700 uppercase tracking-wider">Paid From</Label>
                      <div className="mt-1"><PaidFromSelect value={addShippingPaidFrom} onValueChange={setAddShippingPaidFrom} className="border-2 border-orange-400 bg-orange-50/50 font-medium" /></div>
                    </div>
                    <div>
                      <Label className="text-xs font-bold text-orange-700 uppercase tracking-wider">Amount Paid</Label>
                      <Input type="number" min={0} value={addShippingAmountPaid || ''} onChange={(e) => setAddShippingAmountPaid(Math.max(0, parseFloat(e.target.value) || 0))} placeholder="0.00" className="mt-1 border-2 border-orange-400 bg-orange-50/50 font-medium" />
                    </div>
                  </div>

                  {/* Shipping balance summary */}
                  {addShippingCostAmount > 0 && (
                    <div className="bg-gray-50 rounded-lg p-4 space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="text-gray-600">Shipping Total</span>
                        <span className="font-medium">{formatCurrency(addShippingCostAmount)}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-gray-600">Shipping Paid</span>
                        <span className="font-medium text-emerald-700">{formatCurrency(addShippingAmountPaid)}</span>
                      </div>
                      <Separator />
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-gray-900">Shipping Balance</span>
                        <div className="flex items-center gap-2">
                          <span className={`font-bold ${addShippingBalance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                            {formatCurrency(addShippingBalance)}
                          </span>
                          <Badge className={`${paymentStatusBadge(addShippingStatus).bg} text-xs`}>
                            {paymentStatusBadge(addShippingStatus).label}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Insufficient balance warning for shipping */}
                  {addShippingCostAmount > 0 && addShippingAmountPaid > 0 && addShippingAmountPaid > getBal(addShippingPaidFrom, accountBalances) && (
                    <div className="flex items-center gap-2 p-2.5 bg-red-50 border border-red-200 rounded-lg">
                      <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                      <span className="text-sm text-red-800">Insufficient {paidFromLabel(addShippingPaidFrom)} balance. Available: <strong>{formatCurrency(getBal(addShippingPaidFrom, accountBalances))}</strong></span>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* ─── Receipt Upload for Shipping Only mode ─── */}
            {addFormMode === 'shipping_only' && (
              <>
                <Separator />

                {/* ─── Invoice/Receipt Upload ─── */}
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide flex items-center gap-2">
                    <FileUp className="h-4 w-4 text-[#e94560]" /> Receipt
                  </h3>
                  {addInvoiceReceipt ? (
                    <div className="flex items-center gap-3 bg-gray-50 border rounded-lg p-3">
                      <FileText className="h-5 w-5 text-gray-500 shrink-0" />
                      <span className="text-sm text-gray-700 truncate flex-1">{addInvoiceReceipt.split('/').pop()}</span>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:bg-red-50" onClick={() => setAddInvoiceReceipt('')}>
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <div>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        className="hidden"
                        id="add-shippingonly-receipt-upload"
                        onChange={async (e) => {
                          const file = e.target.files?.[0]
                          if (file) {
                            const path = await handleFileUpload(file)
                            if (path) setAddInvoiceReceipt(path)
                          }
                          e.target.value = ''
                        }}
                      />
                      <Button
                        variant="outline"
                        className="w-full border-dashed border-2 border-gray-300 hover:border-[#e94560] hover:bg-[#e94560]/5"
                        disabled={uploadingFile}
                        onClick={() => document.getElementById('add-shippingonly-receipt-upload')?.click()}
                      >
                        {uploadingFile ? (
                          <span className="flex items-center gap-2">
                            <span className="h-4 w-4 border-2 border-gray-300 border-t-[#e94560] rounded-full animate-spin" />
                            Uploading...
                          </span>
                        ) : (
                          <>
                            <Upload className="h-4 w-4 mr-2" /> Upload Receipt (Image or PDF)
                          </>
                        )}
                      </Button>
                    </div>
                  )}
                </div>
              </>
            )}

            <Separator />

            {/* ─── Section 6: Save ─── */}
            <div className="flex gap-3">
              <Button className="flex-1 bg-[#1a1a2e] hover:bg-[#2a2a4e] text-white" onClick={handleSaveRequest} disabled={saving || uploadingFile}>
                {saving ? (
                  <span className="flex items-center gap-2">
                    <span className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Saving...
                  </span>
                ) : addFormMode === 'stock_only' ? 'Save Stock Purchase' : addFormMode === 'shipping_only' ? 'Save Shipping Cost' : 'Save Stock Purchase'}
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => { setShowAddForm(false); resetAddForm() }}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ═══ FILTER SECTION — COLORED ═══ */}
      <Card className="border-0 shadow-sm bg-gradient-to-r from-gray-50 to-white">
        <CardContent className="p-4 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {/* PERIOD — blue tint */}
            <div className="relative" ref={periodDropdownRef}>
              <Label className="text-xs font-bold text-blue-700 mb-1 block flex items-center gap-1"><Calendar className="h-3 w-3" /> PERIOD</Label>
              <button
                type="button"
                onClick={() => setPeriodDropdownOpen(!periodDropdownOpen)}
                className="flex items-center justify-between w-full rounded-md border-2 border-blue-300 bg-blue-50/50 px-3 py-2 text-sm font-medium text-blue-900 hover:bg-blue-100/50"
              >
                <span className="truncate">{periodLabels[selectedPeriod]}</span>
                <ChevronDown className="h-4 w-4 opacity-50 shrink-0 ml-1" />
              </button>
              {periodDropdownOpen && (
                <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover text-popover-foreground shadow-md">
                  <div className="p-1 max-h-64 overflow-y-auto">
                    {periodOptions.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => { setSelectedPeriod(opt); if (opt !== 'custom') setPeriodDropdownOpen(false) }}
                        className={`w-full text-left px-3 py-2 text-sm rounded-sm hover:bg-accent hover:text-accent-foreground ${selectedPeriod === opt ? 'bg-accent text-accent-foreground font-medium' : ''}`}
                      >
                        {periodLabels[opt]}
                      </button>
                    ))}
                  </div>
                  {selectedPeriod === 'custom' && (
                    <div className="p-3 border-t space-y-2">
                      <div><Label className="text-xs">Date From</Label><Input type="date" value={customDateFrom} onChange={(e) => setCustomDateFrom(e.target.value)} className="h-8 text-sm" /></div>
                      <div><Label className="text-xs">Date To</Label><Input type="date" value={customDateTo} onChange={(e) => setCustomDateTo(e.target.value)} className="h-8 text-sm" /></div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* USER FILTER — purple tint */}
            <div>
              <Label className="text-xs font-bold text-purple-700 mb-1 block">RECORDED BY</Label>
              <Select value={userFilter} onValueChange={setUserFilter}>
                <SelectTrigger className="h-9 border-2 border-purple-300 bg-purple-50/50 text-purple-900 font-medium">
                  <SelectValue placeholder="All Users" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Users</SelectItem>
                  {uniqueUsers.map((u) => (
                    <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ═══ RECORDS TABLE ═══ */}
      <Card className="border-0 shadow-sm flex-1">
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4 space-y-3">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : filteredPurchases.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center mb-4">
                <Truck className="h-8 w-8 text-gray-400" />
              </div>
              <h3 className="text-lg font-semibold text-gray-700">No stock purchases found</h3>
              <p className="text-sm text-muted-foreground mt-1">Record your first stock purchase to get started</p>
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto custom-scrollbar">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Date</TableHead>
                    <TableHead className="text-xs">Name</TableHead>
                    <TableHead className="text-xs">Type</TableHead>
                    <TableHead className="text-xs text-center">Receipts</TableHead>
                    <TableHead className="text-xs text-right">Total</TableHead>
                    <TableHead className="text-xs text-right">Paid</TableHead>
                    <TableHead className="text-xs text-right">Balance</TableHead>
                    <TableHead className="text-xs">Deadline</TableHead>
                    <TableHead className="text-xs">Status</TableHead>
                    <TableHead className="text-xs text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPurchases.map((purchase) => {
                    const itemsCfg = paymentStatusBadge(purchase.itemsPaymentStatus)
                    const hasShipping = purchase.shippingCostAmount > 0
                    const shippingCfg = paymentStatusBadge(purchase.shippingPaymentStatus)
                    const pairId = purchase.id

                    return (
                      <TableRowGroup key={pairId} itemsCfg={itemsCfg}>
                        {/* Items Row */}
                        <TableRow className="bg-[#f8fafc]" style={{ borderLeftWidth: '3px', borderLeftColor: itemsCfg.border }}>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatDate(purchase.purchaseDate)}
                          </TableCell>
                          <TableCell className="text-xs font-semibold text-gray-900">
                            {purchase.supplierName}
                          </TableCell>
                          <TableCell className="text-xs">
                            <Badge className="bg-blue-100 text-blue-800 text-[10px]">Stock Items</Badge>
                          </TableCell>
                          <TableCell className="text-xs text-center">
                            <div className="flex items-center gap-1 justify-center">
                              {purchase.invoiceReceipt && (
                                <Button variant="ghost" size="icon" className="h-6 w-6 text-blue-600 hover:bg-blue-50" title="Invoice Receipt" onClick={() => { setReceiptPreviewType('invoice'); setReceiptPreviewPath(purchase.invoiceReceipt); setReceiptPreviewOpen(true) }}>
                                  <FileText className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              {purchase.shippingReceipt && (
                                <Button variant="ghost" size="icon" className="h-6 w-6 text-orange-600 hover:bg-orange-50" title="Shipping Receipt" onClick={() => { setReceiptPreviewType('shipping'); setReceiptPreviewPath(purchase.shippingReceipt ?? ''); setReceiptPreviewOpen(true) }}>
                                  <Truck className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-right font-medium">
                            {formatCurrency(purchase.itemsTotalAmount)}
                          </TableCell>
                          <TableCell className="text-xs text-right font-medium text-emerald-700">
                            {formatCurrency(purchase.itemsAmountPaid)}
                          </TableCell>
                          <TableCell className="text-xs text-right font-semibold text-red-600">
                            {formatCurrency(purchase.itemsBalance)}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {purchase.deadline ? formatDate(purchase.deadline) : '—'}
                          </TableCell>
                          <TableCell className="text-xs">
                            <Badge className={`${itemsCfg.bg} text-[10px]`}>{itemsCfg.label}</Badge>
                          </TableCell>
                          <TableCell className="text-xs text-right">
                            <div className="flex gap-1 justify-end">
                              {canEdit && (
                                <Button variant="ghost" size="icon" className="h-7 w-7" title="Edit Items" onClick={() => handleEditOpen(purchase, 'items')}>
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              {canDelete && (
                                <Button variant="ghost" size="icon" className="h-7 w-7" title="Delete" onClick={() => setDeleteTarget(purchase)}>
                                  <Trash2 className="h-3.5 w-3.5 text-red-500" />
                                </Button>
                              )}
                              <Button variant="ghost" size="icon" className="h-7 w-7" title="History" onClick={() => handleOpenHistory(purchase)}>
                                <History className="h-3.5 w-3.5 text-gray-500" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>

                        {/* Shipping Row — only if shipping cost exists */}
                        {hasShipping && (
                          <TableRow className="bg-[#fef7f0]" style={{ borderLeftWidth: '3px', borderLeftColor: shippingCfg.border }}>
                            <TableCell className="text-xs text-muted-foreground">
                              {formatDate(purchase.purchaseDate)}
                            </TableCell>
                            <TableCell className="text-xs font-semibold text-gray-900">
                              {purchase.shippingCostName || 'Shipping'}
                            </TableCell>
                            <TableCell className="text-xs">
                              <Badge className="bg-orange-100 text-orange-800 text-[10px]">Shipping/Other</Badge>
                            </TableCell>
                            <TableCell className="text-xs text-center">
                              <div className="flex items-center gap-1 justify-center">
                                {purchase.shippingReceipt && (
                                  <Button variant="ghost" size="icon" className="h-6 w-6 text-orange-600 hover:bg-orange-50" title="Shipping Receipt" onClick={() => { setReceiptPreviewType('shipping'); setReceiptPreviewPath(purchase.shippingReceipt ?? ''); setReceiptPreviewOpen(true) }}>
                                    <Truck className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs text-right font-medium">
                              {formatCurrency(purchase.shippingCostAmount)}
                            </TableCell>
                            <TableCell className="text-xs text-right font-medium text-emerald-700">
                              {formatCurrency(purchase.shippingCostAmountPaid)}
                            </TableCell>
                            <TableCell className="text-xs text-right font-semibold text-red-600">
                                {formatCurrency(purchase.shippingCostBalance)}
                              </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {purchase.deadline ? formatDate(purchase.deadline) : '—'}
                            </TableCell>
                            <TableCell className="text-xs">
                              <Badge className={`${shippingCfg.bg} text-[10px]`}>{shippingCfg.label}</Badge>
                            </TableCell>
                            <TableCell className="text-xs text-right">
                              <div className="flex gap-1 justify-end">
                                {canEdit && (
                                  <Button variant="ghost" size="icon" className="h-7 w-7" title="Edit Shipping" onClick={() => handleEditOpen(purchase, 'shipping')}>
                                    <Pencil className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                                {canDelete && (
                                  <Button variant="ghost" size="icon" className="h-7 w-7" title="Delete" onClick={() => setDeleteTarget(purchase)}>
                                    <Trash2 className="h-3.5 w-3.5 text-red-500" />
                                  </Button>
                                )}
                                <Button variant="ghost" size="icon" className="h-7 w-7" title="History" onClick={() => handleOpenHistory(purchase)}>
                                  <History className="h-3.5 w-3.5 text-gray-500" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </TableRowGroup>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ═══ EDIT DIALOG ═══ */}
      <Dialog open={!!editPurchase} onOpenChange={(open) => !open && setEditPurchase(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-5 w-5 text-[#e94560]" /> Edit Stock Purchase
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-6 mt-4">
            {/* Type indicator badge */}
            <div className="flex items-center gap-2">
              {editSection === 'items' && (
                <Badge className="bg-blue-500 text-white text-xs font-bold">Editing Items</Badge>
              )}
              {editSection === 'shipping' && (
                <Badge className="bg-orange-500 text-white text-xs font-bold">Editing Shipping/Other</Badge>
              )}
            </div>

            {/* Purchase Details — always shown */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold text-[#e94560] uppercase tracking-wider">Purchase Details</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs font-bold text-[#e94560] uppercase tracking-wider">Date <span className="text-red-500">*</span></Label>
                  <Input type="date" value={editPurchaseDate} onChange={(e) => setEditPurchaseDate(e.target.value)} className="mt-1 border-2 border-[#e94560] bg-[#e94560]/5 font-medium" />
                </div>
                <div>
                  <Label className="text-xs font-bold text-[#e94560] uppercase tracking-wider">Deadline</Label>
                  <Input type="date" value={editDeadline} onChange={(e) => setEditDeadline(e.target.value)} className="mt-1 border-2 border-[#e94560] bg-[#e94560]/5 font-medium" />
                </div>
                <div>
                  <Label className="text-xs font-bold text-[#e94560] uppercase tracking-wider">Supplier Name <span className="text-red-500">*</span></Label>
                  <Input value={editSupplierName} onChange={(e) => setEditSupplierName(e.target.value)} className="mt-1 border-2 border-[#e94560] bg-[#e94560]/5 font-medium" />
                </div>
              </div>
            </div>

            {editSection === 'items' && (
              <>
                <Separator />

                {/* Items */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-blue-700 uppercase tracking-wider">Items</h3>
                  <div className="space-y-2">
                    <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-xs font-bold text-blue-700 uppercase tracking-wider px-1">
                      <span className="col-span-5">Name</span>
                      <span className="col-span-2">Quantity</span>
                      <span className="col-span-3">Total Price</span>
                      <span className="col-span-1" />
                    </div>
                    {editItems.map((item, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <div className="sm:col-span-5">
                          <Input placeholder="Item name" value={item.name} onChange={(e) => updateEditItem(idx, 'name', e.target.value)} className="border-2 border-blue-400 bg-blue-50/50 font-medium" />
                        </div>
                        <div className="sm:col-span-2">
                          <Input type="number" min={1} value={item.qty} onChange={(e) => updateEditItem(idx, 'qty', e.target.value)} className="border-2 border-blue-400 bg-blue-50/50 font-medium" />
                        </div>
                        <div className="sm:col-span-3">
                          <Input type="number" min={0} value={item.totalPrice || ''} onChange={(e) => updateEditItem(idx, 'totalPrice', e.target.value)} placeholder="0.00" className="border-2 border-blue-400 bg-blue-50/50 font-medium" />
                        </div>
                        <div className="sm:col-span-1 flex justify-end">
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => removeEditItem(idx)} disabled={editItems.length <= 1}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <Button variant="outline" size="sm" className="text-[#e94560] border-[#e94560]/30 hover:bg-[#e94560]/5" onClick={addEditItem}>
                    <Plus className="h-4 w-4 mr-1" /> Add Item
                  </Button>
                  <div className="bg-emerald-600 text-white rounded-lg px-4 py-2.5 flex items-center justify-between">
                    <span className="font-semibold text-sm">Items Total</span>
                    <span className="font-bold text-lg">{formatCurrency(editItemsTotal)}</span>
                  </div>
                </div>

                <Separator />

                {/* Invoice/Receipt Upload */}
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide flex items-center gap-2">
                    <FileUp className="h-4 w-4 text-[#e94560]" /> Invoice / Receipt
                  </h3>
                  {editInvoiceReceipt ? (
                    <div className="flex items-center gap-3 bg-gray-50 border rounded-lg p-3">
                      <FileText className="h-5 w-5 text-gray-500 shrink-0" />
                      <span className="text-sm text-gray-700 truncate flex-1">{editInvoiceReceipt.split('/').pop()}</span>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:bg-red-50" onClick={() => setEditInvoiceReceipt('')}>
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <div>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        className="hidden"
                        id="edit-invoice-upload"
                        onChange={async (e) => {
                          const file = e.target.files?.[0]
                          if (file) {
                            const path = await handleFileUpload(file, true)
                            if (path) setEditInvoiceReceipt(path)
                          }
                          e.target.value = ''
                        }}
                      />
                      <Button
                        variant="outline"
                        className="w-full border-dashed border-2 border-gray-300 hover:border-[#e94560] hover:bg-[#e94560]/5"
                        disabled={editUploadingFile}
                        onClick={() => document.getElementById('edit-invoice-upload')?.click()}
                      >
                        {editUploadingFile ? (
                          <span className="flex items-center gap-2">
                            <span className="h-4 w-4 border-2 border-gray-300 border-t-[#e94560] rounded-full animate-spin" />
                            Uploading...
                          </span>
                        ) : (
                          <>
                            <Upload className="h-4 w-4 mr-2" /> Upload Invoice / Receipt
                          </>
                        )}
                      </Button>
                    </div>
                  )}
                </div>

                <Separator />

                {/* Payment for Items */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-emerald-700 uppercase tracking-wider flex items-center gap-2">
                    <Banknote className="h-4 w-4 text-emerald-600" /> Payment for Items
                  </h3>
                  <div className="space-y-2">
                    <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-xs font-bold text-emerald-700 uppercase tracking-wider px-1">
                      <span className="col-span-6">Paid From</span>
                      <span className="col-span-4">Amount</span>
                      <span className="col-span-1" />
                    </div>
                    {editItemsPayments.map((payment, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <div className="sm:col-span-6">
                          <PaidFromSelect value={payment.paidFrom} onValueChange={(v) => updateEditPayment(idx, 'paidFrom', v)} className="border-2 border-emerald-400 bg-emerald-50/50 font-medium" />
                        </div>
                        <div className="sm:col-span-4">
                          <Input type="number" min={0} value={payment.amount || ''} onChange={(e) => updateEditPayment(idx, 'amount', e.target.value)} placeholder="0.00" className="border-2 border-emerald-400 bg-emerald-50/50 font-medium" />
                        </div>
                        <div className="sm:col-span-1 flex justify-end">
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => removeEditPayment(idx)} disabled={editItemsPayments.length <= 1}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <Button variant="outline" size="sm" className="text-[#e94560] border-[#e94560]/30 hover:bg-[#e94560]/5" onClick={addEditPayment}>
                    <Plus className="h-4 w-4 mr-1" /> Add Payment
                  </Button>

                  <div className="bg-gray-50 rounded-lg p-4 space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Items Total</span>
                      <span className="font-medium">{formatCurrency(editItemsTotal)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Total Items Paid</span>
                      <span className="font-medium text-emerald-700">{formatCurrency(editItemsPaid)}</span>
                    </div>
                    <Separator />
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-gray-900">Items Balance</span>
                      <div className="flex items-center gap-2">
                        <span className={`font-bold ${editItemsBalance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                          {formatCurrency(editItemsBalance)}
                        </span>
                        <Badge className={`${paymentStatusBadge(editItemsStatus).bg} text-xs`}>
                          {paymentStatusBadge(editItemsStatus).label}
                        </Badge>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}

            {editSection === 'shipping' && (
              <>
                <Separator />

                {/* Shipping & Other Costs */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-orange-700 uppercase tracking-wider flex items-center gap-2">
                    <Truck className="h-4 w-4 text-orange-600" /> Shipping & Other Costs
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs font-bold text-orange-700 uppercase tracking-wider">Cost Name</Label>
                      <Input value={editShippingCostName} onChange={(e) => setEditShippingCostName(e.target.value)} placeholder="e.g. Transport" className="mt-1 border-2 border-orange-400 bg-orange-50/50 font-medium" />
                    </div>
                    <div>
                      <Label className="text-xs font-bold text-orange-700 uppercase tracking-wider">Total Amount</Label>
                      <Input type="number" min={0} value={editShippingCostAmount || ''} onChange={(e) => setEditShippingCostAmount(Math.max(0, parseFloat(e.target.value) || 0))} placeholder="0.00" className="mt-1 border-2 border-orange-400 bg-orange-50/50 font-medium" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs font-bold text-orange-700 uppercase tracking-wider">Paid From</Label>
                      <div className="mt-1"><PaidFromSelect value={editShippingPaidFrom} onValueChange={setEditShippingPaidFrom} className="border-2 border-orange-400 bg-orange-50/50 font-medium" /></div>
                    </div>
                    <div>
                      <Label className="text-xs font-bold text-orange-700 uppercase tracking-wider">Amount Paid</Label>
                      <Input type="number" min={0} value={editShippingAmountPaid || ''} onChange={(e) => setEditShippingAmountPaid(Math.max(0, parseFloat(e.target.value) || 0))} placeholder="0.00" className="mt-1 border-2 border-orange-400 bg-orange-50/50 font-medium" />
                    </div>
                  </div>

                  {editShippingCostAmount > 0 && (
                    <div className="bg-gray-50 rounded-lg p-4 space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="text-gray-600">Shipping Total</span>
                        <span className="font-medium">{formatCurrency(editShippingCostAmount)}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-gray-600">Shipping Paid</span>
                        <span className="font-medium text-emerald-700">{formatCurrency(editShippingAmountPaid)}</span>
                      </div>
                      <Separator />
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-gray-900">Shipping Balance</span>
                        <div className="flex items-center gap-2">
                          <span className={`font-bold ${editShippingBalance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                            {formatCurrency(editShippingBalance)}
                          </span>
                          <Badge className={`${paymentStatusBadge(editShippingStatus).bg} text-xs`}>
                            {paymentStatusBadge(editShippingStatus).label}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            <Separator />

            {/* Save/Cancel */}
            <div className="flex gap-3">
              <Button className="flex-1 bg-[#e94560] hover:bg-[#d63850] text-white" onClick={handleEditSaveRequest} disabled={saving || editUploadingFile}>
                {saving ? (
                  <span className="flex items-center gap-2">
                    <span className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Saving...
                  </span>
                ) : 'Save Changes'}
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => setEditPurchase(null)}>Cancel</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ═══ DELETE CONFIRMATION ═══ */}
      {/* Confirm Save Dialog */}
      <AlertDialog open={confirmSave} onOpenChange={setConfirmSave}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Stock Purchase</AlertDialogTitle>
            <AlertDialogDescription>
              Record stock purchase from <strong className="text-foreground">{addSupplierName}</strong>
              {addFormMode !== 'shipping_only' && <> with items totaling <strong className="text-foreground">{formatCurrency(addItemsTotal)}</strong></>}
              {addFormMode !== 'stock_only' && addShippingCostAmount > 0 && <> plus shipping <strong className="text-foreground">{formatCurrency(addShippingCostAmount)}</strong></>}?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleSave} className="bg-[#1a1a2e] hover:bg-[#2a2a4e]">
              Confirm Purchase
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Stock Purchase</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete the stock purchase from <strong>{deleteTarget?.supplierName}</strong>? This action cannot be undone.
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

      {/* ═══ HISTORY DIALOG ═══ */}
      <Dialog open={!!historyTarget} onOpenChange={(open) => !open && setHistoryTarget(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="h-5 w-5 text-[#e94560]" /> Edit History
            </DialogTitle>
          </DialogHeader>
          {historyTarget && (
            <div className="space-y-3 mt-2">
              <div className="bg-gray-50 rounded-lg p-3 mb-3">
                <p className="font-medium text-sm">{historyTarget.supplierName}</p>
                <p className="text-xs text-muted-foreground">{formatDate(historyTarget.purchaseDate)} &middot; {formatCurrency(historyTarget.itemsTotalAmount)}</p>
              </div>
              {historyLoading ? (
                <div className="space-y-2">
                  {[...Array(3)].map((_, i) => (
                    <Skeleton key={i} className="h-16 w-full" />
                  ))}
                </div>
              ) : historyRecords.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Clock className="h-8 w-8 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">No edit history available</p>
                </div>
              ) : (
                <div className="max-h-96 overflow-y-auto custom-scrollbar space-y-3">
                  {historyRecords.map((record) => (
                    <div key={record.id} className="bg-white border rounded-lg p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">{record.editedByName}</span>
                        <span className="text-xs text-muted-foreground">{formatDate(record.date)}</span>
                      </div>
                      {record.changes && (
                        <p className="text-xs text-gray-600 bg-amber-50 rounded p-2">{record.changes}</p>
                      )}
                      {record.previousValues && (
                        <details className="text-xs">
                          <summary className="cursor-pointer text-muted-foreground hover:text-gray-700">View details</summary>
                          <div className="mt-1 space-y-1">
                            <div className="bg-red-50 rounded p-2">
                              <span className="font-medium text-red-700">Previous:</span>
                              <p className="text-red-600 mt-0.5 whitespace-pre-wrap">{record.previousValues}</p>
                            </div>
                            <div className="bg-emerald-50 rounded p-2">
                              <span className="font-medium text-emerald-700">New:</span>
                              <p className="text-emerald-600 mt-0.5 whitespace-pre-wrap">{record.newValues}</p>
                            </div>
                          </div>
                        </details>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ═══ RECEIPT PREVIEW DIALOG ═══ */}
      <Dialog open={receiptPreviewOpen} onOpenChange={(open) => !open && setReceiptPreviewOpen(false)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {receiptPreviewType === 'invoice' ? (
                <><FileText className="h-5 w-5 text-blue-600" /> Invoice Receipt</>
              ) : (
                <><Truck className="h-5 w-5 text-orange-600" /> Shipping Receipt</>
              )}
            </DialogTitle>
          </DialogHeader>
          {receiptPreviewPath && (
            <div className="space-y-4 mt-2">
              {/* Preview */}
              <div className="border rounded-lg overflow-hidden bg-gray-50 flex items-center justify-center min-h-[200px] max-h-[400px]">
                {receiptPreviewPath.toLowerCase().endsWith('.pdf') ? (
                  <div className="flex flex-col items-center gap-3 p-8 text-center">
                    <FileText className="h-12 w-12 text-orange-500 opacity-60" />
                    <p className="text-sm text-muted-foreground">PDF file — click Download to view</p>
                  </div>
                ) : (
                  <img
                    src={receiptPreviewPath}
                    alt={receiptPreviewType === 'invoice' ? 'Invoice Receipt' : 'Shipping Receipt'}
                    className="max-w-full max-h-[400px] object-contain"
                    onError={(e) => {
                      const target = e.target as HTMLImageElement
                      target.style.display = 'none'
                      target.parentElement!.innerHTML = '<div class="flex flex-col items-center gap-3 p-8 text-center"><FileText class="h-12 w-12 text-gray-400 opacity-60" /><p class="text-sm text-muted-foreground">Unable to preview this file</p></div>'
                    }}
                  />
                )}
              </div>
              {/* Download button */}
              <Button
                className="w-full bg-[#1a1a2e] hover:bg-[#2a2a4e] text-white"
                onClick={() => window.open(receiptPreviewPath, '_blank')}
              >
                <Download className="h-4 w-4 mr-2" /> Download Receipt
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ═══ FOOTER ═══ */}
      <div className="mt-auto pt-4 text-center text-xs text-muted-foreground">
        <p>Stock Purchases &middot; {shopName}</p>
      </div>
    </div>
  )
}

/* ─── TableRowGroup: just a wrapper fragment to group items+shipping rows ─── */
function TableRowGroup({ children, itemsCfg }: { children: React.ReactNode; itemsCfg: { border: string } }) {
  return <>{children}</>
}
