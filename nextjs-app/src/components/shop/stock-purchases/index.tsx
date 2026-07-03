'use client'

import { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency } from '@/lib/auth'
import type { AccountBalances, EditHistoryRecord } from '@/lib/types'
import { getBal } from '@/lib/account-utils'
import { Button } from '@/components/ui/button'
import { Truck, Plus, ArrowLeft, X, Package } from 'lucide-react'
import { toast } from 'sonner'
import { getDateRange, type PeriodOption, todayStr } from '@/lib/date-utils'

import type { PurchaseItem, ItemPayment, StockPurchaseRecord } from './types'
import { parseJSON, paidFromLabel } from './helpers'
import { AddForm } from './AddForm'
import { RecordsTable } from './RecordsTable'
import { EditDialog } from './EditDialog'
import { PurchaseDialogs } from './PurchaseDialogs'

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
  const [addItems, setAddItems] = useState<PurchaseItem[]>([{ name: '', qty: 0, totalPrice: 0 }])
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
  const [confirmEditSave, setConfirmEditSave] = useState(false)

  // Edit dialog
  const [editPurchase, setEditPurchase] = useState<StockPurchaseRecord | null>(null)
  const [editSection, setEditSection] = useState<'items' | 'shipping'>('items')
  const [editPurchaseDate, setEditPurchaseDate] = useState('')
  const [editDeadline, setEditDeadline] = useState('')
  const [editSupplierName, setEditSupplierName] = useState('')
  const [editItems, setEditItems] = useState<PurchaseItem[]>([{ name: '', qty: 0, totalPrice: 0 }])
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
  const addAddItem = () => setAddItems([...addItems, { name: '', qty: 0, totalPrice: 0 }])
  const removeAddItem = (idx: number) => { if (addItems.length <= 1) return; setAddItems(addItems.filter((_, i) => i !== idx)) }
  const updateAddItem = (idx: number, field: keyof PurchaseItem, value: string | number) => {
    const updated = [...addItems]
    const item = { ...updated[idx] }
    if (field === 'name') item.name = value as string
    else if (field === 'qty') item.qty = Math.max(0, Number(value) || 0)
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
    setAddItems([{ name: '', qty: 0, totalPrice: 0 }])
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

    if (!isShippingOnly) {
      const validItems = addItems.filter((i) => i.name.trim() && i.qty > 0 && i.totalPrice > 0)
      if (validItems.length === 0) { toast.error('Add at least one item with name, quantity, and total price'); return }
    }

    if (!isStockOnly) {
      if (addShippingCostAmount > 0 && !validateSinglePayment(addShippingPaidFrom, addShippingAmountPaid)) return
    }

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
    setEditItems(parseJSON<PurchaseItem[]>(purchase.items, [{ name: '', qty: 0, totalPrice: 0 }]))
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
  const addEditItem = () => setEditItems([...editItems, { name: '', qty: 0, totalPrice: 0 }])
  const removeEditItem = (idx: number) => { if (editItems.length <= 1) return; setEditItems(editItems.filter((_, i) => i !== idx)) }
  const updateEditItem = (idx: number, field: keyof PurchaseItem, value: string | number) => {
    const updated = [...editItems]
    const item = { ...updated[idx] }
    if (field === 'name') item.name = value as string
    else if (field === 'qty') item.qty = Math.max(0, Number(value) || 0)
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
    setConfirmEditSave(true)
  }

  // ─── Handle save (edit) ───
  const handleEditSave = async () => {
    setConfirmEditSave(false)
    if (!editPurchase) return
    if (!editSupplierName.trim()) { toast.error('Supplier name is required'); return }

    const hasItemsSection = editSection === 'items'
    const hasShippingSection = editSection === 'shipping'

    if (hasItemsSection) {
      const validItems = editItems.filter((i) => i.name.trim() && i.qty > 0 && i.totalPrice > 0)
      if (validItems.length === 0) { toast.error('Add at least one item'); return }
    }

    if (hasItemsSection) {
      if (!validatePayments(editItemsPayments)) return
    }

    if (hasShippingSection && editShippingCostAmount > 0 && !validateSinglePayment(editShippingPaidFrom, editShippingAmountPaid)) return

    setSaving(true)
    try {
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

  // ─── Receipt preview handler ───
  const handleReceiptPreview = (type: 'invoice' | 'shipping', path: string) => {
    setReceiptPreviewType(type)
    setReceiptPreviewPath(path)
    setReceiptPreviewOpen(true)
  }

  // ─── Filter purchases by user ───
  const filteredPurchases = useMemo(() => {
    if (userFilter === 'all') return purchases
    return purchases.filter((p) => p.recordedBy === userFilter)
  }, [purchases, userFilter])

  // ─── Cancel add form ───
  const cancelAddForm = () => { setShowAddForm(false); resetAddForm() }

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
          <Button className="bg-gray-600 hover:bg-gray-700" onClick={cancelAddForm}>
            <X className="h-4 w-4 mr-2" /> Cancel
          </Button>
        )}
      </div>

      {/* ═══ ADD FORM ═══ */}
      {canAdd && showAddForm && (
        <AddForm
          formMode={addFormMode}
          purchaseDate={addPurchaseDate}
          deadline={addDeadline}
          supplierName={addSupplierName}
          onPurchaseDateChange={setAddPurchaseDate}
          onDeadlineChange={setAddDeadline}
          onSupplierNameChange={setAddSupplierName}
          items={addItems}
          onUpdateItem={updateAddItem}
          onAddItem={addAddItem}
          onRemoveItem={removeAddItem}
          itemsTotal={addItemsTotal}
          invoiceReceipt={addInvoiceReceipt}
          onInvoiceReceiptChange={setAddInvoiceReceipt}
          uploadingFile={uploadingFile}
          onFileUpload={handleFileUpload}
          itemsPayments={addItemsPayments}
          onUpdatePayment={updateAddPayment}
          onAddPayment={addAddPayment}
          onRemovePayment={removeAddPayment}
          itemsPaid={addItemsPaid}
          itemsBalance={addItemsBalance}
          itemsStatus={addItemsStatus}
          shippingCostName={addShippingCostName}
          shippingPaidFrom={addShippingPaidFrom}
          shippingCostAmount={addShippingCostAmount}
          shippingAmountPaid={addShippingAmountPaid}
          onShippingCostNameChange={setAddShippingCostName}
          onShippingPaidFromChange={setAddShippingPaidFrom}
          onShippingCostAmountChange={setAddShippingCostAmount}
          onShippingAmountPaidChange={setAddShippingAmountPaid}
          shippingReceipt={addShippingReceipt}
          onShippingReceiptChange={setAddShippingReceipt}
          shippingBalance={addShippingBalance}
          shippingStatus={addShippingStatus}
          saving={saving}
          onSaveRequest={handleSaveRequest}
          onCancel={cancelAddForm}
          accountBalances={accountBalances}
        />
      )}

      {/* ═══ FILTER + RECORDS TABLE ═══ */}
      <RecordsTable
        loading={loading}
        filteredPurchases={filteredPurchases}
        canEdit={canEdit}
        canDelete={canDelete}
        onEditOpen={handleEditOpen}
        onDeleteClick={setDeleteTarget}
        onHistoryClick={handleOpenHistory}
        onReceiptPreview={handleReceiptPreview}
        selectedPeriod={selectedPeriod}
        onPeriodChange={setSelectedPeriod}
        periodDropdownOpen={periodDropdownOpen}
        onPeriodDropdownToggle={() => setPeriodDropdownOpen(v => !v)}
        customDateFrom={customDateFrom}
        onCustomDateFromChange={setCustomDateFrom}
        customDateTo={customDateTo}
        onCustomDateToChange={setCustomDateTo}
        userFilter={userFilter}
        onUserFilterChange={setUserFilter}
        uniqueUsers={uniqueUsers}
        periodDropdownRef={periodDropdownRef}
      />

      {/* ═══ EDIT DIALOG ═══ */}
      <EditDialog
        open={!!editPurchase}
        onOpenChange={(open) => !open && setEditPurchase(null)}
        editSection={editSection}
        purchaseDate={editPurchaseDate}
        deadline={editDeadline}
        supplierName={editSupplierName}
        onPurchaseDateChange={setEditPurchaseDate}
        onDeadlineChange={setEditDeadline}
        onSupplierNameChange={setEditSupplierName}
        items={editItems}
        onUpdateItem={updateEditItem}
        onAddItem={addEditItem}
        onRemoveItem={removeEditItem}
        itemsTotal={editItemsTotal}
        invoiceReceipt={editInvoiceReceipt}
        onInvoiceReceiptChange={setEditInvoiceReceipt}
        editUploadingFile={editUploadingFile}
        onFileUpload={(file) => handleFileUpload(file, true)}
        itemsPayments={editItemsPayments}
        onUpdatePayment={updateEditPayment}
        onAddPayment={addEditPayment}
        onRemovePayment={removeEditPayment}
        itemsPaid={editItemsPaid}
        itemsBalance={editItemsBalance}
        itemsStatus={editItemsStatus}
        shippingCostName={editShippingCostName}
        onShippingCostNameChange={setEditShippingCostName}
        shippingCostAmount={editShippingCostAmount}
        onShippingCostAmountChange={setEditShippingCostAmount}
        shippingPaidFrom={editShippingPaidFrom}
        onShippingPaidFromChange={setEditShippingPaidFrom}
        shippingAmountPaid={editShippingAmountPaid}
        onShippingAmountPaidChange={setEditShippingAmountPaid}
        shippingBalance={editShippingBalance}
        shippingStatus={editShippingStatus}
        saving={saving}
        onSaveRequest={handleEditSaveRequest}
        accountBalances={accountBalances}
      />

      {/* ═══ DIALOGS ═══ */}
      <PurchaseDialogs
        confirmSave={confirmSave}
        onConfirmSaveChange={setConfirmSave}
        onSave={handleSave}
        confirmEditSave={confirmEditSave}
        onConfirmEditSaveChange={setConfirmEditSave}
        onEditSave={handleEditSave}
        editSupplierName={editSupplierName}
        editSection={editSection}
        addSupplierName={addSupplierName}
        addFormMode={addFormMode}
        addItemsTotal={addItemsTotal}
        addShippingCostAmount={addShippingCostAmount}
        deleteTarget={deleteTarget}
        onDeleteTargetChange={setDeleteTarget}
        onDelete={handleDelete}
        deleting={saving}
        historyTarget={historyTarget}
        onHistoryTargetChange={setHistoryTarget}
        historyRecords={historyRecords}
        historyLoading={historyLoading}
        receiptPreviewOpen={receiptPreviewOpen}
        onReceiptPreviewChange={setReceiptPreviewOpen}
        receiptPreviewType={receiptPreviewType}
        receiptPreviewPath={receiptPreviewPath}
      />

      {/* ═══ FOOTER ═══ */}
      <div className="mt-auto pt-4 text-center text-xs text-muted-foreground">
        <p>Stock Purchases &middot; {shopName}</p>
      </div>
    </div>
  )
}