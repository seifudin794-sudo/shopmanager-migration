'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency, formatDate } from '@/lib/auth'
import type { AccountBalances, ShopUser } from '@/lib/types'
import { getBal } from '@/lib/account-utils'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Checkbox } from '@/components/ui/checkbox'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Separator } from '@/components/ui/separator'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Receipt, Plus, Pencil, Trash2, FileSpreadsheet, FileText, Search,
  Calendar, Banknote, Smartphone, Landmark, ArrowLeft, X, TrendingDown,
  ChevronDown, RotateCcw, AlertCircle, ReceiptIcon, Check, Wallet,
} from 'lucide-react'
import { toast } from 'sonner'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { exportToExcel } from '@/lib/excel-utils'
import { downloadPdfBlob, addThankYouFooter } from '@/lib/pdf-utils'
import { getDateRange, periodOptions, periodLabels, type PeriodOption, todayStr } from '@/lib/date-utils'

/* ─── Types ─── */

interface ExpenseRecord {
  id: string
  expenseType: string
  person: string
  authorizedBy: string
  reason: string
  amount: number
  date: string
  postedByName: string
  saveAsUsual: boolean
  paidFrom?: string
}

interface UsualExpense {
  id: string
  name: string
  expenseType: string
  person: string
  authorizedBy: string
  amount: number
}

/* ─── Period helpers (from @/lib/date-utils) ─── */

/* ─── Helpers ─── */

const TYPE_BADGE_COLORS: Record<string, string> = { daily: 'bg-blue-100 text-blue-800', monthly: 'bg-purple-100 text-purple-800', yearly: 'bg-emerald-100 text-emerald-800', one_time: 'bg-amber-100 text-amber-800' }
const TYPE_LABELS: Record<string, string> = { daily: 'Daily', monthly: 'Monthly', yearly: 'Yearly', one_time: 'One Time' }
const TYPE_BORDER: Record<string, string> = { daily: 'border-l-blue-500', monthly: 'border-l-purple-500', yearly: 'border-l-emerald-500', one_time: 'border-l-amber-500' }

const PF_BADGE: Record<string, string> = { daily_sales: 'bg-orange-100 text-orange-800', cash: 'bg-emerald-100 text-emerald-800', mpesa: 'bg-blue-100 text-blue-800', bank: 'bg-purple-100 text-purple-800' }
const PF_ICON: Record<string, React.ReactNode> = { daily_sales: <TrendingDown className="h-3 w-3" />, cash: <Banknote className="h-3 w-3" />, mpesa: <Smartphone className="h-3 w-3" />, bank: <Landmark className="h-3 w-3" /> }
const PF_LABEL: Record<string, string> = { daily_sales: 'Daily Sales', cash: 'Cash', mpesa: 'M-Pesa', bank: 'Bank' }

/* ═══════════════════════════════════════════════════════════════════════ */

