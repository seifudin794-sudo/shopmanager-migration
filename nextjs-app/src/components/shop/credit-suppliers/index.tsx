'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency } from '@/lib/auth'
import type { AccountBalances } from '@/lib/types'
import { getBal } from '@/lib/account-utils'
import { Button } from '@/components/ui/button'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { ArrowLeft, CreditCard, ShoppingCart, Banknote } from 'lucide-react'
import { toast } from 'sonner'
import { getDateRange, todayStr, type PeriodOption } from '@/lib/date-utils'
import { PF_LABEL } from './constants'
import type {
  StockItem, CartItem, ExtraCharge,
  CreditSaleRecord, CashCreditRecord, CashDisbursement,
  GroupedEntry, ReceiptData,
} from './types'
import { ItemCreditTab } from './ItemCreditTab'
import { CashCreditTab } from './CashCreditTab'
import {
  EditCartItemDialog,
  EditCreditRecordDialog,
  EditCashCreditDialog,
  HistoryDialog,
  ReceiptModal,
} from './CreditDialogs'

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
  const [depositPaymentMethod, setDepositPaymentMethod] = useState<string>('cash')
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
  const [editRecQty, setEditRecQty] = useState(0)
  const [editRecTotal, setEditRecTotal] = useState(0)
  const [editRecDeadline, setEditRecDeadline] = useState('')
  const [editRecDepositPaymentMode, setEditRecDepositPaymentMode] = useState('cash')

  // ─── Edit cash credit dialog ───
  const [editCcOpen, setEditCcOpen] = useState(false)
  const [editCcRecord, setEditCcRecord] = useState<CashCreditRecord | null>(null)
  const [editCcName, setEditCcName] = useState('')
  const [editCcPhone, setEditCcPhone] = useState('')
  const [editCcAmount, setEditCcAmount] = useState<string>('')
  const [editCcDeadline, setEditCcDeadline] = useState('')
  const [editCcDisbursements, setEditCcDisbursements] = useState<CashDisbursement[]>([{ amount: 0, paidFrom: 'cash' }])

  // ─── History dialog ───
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyRecords, setHistoryRecords] = useState<import('./types').EditHistoryRecord[]>([])
  const [historyTitle, setHistoryTitle] = useState('')

  // ─── Print/Receipt state ───
  const [showReceipt, setShowReceipt] = useState(false)
  const [receiptData, setReceiptData] = useState<ReceiptData | null>(null)

  // ─── Delete confirmation dialogs ───
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null)
  const [ccDeleteTarget, setCcDeleteTarget] = useState<{ id: string; name: string } | null>(null)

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

  /* ═══════════════════════════════════════════════════════════════════════ */
  /* ITEM CREDIT HANDLERS                                                    */
  /* ═══════════════════════════════════════════════════════════════════════ */

  const filteredStock = stockItems.filter((item) =>
    item.name.toLowerCase().includes(search.toLowerCase())
  )

  const handleSelectItem = (item: StockItem | null) => {
    setSelectedItem(item)
    if (item) setSearch(item.name)
    setShowDropdown(false)
  }

  const handleClearSelection = () => {
    setSelectedItem(null)
    setSearch('')
    setShowDropdown(false)
  }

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
          depositPaymentMode: depositPaymentMethod,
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
        setDepositPaymentMethod('cash')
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
  }, [creditorName, creditorPhone, deadline, cart, extraCharges, depositAmount, depositPaymentMethod, shopId, grandTotal, fetchCreditSales, fetchStockItems, fetchBalances])

  /* ─── Delete credit record (with confirmation) ─── */
  const handleDeleteCredit = async (id: string) => {
    // Find the record name for the dialog
    const record = creditSales.find(c => c.id === id)
    const name = record?.creditorName || record?.itemName || 'this record'
    setDeleteTarget({ id, name })
  }

  const confirmDeleteCredit = async () => {
    if (!deleteTarget || !shopId) return
    try {
      const res = await fetch(`/api/shop/credit?id=${deleteTarget.id}&shopId=${shopId}`, {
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
    } finally {
      setDeleteTarget(null)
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
    setEditRecDepositPaymentMode((record as unknown as { depositPaymentMode?: string }).depositPaymentMode || 'cash')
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
          depositPaymentMode: editRecDepositPaymentMode,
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

  const updateCcDisbursement = (index: number, field: 'amount' | 'paidFrom' | 'dailySalesAccount', value: string | number) => {
    const updated = [...ccDisbursements]
    if (field === 'amount') updated[index] = { ...updated[index], amount: parseFloat(String(value)) || 0 }
    if (field === 'paidFrom') updated[index] = { ...updated[index], paidFrom: String(value) }
    if (field === 'dailySalesAccount') updated[index] = { ...updated[index], dailySalesAccount: String(value) }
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

  /* ─── Delete cash credit (with confirmation) ─── */
  const handleDeleteCashCredit = async (id: string) => {
    const record = cashCredits.find(c => c.id === id)
    const name = record?.creditorName || 'this record'
    setCcDeleteTarget({ id, name })
  }

  const confirmDeleteCashCredit = async () => {
    if (!ccDeleteTarget || !shopId) return
    try {
      const res = await fetch(`/api/shop/cash-credits?id=${ccDeleteTarget.id}&shopId=${shopId}`, {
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
    } finally {
      setCcDeleteTarget(null)
    }
  }

  /* ─── Edit cash credit disbursements ─── */
  const addEditCcDisbursement = () => {
    setEditCcDisbursements([...editCcDisbursements, { amount: 0, paidFrom: 'cash' }])
  }

  const removeEditCcDisbursement = (index: number) => {
    if (editCcDisbursements.length <= 1) return
    setEditCcDisbursements(editCcDisbursements.filter((_, i) => i !== index))
  }

  const updateEditCcDisbursement = (index: number, field: 'amount' | 'paidFrom' | 'dailySalesAccount', value: string | number) => {
    const updated = [...editCcDisbursements]
    if (field === 'amount') updated[index] = { ...updated[index], amount: parseFloat(String(value)) || 0 }
    if (field === 'paidFrom') updated[index] = { ...updated[index], paidFrom: String(value) }
    if (field === 'dailySalesAccount') updated[index] = { ...updated[index], dailySalesAccount: String(value) }
    setEditCcDisbursements(updated)
  }

  /* ─── Open edit cash credit dialog ─── */
  const openEditCcDialog = (record: CashCreditRecord) => {
    setEditCcRecord(record)
    setEditCcName(record.creditorName)
    setEditCcPhone(record.creditorPhone || '')
    setEditCcAmount(String(record.amount))
    setEditCcDeadline(record.deadline ? record.deadline.split('T')[0] : '')
    // Parse existing disbursements
    try {
      const parsed = JSON.parse(record.cashDisbursements || '[]')
      setEditCcDisbursements(parsed.length > 0 ? parsed : [{ amount: 0, paidFrom: 'cash' }])
    } catch {
      setEditCcDisbursements([{ amount: 0, paidFrom: 'cash' }])
    }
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
          cashDisbursements: editCcDisbursements,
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
    
    const items: CartItem[] = []
    if (record.itemSource !== 'extra_charge') {
      items.push({
        name: record.itemName,
        quantity: record.quantity,
        unitPrice: record.eachUnit || record.total / (record.quantity || 1),
        totalPrice: record.total,
        stockId: record.stockId ?? '',
        itemSource: 'manual',
      })
    }
    
    setReceiptData({
      receiptNo: record.receiptNo || 'N/A',
      creditorName: record.creditorName,
      creditorPhone: record.creditorPhone,
      items,
      extraCharges: parsedExtraCharges.length > 0 ? parsedExtraCharges : [],
      grandTotal: record.grandTotal || record.total,
      deadline: record.deadline || '',
      date: record.date,
    })
    setShowReceipt(true)
  }

  /* ─── Print from receipt modal — uses window.print() ─── */
  const handlePrintFromReceipt = () => {
    window.print()
  }

  /* ─── Derived values ─── */
  const uniqueUsers = Array.from(new Set(creditSales.map((c) => c.recordedByName).filter(Boolean)))
  const uniqueCcUsers = Array.from(new Set(cashCredits.map((c) => c.recordedByName).filter(Boolean)))

  /* ─── Group credit sales by receiptNo ─── */
  const groupedRecords = creditSales.reduce((groups, record) => {
    const key = record.receiptNo || record.id
    if (!groups[key]) groups[key] = []
    groups[key].push(record)
    return groups
  }, {} as Record<string, CreditSaleRecord[]>) as Record<string, CreditSaleRecord[]>

  const groupedEntries: GroupedEntry[] = Object.entries(groupedRecords).map(([receiptNo, records]) => {
    const first = records[0]
    const itemNames = records.filter(r => r.itemSource !== 'extra_charge').map(r => `${r.itemName} x${r.quantity}`).join(', ')
    const icItemsTotal = records.filter(r => r.itemSource !== 'extra_charge').reduce((s, r) => s + r.total, 0)
    let extraChargesList: ExtraCharge[] = []
    try { extraChargesList = JSON.parse(first.extraCharges || '[]') } catch { /* ignore */ }
    const ecTotal = extraChargesList.reduce((s, ec) => s + ec.amount, 0)
    const ecServiceTotal = extraChargesList.filter(ec => ec.chargeType === 'service').reduce((s, ec) => s + ec.amount, 0)
    const ecCashTotal = extraChargesList.filter(ec => ec.chargeType === 'cash').reduce((s, ec) => s + ec.amount, 0)
    const totalAmount = icItemsTotal + ecTotal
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

  /* ═══════════════════════════════════════════════════════════════════════ */
  /* RENDER                                                                    */
  /* ═══════════════════════════════════════════════════════════════════════ */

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

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* TAB CONTENT                                                   */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      {activeTab === 'item-credit' && (
        <ItemCreditTab
          canCreate={canCreateItemCredit}
          canEdit={canEditItemCredit}
          canDelete={canDeleteItemCredit}
          loading={loading}
          saving={saving}
          showAddForm={showAddForm}
          setShowAddForm={setShowAddForm}
          creditorName={creditorName}
          setCreditorName={setCreditorName}
          creditorPhone={creditorPhone}
          setCreditorPhone={setCreditorPhone}
          deadline={deadline}
          setDeadline={setDeadline}
          search={search}
          setSearch={setSearch}
          showDropdown={showDropdown}
          setShowDropdown={setShowDropdown}
          selectedItem={selectedItem}
          onSelectItem={handleSelectItem}
          onClearSelection={handleClearSelection}
          qty={qty}
          setQty={setQty}
          manualTotal={manualTotal}
          setManualTotal={setManualTotal}
          onAddToCart={handleAddToCart}
          onFormKeyDown={handleFormKeyDown}
          cart={cart}
          onRemoveFromCart={removeFromCart}
          onEditCartItem={openCartEditDialog}
          showExtraCharges={showExtraCharges}
          setShowExtraCharges={setShowExtraCharges}
          extraCharges={extraCharges}
          ecDescription={ecDescription}
          setEcDescription={setEcDescription}
          ecAmount={ecAmount}
          setEcAmount={setEcAmount}
          ecChargeType={ecChargeType}
          setEcChargeType={setEcChargeType}
          ecDeductFrom={ecDeductFrom}
          setEcDeductFrom={setEcDeductFrom}
          onAddExtraCharge={handleAddExtraCharge}
          onRemoveExtraCharge={removeExtraCharge}
          deposit={deposit}
          setDeposit={setDeposit}
          depositPaymentMethod={depositPaymentMethod}
          setDepositPaymentMethod={setDepositPaymentMethod}
          filteredStock={filteredStock}
          accountBalances={accountBalances}
          itemsTotal={itemsTotal}
          extraChargesTotal={extraChargesTotal}
          depositAmount={depositAmount}
          grandTotal={grandTotal}
          groupedEntries={groupedEntries}
          uniqueUsers={uniqueUsers as string[]}
          selectedPeriod={selectedPeriod}
          setSelectedPeriod={setSelectedPeriod}
          periodDropdownOpen={periodDropdownOpen}
          setPeriodDropdownOpen={setPeriodDropdownOpen}
          customDateFrom={customDateFrom}
          setCustomDateFrom={setCustomDateFrom}
          customDateTo={customDateTo}
          setCustomDateTo={setCustomDateTo}
          filterUser={filterUser}
          setFilterUser={setFilterUser}
          filterStatus={filterStatus}
          setFilterStatus={setFilterStatus}
          onClearFilters={() => { setSelectedPeriod('today'); setCustomDateFrom(''); setCustomDateTo(''); setFilterUser('all'); setFilterStatus('all') }}
          onSave={handleSaveItemCredit}
          onDeleteCredit={handleDeleteCredit}
          onEditCredit={openEditRecordDialog}
          onPrintCredit={handlePrintRecord}
          onOpenHistory={(id, title) => openHistory('credit', id, title)}
          dropdownRef={dropdownRef}
          periodDropdownRef={periodDropdownRef}
        />
      )}

      {activeTab === 'cash-credit' && (
        <CashCreditTab
          canCreate={canCreateCashCredit}
          canEdit={canEditCashCredit}
          canDelete={canDeleteCashCredit}
          loading={loading}
          saving={saving}
          showCashAddForm={showCashAddForm}
          setShowCashAddForm={setShowCashAddForm}
          ccDate={ccDate}
          setCcDate={setCcDate}
          ccName={ccName}
          setCcName={setCcName}
          ccPhone={ccPhone}
          setCcPhone={setCcPhone}
          ccDeadline={ccDeadline}
          setCcDeadline={setCcDeadline}
          ccReason={ccReason}
          setCcReason={setCcReason}
          ccDisbursements={ccDisbursements}
          addCcDisbursement={addCcDisbursement}
          removeCcDisbursement={removeCcDisbursement}
          updateCcDisbursement={updateCcDisbursement}
          ccTotalAmount={ccTotalAmount}
          accountBalances={accountBalances}
          cashCredits={cashCredits}
          uniqueCcUsers={uniqueCcUsers as string[]}
          authorizedByName={user?.fullName || user?.username || ''}
          ccSelectedPeriod={ccSelectedPeriod}
          setCcSelectedPeriod={setCcSelectedPeriod}
          ccPeriodDropdownOpen={ccPeriodDropdownOpen}
          setCcPeriodDropdownOpen={setCcPeriodDropdownOpen}
          ccCustomDateFrom={ccCustomDateFrom}
          setCcCustomDateFrom={setCcCustomDateFrom}
          ccCustomDateTo={ccCustomDateTo}
          setCcCustomDateTo={setCcCustomDateTo}
          ccFilterUser={ccFilterUser}
          setCcFilterUser={setCcFilterUser}
          ccFilterStatus={ccFilterStatus}
          setCcFilterStatus={setCcFilterStatus}
          onClearCcFilters={() => { setCcSelectedPeriod('today'); setCcCustomDateFrom(''); setCcCustomDateTo(''); setCcFilterUser('all'); setCcFilterStatus('all') }}
          onSave={handleSaveCashCredit}
          onCancelForm={() => {
            setShowCashAddForm(false)
            setCcName('')
            setCcPhone('')
            setCcReason('')
            setCcDeadline('')
            setCcDisbursements([{ amount: 0, paidFrom: 'cash' }])
          }}
          onDeleteCashCredit={handleDeleteCashCredit}
          onEditCashCredit={openEditCcDialog}
          onOpenHistory={(id, title) => openHistory('cash', id, title)}
          ccPeriodDropdownRef={ccPeriodDropdownRef}
        />
      )}

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* DIALOGS                                                      */}
      {/* ═══════════════════════════════════════════════════════════════ */}

      <EditCartItemDialog
        open={editDialogOpen}
        onOpenChange={setEditDialogOpen}
        editIndex={editIndex}
        cart={cart}
        editQty={editQty}
        setEditQty={setEditQty}
        editTotal={editTotal}
        setEditTotal={setEditTotal}
        onSave={saveCartEditDialog}
      />

      <EditCreditRecordDialog
        open={editRecordOpen}
        onOpenChange={setEditRecordOpen}
        record={editRecord}
        editRecName={editRecName}
        setEditRecName={setEditRecName}
        editRecPhone={editRecPhone}
        setEditRecPhone={setEditRecPhone}
        editRecItemName={editRecItemName}
        editRecQty={editRecQty}
        setEditRecQty={setEditRecQty}
        editRecTotal={editRecTotal}
        setEditRecTotal={setEditRecTotal}
        editRecDeadline={editRecDeadline}
        setEditRecDeadline={setEditRecDeadline}
        editRecDepositPaymentMode={editRecDepositPaymentMode}
        setEditRecDepositPaymentMode={setEditRecDepositPaymentMode}
        saving={saving}
        onSave={handleSaveEditRecord}
      />

      <EditCashCreditDialog
        open={editCcOpen}
        onOpenChange={setEditCcOpen}
        record={editCcRecord}
        editCcName={editCcName}
        setEditCcName={setEditCcName}
        editCcPhone={editCcPhone}
        setEditCcPhone={setEditCcPhone}
        editCcAmount={editCcAmount}
        setEditCcAmount={setEditCcAmount}
        editCcDeadline={editCcDeadline}
        setEditCcDeadline={setEditCcDeadline}
        editCcDisbursements={editCcDisbursements}
        addEditCcDisbursement={addEditCcDisbursement}
        removeEditCcDisbursement={removeEditCcDisbursement}
        updateEditCcDisbursement={updateEditCcDisbursement}
        accountBalances={accountBalances}
        saving={saving}
        onSave={handleSaveEditCc}
      />

      <HistoryDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        title={historyTitle}
        records={historyRecords}
      />

      <ReceiptModal
        open={showReceipt}
        onOpenChange={setShowReceipt}
        receiptData={receiptData}
        shopName={currentShop?.name || 'Shop'}
        shopLocation={currentShop?.location ?? undefined}
        shopPhone={currentShop?.phone ?? undefined}
        receiptFooter={currentShop?.receiptFooter ?? undefined}
        onPrint={handlePrintFromReceipt}
      />

      {/* ─── Delete Confirmation Dialogs ─── */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Credit Record</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete the credit record for <strong>{deleteTarget?.name}</strong>? This action cannot be undone. Stock quantities will be restored.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDeleteCredit} className="bg-red-600 hover:bg-red-700 text-white">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!ccDeleteTarget} onOpenChange={(open) => { if (!open) setCcDeleteTarget(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Cash Credit Record</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete the cash credit record for <strong>{ccDeleteTarget?.name}</strong>? This action cannot be undone. Deducted amounts will be restored.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDeleteCashCredit} className="bg-red-600 hover:bg-red-700 text-white">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}