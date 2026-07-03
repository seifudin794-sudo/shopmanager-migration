'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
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
  FileText,
  Plus,
  Trash2,
  Printer,
  Save,
  X,
  Search,
  Banknote,
  ShoppingCart,
  Pencil,
  Check,
  ArrowLeft,
  Phone,
  Calendar,
  CreditCard,
  TrendingDown,
  Smartphone,
  Landmark,
  AlertCircle,
  ChevronDown,
  History,
  Clock,
  User,
} from 'lucide-react'
import { toast } from 'sonner'
import { generateReceiptPdf } from '@/lib/pdf-utils'
import { getDateRange, periodOptions, periodLabels, type PeriodOption, todayStr } from '@/lib/date-utils'

/* ─── Types ─── */

interface StockItem {
  id: string
  name: string
  buyingPrice: number
  sellingPrice: number
  quantity: number
  threshold: number
}

interface CartItem {
  stockId: string
  name: string
  unitPrice: number
  quantity: number
  totalPrice: number
  itemSource: string
}

interface ExtraCharge {
  description: string
  amount: number
  chargeType: 'cash' | 'service'
  deductFrom: string
}

interface CreditSaleRecord {
  id: string
  creditorName: string
  creditorPhone: string
  itemSource: string
  stockId: string
  itemName: string
  quantity: number
  total: number
  eachUnit: number
  extraCharges: string
  deadline: string | null
  receiptNo: string
  status: string
  balance: number
  recordedBy: string
  recordedByName: string
  date: string
  editHistory?: EditHistoryRecord[]
}

interface CashCreditRecord {
  id: string
  shopId: string
  creditorName: string
  creditorPhone: string
  amount: number
  cashDisbursements: string
  authorizedBy: string
  authorizedByName: string
  reason: string
  deadline: string | null
  receiptNo: string
  status: string
  balance: number
  recordedBy: string
  recordedByName: string
  date: string
  editHistory?: EditHistoryRecord[]
}

interface CashDisbursement {
  amount: number
  paidFrom: string
}

/* ─── Period helpers (from @/lib/date-utils) ─── */

/* ─── Helpers ─── */