export function Expenses() {
  const { currentShop, hasPermission, user, setShopPage } = useAppStore()
  const shopId = currentShop?.id || user?.shopId
  const shopName = currentShop?.name || 'Shop'

  const [expenses, setExpenses] = useState<ExpenseRecord[]>([])
  const [usualExpenses, setUsualExpenses] = useState<UsualExpense[]>([])
  const [accountBalances, setAccountBalances] = useState<AccountBalances | null>(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [activeTab, setActiveTab] = useState<'expenses' | 'usual'>('expenses')

  // Filters
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodOption>('today')
  const [periodDropdownOpen, setPeriodDropdownOpen] = useState(false)
  const [customDateFrom, setCustomDateFrom] = useState('')
  const [customDateTo, setCustomDateTo] = useState('')
  const [computedDateFrom, setComputedDateFrom] = useState('')
  const [computedDateTo, setComputedDateTo] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [paidFromFilter, setPaidFromFilter] = useState('all')
  const [postedByFilter, setPostedByFilter] = useState('all')
  const periodDropdownRef = useRef<HTMLDivElement>(null)

  // Shop users
  const [shopUsers, setShopUsers] = useState<ShopUser[]>([])

  // Add expense — INLINE form
  const [showAddForm, setShowAddForm] = useState(false)
  const [addDate, setAddDate] = useState(todayStr())
  const [addPerson, setAddPerson] = useState('')
  const [addAuthBy, setAddAuthBy] = useState('')
  const [addReason, setAddReason] = useState('')
  const [addAmount, setAddAmount] = useState<string>('')
  const [addSaveUsual, setAddSaveUsual] = useState(false)
  const [addExpenseType, setAddExpenseType] = useState<string>('daily')
  const [addPaidFrom, setAddPaidFrom] = useState<string>('daily_sales')
  const [addDailySalesSource, setAddDailySalesSource] = useState<string>('cash')
  const [saving, setSaving] = useState(false)
  const [confirmSave, setConfirmSave] = useState<'add' | 'edit' | null>(null)

  // Edit modal
  const [editExpense, setEditExpense] = useState<ExpenseRecord | null>(null)
  const [editType, setEditType] = useState('')
  const [editPerson, setEditPerson] = useState('')
  const [editAuthBy, setEditAuthBy] = useState('')
  const [editReason, setEditReason] = useState('')
  const [editAmount, setEditAmount] = useState<string>('')
  const [editPaidFrom, setEditPaidFrom] = useState('')
  const [editDailySalesSource, setEditDailySalesSource] = useState<string>('cash')

  // Delete confirmation
  const [deleteExpense, setDeleteExpense] = useState<ExpenseRecord | null>(null)

  // Usual expense — inline add-to-expense form
  const [usualAddId, setUsualAddId] = useState<string | null>(null)
  const [usualAddAmount, setUsualAddAmount] = useState<string>('')
  const [usualAddPaidFrom, setUsualAddPaidFrom] = useState<string>('daily_sales')
  const [usualAddDailySalesSource, setUsualAddDailySalesSource] = useState<string>('cash')

  // Usual expense — edit dialog
  const [editUsual, setEditUsual] = useState<UsualExpense | null>(null)
  const [editUsualName, setEditUsualName] = useState('')
  const [editUsualPerson, setEditUsualPerson] = useState('')
  const [editUsualAuthBy, setEditUsualAuthBy] = useState('')
  const [editUsualAmount, setEditUsualAmount] = useState<string>('')

  // Usual expense — delete
  const [deleteUsual, setDeleteUsual] = useState<UsualExpense | null>(null)

  const canAdd = hasPermission('add_expense')
  const canEdit = hasPermission('edit_expense')
  const canDelete = hasPermission('delete_expense')
  const isSubadmin = user?.role === 'subadmin'

  /* ─── Compute date range ─── */
  useEffect(() => {
    const range = getDateRange(selectedPeriod, customDateFrom, customDateTo)
    setComputedDateFrom(range.dateFrom)
    setComputedDateTo(range.dateTo)
  }, [selectedPeriod, customDateFrom, customDateTo])

  /* ─── Close period dropdown on outside click ─── */
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (periodDropdownRef.current && !periodDropdownRef.current.contains(e.target as Node)) setPeriodDropdownOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  /* ─── Fetch data ─── */
  const fetchExpenses = useCallback(async () => {
    if (!shopId) return
    setLoading(true)
    try {
      const params = new URLSearchParams({ shopId })
      if (computedDateFrom) params.set('dateFrom', computedDateFrom)
      if (computedDateTo) params.set('dateTo', computedDateTo)
      if (typeFilter !== 'all') params.set('expenseType', typeFilter)
      if (postedByFilter && postedByFilter !== 'all') params.set('postedBy', postedByFilter)
      const res = await fetch(`/api/shop/expenses?${params}`, { })
      if (res.ok) { const json = await res.json(); setExpenses(json.data || json.expenses || json || []) }
    } catch { /* */ } finally { setLoading(false) }
  }, [shopId, computedDateFrom, computedDateTo, typeFilter, postedByFilter])

  const fetchUsual = useCallback(async () => {
    if (!shopId) return
    try {
      const res = await fetch(`/api/shop/expenses/usual?shopId=${shopId}`, { })
      if (res.ok) { const json = await res.json(); setUsualExpenses(json.data || json.usualExpenses || json || []) }
    } catch { /* */ }
  }, [shopId])

  const fetchAccountBalances = useCallback(async () => {
    if (!shopId) return
    try {
      const res = await fetch(`/api/shop/accounts-balances?shopId=${shopId}`, { })
      if (res.ok) { const json = await res.json(); const d = json.data; setAccountBalances({ cashBalance: d.cashBalance || 0, mpesaBalance: d.mpesaBalance || 0, bankBalance: d.bankBalance || 0 }) }
    } catch { /* */ }
  }, [shopId])

  useEffect(() => { if (!shopId) return; fetch(`/api/shop/accounts?shopId=${shopId}`, { }).then(r => r.ok ? r.json() : null).then(j => { if (j?.data) setShopUsers(j.data); else if (Array.isArray(j)) setShopUsers(j) }).catch(() => {}) }, [shopId])

  useEffect(() => { fetchExpenses() }, [fetchExpenses])
  useEffect(() => { if (activeTab === 'usual') fetchUsual() }, [activeTab, fetchUsual])
  useEffect(() => { fetchAccountBalances() }, [fetchAccountBalances])
  useEffect(() => { const h = () => { fetchExpenses(); fetchAccountBalances(); if (activeTab === 'usual') fetchUsual() }; window.addEventListener('shop-refresh', h); return () => window.removeEventListener('shop-refresh', h) }, [fetchExpenses, fetchAccountBalances, fetchUsual, activeTab])

  const deductFromAccount = async (paidFrom: string, amount: number, reason: string) => {
    if (!paidFrom || paidFrom === 'daily_sales' || !shopId) return
    try { await fetch('/api/shop/accounts-balances', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shopId, type: 'manual_adjustment', account: paidFrom, action: 'deduct', amount, description: `Expense: ${reason}` }) }) } catch { /* */ }
  }

  /* ─── Add Expense (inline) ─── */
  const handleAddExpenseRequest = () => {
    const errors: string[] = []
    if (!addReason.trim()) errors.push('Reason')
    const amount = parseFloat(addAmount) || 0
    if (amount <= 0) errors.push('Amount (must be positive)')
    if (errors.length > 0) {
      toast.error(`Missing required fields: ${errors.join(', ')}`)
      return
    }
    if (addPaidFrom && addPaidFrom !== 'daily_sales' && accountBalances) {
      const balance = getBal(addPaidFrom, accountBalances)
      if (amount > balance) {
        toast.error(`Insufficient ${PF_LABEL[addPaidFrom] || addPaidFrom} balance (${formatCurrency(balance)})`)
        return
      }
    }
    if (addPaidFrom === 'daily_sales' && accountBalances) {
      const balance = getBal(addDailySalesSource, accountBalances)
      if (amount > balance) {
        toast.error(`Insufficient ${PF_LABEL[addDailySalesSource] || addDailySalesSource} balance (${formatCurrency(balance)})`)
        return
      }
    }
    setConfirmSave('add')
  }

  const handleAddExpense = async () => {
    setConfirmSave(null)
    if (!addReason.trim()) { toast.error('Reason is required'); return }
    const amount = parseFloat(addAmount) || 0
    if (amount <= 0) { toast.error('Amount must be positive'); return }
    if (addPaidFrom && addPaidFrom !== 'daily_sales' && accountBalances) {
      const balance = getBal(addPaidFrom, accountBalances)
      if (amount > balance) { toast.error(`Insufficient ${PF_LABEL[addPaidFrom] || addPaidFrom} balance (${formatCurrency(balance)})`); return }
    }
    if (!shopId) return
    setSaving(true)
    try {
      const res = await fetch('/api/shop/expenses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shopId, date: addDate, expenseType: addExpenseType, person: addPerson, authorizedBy: isSubadmin ? (user?.fullName || user?.username) : addAuthBy, reason: addReason, amount, paidFrom: addPaidFrom || 'daily_sales', dailySalesSource: addPaidFrom === 'daily_sales' ? addDailySalesSource : undefined, saveAsUsual: addSaveUsual, postedBy: user?.id, postedByName: user?.fullName || user?.username }) })
      if (res.ok) {
        if (addPaidFrom && addPaidFrom !== 'daily_sales') await deductFromAccount(addPaidFrom, amount, addReason)
        toast.success('Expense added successfully')
        setShowAddForm(false)
        resetAddForm()
        fetchExpenses(); fetchAccountBalances()
      } else { const err = await res.json(); toast.error(err.error || 'Failed to add expense') }
    } catch { toast.error('Network error') } finally { setSaving(false) }
  }

  const resetAddForm = () => { setAddDate(todayStr()); setAddPerson(''); setAddAuthBy(''); setAddReason(''); setAddExpenseType('daily'); setAddAmount(''); setAddSaveUsual(false); setAddPaidFrom('daily_sales'); setAddDailySalesSource('cash') }

  /* ─── Usual expense: add to expenses (inline) ─── */
  const handleOpenUsualAdd = (u: UsualExpense) => {
    if (usualAddId === u.id) { setUsualAddId(null); return }
    setUsualAddId(u.id)
    setUsualAddAmount(String(u.amount))
    setUsualAddPaidFrom('daily_sales')
    setUsualAddDailySalesSource('cash')
  }

  const handleConfirmUsualAdd = async (u: UsualExpense) => {
    const amount = parseFloat(usualAddAmount) || 0
    if (amount <= 0) { toast.error('Amount must be positive'); return }
    if (!shopId) return
    try {
      const res = await fetch('/api/shop/expenses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shopId, date: todayStr(), expenseType: u.expenseType, person: u.person, authorizedBy: u.authorizedBy, reason: u.name, amount, paidFrom: usualAddPaidFrom || 'daily_sales', dailySalesSource: usualAddPaidFrom === 'daily_sales' ? usualAddDailySalesSource : undefined, postedBy: user?.id, postedByName: user?.fullName || user?.username }) })
      if (res.ok) {
        if (usualAddPaidFrom && usualAddPaidFrom !== 'daily_sales') await deductFromAccount(usualAddPaidFrom, amount, u.name)
        toast.success(`"${u.name}" added to expenses`)
        setUsualAddId(null)
        fetchExpenses(); fetchAccountBalances()
      } else { toast.error('Failed to add expense') }
    } catch { toast.error('Network error') }
  }

  /* ─── Usual expense: edit ─── */
  const handleEditUsualOpen = (u: UsualExpense) => { setEditUsual(u); setEditUsualName(u.name); setEditUsualPerson(u.person); setEditUsualAuthBy(u.authorizedBy); setEditUsualAmount(String(u.amount)) }

  const handleEditUsualSave = async () => {
    if (!editUsual) return
    setSaving(true)
    try {
      const res = await fetch(`/api/shop/expenses/usual/${editUsual.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shopId, name: editUsualName, person: editUsualPerson, authorizedBy: editUsualAuthBy, amount: parseFloat(editUsualAmount) || 0 }) })
      if (res.ok) { toast.success('Usual expense updated'); setEditUsual(null); fetchUsual() }
      else { toast.error('Failed to update') }
    } catch { toast.error('Network error') } finally { setSaving(false) }
  }

  /* ─── Usual expense: delete ─── */
  const handleDeleteUsual = async () => {
    if (!deleteUsual) return
    try {
      const res = await fetch(`/api/shop/expenses/usual/${deleteUsual.id}?shopId=${shopId}`, { method: 'DELETE' })
      if (res.ok) { toast.success('Usual expense deleted'); setDeleteUsual(null); fetchUsual() }
      else { toast.error('Failed to delete') }
    } catch { toast.error('Network error') }
  }

  /* ─── Edit expense ─── */
  const handleEditOpen = (exp: ExpenseRecord) => { setEditExpense(exp); setEditType(exp.expenseType); setEditPerson(exp.person); setEditAuthBy(exp.authorizedBy); setEditReason(exp.reason); setEditAmount(String(exp.amount)); setEditPaidFrom(exp.paidFrom || ''); setEditDailySalesSource('cash') }

  const handleEditSaveRequest = () => {
    if (!editExpense) return
    const errors: string[] = []
    if (!editReason.trim()) errors.push('Reason')
    if ((parseFloat(editAmount) || 0) <= 0) errors.push('Amount (must be positive)')
    if (errors.length > 0) {
      toast.error(`Missing required fields: ${errors.join(', ')}`)
      return
    }
    setConfirmSave('edit')
  }

  const handleEditSave = async () => {
    setConfirmSave(null)
    if (!editExpense) return
    setSaving(true)
    try {
      const res = await fetch(`/api/shop/expenses/${editExpense.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shopId, expenseType: editType, person: editPerson, authorizedBy: editAuthBy, reason: editReason, amount: parseFloat(editAmount) || 0, paidFrom: editPaidFrom, dailySalesSource: editPaidFrom === 'daily_sales' ? editDailySalesSource : undefined }) })
      if (res.ok) { toast.success('Expense updated'); setEditExpense(null); fetchExpenses() }
      else { toast.error('Failed to update') }
    } catch { toast.error('Network error') } finally { setSaving(false) }
  }

  /* ─── Delete expense ─── */
  const handleDelete = async () => {
    if (!deleteExpense) return
    try {
      const res = await fetch(`/api/shop/expenses/${deleteExpense.id}?shopId=${shopId}`, { method: 'DELETE' })
      if (res.ok) {
        if (deleteExpense.paidFrom && deleteExpense.paidFrom !== 'daily_sales') {
          try { await fetch('/api/shop/accounts-balances', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shopId, type: 'manual_adjustment', account: deleteExpense.paidFrom, action: 'add', amount: deleteExpense.amount, description: `Expense deleted: ${deleteExpense.reason}` }) }) } catch { /* */ }
        }
        toast.success('Expense deleted'); setDeleteExpense(null); fetchExpenses(); fetchAccountBalances()
      } else { const err = await res.json(); toast.error(err.error || 'Failed to delete') }
    } catch { toast.error('Network error') }
  }

  /* ─── Export ─── */
  const exportExcel = () => { exportToExcel({ data: filteredExpenses.map(e => ({ Date: formatDate(e.date), Type: TYPE_LABELS[e.expenseType] || e.expenseType, Reason: e.reason, Person: e.person || '-', 'Auth By': e.authorizedBy || '-', Amount: e.amount, 'Paid From': PF_LABEL[e.paidFrom || ''] || e.paidFrom || '-', 'Posted By': e.postedByName })), sheetName: 'Expenses', filename: 'expenses_report' }) }
  const exportPDF = () => { try { const id = toast.loading('Generating PDF...'); const doc = new jsPDF(); doc.setFontSize(16); doc.text('Expense Report', 14, 22); doc.setFontSize(10); doc.text(`${currentShop?.name || 'Shop'}`, 14, 30); autoTable(doc, { startY: 36, head: [['Date', 'Type', 'Reason', 'Person', 'Auth By', 'Amount', 'Paid From', 'Posted By']], body: filteredExpenses.map(e => [formatDate(e.date), TYPE_LABELS[e.expenseType] || e.expenseType, e.reason, e.person || '-', e.authorizedBy || '-', formatCurrency(e.amount), PF_LABEL[e.paidFrom || ''] || e.paidFrom || '-', e.postedByName]) }); addThankYouFooter(doc, { isAutoTable: true, lastAutoTableFinalY: (doc as any).lastAutoTable?.finalY }); const pdfBlob = doc.output('blob'); downloadPdfBlob(pdfBlob, 'expenses_report.pdf'); toast.success('PDF downloaded successfully', { id }); } catch { toast.error('Failed to generate PDF. Please try again.'); } }

  /* ─── Computed ─── */
  const filteredExpenses = expenses.filter(e => {
    const ms = e.reason.toLowerCase().includes(search.toLowerCase()) || e.person.toLowerCase().includes(search.toLowerCase()) || e.authorizedBy.toLowerCase().includes(search.toLowerCase())
    const mp = paidFromFilter === 'all' || e.paidFrom === paidFromFilter
    return ms && mp
  })
  const filteredTotal = filteredExpenses.reduce((s, e) => s + e.amount, 0)
  const clearFilters = () => { setSelectedPeriod('today'); setCustomDateFrom(''); setCustomDateTo(''); setTypeFilter('all'); setPaidFromFilter('all'); setPostedByFilter('all'); setSearch('') }
  const hasActiveFilters = selectedPeriod !== 'today' || typeFilter !== 'all' || paidFromFilter !== 'all' || postedByFilter !== 'all' || search

  /* ─── Paid From Select (reused) ─── */
  const PaidFromSelect = ({ value, onValueChange, className }: { value: string; onValueChange: (v: string) => void; className?: string }) => (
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

  /* ─── Daily Sales Source Sub-Select ─── */
  const DailySalesSourceSelect = ({ value, onValueChange, className }: { value: string; onValueChange: (v: string) => void; className?: string }) => (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger className={className || 'border-2 border-orange-400 focus:ring-orange-400'}>
        <SelectValue placeholder="Select account" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="cash"><span className="flex items-center gap-2"><Banknote className="h-3.5 w-3.5 text-emerald-600" /> Cash ({formatCurrency(getBal('cash', accountBalances))})</span></SelectItem>
        <SelectItem value="mpesa"><span className="flex items-center gap-2"><Smartphone className="h-3.5 w-3.5 text-blue-600" /> M-Pesa ({formatCurrency(getBal('mpesa', accountBalances))})</span></SelectItem>
        <SelectItem value="bank"><span className="flex items-center gap-2"><Landmark className="h-3.5 w-3.5 text-purple-600" /> Bank ({formatCurrency(getBal('bank', accountBalances))})</span></SelectItem>
      </SelectContent>
    </Select>
  )

  /* ═══════════════════════════════════════════════════════════════════════ */
  /*  RENDER                                                                */
  /* ═══════════════════════════════════════════════════════════════════════ */

  return (
    <div className="p-4 lg:p-6 space-y-4">

      {/* ═══ HEADER ═══ */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          {activeTab === 'usual' && (
            <Button variant="ghost" size="icon" onClick={() => setActiveTab('expenses')} className="h-9 w-9">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          )}
          {activeTab === 'expenses' && (
            <Button variant="ghost" size="icon" onClick={() => setShopPage('home')} className="h-9 w-9">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          )}
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Receipt className="h-5 w-5 sm:h-6 sm:w-6 text-[#e94560]" />
              {activeTab === 'usual' ? 'Usual Expenses' : 'Expenses'}
            </h1>
            <p className="text-sm text-muted-foreground">Shop: {shopName}</p>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          {canAdd && activeTab === 'expenses' && (
            <Button className="bg-[#e94560] hover:bg-[#d63850]" onClick={() => setShowAddForm(!showAddForm)}>
              <Plus className="h-4 w-4 mr-2" /> {showAddForm ? 'Cancel' : 'Add Expense'}
            </Button>
          )}
          {activeTab === 'expenses' && (
            <Button className="bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => setActiveTab('usual')}>
              <Wallet className="h-4 w-4 mr-2" /> Usual Expenses
            </Button>
          )}
          {activeTab === 'expenses' && (
            <>
              <Button variant="outline" size="sm" onClick={exportExcel} className="text-green-700 border-green-300 hover:bg-green-50"><FileSpreadsheet className="h-4 w-4 mr-1" /> Excel</Button>
              <Button variant="outline" size="sm" onClick={exportPDF} className="text-red-700 border-red-300 hover:bg-red-50"><FileText className="h-4 w-4 mr-1" /> PDF</Button>
            </>
          )}
        </div>
      </div>

      {/* ═══ USUAL EXPENSES TAB ═══ */}
      {activeTab === 'usual' ? (
        <>
          <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 flex items-center gap-2">
            <Wallet className="h-4 w-4 text-orange-600 shrink-0" />
            <p className="text-sm text-orange-800">Usual expenses are recurring costs like food, transport etc. Add them to expenses quickly without re-typing every day.</p>
          </div>

          {usualExpenses.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center mb-4"><Wallet className="h-8 w-8 text-gray-400" /></div>
              <h3 className="text-lg font-semibold text-gray-700">No usual expenses saved</h3>
              <p className="text-sm text-muted-foreground mt-1">Check &quot;Save as Usual Expense&quot; when adding an expense to save it here</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-gray-200 shadow-sm">
              <Table>
                <TableHeader>
                  <TableRow className="border-b-2 border-gray-300">
                    <TableHead className="bg-[#1a1a2e] text-white font-bold text-xs uppercase tracking-wider py-3 px-4">Name</TableHead>
                    <TableHead className="bg-purple-50 text-purple-800 font-bold text-xs uppercase tracking-wider py-3 px-4">Type</TableHead>
                    <TableHead className="bg-blue-50 text-blue-800 font-bold text-xs uppercase tracking-wider py-3 px-4">Person</TableHead>
                    <TableHead className="bg-orange-50 text-orange-800 font-bold text-xs uppercase tracking-wider py-3 px-4">Authorized</TableHead>
                    <TableHead className="bg-[#e94560] text-white font-bold text-xs uppercase tracking-wider py-3 px-4 text-right">Amount</TableHead>
                    <TableHead className="bg-gray-100 text-gray-700 font-bold text-xs uppercase tracking-wider py-3 px-4 text-center">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {usualExpenses.map((u) => (
                    <>
                      <TableRow key={u.id} className="border-b border-gray-200 hover:bg-gray-50/80">
                        <TableCell className="py-3 px-4">
                          <span className="font-bold text-gray-900">{u.name}</span>
                        </TableCell>
                        <TableCell className="py-3 px-4">
                          <Badge className={`${TYPE_BADGE_COLORS[u.expenseType] || 'bg-gray-100 text-gray-800'} text-xs font-semibold`}>
                            {TYPE_LABELS[u.expenseType] || u.expenseType}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-3 px-4">
                          <span className="text-sm font-medium text-gray-700">{u.person || '-'}</span>
                        </TableCell>
                        <TableCell className="py-3 px-4">
                          <span className="text-sm font-medium text-orange-700">{u.authorizedBy || '-'}</span>
                        </TableCell>
                        <TableCell className="py-3 px-4 text-right">
                          <span className="font-bold text-[#e94560]">{formatCurrency(u.amount)}</span>
                        </TableCell>
                        <TableCell className="py-3 px-4">
                          <div className="flex items-center gap-2 justify-center">
                            <Button
                              className="bg-emerald-600 hover:bg-emerald-700 text-white py-2 px-3 text-sm font-bold"
                              onClick={() => handleOpenUsualAdd(u)}
                            >
                              <Plus className="h-4 w-4 mr-1" /> Add
                            </Button>
                            {canEdit && (
                              <Button variant="ghost" size="icon" className="h-8 w-8 text-blue-600 hover:text-blue-800 hover:bg-blue-50" onClick={() => handleEditUsualOpen(u)} title="Edit">
                                <Pencil className="h-4 w-4" />
                              </Button>
                            )}
                            {canDelete && (
                              <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => setDeleteUsual(u)} title="Delete">
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>

                      {/* Inline add-to-expense form — expanded below the row */}
                      {usualAddId === u.id && (
                        <TableRow key={`form-${u.id}`} className="bg-gray-50/80">
                          <TableCell colSpan={6} className="py-4 px-6">
                            <div className="rounded-lg border-2 border-emerald-300 p-4 space-y-3 bg-white">
                              <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide flex items-center gap-1">
                                <Receipt className="h-3.5 w-3.5" /> Add to Expenses: <span className="text-[#e94560] font-bold">{u.name}</span>
                              </p>
                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <Label className="text-xs font-semibold text-emerald-700">Amount (KSh)</Label>
                                  <Input type="number" min={0} value={usualAddAmount} onChange={(e) => setUsualAddAmount(e.target.value)} className="mt-1 border-2 border-emerald-400 font-bold text-center focus:ring-emerald-400" />
                                </div>
                                <div>
                                  <Label className="text-xs font-semibold text-pink-700">Paid From</Label>
                                  <div className="mt-1">
                                    <PaidFromSelect value={usualAddPaidFrom} onValueChange={setUsualAddPaidFrom} className="border-2 border-pink-400 focus:ring-pink-400" />
                                  </div>
                                </div>
                              </div>
                              {usualAddPaidFrom === 'daily_sales' && (
                                <div>
                                  <Label className="text-xs font-semibold text-orange-700">Deduct From Account</Label>
                                  <div className="mt-1"><DailySalesSourceSelect value={usualAddDailySalesSource} onValueChange={setUsualAddDailySalesSource} className="border-2 border-orange-400 focus:ring-orange-400" /></div>
                                </div>
                              )}
                              {/* Green TOTAL bar */}
                              <div className="bg-emerald-600 text-white rounded-lg px-4 py-2.5 flex items-center justify-between">
                                <span className="font-semibold text-sm">TOTAL</span>
                                <span className="font-bold">{formatCurrency(parseFloat(usualAddAmount) || 0)}</span>
                              </div>
                              <div className="flex gap-2">
                                <Button className="flex-1 bg-[#e94560] hover:bg-[#d63850] text-white" onClick={() => handleConfirmUsualAdd(u)}>
                                  <Plus className="h-4 w-4 mr-1" /> Add to Expense
                                </Button>
                                <Button variant="outline" className="flex-1" onClick={() => setUsualAddId(null)}>Cancel</Button>
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      ) : (
        <>
          {/* ═══ ADD EXPENSE — INLINE ═══ */}
          {canAdd && showAddForm && (
            <Card className="border-0 shadow-sm overflow-hidden">
              {/* Dark blue header */}
              <div className="bg-[#1a1a2e] text-white px-4 py-3 flex items-center justify-between">
                <span className="text-sm font-bold flex items-center gap-2"><Plus className="h-4 w-4" /> Add New Expense</span>
                <Button variant="ghost" size="icon" className="h-7 w-7 text-white hover:bg-white/20" onClick={() => { setShowAddForm(false); resetAddForm() }}><X className="h-4 w-4" /></Button>
              </div>
              <CardContent className="p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <Label className="text-sm font-medium">Date</Label>
                    <Input type="date" value={addDate} onChange={(e) => setAddDate(e.target.value)} className="mt-1" />
                  </div>
                  <div>
                    <Label className="text-sm font-medium">Person</Label>
                    <Input value={addPerson} onChange={(e) => setAddPerson(e.target.value)} placeholder="Who incurred it" className="mt-1" />
                  </div>
                  <div>
                    <Label className="text-sm font-medium">Authorized By (Optional)</Label>
                    <Input value={isSubadmin ? (user?.fullName || user?.username) : addAuthBy} onChange={(e) => setAddAuthBy(e.target.value)} disabled={isSubadmin} placeholder="Who authorized" className="mt-1" />
                  </div>
                </div>

                {/* Reason + Type — side by side */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-sm font-medium">Reason</Label>
                    <Input value={addReason} onChange={(e) => setAddReason(e.target.value)} placeholder="Why" className="mt-1 border-2 border-gray-300 focus:border-[#e94560]" />
                  </div>
                  <div>
                    <Label className="text-sm font-medium">Expense Type</Label>
                    <Select value={addExpenseType} onValueChange={setAddExpenseType}>
                      <SelectTrigger className="mt-1 border-2 border-purple-400 focus:ring-purple-400">
                        <SelectValue placeholder="Select type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="daily"><span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-blue-500" /> Daily</span></SelectItem>
                        <SelectItem value="monthly"><span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-purple-500" /> Monthly</span></SelectItem>
                        <SelectItem value="yearly"><span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Yearly</span></SelectItem>
                        <SelectItem value="one_time"><span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-amber-500" /> One Time</span></SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Amount & Paid From — styled */}
                <div className="rounded-lg border-2 border-gray-200 p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label className="text-sm font-semibold text-emerald-700">Amount (KSh)</Label>
                      <Input type="number" min={0} value={addAmount} onChange={(e) => setAddAmount(e.target.value)} placeholder="0.00" className="mt-1 border-2 border-emerald-400 font-bold text-center focus:ring-emerald-400" />
                    </div>
                    <div>
                      <Label className="text-sm font-semibold text-pink-700">Paid From</Label>
                      <div className="mt-1"><PaidFromSelect value={addPaidFrom} onValueChange={setAddPaidFrom} /></div>
                    </div>
                  </div>

                  {/* Insufficient balance warning */}
                  {addPaidFrom && addPaidFrom !== 'daily_sales' && parseFloat(addAmount) > 0 && accountBalances && parseFloat(addAmount) > getBal(addPaidFrom, accountBalances) && (
                    <div className="flex items-center gap-2 p-2.5 bg-red-50 border border-red-200 rounded-lg">
                      <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                      <span className="text-sm text-red-800">Insufficient {PF_LABEL[addPaidFrom]} balance. Available: <strong>{formatCurrency(getBal(addPaidFrom, accountBalances))}</strong></span>
                    </div>
                  )}
                  {/* Deduction preview */}
                  {addPaidFrom && addPaidFrom !== 'daily_sales' && parseFloat(addAmount) > 0 && accountBalances && parseFloat(addAmount) <= getBal(addPaidFrom, accountBalances) && (
                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                      <p className="text-sm text-amber-800"><strong>{formatCurrency(parseFloat(addAmount))}</strong> will be deducted from <span className="font-medium">{PF_LABEL[addPaidFrom]}</span>. New balance: <strong>{formatCurrency(getBal(addPaidFrom, accountBalances) - parseFloat(addAmount))}</strong></p>
                    </div>
                  )}
                  {/* Daily Sales info + sub-select */}
                  {addPaidFrom === 'daily_sales' && (
                    <div className="space-y-2">
                      <div className="bg-orange-50 border border-orange-200 rounded-lg p-2.5">
                        <p className="text-sm text-orange-800"><TrendingDown className="h-3.5 w-3.5 inline mr-1" />Expense from daily sales — select which account to deduct from:</p>
                      </div>
                      <div>
                        <Label className="text-xs font-semibold text-orange-700">Deduct From Account</Label>
                        <div className="mt-1"><DailySalesSourceSelect value={addDailySalesSource} onValueChange={setAddDailySalesSource} /></div>
                      </div>
                      {parseFloat(addAmount) > 0 && accountBalances && parseFloat(addAmount) > getBal(addDailySalesSource, accountBalances) && (
                        <div className="flex items-center gap-2 p-2.5 bg-red-50 border border-red-200 rounded-lg">
                          <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                          <span className="text-sm text-red-800">Insufficient {PF_LABEL[addDailySalesSource]} balance. Available: <strong>{formatCurrency(getBal(addDailySalesSource, accountBalances))}</strong></span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Green TOTAL bar */}
                <div className="bg-emerald-600 text-white rounded-lg px-4 py-3 flex items-center justify-between">
                  <span className="font-semibold">TOTAL</span>
                  <span className="font-bold text-lg">{formatCurrency(parseFloat(addAmount) || 0)}</span>
                </div>

                {/* Save as Usual */}
                <div className="flex items-center gap-2">
                  <Checkbox id="save-usual" checked={addSaveUsual} onCheckedChange={(checked) => setAddSaveUsual(!!checked)} />
                  <Label htmlFor="save-usual" className="text-sm">Save as Usual Expense</Label>
                </div>

                {/* Buttons */}
                <div className="flex gap-3">
                  <Button className="flex-1 bg-[#1a1a2e] hover:bg-[#2a2a4e] text-white" onClick={handleAddExpenseRequest} disabled={saving}>
                    {saving ? 'Saving...' : 'Add Expense'}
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
                  <button type="button" onClick={() => setPeriodDropdownOpen(!periodDropdownOpen)} className="flex items-center justify-between w-full rounded-md border-2 border-blue-300 bg-blue-50/50 px-3 py-2 text-sm font-medium text-blue-900 hover:bg-blue-100/50">
                    <span className="truncate">{periodLabels[selectedPeriod]}</span>
                    <ChevronDown className="h-4 w-4 opacity-50 shrink-0 ml-1" />
                  </button>
                  {periodDropdownOpen && (
                    <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover text-popover-foreground shadow-md">
                      <div className="p-1 max-h-64 overflow-y-auto">
                        {periodOptions.map((opt) => (
                          <button key={opt} type="button" onClick={() => { setSelectedPeriod(opt); if (opt !== 'custom') setPeriodDropdownOpen(false) }} className={`w-full text-left px-3 py-2 text-sm rounded-sm hover:bg-accent hover:text-accent-foreground ${selectedPeriod === opt ? 'bg-accent text-accent-foreground font-medium' : ''}`}>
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

                {/* TYPE — purple tint */}
                <div>
                  <Label className="text-xs font-bold text-purple-700 mb-1 block">TYPE</Label>
                  <Select value={typeFilter} onValueChange={setTypeFilter}>
                    <SelectTrigger className="h-9 border-2 border-purple-300 bg-purple-50/50 text-purple-900 font-medium"><SelectValue placeholder="All Types" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Types</SelectItem>
                      <SelectItem value="daily">Daily</SelectItem>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="yearly">Yearly</SelectItem>
                      <SelectItem value="one_time">One Time</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* PAID FROM — orange tint */}
                <div>
                  <Label className="text-xs font-bold text-orange-700 mb-1 block">PAID FROM</Label>
                  <Select value={paidFromFilter} onValueChange={setPaidFromFilter}>
                    <SelectTrigger className="h-9 border-2 border-orange-300 bg-orange-50/50 text-orange-900 font-medium"><SelectValue placeholder="All Sources" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Sources</SelectItem>
                      <SelectItem value="daily_sales">Daily Sales</SelectItem>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="mpesa">M-Pesa</SelectItem>
                      <SelectItem value="bank">Bank</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* POSTED BY — teal tint */}
                <div>
                  <Label className="text-xs font-bold text-teal-700 mb-1 block">POSTED BY</Label>
                  <Select value={postedByFilter} onValueChange={setPostedByFilter}>
                    <SelectTrigger className="h-9 border-2 border-teal-300 bg-teal-50/50 text-teal-900 font-medium"><SelectValue placeholder="All Users" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Users</SelectItem>
                      {shopUsers.map((u) => (<SelectItem key={u.id} value={u.id}>{u.fullName || u.username}</SelectItem>))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Search row */}
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input placeholder="Search by reason, person, or authorized by..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8 border-2 border-gray-300" />
                </div>
                {hasActiveFilters && (
                  <Button variant="outline" size="sm" onClick={clearFilters} className="border-2 border-red-300 text-red-700 hover:bg-red-50"><RotateCcw className="h-4 w-4 mr-1" /> Clear</Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* ═══ EXPENSES TABLE ═══ */}
          <Card className="border-0 shadow-sm overflow-hidden">
            <div className="bg-[#1a1a2e] text-white px-4 py-3 flex items-center justify-between">
              <span className="text-sm font-medium flex items-center gap-2"><Receipt className="h-4 w-4" />{filteredExpenses.length} Record{filteredExpenses.length !== 1 ? 's' : ''}</span>
              <span className="text-sm font-bold">{formatCurrency(filteredTotal)}</span>
            </div>
            <CardContent className="p-0">
              {loading ? (
                <div className="p-4 space-y-3">{[...Array(5)].map((_, i) => (<Skeleton key={i} className="h-12 w-full" />))}</div>
              ) : filteredExpenses.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground"><Receipt className="h-12 w-12 mx-auto mb-3 opacity-30" /><p className="font-medium">No expenses found</p><p className="text-sm mt-1">Try adjusting your search or filters</p></div>
              ) : (
                <div className="max-h-[500px] overflow-y-auto">
                  {/* Mobile card view */}
                  <div className="sm:hidden space-y-2 p-3">
                    {filteredExpenses.map((exp) => (
                      <div key={exp.id} className={`rounded-lg shadow-sm border-l-4 ${TYPE_BORDER[exp.expenseType] || 'border-l-gray-400'} bg-white p-3`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm text-gray-900 truncate">{exp.reason}</span>
                              <Badge className={`${TYPE_BADGE_COLORS[exp.expenseType] || 'bg-gray-100 text-gray-800'} text-[10px] h-5`}>{TYPE_LABELS[exp.expenseType] || exp.expenseType}</Badge>
                              {exp.paidFrom && <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-medium ${PF_BADGE[exp.paidFrom] || 'bg-gray-100 text-gray-700'}`}>{PF_ICON[exp.paidFrom]}{PF_LABEL[exp.paidFrom] || exp.paidFrom}</span>}
                            </div>
                            <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground flex-wrap">
                              <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{formatDate(exp.date)}</span>
                              {exp.person && <span>{exp.person}</span>}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-bold text-sm text-[#e94560]">{formatCurrency(exp.amount)}</div>
                            <div className="text-[10px] text-muted-foreground">by {exp.postedByName}</div>
                          </div>
                        </div>
                        <Separator className="my-2" />
                        <div className="flex gap-1 justify-end">
                          {canEdit && <Button variant="ghost" size="icon" className="h-7 w-7 text-blue-600 hover:text-blue-800" onClick={() => handleEditOpen(exp)}><Pencil className="h-3.5 w-3.5" /></Button>}
                          {canDelete && <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-700" onClick={() => setDeleteExpense(exp)}><Trash2 className="h-3.5 w-3.5" /></Button>}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop table view */}
                  <div className="hidden sm:block">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-gray-50 hover:bg-gray-50">
                          <TableHead className="text-xs font-semibold">DATE</TableHead>
                          <TableHead className="text-xs font-semibold">REASON</TableHead>
                          <TableHead className="text-xs font-semibold">PERSON</TableHead>
                          <TableHead className="text-xs font-semibold">AUTH BY</TableHead>
                          <TableHead className="text-xs font-semibold text-right">AMOUNT (KSh)</TableHead>
                          <TableHead className="text-xs font-semibold">PAID FROM</TableHead>
                          <TableHead className="text-xs font-semibold">POSTED BY</TableHead>
                          <TableHead className="text-xs font-semibold text-center">ACTIONS</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredExpenses.map((exp) => (
                          <TableRow key={exp.id} className={`border-l-4 ${TYPE_BORDER[exp.expenseType] || 'border-l-gray-400'}`}>
                            <TableCell className="text-xs">{formatDate(exp.date)}</TableCell>
                            <TableCell className="text-xs font-medium max-w-[200px] truncate">{exp.reason}</TableCell>
                            <TableCell className="text-xs">{exp.person || '-'}</TableCell>
                            <TableCell className="text-xs">{exp.authorizedBy || '-'}</TableCell>
                            <TableCell className="text-xs text-right font-semibold text-[#e94560]">{formatCurrency(exp.amount)}</TableCell>
                            <TableCell className="text-xs">
                              {exp.paidFrom ? (
                                <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-medium ${PF_BADGE[exp.paidFrom] || 'bg-gray-100 text-gray-700'}`}>{PF_ICON[exp.paidFrom]}{PF_LABEL[exp.paidFrom] || exp.paidFrom}</span>
                              ) : <span className="text-muted-foreground">-</span>}
                            </TableCell>
                            <TableCell className="text-xs">{exp.postedByName}</TableCell>
                            <TableCell className="text-xs">
                              <div className="flex gap-0.5 justify-center">
                                {canEdit && <Button variant="ghost" size="icon" className="h-7 w-7 text-blue-600 hover:text-blue-800" onClick={() => handleEditOpen(exp)}><Pencil className="h-3.5 w-3.5" /></Button>}
                                {canDelete && <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-700" onClick={() => setDeleteExpense(exp)}><Trash2 className="h-3.5 w-3.5" /></Button>}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* ═══ EDIT EXPENSE POPUP ═══ */}
      <Dialog open={!!editExpense} onOpenChange={(open) => !open && setEditExpense(null)}>
        <DialogContent className="sm:max-w-md">
          <div className="bg-[#1a1a2e] -m-6 mb-0 px-6 py-4 rounded-t-lg flex items-center justify-between">
            <DialogTitle className="flex items-center gap-2 text-white text-lg font-bold"><Pencil className="h-5 w-5" />Edit Expense</DialogTitle>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-white hover:bg-white/20" onClick={() => setEditExpense(null)}><X className="h-4 w-4" /></Button>
          </div>
          {editExpense && (
            <div className="pt-4 space-y-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Date: <span className="font-semibold text-gray-900">{formatDate(editExpense.date)}</span></span>
                <span className="text-muted-foreground">Posted by: <span className="font-medium">{editExpense.postedByName}</span></span>
              </div>
              <Separator />
              <div className="grid grid-cols-2 gap-3">
                <div><Label className="text-sm font-medium">Person</Label><Input value={editPerson} onChange={(e) => setEditPerson(e.target.value)} className="mt-1" /></div>
                <div><Label className="text-sm font-medium">Authorized By</Label><Input value={editAuthBy} onChange={(e) => setEditAuthBy(e.target.value)} className="mt-1" /></div>
              </div>
              <div><Label className="text-sm font-medium">Reason</Label><Input value={editReason} onChange={(e) => setEditReason(e.target.value)} className="mt-1" /></div>
              <div className="rounded-lg border-2 border-gray-200 p-4 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div><Label className="text-sm font-semibold text-emerald-700">Amount (KSh)</Label><Input type="number" value={editAmount} onChange={(e) => setEditAmount(e.target.value)} className="mt-1 border-2 border-emerald-400 font-bold text-center focus:ring-emerald-400" /></div>
                  <div><Label className="text-sm font-semibold text-pink-700">Paid From</Label><div className="mt-1"><PaidFromSelect value={editPaidFrom} onValueChange={setEditPaidFrom} /></div></div>
                </div>
                {editPaidFrom === 'daily_sales' && (
                  <div>
                    <Label className="text-xs font-semibold text-orange-700">Deduct From Account</Label>
                    <div className="mt-1"><DailySalesSourceSelect value={editDailySalesSource} onValueChange={setEditDailySalesSource} /></div>
                  </div>
                )}
              </div>
              <div className="bg-emerald-600 text-white rounded-lg px-4 py-3 flex items-center justify-between">
                <span className="font-semibold">TOTAL</span>
                <span className="font-bold text-lg">{formatCurrency(parseFloat(editAmount) || 0)}</span>
              </div>
              <div className="flex gap-3 pt-1">
                <Button className="flex-1 bg-[#1a1a2e] hover:bg-[#2a2a4e] text-white" onClick={handleEditSaveRequest} disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</Button>
                <Button variant="outline" className="flex-1" onClick={() => setEditExpense(null)}>Cancel</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ═══ DELETE EXPENSE CONFIRMATION ═══ */}
      {/* Confirm Save Dialog */}
      <AlertDialog open={!!confirmSave} onOpenChange={() => setConfirmSave(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmSave === 'edit' ? 'Update Expense' : 'Add Expense'}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmSave === 'edit'
                ? <>Update expense: <strong className="text-foreground">{editReason}</strong> ({formatCurrency(parseFloat(editAmount) || 0)})?</>
                : <>Record expense: <strong className="text-foreground">{addReason}</strong> ({formatCurrency(parseFloat(addAmount) || 0)})?</>
              }
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmSave === 'edit' ? handleEditSave : handleAddExpense}
              className="bg-[#1a1a2e] hover:bg-[#2a2a4e]"
            >
              {confirmSave === 'edit' ? 'Update' : 'Add Expense'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleteExpense} onOpenChange={(open) => !open && setDeleteExpense(null)}>
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-red-700"><Trash2 className="h-5 w-5" />Delete Expense</AlertDialogTitle>
            <AlertDialogDescription>Are you sure? This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteExpense && (
            <div className="bg-red-50 rounded-lg p-3 text-sm space-y-1">
              <p className="text-red-800">Reason: <strong>{deleteExpense.reason}</strong></p>
              <p className="text-red-700">Amount: <strong>{formatCurrency(deleteExpense.amount)}</strong></p>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-red-600 hover:bg-red-700">Delete Expense</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ═══ EDIT USUAL EXPENSE DIALOG ═══ */}
      <Dialog open={!!editUsual} onOpenChange={(open) => !open && setEditUsual(null)}>
        <DialogContent className="sm:max-w-md">
          <div className="bg-[#1a1a2e] -m-6 mb-0 px-6 py-4 rounded-t-lg flex items-center justify-between">
            <DialogTitle className="flex items-center gap-2 text-white text-lg font-bold"><Pencil className="h-5 w-5" />Edit Usual Expense</DialogTitle>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-white hover:bg-white/20" onClick={() => setEditUsual(null)}><X className="h-4 w-4" /></Button>
          </div>
          {editUsual && (
            <div className="pt-4 space-y-4">
              <div><Label className="text-sm font-medium">Name</Label><Input value={editUsualName} onChange={(e) => setEditUsualName(e.target.value)} className="mt-1" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label className="text-sm font-medium">Person</Label><Input value={editUsualPerson} onChange={(e) => setEditUsualPerson(e.target.value)} className="mt-1" /></div>
                <div><Label className="text-sm font-medium">Authorized By</Label><Input value={editUsualAuthBy} onChange={(e) => setEditUsualAuthBy(e.target.value)} className="mt-1" /></div>
              </div>
              <div><Label className="text-sm font-semibold text-emerald-700">Amount (KSh)</Label><Input type="number" value={editUsualAmount} onChange={(e) => setEditUsualAmount(e.target.value)} className="mt-1 border-2 border-emerald-400 font-bold focus:ring-emerald-400" /></div>
              <div className="flex gap-3 pt-1">
                <Button className="flex-1 bg-[#1a1a2e] hover:bg-[#2a2a4e] text-white" onClick={handleEditUsualSave} disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</Button>
                <Button variant="outline" className="flex-1" onClick={() => setEditUsual(null)}>Cancel</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ═══ DELETE USUAL EXPENSE CONFIRMATION ═══ */}
      <AlertDialog open={!!deleteUsual} onOpenChange={(open) => !open && setDeleteUsual(null)}>
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-red-700"><Trash2 className="h-5 w-5" />Delete Usual Expense</AlertDialogTitle>
            <AlertDialogDescription>Are you sure? This will permanently remove this usual expense.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteUsual && (
            <div className="bg-red-50 rounded-lg p-3 text-sm space-y-1">
              <p className="text-red-800">Name: <strong>{deleteUsual.name}</strong></p>
              <p className="text-red-700">Amount: <strong>{formatCurrency(deleteUsual.amount)}</strong></p>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteUsual} className="bg-red-600 hover:bg-red-700">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