function statusConfig(status: string) {
  switch (status) {
    case 'paid':
      return { label: 'Paid', bg: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500' }
    case 'partial':
      return { label: 'Partial', bg: 'bg-amber-100 text-amber-800', dot: 'bg-amber-500' }
    default:
      return { label: 'Unpaid', bg: 'bg-red-100 text-red-800', dot: 'bg-red-500' }
  }
}

const PF_LABEL: Record<string, string> = { daily_sales: 'Daily Sales', cash: 'Cash', mpesa: 'M-Pesa', bank: 'Bank' }
const PF_ICON: Record<string, React.ReactNode> = { daily_sales: <TrendingDown className="h-3.5 w-3.5 text-orange-600" />, cash: <Banknote className="h-3.5 w-3.5 text-emerald-600" />, mpesa: <Smartphone className="h-3.5 w-3.5 text-blue-600" />, bank: <Landmark className="h-3.5 w-3.5 text-purple-600" /> }

const FIELD_LABELS: Record<string, string> = {
  creditorName: 'Customer Name',
  creditorPhone: 'Phone',
  itemName: 'Item',
  quantity: 'Qty',
  total: 'Total',
  eachUnit: 'Unit Price',
  deadline: 'Deadline',
  amount: 'Amount',
  cashDisbursements: 'Payments',
  authorizedBy: 'Authorized By',
  reason: 'Reason',
  status: 'Status',
}

/* ═══════════════════════════════════════════════════════════════════════ */

export function CreditSuppliers() {
  const { currentShop, hasPermission, user, setShopPage } = useAppStore()
  const shopId = currentShop?.id || user?.shopId

  // ─── View state ───
  const [activeTab, setActiveTab] = useState<'item-credit' | 'cash-credit'>('item-credit')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  // ─── Show add form toggle ───
  const [showAddForm, setShowAddForm] = useState(false)
  const [showCashAddForm, setShowCashAddForm] = useState(false)

  // ─── Stock data ───
  const [stockItems, setStockItems] = useState<StockItem[]>([])
  const [accountBalances, setAccountBalances] = useState<AccountBalances | null>(null)

  // ─── Item Credit Form state ───
  const [creditorName, setCreditorName] = useState('')
  const [creditorPhone, setCreditorPhone] = useState('')
  const [deadline, setDeadline] = useState('')
  const [cart, setCart] = useState<CartItem[]>([])
  const [extraCharges, setExtraCharges] = useState<ExtraCharge[]>([])
  const [deposit, setDeposit] = useState<string>('')
  const [showExtraCharges, setShowExtraCharges] = useState(false)

  // Extra charge form
  const [ecDescription, setEcDescription] = useState('')
  const [ecAmount, setEcAmount] = useState<string>('')
  const [ecChargeType, setEcChargeType] = useState<'cash' | 'service'>('service')
  const [ecDeductFrom, setEcDeductFrom] = useState<string>('daily_sales')

  // Item search dropdown
  const [search, setSearch] = useState('')
  const [showDropdown, setShowDropdown] = useState(false)
  const [selectedItem, setSelectedItem] = useState<StockItem | null>(null)
  const [qty, setQty] = useState<string>('')
  const [manualTotal, setManualTotal] = useState<string>('')
  const dropdownRef = useRef<HTMLDivElement>(null)

  // Edit dialog (cart item)
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [editIndex, setEditIndex] = useState<number | null>(null)
  const [editQty, setEditQty] = useState<string>('')
  const [editTotal, setEditTotal] = useState<string>('')

  // ─── Credit records state ───
  const [creditSales, setCreditSales] = useState<CreditSaleRecord[]>([])

  // ─── Cash Credit state ───
  const [cashCredits, setCashCredits] = useState<CashCreditRecord[]>([])
  const [ccName, setCcName] = useState('')
  const [ccPhone, setCcPhone] = useState('')
  const [ccDeadline, setCcDeadline] = useState('')
  const [ccDate, setCcDate] = useState(todayStr())
  const [ccDisbursements, setCcDisbursements] = useState<CashDisbursement[]>([{ amount: 0, paidFrom: 'cash' }])
  const [ccReason, setCcReason] = useState('')

  // ─── Filters (Item Credit) ───
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodOption>('today')
  const [periodDropdownOpen, setPeriodDropdownOpen] = useState(false)
  const [customDateFrom, setCustomDateFrom] = useState('')
  const [customDateTo, setCustomDateTo] = useState('')
  const [filterUser, setFilterUser] = useState('all')
  const [filterStatus, setFilterStatus] = useState('all')
  const periodDropdownRef = useRef<HTMLDivElement>(null)

  // ─── Filters (Cash Credit) ───
  const [ccSelectedPeriod, setCcSelectedPeriod] = useState<PeriodOption>('today')
  const [ccPeriodDropdownOpen, setCcPeriodDropdownOpen] = useState(false)
  const [ccCustomDateFrom, setCcCustomDateFrom] = useState('')
  const [ccCustomDateTo, setCcCustomDateTo] = useState('')
  const [ccFilterUser, setCcFilterUser] = useState('all')
  const [ccFilterStatus, setCcFilterStatus] = useState('all')
  const ccPeriodDropdownRef = useRef<HTMLDivElement>(null)

  // ─── Edit credit record dialog ───
  const [editRecordOpen, setEditRecordOpen] = useState(false)
  const [editRecord, setEditRecord] = useState<CreditSaleRecord | null>(null)
  const [editRecName, setEditRecName] = useState('')
  const [editRecPhone, setEditRecPhone] = useState('')
  const [editRecItemName, setEditRecItemName] = useState('')
  const [editRecQty, setEditRecQty] = useState(1)
  const [editRecTotal, setEditRecTotal] = useState(0)
  const [editRecDeadline, setEditRecDeadline] = useState('')

  // ─── Edit cash credit dialog ───
  const [editCcOpen, setEditCcOpen] = useState(false)
  const [editCcRecord, setEditCcRecord] = useState<CashCreditRecord | null>(null)
  const [editCcName, setEditCcName] = useState('')
  const [editCcPhone, setEditCcPhone] = useState('')
  const [editCcAmount, setEditCcAmount] = useState<string>('')
  const [editCcDeadline, setEditCcDeadline] = useState('')

  // ─── History dialog ───
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyRecords, setHistoryRecords] = useState<EditHistoryRecord[]>([])
  const [historyTitle, setHistoryTitle] = useState('')

  // ─── Print/Receipt state ───
  const [showReceipt, setShowReceipt] = useState(false)
  const [receiptData, setReceiptData] = useState<{
    receiptNo: string
    creditorName: string
    creditorPhone: string
    items: CartItem[]
    extraCharges: ExtraCharge[]
    grandTotal: number
    deadline: string
    date: string
  } | null>(null)

  // ─── Permissions ───
  const canCreateItemCredit = hasPermission('create_item_credit')
  const canEditItemCredit = hasPermission('edit_item_credit')
  const canDeleteItemCredit = hasPermission('delete_item_credit')
  const canCreateCashCredit = hasPermission('create_cash_credit')
  const canEditCashCredit = hasPermission('edit_cash_credit')
  const canDeleteCashCredit = hasPermission('delete_cash_credit')

  /* ─── Fetch stock items ─── */
  const fetchStockItems = useCallback(async () => {
    if (!shopId) return
    try {
      const res = await fetch(`/api/shop/stock?shopId=${shopId}`)
      if (res.ok) {
        const json = await res.json()
        setStockItems(json.data || json.stock || json || [])
      }
    } catch { /* ignore */ }
  }, [shopId])

  /* ─── Fetch account balances ─── */
  const fetchBalances = useCallback(async () => {
    if (!shopId) return
    try {
      const res = await fetch(`/api/shop/accounts-balances?shopId=${shopId}`)
      if (res.ok) {
        const json = await res.json()
        setAccountBalances(json.data || null)
      }
    } catch { /* ignore */ }
  }, [shopId])

  /* ─── Fetch credit sales ─── */
  const fetchCreditSales = useCallback(async () => {
    if (!shopId) return
    try {
      const range = getDateRange(selectedPeriod, customDateFrom, customDateTo)
      const params = new URLSearchParams({ shopId })
      if (range.dateFrom) params.set('dateFrom', range.dateFrom)
      if (range.dateTo) params.set('dateTo', range.dateTo)
      if (filterUser && filterUser !== 'all') params.set('recordedBy', filterUser)
      if (filterStatus && filterStatus !== 'all') params.set('status', filterStatus)

      const res = await fetch(`/api/shop/credit?${params}`)
      if (res.ok) {
        const json = await res.json()
        setCreditSales(json.data || [])
      }
    } catch { /* ignore */ }
  }, [shopId, selectedPeriod, customDateFrom, customDateTo, filterUser, filterStatus])

  /* ─── Fetch cash credits ─── */
  const fetchCashCredits = useCallback(async () => {
    if (!shopId) return
    try {
      const range = getDateRange(ccSelectedPeriod, ccCustomDateFrom, ccCustomDateTo)
      const params = new URLSearchParams({ shopId })
      if (range.dateFrom) params.set('dateFrom', range.dateFrom)
      if (range.dateTo) params.set('dateTo', range.dateTo)
      if (ccFilterUser && ccFilterUser !== 'all') params.set('recordedBy', ccFilterUser)
      if (ccFilterStatus && ccFilterStatus !== 'all') params.set('status', ccFilterStatus)

      const res = await fetch(`/api/shop/cash-credits?${params}`)
      if (res.ok) {
        const json = await res.json()
        setCashCredits(json.data || [])
      }
    } catch { /* ignore */ }
  }, [shopId, ccSelectedPeriod, ccCustomDateFrom, ccCustomDateTo, ccFilterUser, ccFilterStatus])

  /* ─── Load data ─── */
  useEffect(() => {
    setLoading(true)
    const fetchers = activeTab === 'item-credit'
      ? [fetchCreditSales(), fetchStockItems(), fetchBalances()]
      : [fetchCashCredits(), fetchBalances()]
    Promise.all(fetchers).finally(() => setLoading(false))
  }, [activeTab, fetchCreditSales, fetchStockItems, fetchBalances, fetchCashCredits])

  useEffect(() => {
    const handler = () => {
      setLoading(true)
      const fetchers = activeTab === 'item-credit'
        ? [fetchCreditSales(), fetchStockItems(), fetchBalances()]
        : [fetchCashCredits(), fetchBalances()]
      Promise.all(fetchers).finally(() => setLoading(false))
    }
    window.addEventListener('shop-refresh', handler)
    return () => window.removeEventListener('shop-refresh', handler)
  }, [activeTab, fetchCreditSales, fetchStockItems, fetchBalances, fetchCashCredits])

  /* ─── Close dropdowns on outside click ─── */
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false)
      }
      if (periodDropdownRef.current && !periodDropdownRef.current.contains(e.target as Node)) {
        setPeriodDropdownOpen(false)
      }
      if (ccPeriodDropdownRef.current && !ccPeriodDropdownRef.current.contains(e.target as Node)) {
        setCcPeriodDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const filteredStock = stockItems.filter((item) =>
    item.name.toLowerCase().includes(search.toLowerCase())
  )

  /* ─── Select item from dropdown ─── */
  const handleSelectItem = (item: StockItem) => {
    setSelectedItem(item)
    setSearch(item.name)
    setShowDropdown(false)
  }

  const handleClearSelection = () => {
    setSelectedItem(null)
    setSearch('')
    setShowDropdown(false)
  }

  /* ─── Add to Cart ─── */
  const handleAddToCart = () => {
    if (!selectedItem) {
      toast.error('Please select an item from the dropdown')
      return
    }
    const q = parseInt(qty) || 0
    if (q <= 0) {
      toast.error('Quantity must be at least 1')
      return
    }
    const total = parseFloat(manualTotal) || 0
    if (total <= 0) {
      toast.error('Total price must be greater than 0')
      return
    }

    const unitPrice = total / q

    const existingIndex = cart.findIndex((c) => c.stockId === selectedItem.id)
    if (existingIndex >= 0) {
      const updated = [...cart]
      updated[existingIndex] = {
        ...updated[existingIndex],
        quantity: updated[existingIndex].quantity + q,
        totalPrice: updated[existingIndex].totalPrice + total,
        unitPrice: (updated[existingIndex].totalPrice + total) / (updated[existingIndex].quantity + q),
      }
      setCart(updated)
    } else {
      setCart([...cart, {
        stockId: selectedItem.id,
        name: selectedItem.name,
        unitPrice,
        quantity: q,
        totalPrice: total,
        itemSource: 'stock',
      }])
    }

    setSelectedItem(null)
    setSearch('')
    setQty('')
    setManualTotal('')
    toast.success('Item added to credit sale')
  }

  const handleFormKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleAddToCart()
    }
  }

  const removeFromCart = (index: number) => {
    setCart(cart.filter((_, i) => i !== index))
  }

  const openCartEditDialog = (index: number) => {
    const item = cart[index]
    setEditIndex(index)
    setEditQty(String(item.quantity))
    setEditTotal(String(item.totalPrice))
    setEditDialogOpen(true)
  }

  const saveCartEditDialog = () => {
    if (editIndex === null) return
    const q = parseInt(editQty) || 0
    if (q <= 0) { toast.error('Quantity must be at least 1'); return }
    const total = parseFloat(editTotal) || 0
    if (total <= 0) { toast.error('Total price must be greater than 0'); return }

    const updated = [...cart]
    updated[editIndex] = {
      ...updated[editIndex],
      quantity: q,
      totalPrice: total,
      unitPrice: total / q,
    }
    setCart(updated)
    setEditDialogOpen(false)
    setEditIndex(null)
    toast.success('Item updated')
  }

  /* ─── Extra Charges ─── */
  const handleAddExtraCharge = () => {
    if (!ecDescription.trim()) { toast.error('Description is required'); return }
    const amount = parseFloat(ecAmount) || 0
    if (amount <= 0) { toast.error('Amount must be greater than 0'); return }
    if (ecChargeType === 'cash' && ecDeductFrom && ecDeductFrom !== 'daily_sales' && accountBalances) {
      const balance = getBal(ecDeductFrom, accountBalances)
      if (amount > balance) {
        toast.error(`Insufficient ${PF_LABEL[ecDeductFrom]} balance (${formatCurrency(balance)})`)
        return
      }
    }

    setExtraCharges([...extraCharges, {
      description: ecDescription.trim(),
      amount,
      chargeType: ecChargeType,
      deductFrom: ecChargeType === 'cash' ? ecDeductFrom : '',
    }])
    setEcDescription('')
    setEcAmount('')
    setEcChargeType('service')
    setEcDeductFrom('daily_sales')
    toast.success('Extra charge added')
  }

  const removeExtraCharge = (index: number) => {
    setExtraCharges(extraCharges.filter((_, i) => i !== index))
  }

  const itemsTotal = cart.reduce((sum, item) => sum + item.totalPrice, 0)
  const extraChargesTotal = extraCharges.reduce((sum, ec) => sum + ec.amount, 0)
  const depositAmount = parseFloat(deposit) || 0
  const grandTotal = itemsTotal + extraChargesTotal

  /* ─── Save Item Credit ─── */
  const handleSaveItemCredit = useCallback(async (andPrint = false) => {
    if (!creditorName.trim()) {
      toast.error('Customer name is required')
      return
    }
    if (cart.length === 0 && extraCharges.length === 0) {
      toast.error('Please add at least one item or extra charge')
      return
    }
    if (depositAmount > grandTotal) {
      toast.error('Deposit cannot exceed total credit amount')
      return
    }
    if (!shopId) return

    setSaving(true)
    try {
      const res = await fetch('/api/shop/credit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId,
          creditorName: creditorName.trim(),
          creditorPhone: creditorPhone.trim(),
          deadline: deadline || null,
          deposit: depositAmount,
          items: cart.map((c) => ({
            stockId: c.stockId,
            itemName: c.name,
            itemSource: c.itemSource,
            quantity: c.quantity,
            eachUnit: c.unitPrice,
            total: c.totalPrice,
          })),
          extraCharges: extraCharges.map((ec) => ({
            description: ec.description,
            amount: ec.amount,
            chargeType: ec.chargeType,
            deductFrom: ec.deductFrom,
          })),
        }),
      })

      if (res.ok) {
        const json = await res.json()
        const data = json.data || json
        toast.success('Item credit recorded successfully!')

        fetchCreditSales()
        fetchStockItems()
        fetchBalances()

        if (andPrint && data.receiptNo) {
          setReceiptData({
            receiptNo: data.receiptNo,
            creditorName: creditorName.trim(),
            creditorPhone: creditorPhone.trim(),
            items: [...cart],
            extraCharges: [...extraCharges],
            grandTotal,
            deadline,
            date: new Date().toISOString(),
          })
          setShowReceipt(true)
        }

        // Reset form
        setCreditorName('')
        setCreditorPhone('')
        setDeadline('')
        setCart([])
        setExtraCharges([])
        setDeposit('')
        setShowExtraCharges(false)
        setShowAddForm(false)
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to record item credit')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }, [creditorName, creditorPhone, deadline, cart, extraCharges, depositAmount, shopId, grandTotal, fetchCreditSales, fetchStockItems, fetchBalances])

  /* ─── Delete credit record ─── */
  const handleDeleteCredit = async (id: string) => {
    if (!shopId) return
    if (!confirm('Are you sure you want to delete this credit record? Stock will be restored.')) return
    try {
      const res = await fetch(`/api/shop/credit?id=${id}&shopId=${shopId}`, {
        method: 'DELETE',
      })
      if (res.ok) {
        toast.success('Credit record deleted')
        fetchCreditSales()
        fetchStockItems()
        fetchBalances()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to delete')
      }
    } catch {
      toast.error('Network error')
    }
  }

  /* ─── Open edit record dialog ─── */
  const openEditRecordDialog = (record: CreditSaleRecord) => {
    setEditRecord(record)
    setEditRecName(record.creditorName)
    setEditRecPhone(record.creditorPhone || '')
    setEditRecItemName(record.itemName)
    setEditRecQty(record.quantity)
    setEditRecTotal(record.total)
    setEditRecDeadline(record.deadline ? record.deadline.split('T')[0] : '')
    setEditRecordOpen(true)
  }

  /* ─── Save edit record ─── */
  const handleSaveEditRecord = async () => {
    if (!editRecord || !shopId) return
    if (!editRecName.trim()) { toast.error('Customer name is required'); return }
    if (!editRecItemName.trim()) { toast.error('Item name is required'); return }
    if (editRecTotal <= 0) { toast.error('Total must be greater than zero'); return }

    setSaving(true)
    try {
      const res = await fetch(`/api/shop/credit/${editRecord.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId,
          creditorName: editRecName.trim(),
          creditorPhone: editRecPhone.trim(),
          itemName: editRecItemName.trim(),
          quantity: editRecQty,
          total: editRecTotal,
          eachUnit: editRecTotal / editRecQty,
          deadline: editRecDeadline || null,
        }),
      })
      if (res.ok) {
        toast.success('Credit record updated')
        setEditRecordOpen(false)
        setEditRecord(null)
        fetchCreditSales()
        fetchStockItems()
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

  /* ═══════════════════════════════════════════════════════════════════════ */
  /* CASH CREDIT LOGIC                                                      */
  /* ═══════════════════════════════════════════════════════════════════════ */

  const ccTotalAmount = ccDisbursements.reduce((sum, d) => sum + (d.amount || 0), 0)

  const addCcDisbursement = () => {
    setCcDisbursements([...ccDisbursements, { amount: 0, paidFrom: 'cash' }])
  }

  const removeCcDisbursement = (index: number) => {
    if (ccDisbursements.length <= 1) return
    setCcDisbursements(ccDisbursements.filter((_, i) => i !== index))
  }

  const updateCcDisbursement = (index: number, field: 'amount' | 'paidFrom', value: string | number) => {
    const updated = [...ccDisbursements]
    if (field === 'amount') updated[index] = { ...updated[index], amount: parseFloat(String(value)) || 0 }
    if (field === 'paidFrom') updated[index] = { ...updated[index], paidFrom: String(value) }
    setCcDisbursements(updated)
  }

  /* ─── Save Cash Credit ─── */
  const handleSaveCashCredit = async () => {
    if (!ccName.trim()) { toast.error('Customer name is required'); return }
    if (!ccReason.trim()) { toast.error('Reason is required (e.g. Advance, Loan)'); return }
    if (ccTotalAmount <= 0) { toast.error('Total amount must be greater than 0'); return }
    if (!shopId) return

    // Validate each disbursement has sufficient balance
    for (const d of ccDisbursements) {
      if (d.paidFrom && d.paidFrom !== 'daily_sales' && accountBalances) {
        const balance = getBal(d.paidFrom, accountBalances)
        if (d.amount > balance) {
          toast.error(`Insufficient ${PF_LABEL[d.paidFrom]} balance (${formatCurrency(balance)})`)
          return
        }
      }
    }

    setSaving(true)
    try {
      const res = await fetch('/api/shop/cash-credits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId,
          creditorName: ccName.trim(),
          creditorPhone: ccPhone.trim(),
          amount: ccTotalAmount,
          cashDisbursements: ccDisbursements.filter(d => d.amount > 0),
          authorizedBy: user?.id || '',
          authorizedByName: user?.fullName || user?.username || '',
          reason: ccReason.trim(),
          deadline: ccDeadline || null,
          recordedBy: user?.id || '',
          recordedByName: user?.fullName || user?.username || '',
        }),
      })

      if (res.ok) {
        toast.success('Cash credit recorded successfully!')
        setCcName('')
        setCcPhone('')
        setCcReason('')
        setCcDeadline('')
        setCcDate(todayStr())
        setCcDisbursements([{ amount: 0, paidFrom: 'cash' }])
        setShowCashAddForm(false)
        fetchCashCredits()
        fetchBalances()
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

  /* ─── Delete cash credit ─── */
  const handleDeleteCashCredit = async (id: string) => {
    if (!shopId) return
    if (!confirm('Are you sure you want to delete this cash credit record?')) return
    try {
      const res = await fetch(`/api/shop/cash-credits?id=${id}&shopId=${shopId}`, {
        method: 'DELETE',
      })
      if (res.ok) {
        toast.success('Cash credit record deleted')
        fetchCashCredits()
        fetchBalances()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to delete')
      }
    } catch {
      toast.error('Network error')
    }
  }

  /* ─── Open edit cash credit dialog ─── */
  const openEditCcDialog = (record: CashCreditRecord) => {
    setEditCcRecord(record)
    setEditCcName(record.creditorName)
    setEditCcPhone(record.creditorPhone || '')
    setEditCcAmount(String(record.amount))
    setEditCcDeadline(record.deadline ? record.deadline.split('T')[0] : '')
    setEditCcOpen(true)
  }

  /* ─── Save edit cash credit ─── */
  const handleSaveEditCc = async () => {
    if (!editCcRecord || !shopId) return
    if (!editCcName.trim()) { toast.error('Customer name is required'); return }
    const amount = parseFloat(editCcAmount) || 0
    if (amount <= 0) { toast.error('Amount must be greater than zero'); return }

    setSaving(true)
    try {
      const res = await fetch(`/api/shop/cash-credits/${editCcRecord.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId,
          creditorName: editCcName.trim(),
          creditorPhone: editCcPhone.trim(),
          amount,
          deadline: editCcDeadline || null,
        }),
      })
      if (res.ok) {
        toast.success('Cash credit record updated')
        setEditCcOpen(false)
        setEditCcRecord(null)
        fetchCashCredits()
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

  /* ─── History ─── */
  const openHistory = async (type: 'credit' | 'cash', recordId: string, title: string) => {
    setHistoryTitle(title)
    setHistoryRecords([])
    setHistoryOpen(true)
    try {
      const endpoint = type === 'credit'
        ? `/api/shop/credit/history?creditSaleId=${recordId}&shopId=${shopId}`
        : `/api/shop/cash-credits/history?cashCreditId=${recordId}&shopId=${shopId}`
      const res = await fetch(endpoint)
      if (res.ok) {
        const json = await res.json()
        setHistoryRecords(json.data || [])
      }
    } catch { /* ignore */ }
  }

  /* ─── Print credit invoice ─── */
  const handlePrintRecord = (record: CreditSaleRecord) => {
    let parsedExtraCharges: ExtraCharge[] = []
    try { parsedExtraCharges = JSON.parse(record.extraCharges || '[]') } catch { /* ignore */ }
    
    // Build items list from the record
    const items: { name: string; quantity: number; unitPrice: number; totalPrice: number }[] = []
    if (record.itemSource !== 'extra_charge') {
      items.push({
        name: record.itemName,
        quantity: record.quantity,
        unitPrice: record.eachUnit || record.total / (record.quantity || 1),
        totalPrice: record.total,
      })
    }
    
    generateReceiptPdf({
      shopName: currentShop?.name || 'Shop',
      location: currentShop?.location,
      phone: currentShop?.phone,
      receiptNo: record.receiptNo || 'N/A',
      date: new Date(record.date).toLocaleString(),
      items,
      total: record.total,
      paymentMode: 'CREDIT',
      footer: currentShop?.receiptFooter ?? undefined,
      isCredit: true,
      creditorName: record.creditorName,
      creditorPhone: record.creditorPhone,
      deadline: record.deadline ? new Date(record.deadline).toLocaleDateString() : undefined,
      extraCharges: parsedExtraCharges.length > 0 ? parsedExtraCharges : undefined,
    }, `credit_invoice_${record.receiptNo || record.id}.pdf`)
  }

  /* ─── Print from receipt modal ─── */
  const handlePrintFromReceipt = () => {
    if (!receiptData) return
    generateReceiptPdf({
      shopName: currentShop?.name || 'Shop',
      location: currentShop?.location,
      phone: currentShop?.phone,
      receiptNo: receiptData.receiptNo,
      date: new Date(receiptData.date).toLocaleString(),
      items: receiptData.items.map(item => ({
        name: item.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        totalPrice: item.totalPrice,
      })),
      total: receiptData.grandTotal,
      paymentMode: 'CREDIT',
      footer: currentShop?.receiptFooter ?? undefined,
      isCredit: true,
      creditorName: receiptData.creditorName,
      creditorPhone: receiptData.creditorPhone,
      deadline: receiptData.deadline ? new Date(receiptData.deadline).toLocaleDateString() : undefined,
      extraCharges: receiptData.extraCharges.length > 0 ? receiptData.extraCharges : undefined,
    }, `credit_invoice_${receiptData.receiptNo}.pdf`)
  }

  /* ─── Unique users for filters ─── */
  const uniqueUsers = Array.from(new Set(creditSales.map((c) => c.recordedByName).filter(Boolean)))
  const uniqueCcUsers = Array.from(new Set(cashCredits.map((c) => c.recordedByName).filter(Boolean)))

  /* ─── Group credit sales by receiptNo for display ─── */
  const groupedRecords = creditSales.reduce((groups, record) => {
    const key = record.receiptNo || record.id
    if (!groups[key]) groups[key] = []
    groups[key].push(record)
    return groups
  }, {} as Record<string, CreditSaleRecord[]>)

  const groupedEntries = Object.entries(groupedRecords).map(([receiptNo, records]) => {
    const first = records[0]
    const itemNames = records.filter(r => r.itemSource !== 'extra_charge').map(r => `${r.itemName} x${r.quantity}`).join(', ')
    const itemsTotal = records.filter(r => r.itemSource !== 'extra_charge').reduce((s, r) => s + r.total, 0)
    let extraChargesList: ExtraCharge[] = []
    try { extraChargesList = JSON.parse(first.extraCharges || '[]') } catch { /* ignore */ }
    const ecTotal = extraChargesList.reduce((s, ec) => s + ec.amount, 0)
    const ecServiceTotal = extraChargesList.filter(ec => ec.chargeType === 'service').reduce((s, ec) => s + ec.amount, 0)
    const ecCashTotal = extraChargesList.filter(ec => ec.chargeType === 'cash').reduce((s, ec) => s + ec.amount, 0)
    const totalAmount = itemsTotal + ecTotal
    const balance = totalAmount - (first.total - first.balance)

    return {
      receiptNo,
      date: first.date,
      creditorName: first.creditorName,
      creditorPhone: first.creditorPhone,
      itemNames,
      totalAmount,
      balance,
      deadline: first.deadline,
      status: first.status,
      records,
      firstRecord: first,
      editHistory: first.editHistory || [],
      extraChargesList,
      ecTotal,
      ecServiceTotal,
      ecCashTotal,
    }
  })

  /* ─── Deduct From Select Component ─── */
  const DeductFromSelect = ({ value, onValueChange, className }: { value: string; onValueChange: (v: string) => void; className?: string }) => (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger className={className || 'border-2 border-pink-400 focus:ring-pink-400'}>
        <SelectValue placeholder="Select source" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="daily_sales"><span className="flex items-center gap-2"><TrendingDown className="h-3.5 w-3.5 text-orange-600" /> From Daily Sales</span></SelectItem>
        <SelectItem value="cash"><span className="flex items-center gap-2"><Banknote className="h-3.5 w-3.5 text-emerald-600" /> Cash ({formatCurrency(getBal('cash', accountBalances))})</span></SelectItem>
        <SelectItem value="mpesa"><span className="flex items-center gap-2"><Smartphone className="h-3.5 w-3.5 text-blue-600" /> M-Pesa ({formatCurrency(getBal('mpesa', accountBalances))})</span></SelectItem>
        <SelectItem value="bank"><span className="flex items-center gap-2"><Landmark className="h-3.5 w-3.5 text-purple-600" /> Bank ({formatCurrency(getBal('bank', accountBalances))})</span></SelectItem>
      </SelectContent>
    </Select>
  )

  /* ─── Period Filter Component ─── */
  const PeriodFilter = ({ selected, onChange, dropdownOpen, setDropdownOpen, dropdownRef, customFrom, customTo, setCustomFrom, setCustomTo }: {
    selected: PeriodOption; onChange: (v: PeriodOption) => void
    dropdownOpen: boolean; setDropdownOpen: (v: boolean) => void
    dropdownRef: React.RefObject<HTMLDivElement | null>
    customFrom: string; customTo: string; setCustomFrom: (v: string) => void; setCustomTo: (v: string) => void
  }) => (
    <div className="relative" ref={dropdownRef}>
      <Label className="text-xs font-bold text-blue-700 mb-1 block flex items-center gap-1"><Calendar className="h-3 w-3" /> PERIOD</Label>
      <button
        type="button"
        onClick={() => setDropdownOpen(!dropdownOpen)}
        className="flex items-center justify-between w-full rounded-md border-2 border-blue-300 bg-blue-50/50 px-3 py-2 text-sm font-bold text-blue-900 hover:bg-blue-100/50"
      >
        <span className="truncate">{periodLabels[selected]}</span>
        <ChevronDown className="h-4 w-4 opacity-50 shrink-0 ml-1" />
      </button>
      {dropdownOpen && (
        <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover text-popover-foreground shadow-md">
          <div className="p-1 max-h-64 overflow-y-auto">
            {periodOptions.map((opt) => (
              <button key={opt} type="button" onClick={() => { onChange(opt); if (opt !== 'custom') setDropdownOpen(false) }} className={`w-full text-left px-3 py-2 text-sm rounded-sm hover:bg-accent hover:text-accent-foreground ${selected === opt ? 'bg-accent text-accent-foreground font-medium' : ''}`}>
                {periodLabels[opt]}
              </button>
            ))}
          </div>
          {selected === 'custom' && (
            <div className="p-3 border-t space-y-2">
              <div><Label className="text-xs">Date From</Label><Input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="h-8 text-sm" /></div>
              <div><Label className="text-xs">Date To</Label><Input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="h-8 text-sm" /></div>
            </div>
          )}
        </div>
      )}
    </div>
  )

  /* ─── Render ─── */
  return (
    <div className="p-4 lg:p-6 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <Button variant="ghost" size="icon" className="h-8 w-8 mr-1" onClick={() => setShopPage('home')}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <CreditCard className="h-6 w-6 text-purple-600" />
          Add Credit Sale
        </h1>
        <div className="flex items-center gap-3">
          {currentShop?.name && (
            <span className="text-sm text-muted-foreground">
              Shop: <span className="font-medium text-gray-900">{currentShop.name}</span>
            </span>
          )}
        </div>
      </div>

      {/* Two Colored Tab Buttons */}
      <div className="grid grid-cols-2 gap-4">
        <button
          onClick={() => setActiveTab('item-credit')}
          className={`relative overflow-hidden rounded-xl p-5 text-left transition-all duration-200 border-2 ${
            activeTab === 'item-credit'
              ? 'border-purple-500 bg-gradient-to-br from-purple-50 to-purple-100 shadow-lg shadow-purple-200/50 scale-[1.02]'
              : 'border-gray-200 bg-white hover:border-purple-300 hover:bg-purple-50/30'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className={`p-3 rounded-xl ${activeTab === 'item-credit' ? 'bg-purple-500' : 'bg-purple-100'}`}>
              <ShoppingCart className={`h-6 w-6 ${activeTab === 'item-credit' ? 'text-white' : 'text-purple-600'}`} />
            </div>
            <div>
              <h3 className={`font-bold text-base ${activeTab === 'item-credit' ? 'text-purple-900' : 'text-gray-700'}`}>
                Item Credit
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">Sell items on credit from stock</p>
            </div>
          </div>
          {activeTab === 'item-credit' && (
            <div className="absolute top-0 right-0 w-20 h-20 bg-purple-200/30 rounded-full -translate-y-1/2 translate-x-1/2" />
          )}
        </button>

        <button
          onClick={() => setActiveTab('cash-credit')}
          className={`relative overflow-hidden rounded-xl p-5 text-left transition-all duration-200 border-2 ${
            activeTab === 'cash-credit'
              ? 'border-orange-500 bg-gradient-to-br from-orange-50 to-orange-100 shadow-lg shadow-orange-200/50 scale-[1.02]'
              : 'border-gray-200 bg-white hover:border-orange-300 hover:bg-orange-50/30'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className={`p-3 rounded-xl ${activeTab === 'cash-credit' ? 'bg-orange-500' : 'bg-orange-100'}`}>
              <Banknote className={`h-6 w-6 ${activeTab === 'cash-credit' ? 'text-white' : 'text-orange-600'}`} />
            </div>
            <div>
              <h3 className={`font-bold text-base ${activeTab === 'cash-credit' ? 'text-orange-900' : 'text-gray-700'}`}>
                Cash Credit
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">Cash loans & advances</p>
            </div>
          </div>
          {activeTab === 'cash-credit' && (
            <div className="absolute top-0 right-0 w-20 h-20 bg-orange-200/30 rounded-full -translate-y-1/2 translate-x-1/2" />
          )}
        </button>
      </div>

      {/* ═══════════════════════════════════════════ */}
      {/* ITEM CREDIT SECTION                         */}
      {/* ═══════════════════════════════════════════ */}
      {activeTab === 'item-credit' && (
        <div className="space-y-5">

          {/* ─── Add Credit Sale Button ─── */}
          {canCreateItemCredit && (
            <div className="flex items-center gap-3">
              <Button
                className="bg-purple-600 hover:bg-purple-700 text-white font-bold"
                onClick={() => setShowAddForm(!showAddForm)}
              >
                <Plus className="h-4 w-4 mr-2" />
                {showAddForm ? 'Cancel' : 'Add Credit Sale'}
              </Button>
            </div>
          )}

          {/* ─── Inline Add Credit Sale Form ─── */}
          {canCreateItemCredit && showAddForm && (
            <Card className="border-0 shadow-sm overflow-hidden">
              {/* Dark header */}
              <div className="bg-[#1a1a2e] text-white px-4 py-3 flex items-center justify-between">
                <span className="text-sm font-bold flex items-center gap-2"><Plus className="h-4 w-4" /> New Item Credit Sale</span>
                <Button variant="ghost" size="icon" className="h-7 w-7 text-white hover:bg-white/20" onClick={() => setShowAddForm(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <CardContent className="p-4 space-y-4">
                {/* Step 1: Customer Info */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="h-6 w-6 rounded-full bg-purple-500 flex items-center justify-center">
                      <span className="text-white text-xs font-bold">1</span>
                    </div>
                    <span className="font-bold text-sm text-gray-700">Customer Information</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <Label className="text-xs font-bold text-purple-700 mb-1 block">CUSTOMER NAME *</Label>
                      <Input
                        placeholder="e.g. John Doe"
                        value={creditorName}
                        onChange={(e) => setCreditorName(e.target.value)}
                        className="border-2 border-purple-400 focus:ring-purple-400 font-medium"
                      />
                    </div>
                    <div>
                      <Label className="text-xs font-bold text-teal-700 mb-1 flex items-center gap-1">
                        <Phone className="h-3 w-3" /> PHONE NUMBER
                      </Label>
                      <Input
                        placeholder="e.g. 0712345678"
                        value={creditorPhone}
                        onChange={(e) => setCreditorPhone(e.target.value)}
                        className="border-2 border-teal-400 focus:ring-teal-400 font-medium"
                      />
                    </div>
                    <div>
                      <Label className="text-xs font-bold text-orange-700 mb-1 flex items-center gap-1">
                        <Calendar className="h-3 w-3" /> DEADLINE (OPTIONAL)
                      </Label>
                      <Input
                        type="date"
                        value={deadline}
                        onChange={(e) => setDeadline(e.target.value)}
                        className="border-2 border-orange-400 focus:ring-orange-400 font-medium"
                      />
                    </div>
                  </div>
                </div>

                <Separator />

                {/* Step 2: Add Items from Stock */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="h-6 w-6 rounded-full bg-purple-500 flex items-center justify-center">
                      <span className="text-white text-xs font-bold">2</span>
                    </div>
                    <span className="font-bold text-sm text-gray-700">Add Items from Stock</span>
                  </div>
                  <div className="flex gap-2 items-end" onKeyDown={handleFormKeyDown}>
                    {/* QTY */}
                    <div className="w-[20%] min-w-[60px]">
                      <Label className="text-xs font-semibold text-emerald-700 mb-1 block">QTY</Label>
                      <Input
                        type="number"
                        min={1}
                        placeholder="0"
                        value={qty}
                        onChange={(e) => setQty(e.target.value)}
                        className="border-2 border-emerald-400 text-center font-semibold focus:ring-emerald-400"
                      />
                    </div>

                    {/* ITEM NAME */}
                    <div className="w-[60%] relative" ref={dropdownRef}>
                      <Label className="text-xs font-semibold text-gray-700 mb-1 block">ITEM NAME</Label>
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          placeholder="Search items..."
                          value={search}
                          onChange={(e) => {
                            setSearch(e.target.value)
                            setSelectedItem(null)
                            setShowDropdown(true)
                          }}
                          onFocus={() => {
                            if (!selectedItem) setShowDropdown(true)
                          }}
                          className={`pl-9 pr-8 border-2 ${selectedItem ? 'border-emerald-400 bg-emerald-50/30' : 'border-gray-300'}`}
                        />
                        {selectedItem ? (
                          <button
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded-full bg-gray-200 hover:bg-gray-300 transition-colors"
                            onClick={handleClearSelection}
                            type="button"
                          >
                            <X className="h-3.5 w-3.5 text-gray-600" />
                          </button>
                        ) : (
                          <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                        )}
                      </div>

                      {selectedItem && (
                        <div className="flex items-center gap-1.5 mt-1.5 text-xs text-emerald-700">
                          <Check className="h-3.5 w-3.5" />
                          <span className="font-medium">{selectedItem.name}</span>
                          <span className="text-muted-foreground">— Stock: {selectedItem.quantity}</span>
                          <span className="text-pink-600 font-medium">{formatCurrency(selectedItem.sellingPrice)}</span>
                        </div>
                      )}

                      {showDropdown && !selectedItem && (
                        <div className="absolute z-50 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-56 overflow-y-auto custom-scrollbar">
                          {filteredStock.length === 0 ? (
                            <div className="p-3 text-sm text-muted-foreground text-center">No items found</div>
                          ) : (
                            filteredStock.map((item) => (
                              <button
                                key={item.id}
                                className="w-full text-left px-3 py-2.5 hover:bg-gray-50 flex items-center justify-between text-sm border-b border-gray-50 last:border-0 transition-colors"
                                onClick={() => handleSelectItem(item)}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="font-medium text-blue-700 truncate">{item.name}</span>
                                </div>
                                <div className="flex items-center gap-3 flex-shrink-0 ml-2">
                                  <span className={`text-xs px-1.5 py-0.5 rounded ${
                                    item.quantity <= item.threshold
                                      ? 'bg-red-100 text-red-700'
                                      : 'bg-gray-100 text-gray-600'
                                  }`}>
                                    {item.quantity} left
                                  </span>
                                  <span className="text-pink-600 font-semibold text-xs">
                                    {formatCurrency(item.sellingPrice)}
                                  </span>
                                </div>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>

                    {/* TOTAL PRICE */}
                    <div className="w-[20%] min-w-[80px]">
                      <Label className="text-xs font-semibold text-pink-700 mb-1 block">TOTAL (KSH)</Label>
                      <Input
                        type="number"
                        placeholder="0"
                        value={manualTotal}
                        onChange={(e) => setManualTotal(e.target.value)}
                        className="border-2 border-pink-400 text-center font-bold focus:ring-pink-400"
                      />
                    </div>
                  </div>

                  <Button
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={handleAddToCart}
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Add Item to Credit Sale
                  </Button>
                </div>

                {/* Cart items */}
                {cart.length > 0 && (
                  <div className="space-y-0 border border-gray-200 rounded-lg overflow-hidden">
                    <div className="bg-gray-50 px-4 py-2 flex items-center gap-2">
                      <ShoppingCart className="h-4 w-4 text-purple-600" />
                      <span className="font-bold text-sm">Items in This Credit Sale</span>
                      <Badge className="bg-purple-600 text-white text-xs ml-1">{cart.length}</Badge>
                    </div>
                    <div className="max-h-48 overflow-y-auto custom-scrollbar">
                      {cart.map((item, idx) => (
                        <div key={idx} className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100 last:border-0">
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span className="flex-shrink-0 inline-flex items-center justify-center h-7 w-7 rounded-full bg-purple-100 text-purple-700 text-xs font-bold">
                              {item.quantity}
                            </span>
                            <div className="min-w-0">
                              <div className="font-medium text-sm truncate">{item.name}</div>
                              <div className="text-xs text-muted-foreground">{formatCurrency(item.unitPrice)} each</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 ml-3 flex-shrink-0">
                            <span className="font-bold text-sm">{formatCurrency(item.totalPrice)}</span>
                            <Button variant="ghost" size="icon" className="h-6 w-6 text-blue-500 hover:text-blue-700 hover:bg-blue-50" onClick={() => openCartEditDialog(idx)}>
                              <Pencil className="h-3 w-3" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-6 w-6 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => removeFromCart(idx)}>
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="bg-purple-50 px-4 py-2 flex items-center justify-between border-t border-purple-200">
                      <span className="font-bold text-sm text-purple-900">Items Total</span>
                      <span className="font-bold text-purple-700">{formatCurrency(itemsTotal)}</span>
                    </div>
                  </div>
                )}

                {/* Step 3: Extra Charges — Expandable Button */}
                <Button
                  type="button"
                  variant="outline"
                  className={`w-full border-2 ${showExtraCharges ? 'border-rose-400 bg-rose-50 text-rose-700' : 'border-gray-300 text-gray-600 hover:border-rose-300'} font-bold transition-all`}
                  onClick={() => setShowExtraCharges(!showExtraCharges)}
                >
                  <div className="h-6 w-6 rounded-full bg-rose-500 flex items-center justify-center mr-2">
                    <span className="text-white text-xs font-bold">3</span>
                  </div>
                  <ChevronDown className={`h-4 w-4 mr-2 transition-transform ${showExtraCharges ? 'rotate-180' : ''}`} />
                  {showExtraCharges ? 'Hide' : 'Add'} Extra Charges
                  {extraCharges.length > 0 && (
                    <Badge className="bg-rose-600 text-white text-xs ml-2">{extraCharges.length} — {formatCurrency(extraChargesTotal)}</Badge>
                  )}
                </Button>

                {/* Expandable Extra Charges Inline Form */}
                {showExtraCharges && (
                  <div className="space-y-3 border border-rose-200 rounded-lg p-4 bg-white">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <Label className="text-xs font-bold text-gray-700 mb-1 block">DESCRIPTION</Label>
                        <Input
                          placeholder="e.g. Transport"
                          value={ecDescription}
                          onChange={(e) => setEcDescription(e.target.value)}
                          className="border-2 border-gray-400 focus:ring-gray-400 font-medium"
                          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddExtraCharge() } }}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <Label className="text-xs font-bold text-emerald-700 mb-1 block">AMOUNT (KSH)</Label>
                          <Input
                            type="number"
                            placeholder="0"
                            value={ecAmount}
                            onChange={(e) => setEcAmount(e.target.value)}
                            className="border-2 border-emerald-400 text-center font-bold focus:ring-emerald-400"
                            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddExtraCharge() } }}
                          />
                        </div>
                        <div>
                          <Label className="text-xs font-bold text-purple-700 mb-1 block">TYPE</Label>
                          <Select value={ecChargeType} onValueChange={(v) => setEcChargeType(v as 'cash' | 'service')}>
                            <SelectTrigger className="border-2 border-purple-400 focus:ring-purple-400 font-bold">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="service">
                                <span className="flex items-center gap-2">
                                  <FileText className="h-3.5 w-3.5 text-blue-600" /> Service
                                </span>
                              </SelectItem>
                              <SelectItem value="cash">
                                <span className="flex items-center gap-2">
                                  <Banknote className="h-3.5 w-3.5 text-emerald-600" /> Cash
                                </span>
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    </div>

                    {/* If Cash type: show deduct from */}
                    {ecChargeType === 'cash' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <Label className="text-xs font-bold text-pink-700 mb-1 block">DEDUCT FROM</Label>
                          <DeductFromSelect value={ecDeductFrom} onValueChange={setEcDeductFrom} className="border-2 border-pink-400 focus:ring-pink-400" />
                        </div>
                        <div className="flex items-end">
                          {ecDeductFrom && ecDeductFrom !== 'daily_sales' && parseFloat(ecAmount) > 0 && accountBalances && parseFloat(ecAmount) > getBal(ecDeductFrom, accountBalances) ? (
                            <div className="flex items-center gap-2 p-2.5 bg-red-50 border border-red-200 rounded-lg w-full">
                              <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                              <span className="text-sm text-red-800">Insufficient {PF_LABEL[ecDeductFrom]} balance ({formatCurrency(getBal(ecDeductFrom, accountBalances))})</span>
                            </div>
                          ) : ecDeductFrom === 'daily_sales' ? (
                            <div className="p-2.5 bg-orange-50 border border-orange-200 rounded-lg w-full">
                              <p className="text-sm text-orange-800"><TrendingDown className="h-3.5 w-3.5 inline mr-1" />No account deduction</p>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    )}

                    {ecChargeType === 'service' && (
                      <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-lg">
                        <p className="text-sm text-blue-800"><FileText className="h-3.5 w-3.5 inline mr-1" />Service charge — amount added to credit, no money deducted from system</p>
                      </div>
                    )}

                    <Button
                      className="w-full bg-rose-600 hover:bg-rose-700 text-white"
                      onClick={handleAddExtraCharge}
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      Add Extra Charge
                    </Button>

                    {/* Extra charges list */}
                    {extraCharges.length > 0 && (
                      <div className="border border-gray-200 rounded-lg overflow-hidden">
                        <div className="bg-gray-50 px-4 py-2 flex items-center gap-2">
                          <FileText className="h-4 w-4 text-rose-600" />
                          <span className="font-bold text-sm">Extra Charges</span>
                          <Badge className="bg-rose-600 text-white text-xs ml-1">{extraCharges.length}</Badge>
                        </div>
                        {extraCharges.map((ec, idx) => (
                          <div key={idx} className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100 last:border-0">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <span className={`text-xs px-2 py-0.5 rounded font-bold ${ec.chargeType === 'cash' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'}`}>
                                {ec.chargeType === 'cash' ? 'Cash' : 'Service'}
                              </span>
                              <div className="min-w-0">
                                <div className="font-medium text-sm truncate">{ec.description}</div>
                                {ec.chargeType === 'cash' && ec.deductFrom && (
                                  <div className="text-xs text-muted-foreground">From: {PF_LABEL[ec.deductFrom] || ec.deductFrom}</div>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 ml-3 flex-shrink-0">
                              <span className="font-bold text-sm">{formatCurrency(ec.amount)}</span>
                              <Button variant="ghost" size="icon" className="h-6 w-6 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => removeExtraCharge(idx)}>
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </div>
                          </div>
                        ))}
                        <div className="bg-rose-50 px-4 py-2 flex items-center justify-between border-t border-rose-200">
                          <span className="font-bold text-sm text-rose-900">Extra Charges Total</span>
                          <span className="font-bold text-rose-700">{formatCurrency(extraChargesTotal)}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Extra charges summary (when collapsed) */}
                {!showExtraCharges && extraCharges.length > 0 && (
                  <div className="border border-rose-200 rounded-lg overflow-hidden">
                    {extraCharges.map((ec, idx) => (
                      <div key={idx} className="flex items-center justify-between px-4 py-2 border-b border-rose-100 last:border-0">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className={`text-xs px-2 py-0.5 rounded font-bold ${ec.chargeType === 'cash' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'}`}>
                            {ec.chargeType === 'cash' ? 'Cash' : 'Service'}
                          </span>
                          <span className="text-sm truncate">{ec.description}</span>
                        </div>
                        <div className="flex items-center gap-1 ml-2 flex-shrink-0">
                          <span className="font-bold text-sm">{formatCurrency(ec.amount)}</span>
                          <Button variant="ghost" size="icon" className="h-5 w-5 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => removeExtraCharge(idx)}>
                            <Trash2 className="h-2.5 w-2.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                    <div className="bg-rose-50 px-4 py-1.5 flex items-center justify-between border-t border-rose-200">
                      <span className="font-bold text-xs text-rose-900">Extra Charges Total</span>
                      <span className="font-bold text-xs text-rose-700">{formatCurrency(extraChargesTotal)}</span>
                    </div>
                  </div>
                )}

                {/* Step 4: Deposit */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2 mb-1">
                    <div className="h-6 w-6 rounded-full bg-emerald-500 flex items-center justify-center">
                      <span className="text-white text-xs font-bold">4</span>
                    </div>
                    <span className="font-bold text-sm text-gray-700">Deposit (Optional)</span>
                    <span className="text-xs text-muted-foreground">— Customer upfront payment</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs font-bold text-emerald-700 mb-1 block">DEPOSIT AMOUNT (KSH)</Label>
                      <Input
                        type="number"
                        min={0}
                        placeholder="0"
                        value={deposit}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value) || 0
                          if (val > grandTotal) {
                            toast.error('Deposit cannot exceed total')
                            return
                          }
                          setDeposit(e.target.value)
                        }}
                        className="border-2 border-emerald-400 text-center font-bold focus:ring-emerald-400"
                      />
                    </div>
                    <div className="flex items-end">
                      {depositAmount > 0 && depositAmount < grandTotal ? (
                        <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg w-full">
                          <div className="flex items-center gap-2">
                            <Banknote className="h-4 w-4 text-emerald-600" />
                            <div>
                              <p className="text-sm font-bold text-emerald-800">
                                Balance After Deposit: <span className="text-lg">{formatCurrency(grandTotal - depositAmount)}</span>
                              </p>
                              <p className="text-xs text-emerald-600">
                                Total: {formatCurrency(grandTotal)} − Deposit: {formatCurrency(depositAmount)}
                              </p>
                            </div>
                          </div>
                        </div>
                      ) : depositAmount > 0 && depositAmount >= grandTotal ? (
                        <div className="p-2.5 bg-green-50 border border-green-200 rounded-lg w-full">
                          <div className="flex items-center gap-2">
                            <Check className="h-4 w-4 text-green-600" />
                            <p className="text-sm font-bold text-green-800">Fully paid — no remaining balance</p>
                          </div>
                        </div>
                      ) : (
                        <div className="p-2.5 bg-gray-50 border border-gray-200 rounded-lg w-full">
                          <p className="text-sm text-gray-500">No deposit — full amount ({formatCurrency(grandTotal)}) becomes credit</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Grand Total Bar */}
                <div className="bg-emerald-600 text-white rounded-lg px-4 py-3 flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-sm">TOTAL CREDIT</span>
                    <div className="text-xs opacity-80">
                      Items: {formatCurrency(itemsTotal)} + Extra: {formatCurrency(extraChargesTotal)}
                      {depositAmount > 0 && <> − Deposit: {formatCurrency(depositAmount)}</>}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-2xl">{formatCurrency(grandTotal - depositAmount)}</span>
                    {depositAmount > 0 && (
                      <div className="text-xs opacity-80">of {formatCurrency(grandTotal)}</div>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex gap-3">
                  <Button
                    className="flex-1 bg-[#1a1a2e] hover:bg-[#2a2a4e] text-white"
                    disabled={(cart.length === 0 && extraCharges.length === 0) || saving}
                    onClick={() => handleSaveItemCredit(false)}
                  >
                    <Save className="h-4 w-4 mr-2" />
                    {saving ? 'Saving...' : 'Save'}
                  </Button>
                  <Button
                    variant="outline"
                    className="flex-1 border-2 border-purple-400 text-purple-700 hover:bg-purple-50 font-bold"
                    disabled={(cart.length === 0 && extraCharges.length === 0) || saving}
                    onClick={() => handleSaveItemCredit(true)}
                  >
                    <Printer className="h-4 w-4 mr-2" />
                    Save & Print
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* ═══════════════════════════════════════════ */}
          {/* ITEM CREDIT RECORDS                        */}
          {/* ═══════════════════════════════════════════ */}

          {/* Filters — Unique, Colored, Bold */}
          <Card className="border-0 shadow-sm bg-gradient-to-r from-gray-50 to-white">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-3">
                <Calendar className="h-4 w-4 text-purple-600" />
                <span className="font-bold text-sm text-gray-700">Filters</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <PeriodFilter
                  selected={selectedPeriod}
                  onChange={setSelectedPeriod}
                  dropdownOpen={periodDropdownOpen}
                  setDropdownOpen={setPeriodDropdownOpen}
                  dropdownRef={periodDropdownRef}
                  customFrom={customDateFrom}
                  customTo={customDateTo}
                  setCustomFrom={setCustomDateFrom}
                  setCustomTo={setCustomDateTo}
                />

                {/* USER — purple tint */}
                <div>
                  <Label className="text-xs font-bold text-purple-700 mb-1 block">USER</Label>
                  <Select value={filterUser} onValueChange={setFilterUser}>
                    <SelectTrigger className="h-9 border-2 border-purple-300 bg-purple-50/50 text-purple-900 font-bold">
                      <SelectValue placeholder="All Users" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Users</SelectItem>
                      {uniqueUsers.map((u) => (
                        <SelectItem key={u} value={u}>{u}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* STATUS — rose tint */}
                <div>
                  <Label className="text-xs font-bold text-rose-700 mb-1 block">STATUS</Label>
                  <Select value={filterStatus} onValueChange={setFilterStatus}>
                    <SelectTrigger className="h-9 border-2 border-rose-300 bg-rose-50/50 text-rose-900 font-bold">
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Statuses</SelectItem>
                      <SelectItem value="unpaid">Unpaid</SelectItem>
                      <SelectItem value="partial">Partial</SelectItem>
                      <SelectItem value="paid">Paid</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* CLEAR — amber tint */}
                <div className="flex items-end">
                  <Button
                    variant="outline"
                    className="w-full border-2 border-amber-300 bg-amber-50/50 text-amber-900 font-bold hover:bg-amber-100/50 h-9"
                    onClick={() => { setSelectedPeriod('today'); setCustomDateFrom(''); setCustomDateTo(''); setFilterUser('all'); setFilterStatus('all') }}
                  >
                    <X className="h-3.5 w-3.5 mr-1" /> Clear
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Records Table */}
          {loading ? (
            <div className="space-y-3">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : groupedEntries.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <CreditCard className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="font-medium">No credit sales found</p>
              <p className="text-sm">Click &quot;Add Credit Sale&quot; to create one</p>
            </div>
          ) : (
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="bg-gray-50">
                    <TableHead className="font-bold text-gray-700">Date</TableHead>
                    <TableHead className="font-bold text-gray-700">Customer</TableHead>
                    <TableHead className="font-bold text-gray-700">Items</TableHead>
                    <TableHead className="font-bold text-gray-700 text-right">Total</TableHead>
                    <TableHead className="font-bold text-gray-700">Deadline</TableHead>
                    <TableHead className="font-bold text-gray-700">Status</TableHead>
                    <TableHead className="font-bold text-gray-700 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {groupedEntries.map((entry) => {
                    const sc = statusConfig(entry.status)
                    const isOverdue = entry.status !== 'paid' && entry.deadline && new Date(entry.deadline) < new Date()
                    return (
                      <TableRow key={entry.receiptNo} className="hover:bg-gray-50/50">
                        <TableCell className="text-sm">{formatDate(entry.date)}</TableCell>
                        <TableCell>
                          <div className="font-medium text-sm">{entry.creditorName}</div>
                          {entry.creditorPhone && <div className="text-xs text-muted-foreground">{entry.creditorPhone}</div>}
                        </TableCell>
                        <TableCell className="text-sm max-w-[200px]">
                          <div className="truncate">{entry.itemNames}</div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="font-bold text-sm">{formatCurrency(entry.totalAmount)}</div>
                          {entry.ecTotal > 0 && (
                            <div className="flex flex-wrap gap-x-2 mt-0.5">
                              {entry.ecServiceTotal > 0 && (
                                <span className="text-[10px] text-blue-600 font-medium">Svc: {formatCurrency(entry.ecServiceTotal)}</span>
                              )}
                              {entry.ecCashTotal > 0 && (
                                <span className="text-[10px] text-emerald-600 font-medium">Cash: {formatCurrency(entry.ecCashTotal)}</span>
                              )}
                            </div>
                          )}
                          {entry.status !== 'paid' && entry.balance > 0 && (
                            <div className="text-xs text-amber-600">Bal: {formatCurrency(entry.balance)}</div>
                          )}
                        </TableCell>
                        <TableCell>
                          {entry.deadline ? (
                            <div className={`text-xs font-medium ${isOverdue ? 'text-red-600' : 'text-gray-600'}`}>
                              {new Date(entry.deadline).toLocaleDateString()}
                              {isOverdue && <div className="font-bold text-red-600">OVERDUE</div>}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge className={`${sc.bg} font-bold text-xs`}>
                            <span className={`inline-block h-1.5 w-1.5 rounded-full ${sc.dot} mr-1.5`} />
                            {sc.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            {canEditItemCredit && (
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-blue-500 hover:text-blue-700 hover:bg-blue-50" onClick={() => openEditRecordDialog(entry.firstRecord)} title="Edit">
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {canDeleteItemCredit && (
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => handleDeleteCredit(entry.firstRecord.id)} title="Delete">
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-purple-500 hover:text-purple-700 hover:bg-purple-50" onClick={() => handlePrintRecord(entry.firstRecord)} title="Print">
                              <Printer className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-amber-600 hover:text-amber-800 hover:bg-amber-50" onClick={() => openHistory('credit', entry.firstRecord.id, `History — ${entry.creditorName}`)} title="History">
                              <History className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════ */}
      {/* CASH CREDIT SECTION                        */}
      {/* ═══════════════════════════════════════════ */}
      {activeTab === 'cash-credit' && (
        <div className="space-y-5">

          {/* ─── Add Cash Credit Button ─── */}
          {canCreateCashCredit && (
            <div className="flex items-center gap-3">
              <Button
                className="bg-orange-600 hover:bg-orange-700 text-white font-bold"
                onClick={() => setShowCashAddForm(!showCashAddForm)}
              >
                <Plus className="h-4 w-4 mr-2" />
                {showCashAddForm ? 'Cancel' : 'Add Cash Credit'}
              </Button>
            </div>
          )}

          {/* ─── Inline Add Cash Credit Form ─── */}
          {canCreateCashCredit && showCashAddForm && (
            <Card className="border-0 shadow-sm overflow-hidden">
              {/* Dark header */}
              <div className="bg-[#1a1a2e] text-white px-4 py-3 flex items-center justify-between">
                <span className="text-sm font-bold flex items-center gap-2"><Plus className="h-4 w-4" /> New Cash Credit</span>
                <Button variant="ghost" size="icon" className="h-7 w-7 text-white hover:bg-white/20" onClick={() => setShowCashAddForm(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <CardContent className="p-4 space-y-4">
                {/* Step 1: Date + Customer Info */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="h-6 w-6 rounded-full bg-orange-500 flex items-center justify-center">
                      <span className="text-white text-xs font-bold">1</span>
                    </div>
                    <span className="font-bold text-sm text-gray-700">Date & Customer</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <Label className="text-xs font-bold text-blue-700 mb-1 block">DATE</Label>
                      <Input
                        type="date"
                        value={ccDate}
                        onChange={(e) => setCcDate(e.target.value)}
                        className="border-2 border-blue-400 focus:ring-blue-400 font-medium"
                      />
                    </div>
                    <div>
                      <Label className="text-xs font-bold text-orange-700 mb-1 block">CUSTOMER NAME *</Label>
                      <Input
                        placeholder="e.g. Jane Doe"
                        value={ccName}
                        onChange={(e) => setCcName(e.target.value)}
                        className="border-2 border-orange-400 focus:ring-orange-400 font-medium"
                      />
                    </div>
                    <div>
                      <Label className="text-xs font-bold text-teal-700 mb-1 flex items-center gap-1">
                        <Phone className="h-3 w-3" /> PHONE NUMBER
                      </Label>
                      <Input
                        placeholder="e.g. 0712345678"
                        value={ccPhone}
                        onChange={(e) => setCcPhone(e.target.value)}
                        className="border-2 border-teal-400 focus:ring-teal-400 font-medium"
                      />
                    </div>
                    <div>
                      <Label className="text-xs font-bold text-purple-700 mb-1 flex items-center gap-1">
                        <Calendar className="h-3 w-3" /> DEADLINE (OPTIONAL)
                      </Label>
                      <Input
                        type="date"
                        value={ccDeadline}
                        onChange={(e) => setCcDeadline(e.target.value)}
                        className="border-2 border-purple-400 focus:ring-purple-400 font-medium"
                      />
                    </div>
                  </div>
                </div>

                <Separator />

                {/* Step 2: Cash Disbursements */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="h-6 w-6 rounded-full bg-emerald-500 flex items-center justify-center">
                      <span className="text-white text-xs font-bold">2</span>
                    </div>
                    <span className="font-bold text-sm text-gray-700">Cash Disbursements</span>
                    <span className="text-xs text-muted-foreground">(Add amounts from different accounts)</span>
                  </div>

                  {ccDisbursements.map((d, idx) => (
                    <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-3 items-end">
                      <div>
                        <Label className="text-xs font-bold text-emerald-700 mb-1 block">
                          {idx === 0 ? 'AMOUNT (KSH) *' : `AMOUNT ${idx + 1} (KSH)`}
                        </Label>
                        <Input
                          type="number"
                          placeholder="0"
                          value={d.amount || ''}
                          onChange={(e) => updateCcDisbursement(idx, 'amount', e.target.value)}
                          className="border-2 border-emerald-400 text-center font-bold focus:ring-emerald-400"
                        />
                      </div>
                      <div>
                        <Label className="text-xs font-bold text-pink-700 mb-1 block">PAID FROM</Label>
                        <DeductFromSelect
                          value={d.paidFrom}
                          onValueChange={(v) => updateCcDisbursement(idx, 'paidFrom', v)}
                          className="border-2 border-pink-400 focus:ring-pink-400"
                        />
                      </div>
                      <div className="flex gap-1 pb-0.5">
                        {ccDisbursements.length > 1 && (
                          <Button variant="ghost" size="icon" className="h-9 w-9 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => removeCcDisbursement(idx)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}

                  <Button
                    variant="outline"
                    className="w-full border-2 border-dashed border-orange-300 text-orange-700 hover:bg-orange-50 font-bold"
                    onClick={addCcDisbursement}
                  >
                    <Plus className="h-4 w-4 mr-2" /> Add Another Disbursement
                  </Button>

                  {/* Disbursement warnings */}
                  {ccDisbursements.map((d, idx) => (
                    d.paidFrom && d.paidFrom !== 'daily_sales' && d.amount > 0 && accountBalances && d.amount > getBal(d.paidFrom, accountBalances) ? (
                      <div key={`warn-${idx}`} className="flex items-center gap-2 p-2.5 bg-red-50 border border-red-200 rounded-lg">
                        <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                        <span className="text-sm text-red-800">Insufficient {PF_LABEL[d.paidFrom]} balance ({formatCurrency(getBal(d.paidFrom, accountBalances))})</span>
                      </div>
                    ) : null
                  ))}
                </div>

                {/* Step 3: Reason */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="h-6 w-6 rounded-full bg-rose-500 flex items-center justify-center">
                      <span className="text-white text-xs font-bold">3</span>
                    </div>
                    <span className="font-bold text-sm text-gray-700">Reason / Purpose</span>
                    <span className="text-xs text-muted-foreground">(Advance, Loan, Emergency, etc.)</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs font-bold text-rose-700 mb-1 flex items-center gap-1">
                        <FileText className="h-3 w-3" /> REASON *
                      </Label>
                      <Input
                        placeholder="e.g. Advance, Loan, Emergency..."
                        value={ccReason}
                        onChange={(e) => setCcReason(e.target.value)}
                        className="border-2 border-rose-400 focus:ring-rose-400 font-medium"
                      />
                    </div>
                    <div className="flex items-center">
                      <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-lg w-full">
                        <p className="text-sm text-blue-800">
                          <User className="h-3.5 w-3.5 inline mr-1" />
                          Authorized by: <strong>{user?.fullName || user?.username}</strong>
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Total Bar */}
                <div className="bg-orange-600 text-white rounded-lg px-4 py-3 flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-sm">TOTAL CASH CREDIT</span>
                    <div className="text-xs opacity-80">
                      {ccDisbursements.filter(d => d.amount > 0).map((d, i) => (
                        <span key={i}>{i > 0 ? ' + ' : ''}{formatCurrency(d.amount)} from {PF_LABEL[d.paidFrom] || d.paidFrom}</span>
                      ))}
                    </div>
                  </div>
                  <span className="font-bold text-2xl">{formatCurrency(ccTotalAmount)}</span>
                </div>

                {/* Save Button — NO print option for cash credit */}
                <div className="flex gap-3">
                  <Button
                    className="flex-1 bg-[#1a1a2e] hover:bg-[#2a2a4e] text-white"
                    disabled={ccTotalAmount <= 0 || !ccName.trim() || !ccReason.trim() || saving}
                    onClick={handleSaveCashCredit}
                  >
                    <Save className="h-4 w-4 mr-2" />
                    {saving ? 'Saving...' : 'Save Cash Credit'}
                  </Button>
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => {
                      setShowCashAddForm(false)
                      setCcName('')
                      setCcPhone('')
                      setCcReason('')
                      setCcDeadline('')
                      setCcDisbursements([{ amount: 0, paidFrom: 'cash' }])
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* ═══════════════════════════════════════════ */}
          {/* CASH CREDIT RECORDS                        */}
          {/* ═══════════════════════════════════════════ */}

          {/* Filters */}
          <Card className="border-0 shadow-sm bg-gradient-to-r from-orange-50/30 to-white">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-3">
                <Calendar className="h-4 w-4 text-orange-600" />
                <span className="font-bold text-sm text-gray-700">Filters</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <PeriodFilter
                  selected={ccSelectedPeriod}
                  onChange={setCcSelectedPeriod}
                  dropdownOpen={ccPeriodDropdownOpen}
                  setDropdownOpen={setCcPeriodDropdownOpen}
                  dropdownRef={ccPeriodDropdownRef}
                  customFrom={ccCustomDateFrom}
                  customTo={ccCustomDateTo}
                  setCustomFrom={setCcCustomDateFrom}
                  setCustomTo={setCcCustomDateTo}
                />

                {/* USER — teal tint */}
                <div>
                  <Label className="text-xs font-bold text-teal-700 mb-1 block">USER</Label>
                  <Select value={ccFilterUser} onValueChange={setCcFilterUser}>
                    <SelectTrigger className="h-9 border-2 border-teal-300 bg-teal-50/50 text-teal-900 font-bold">
                      <SelectValue placeholder="All Users" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Users</SelectItem>
                      {uniqueCcUsers.map((u) => (
                        <SelectItem key={u} value={u}>{u}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* STATUS — orange tint */}
                <div>
                  <Label className="text-xs font-bold text-orange-700 mb-1 block">STATUS</Label>
                  <Select value={ccFilterStatus} onValueChange={setCcFilterStatus}>
                    <SelectTrigger className="h-9 border-2 border-orange-300 bg-orange-50/50 text-orange-900 font-bold">
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Statuses</SelectItem>
                      <SelectItem value="unpaid">Unpaid</SelectItem>
                      <SelectItem value="partial">Partial</SelectItem>
                      <SelectItem value="paid">Paid</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* CLEAR — amber tint */}
                <div className="flex items-end">
                  <Button
                    variant="outline"
                    className="w-full border-2 border-amber-300 bg-amber-50/50 text-amber-900 font-bold hover:bg-amber-100/50 h-9"
                    onClick={() => { setCcSelectedPeriod('today'); setCcCustomDateFrom(''); setCcCustomDateTo(''); setCcFilterUser('all'); setCcFilterStatus('all') }}
                  >
                    <X className="h-3.5 w-3.5 mr-1" /> Clear
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Cash Credit Records Table */}
          {loading ? (
            <div className="space-y-3">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : cashCredits.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <Banknote className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="font-medium">No cash credits found</p>
              <p className="text-sm">Click &quot;Add Cash Credit&quot; to create one</p>
            </div>
          ) : (
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="bg-gray-50">
                    <TableHead className="font-bold text-gray-700">Date</TableHead>
                    <TableHead className="font-bold text-gray-700">Customer</TableHead>
                    <TableHead className="font-bold text-gray-700">Reason</TableHead>
                    <TableHead className="font-bold text-gray-700">Paid From</TableHead>
                    <TableHead className="font-bold text-gray-700 text-right">Amount</TableHead>
                    <TableHead className="font-bold text-gray-700">Deadline</TableHead>
                    <TableHead className="font-bold text-gray-700">Status</TableHead>
                    <TableHead className="font-bold text-gray-700 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cashCredits.map((record) => {
                    const sc = statusConfig(record.status)
                    const isOverdue = record.status !== 'paid' && record.deadline && new Date(record.deadline) < new Date()
                    let disbursements: CashDisbursement[] = []
                    try { disbursements = JSON.parse(record.cashDisbursements || '[]') } catch { /* ignore */ }

                    return (
                      <TableRow key={record.id} className="hover:bg-gray-50/50">
                        <TableCell className="text-sm">{formatDate(record.date)}</TableCell>
                        <TableCell>
                          <div className="font-medium text-sm">{record.creditorName}</div>
                          {record.creditorPhone && <div className="text-xs text-muted-foreground">{record.creditorPhone}</div>}
                        </TableCell>
                        <TableCell>
                          {record.reason ? (
                            <Badge className="bg-rose-100 text-rose-800 font-bold text-xs">{record.reason}</Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                          {record.authorizedByName && <div className="text-xs text-blue-600 mt-0.5">Auth: {record.authorizedByName}</div>}
                        </TableCell>
                        <TableCell>
                          {disbursements.length > 0 ? (
                            <div className="space-y-0.5">
                              {disbursements.map((d, i) => (
                                <div key={i} className="flex items-center gap-1 text-xs">
                                  {PF_ICON[d.paidFrom] || <Banknote className="h-3 w-3" />}
                                  <span className="font-medium">{PF_LABEL[d.paidFrom] || d.paidFrom}</span>
                                  <span className="text-muted-foreground">{formatCurrency(d.amount)}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="font-bold text-sm">{formatCurrency(record.amount)}</div>
                          {record.balance > 0 && record.balance < record.amount && (
                            <div className="text-xs text-amber-600">Bal: {formatCurrency(record.balance)}</div>
                          )}
                        </TableCell>
                        <TableCell>
                          {record.deadline ? (
                            <div className={`text-xs font-medium ${isOverdue ? 'text-red-600' : 'text-gray-600'}`}>
                              {new Date(record.deadline).toLocaleDateString()}
                              {isOverdue && <div className="font-bold text-red-600">OVERDUE</div>}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge className={`${sc.bg} font-bold text-xs`}>
                            <span className={`inline-block h-1.5 w-1.5 rounded-full ${sc.dot} mr-1.5`} />
                            {sc.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            {canEditCashCredit && (
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-blue-500 hover:text-blue-700 hover:bg-blue-50" onClick={() => openEditCcDialog(record)} title="Edit">
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {canDeleteCashCredit && (
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => handleDeleteCashCredit(record.id)} title="Delete">
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-amber-600 hover:text-amber-800 hover:bg-amber-50" onClick={() => openHistory('cash', record.id, `History — ${record.creditorName}`)} title="History">
                              <History className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════ */}
      {/*  Edit Item Popup Dialog                     */}
      {/* ═══════════════════════════════════════════ */}

      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-5 w-5 text-blue-500" />
              Edit Cart Item
            </DialogTitle>
          </DialogHeader>

          {editIndex !== null && cart[editIndex] && (
            <div className="space-y-4">
              <div>
                <Label className="text-sm text-muted-foreground">Item Name</Label>
                <div className="mt-1 px-3 py-2 bg-gray-50 rounded-md text-sm font-medium border">
                  {cart[editIndex].name}
                </div>
              </div>
              <div>
                <Label className="text-sm font-semibold text-emerald-700">Quantity</Label>
                <Input
                  type="number"
                  min={1}
                  value={editQty}
                  onChange={(e) => setEditQty(e.target.value)}
                  className="mt-1 border-2 border-emerald-400 font-semibold focus:ring-emerald-400"
                />
              </div>
              <div>
                <Label className="text-sm font-semibold text-pink-700">Total Price KSh</Label>
                <Input
                  type="number"
                  value={editTotal}
                  onChange={(e) => setEditTotal(e.target.value)}
                  className="mt-1 border-2 border-pink-400 font-bold focus:ring-pink-400"
                />
              </div>
              <div className="flex gap-2">
                <Button className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white" onClick={saveCartEditDialog}>
                  <Check className="h-4 w-4 mr-1" /> Save
                </Button>
                <Button variant="outline" className="flex-1" onClick={() => setEditDialogOpen(false)}>Cancel</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ═══════════════════════════════════════════ */}
      {/*  Edit Item Credit Record Dialog             */}
      {/* ═══════════════════════════════════════════ */}

      <Dialog open={editRecordOpen} onOpenChange={setEditRecordOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-5 w-5 text-purple-500" />
              Edit Credit Record
            </DialogTitle>
          </DialogHeader>
          {editRecord && (
            <div className="space-y-4">
              <div>
                <Label className="text-xs font-bold text-purple-700 mb-1 block">CUSTOMER NAME *</Label>
                <Input value={editRecName} onChange={(e) => setEditRecName(e.target.value)} className="border-2 border-purple-400 focus:ring-purple-400 font-medium" />
              </div>
              <div>
                <Label className="text-xs font-bold text-teal-700 mb-1 block">PHONE NUMBER</Label>
                <Input value={editRecPhone} onChange={(e) => setEditRecPhone(e.target.value)} className="border-2 border-teal-400 focus:ring-teal-400 font-medium" />
              </div>
              <div>
                <Label className="text-sm text-muted-foreground">Item Name</Label>
                <div className="mt-1 px-3 py-2 bg-gray-50 rounded-md text-sm font-medium border">{editRecItemName}</div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-sm font-semibold text-emerald-700">Quantity</Label>
                  <Input type="number" min={1} value={editRecQty} onChange={(e) => setEditRecQty(parseInt(e.target.value) || 1)} className="mt-1 border-2 border-emerald-400 font-semibold focus:ring-emerald-400" />
                </div>
                <div>
                  <Label className="text-sm font-semibold text-pink-700">Total KSh</Label>
                  <Input type="number" value={editRecTotal} onChange={(e) => setEditRecTotal(parseFloat(e.target.value) || 0)} className="mt-1 border-2 border-pink-400 font-bold focus:ring-pink-400" />
                </div>
              </div>
              <div>
                <Label className="text-xs font-bold text-orange-700 mb-1 block">DEADLINE</Label>
                <Input type="date" value={editRecDeadline} onChange={(e) => setEditRecDeadline(e.target.value)} className="border-2 border-orange-400 focus:ring-orange-400 font-medium" />
              </div>
              <div className="flex gap-2">
                <Button className="flex-1 bg-purple-600 hover:bg-purple-700 text-white font-bold" onClick={handleSaveEditRecord} disabled={saving}>
                  {saving ? 'Saving...' : 'Save Changes'}
                </Button>
                <Button variant="outline" className="flex-1" onClick={() => setEditRecordOpen(false)}>Cancel</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ═══════════════════════════════════════════ */}
      {/*  Edit Cash Credit Record Dialog             */}
      {/* ═══════════════════════════════════════════ */}

      <Dialog open={editCcOpen} onOpenChange={setEditCcOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-5 w-5 text-orange-500" />
              Edit Cash Credit
            </DialogTitle>
          </DialogHeader>
          {editCcRecord && (
            <div className="space-y-4">
              <div>
                <Label className="text-xs font-bold text-orange-700 mb-1 block">CUSTOMER NAME *</Label>
                <Input value={editCcName} onChange={(e) => setEditCcName(e.target.value)} className="border-2 border-orange-400 focus:ring-orange-400 font-medium" />
              </div>
              <div>
                <Label className="text-xs font-bold text-teal-700 mb-1 block">PHONE NUMBER</Label>
                <Input value={editCcPhone} onChange={(e) => setEditCcPhone(e.target.value)} className="border-2 border-teal-400 focus:ring-teal-400 font-medium" />
              </div>
              <div>
                <Label className="text-xs font-bold text-emerald-700 mb-1 block">AMOUNT (KSH)</Label>
                <Input type="number" value={editCcAmount} onChange={(e) => setEditCcAmount(e.target.value)} className="border-2 border-emerald-400 focus:ring-emerald-400 font-bold text-center" />
              </div>
              <div>
                <Label className="text-xs font-bold text-purple-700 mb-1 block">DEADLINE</Label>
                <Input type="date" value={editCcDeadline} onChange={(e) => setEditCcDeadline(e.target.value)} className="border-2 border-purple-400 focus:ring-purple-400 font-medium" />
              </div>
              <div className="flex gap-2">
                <Button className="flex-1 bg-orange-600 hover:bg-orange-700 text-white font-bold" onClick={handleSaveEditCc} disabled={saving}>
                  {saving ? 'Saving...' : 'Save Changes'}
                </Button>
                <Button variant="outline" className="flex-1" onClick={() => setEditCcOpen(false)}>Cancel</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ═══════════════════════════════════════════ */}
      {/*  History Dialog                             */}
      {/* ═══════════════════════════════════════════ */}

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="h-5 w-5 text-amber-600" />
              {historyTitle}
            </DialogTitle>
          </DialogHeader>
          {historyRecords.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <History className="h-10 w-10 mx-auto mb-2 opacity-30" />
              <p className="font-medium">No edit history</p>
              <p className="text-sm">This record has not been edited</p>
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto custom-scrollbar space-y-3">
              {historyRecords.map((h) => {
                let prevVals: Record<string, unknown> = {}
                let newVals: Record<string, unknown> = {}
                let changes: string[] = []
                try { prevVals = JSON.parse(h.previousValues || '{}') } catch { /* */ }
                try { newVals = JSON.parse(h.newValues || '{}') } catch { /* */ }
                try { changes = JSON.parse(h.changes || '[]') } catch { /* */ }

                return (
                  <div key={h.id} className="border border-gray-200 rounded-lg p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="h-6 w-6 rounded-full bg-amber-100 flex items-center justify-center">
                          <Clock className="h-3 w-3 text-amber-600" />
                        </div>
                        <span className="text-sm font-bold text-gray-900">{h.editedByName}</span>
                      </div>
                      <span className="text-xs text-muted-foreground">{new Date(h.date).toLocaleString()}</span>
                    </div>
                    <div className="space-y-1">
                      {changes.map((field) => (
                        <div key={field} className="flex items-center gap-2 text-xs">
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-bold border-amber-300 text-amber-800">
                            {FIELD_LABELS[field] || field}
                          </Badge>
                          <span className="text-red-600 line-through">{String(prevVals[field] ?? '—')}</span>
                          <span className="text-gray-400">→</span>
                          <span className="text-emerald-600 font-medium">{String(newVals[field] ?? '—')}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ═══════════════════════════════════════════ */}
      {/*  Receipt Modal                              */}
      {/* ═══════════════════════════════════════════ */}

      <Dialog open={showReceipt} onOpenChange={setShowReceipt}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-purple-600" />
              Credit Invoice Preview
            </DialogTitle>
          </DialogHeader>

          {receiptData && (
            <>
              <div className="flex justify-center bg-gray-100 rounded-lg p-4">
                <div
                  className="bg-white border border-gray-200 rounded shadow-sm"
                  style={{ width: 300, fontFamily: "'Courier New', Courier, monospace" }}
                >
                  <div className="p-4">
                    <div className="text-center mb-3">
                      <h3 className="font-bold text-sm">{currentShop?.name || 'Shop'}</h3>
                      {currentShop?.location && <p className="text-[10px] text-gray-600">{currentShop.location}</p>}
                      {currentShop?.phone && <p className="text-[10px] text-gray-600">Tel: {currentShop.phone}</p>}
                    </div>
                    <div className="border-t border-dashed border-gray-400 my-2" />
                    <div className="text-center">
                      <span className="inline-block bg-red-50 border border-red-300 px-2 py-0.5 rounded text-[10px] font-bold text-red-600">CREDIT INVOICE</span>
                    </div>
                    <div className="border-t border-dashed border-gray-400 my-2" />
                    <div className="flex justify-between text-[10px] text-gray-600 mb-1">
                      <span>#{receiptData.receiptNo}</span>
                      <span>{new Date(receiptData.date).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-[10px] mb-0.5">
                      <span>Customer:</span>
                      <span className="font-medium">{receiptData.creditorName}</span>
                    </div>
                    {receiptData.creditorPhone && (
                      <div className="flex justify-between text-[10px] text-gray-600">
                        <span>Phone:</span>
                        <span>{receiptData.creditorPhone}</span>
                      </div>
                    )}
                    {receiptData.deadline && (
                      <div className="flex justify-between text-[10px]">
                        <span>Deadline:</span>
                        <span className="font-bold text-red-600">{new Date(receiptData.deadline).toLocaleDateString()}</span>
                      </div>
                    )}
                    <div className="border-t border-dashed border-gray-400 my-2" />
                    {receiptData.items.map((item, i) => (
                      <div key={i} className="text-[10px]">
                        <div className="font-medium">{item.name}</div>
                        <div className="flex justify-between text-gray-600">
                          <span>{item.quantity} x {formatCurrency(item.unitPrice)}</span>
                          <span className="font-medium">{formatCurrency(item.totalPrice)}</span>
                        </div>
                      </div>
                    ))}
                    {receiptData.extraCharges.length > 0 && (
                      <>
                        <div className="border-t border-dashed border-gray-400 my-2" />
                        <div className="text-[10px] font-bold">EXTRA CHARGES</div>
                        {receiptData.extraCharges.map((ec, i) => (
                          <div key={i} className="flex justify-between text-[10px] text-gray-600">
                            <span>{ec.description} ({ec.chargeType === 'cash' ? 'Cash' : 'Service'})</span>
                            <span className="font-medium">{formatCurrency(ec.amount)}</span>
                          </div>
                        ))}
                      </>
                    )}
                    <div className="border-t border-dashed border-gray-400 my-2" />
                    <div className="flex justify-between font-bold text-sm">
                      <span>TOTAL OWED</span>
                      <span className="text-red-600">{formatCurrency(receiptData.grandTotal)}</span>
                    </div>
                    <div className="border-t border-dashed border-gray-400 my-2" />
                    {currentShop?.receiptFooter && (
                      <>
                        <p className="text-[10px] text-center text-gray-600">{currentShop.receiptFooter}</p>
                        <div className="border-t border-dashed border-gray-400 my-2" />
                      </>
                    )}
                    <p className="text-[10px] text-center text-gray-500">This is a credit sale invoice</p>
                  </div>
                </div>
              </div>

              <div className="flex gap-2">
                <Button className="flex-1 bg-purple-600 hover:bg-purple-700" onClick={handlePrintFromReceipt}>
                  <Printer className="h-4 w-4 mr-2" /> Print
                </Button>
                <Button variant="outline" className="flex-1" onClick={() => setShowReceipt(false)}>Close</Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
