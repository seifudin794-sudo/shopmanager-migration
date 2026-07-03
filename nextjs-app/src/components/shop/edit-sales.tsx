'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/auth'
import type { ShopUser } from '@/lib/types'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Separator } from '@/components/ui/separator'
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
  Pencil,
  Trash2,
  Search,
  FileSpreadsheet,
  FileText,
  X,
  Banknote,
  CreditCard,
  Building2,
  Calendar,
  Receipt,
  ArrowLeft,
  RefreshCw,
  Printer,
  History,
  ChevronDown,
  RotateCcw,
  Wallet,
  Calculator,
  Save as SaveIcon,
  X as XIcon,
  Check,
} from 'lucide-react'
import { toast } from 'sonner'
import { exportToExcel } from '@/lib/excel-utils'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { downloadPdfBlob, addThankYouFooter, generateReceiptPdf } from '@/lib/pdf-utils'
import { getDateRange, periodOptions, periodLabels, type PeriodOption } from '@/lib/date-utils'

/* ─── Types ─── */

interface SaleRecord {
  id: string
  itemName: string
  quantity: number
  unitPrice: number
  totalPrice: number
  paymentMode: string
  soldByName: string
  date: string
  receiptNo: string
  editCount?: number
}

interface EditHistoryEntry {
  id: string
  editedBy: string
  editedByName: string
  previousQty: number | null
  previousTotalPrice: number | null
  previousPaymentMode: string | null
  newQty: number | null
  newTotalPrice: number | null
  newPaymentMode: string | null
  date: string
}

/* ─── Helpers ─── */

const borderByMode: Record<string, string> = {
  cash: 'border-l-green-500',
  mpesa: 'border-l-blue-500',
  bank: 'border-l-purple-500',
}

const modeBadge: Record<string, string> = {
  cash: 'bg-green-100 text-green-700',
  mpesa: 'bg-blue-100 text-blue-700',
  bank: 'bg-purple-100 text-purple-700',
}

const modeIcon: Record<string, React.ReactNode> = {
  cash: <Banknote className="h-3 w-3" />,
  mpesa: <CreditCard className="h-3 w-3" />,
  bank: <Building2 className="h-3 w-3" />,
}

const modeLabel: Record<string, string> = {
  cash: 'Cash',
  mpesa: 'M-Pesa',
  bank: 'Bank',
}

/* ─── Period helpers (from @/lib/date-utils) ─── */

/* ═══════════════════════════════════════════════════════════════════════ */

export function EditSales() {
  const { currentShop, hasPermission, user, setShopPage } = useAppStore()
  const shopId = currentShop?.id || user?.shopId
  const shopName = currentShop?.name || 'Shop'

  const [sales, setSales] = useState<SaleRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [paymentFilter, setPaymentFilter] = useState('all')
  const [postedByFilter, setPostedByFilter] = useState('all')
  const [itemFilter, setItemFilter] = useState('all')

  // Period filter
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodOption>('today')
  const [periodDropdownOpen, setPeriodDropdownOpen] = useState(false)
  const [customDateFrom, setCustomDateFrom] = useState('')
  const [customDateTo, setCustomDateTo] = useState('')
  const [computedDateFrom, setComputedDateFrom] = useState('')
  const [computedDateTo, setComputedDateTo] = useState('')
  const periodDropdownRef = useRef<HTMLDivElement>(null)

  // Shop users for Posted By filter
  const [shopUsers, setShopUsers] = useState<ShopUser[]>([])

  // Edit modal
  const [editSale, setEditSale] = useState<SaleRecord | null>(null)
  const [editItemName, setEditItemName] = useState('')
  const [editQty, setEditQty] = useState(1)
  const [editTotal, setEditTotal] = useState(0)
  const [editPayment, setEditPayment] = useState('cash')
  const [saving, setSaving] = useState(false)
  const [confirmSave, setConfirmSave] = useState(false)

  // Delete dialog
  const [deleteSale, setDeleteSale] = useState<SaleRecord | null>(null)

  // History dialog
  const [historySale, setHistorySale] = useState<SaleRecord | null>(null)
  const [historyData, setHistoryData] = useState<EditHistoryEntry[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)

  // Print receipt dialog
  const [printReceipt, setPrintReceipt] = useState<SaleRecord | null>(null)

  // Payment Summary state
  const [showPaymentSummary, setShowPaymentSummary] = useState(false)
  const [summaryPeriod, setSummaryPeriod] = useState<string>('today')
  const [summaryCustomDate, setSummaryCustomDate] = useState(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  })
  const [summaryDateFrom, setSummaryDateFrom] = useState(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  })
  const [summaryDateTo, setSummaryDateTo] = useState(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  })
  const [summaryData, setSummaryData] = useState<{ cashTotal: number; mpesaTotal: number; bankTotal: number; total: number; corrected: boolean; correctedBy?: string; correctedAt?: string } | null>(null)
  const [summaryLoading, setSummaryLoading] = useState(false)
  const [editCashTotal, setEditCashTotal] = useState<string>('0')
  const [editMpesaTotal, setEditMpesaTotal] = useState<string>('0')
  const [editBankTotal, setEditBankTotal] = useState<string>('0')
  const [savingSummary, setSavingSummary] = useState(false)
  // Edit popup per card
  const [editingCard, setEditingCard] = useState<'cash' | 'mpesa' | 'bank' | null>(null)
  const [popupValue, setPopupValue] = useState<string>('0')

  const canEdit = hasPermission('edit_sale')
  const canDelete = hasPermission('delete_sale')

  /* ─── Compute date range when period changes ─── */

  useEffect(() => {
    const range = getDateRange(selectedPeriod, customDateFrom, customDateTo)
    setComputedDateFrom(range.dateFrom)
    setComputedDateTo(range.dateTo)
  }, [selectedPeriod, customDateFrom, customDateTo])

  /* ─── Close period dropdown on outside click ─── */

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (periodDropdownRef.current && !periodDropdownRef.current.contains(e.target as Node)) {
        setPeriodDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  /* ─── Fetch sales ─── */

  const fetchSales = useCallback(async () => {
    if (!shopId) return
    setLoading(true)
    try {
      const params = new URLSearchParams({ shopId })
      if (computedDateFrom) params.set('dateFrom', computedDateFrom)
      if (computedDateTo) params.set('dateTo', computedDateTo)
      if (paymentFilter !== 'all') params.set('paymentMode', paymentFilter)
      if (postedByFilter && postedByFilter !== 'all') params.set('postedBy', postedByFilter)
      if (itemFilter && itemFilter !== 'all') params.set('itemName', itemFilter)

      const res = await fetch(`/api/shop/sales?${params}`)
      if (res.ok) {
        const json = await res.json()
        setSales(json.data || json.sales || json || [])
      }
    } catch {
      // error
    } finally {
      setLoading(false)
    }
  }, [shopId, computedDateFrom, computedDateTo, paymentFilter, postedByFilter, itemFilter])

  useEffect(() => {
    fetchSales()
  }, [fetchSales])

  // shop-refresh listener
  useEffect(() => {
    const handler = () => fetchSales()
    window.addEventListener('shop-refresh', handler)
    return () => window.removeEventListener('shop-refresh', handler)
  }, [fetchSales])

  /* ─── Fetch shop users ─── */

  useEffect(() => {
    if (!shopId) return
    fetch(`/api/shop/accounts?shopId=${shopId}`)
      .then(res => res.ok ? res.json() : null)
      .then(json => {
        if (json?.data) setShopUsers(json.data)
        else if (Array.isArray(json)) setShopUsers(json)
      })
      .catch(() => {})
  }, [shopId])

  /* ─── Filtered results ─── */

  const filtered = sales.filter((s) =>
    s.itemName.toLowerCase().includes(search.toLowerCase()) ||
    s.receiptNo.toLowerCase().includes(search.toLowerCase()) ||
    s.soldByName.toLowerCase().includes(search.toLowerCase())
  )

  /* ─── Unique item names ─── */

  const uniqueItems = Array.from(new Set(sales.map(s => s.itemName))).sort()

  /* ─── Stats ─── */

  const totalSales = filtered.reduce((sum, s) => sum + s.totalPrice, 0)

  /* ─── Edit ─── */

  const handleEditOpen = (sale: SaleRecord) => {
    setEditSale(sale)
    setEditItemName(sale.itemName)
    setEditQty(sale.quantity)
    setEditTotal(sale.totalPrice)
    setEditPayment(sale.paymentMode)
  }

  const handleEditSaveRequest = () => {
    if (!editSale) return
    const errors: string[] = []
    if (!editItemName.trim()) errors.push('Item name')
    if (editQty <= 0) errors.push('Quantity')
    if (editTotal <= 0) errors.push('Total price')
    if (errors.length > 0) {
      toast.error(`Missing required fields: ${errors.join(', ')}`)
      return
    }
    setConfirmSave(true)
  }

  const handleEditSave = async () => {
    setConfirmSave(false)
    if (!editSale) return
    setSaving(true)
    try {
      const res = await fetch(`/api/shop/sales/${editSale.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          itemName: editItemName,
          quantity: editQty,
          totalPrice: editTotal,
          paymentMode: editPayment,
        }),
      })
      if (res.ok) {
        toast.success('Sale updated successfully')
        setEditSale(null)
        fetchSales()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to update sale')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }

  /* ─── Delete (with account reversal) ─── */

  const handleDelete = async () => {
    if (!deleteSale) return
    try {
      const res = await fetch(`/api/shop/sales/${deleteSale.id}`, {
        method: 'DELETE',
      })
      if (res.ok) {
        toast.success('Sale deleted successfully')
        setDeleteSale(null)
        fetchSales()
        window.dispatchEvent(new CustomEvent('shop-refresh'))
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to delete sale')
      }
    } catch {
      toast.error('Network error')
    }
  }

  /* ─── Edit History ─── */

  const fetchHistory = async (saleId: string) => {
    setHistoryLoading(true)
    try {
      const res = await fetch(`/api/shop/sales/${saleId}?action=history`)
      if (res.ok) {
        const json = await res.json()
        setHistoryData(json.data || json.history || json || [])
      } else {
        setHistoryData([])
      }
    } catch {
      setHistoryData([])
    } finally {
      setHistoryLoading(false)
    }
  }

  const handleHistoryOpen = (sale: SaleRecord) => {
    setHistorySale(sale)
    fetchHistory(sale.id)
  }

  /* ─── Export ─── */

  const exportExcel = () => {
    exportToExcel({
      data: filtered.map((s) => ({
        Date: formatDate(s.date),
        'Receipt #': s.receiptNo,
        Item: s.itemName,
        Qty: s.quantity,
        'Unit Price': s.unitPrice,
        Total: s.totalPrice,
        Payment: s.paymentMode,
        'Posted By': s.soldByName,
      })),
      sheetName: 'Sales',
      filename: 'sales_report',
    })
  }

  const exportPDF = () => {
    const doc = new jsPDF()
    doc.setFontSize(16)
    doc.text('Sales Report', 14, 22)
    doc.setFontSize(10)
    doc.text(`${currentShop?.name || 'Shop'}`, 14, 30)

    autoTable(doc, {
      startY: 36,
      head: [['Date', 'Receipt#', 'Item', 'Qty', 'Unit Price', 'Total', 'Payment', 'Posted By']],
      body: filtered.map((s) => [
        formatDate(s.date),
        s.receiptNo,
        s.itemName,
        s.quantity,
        formatCurrency(s.unitPrice),
        formatCurrency(s.totalPrice),
        s.paymentMode,
        s.soldByName,
      ]),
    })
    addThankYouFooter(doc, { isAutoTable: true, lastAutoTableFinalY: (doc as any).lastAutoTable?.finalY })
    const pdfBlob = doc.output('blob')
    downloadPdfBlob(pdfBlob, 'sales_report.pdf')
  }

  /* ─── Print Receipt ─── */

  const handlePrint = () => {
    if (!printReceipt) return
    generateReceiptPdf({
      shopName: currentShop?.name || 'Shop',
      location: currentShop?.location,
      phone: currentShop?.phone,
      receiptNo: printReceipt.receiptNo,
      date: formatDateTime(printReceipt.date),
      items: [{
        name: printReceipt.itemName,
        quantity: printReceipt.quantity,
        unitPrice: printReceipt.unitPrice,
        totalPrice: printReceipt.totalPrice,
      }],
      total: printReceipt.totalPrice,
      paymentMode: printReceipt.paymentMode,
      footer: currentShop?.receiptFooter ?? undefined,
    }, `receipt_${printReceipt.receiptNo}.pdf`)
  }

  const clearFilters = () => {
    setSelectedPeriod('today')
    setCustomDateFrom('')
    setCustomDateTo('')
    setPaymentFilter('all')
    setPostedByFilter('all')
    setItemFilter('all')
    setSearch('')
  }

  const hasActiveFilters = selectedPeriod !== 'today' || paymentFilter !== 'all' || postedByFilter !== 'all' || itemFilter !== 'all' || search

  /* ─── Computed each price for edit ─── */

  const editEach = editQty > 0 ? editTotal / editQty : 0

  /* ─── Payment Summary Functions ─── */

  const fetchPaymentSummary = useCallback(async () => {
    if (!shopId) return
    setSummaryLoading(true)
    try {
      // Send plain YYYY-MM-DD strings — the API handles UTC conversion
      const params = new URLSearchParams({ shopId })
      if (summaryDateFrom) params.set('dateFrom', summaryDateFrom)
      if (summaryDateTo) params.set('dateTo', summaryDateTo)

      const res = await fetch(`/api/shop/sales/payment-summary?${params}`)
      if (res.ok) {
        const json = await res.json()
        const data = json.data
        setSummaryData(data)
        setEditCashTotal(String(data.cashTotal))
        setEditMpesaTotal(String(data.mpesaTotal))
        setEditBankTotal(String(data.bankTotal))
      }
    } catch {
      toast.error('Failed to fetch payment summary')
    } finally {
      setSummaryLoading(false)
    }
  }, [shopId, summaryDateFrom, summaryDateTo])

  // Check if any values changed
  const hasChanged = summaryData && (
    parseFloat(editCashTotal) !== summaryData.cashTotal ||
    parseFloat(editMpesaTotal) !== summaryData.mpesaTotal ||
    parseFloat(editBankTotal) !== summaryData.bankTotal
  )

  // Open card edit popup
  const openCardEdit = (card: 'cash' | 'mpesa' | 'bank') => {
    const currentValue = card === 'cash' ? editCashTotal : card === 'mpesa' ? editMpesaTotal : editBankTotal
    setPopupValue(currentValue)
    setEditingCard(card)
  }

  // Save card edit popup
  const saveCardEdit = () => {
    if (!editingCard) return
    const val = parseFloat(popupValue) || 0
    if (editingCard === 'cash') setEditCashTotal(String(val))
    else if (editingCard === 'mpesa') setEditMpesaTotal(String(val))
    else if (editingCard === 'bank') setEditBankTotal(String(val))
    setEditingCard(null)
    toast.success(`${modeLabel[editingCard] || editingCard} updated to ${formatCurrency(val)}`)
  }

  const handleSavePaymentSummary = async () => {
    if (!shopId) return
    if (!summaryData) return
    setSavingSummary(true)
    try {
      const res = await fetch('/api/shop/sales/payment-summary', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          shopId,
          dateFrom: summaryDateFrom,
          dateTo: summaryDateTo,
          newCashTotal: parseFloat(editCashTotal) || 0,
          newMpesaTotal: parseFloat(editMpesaTotal) || 0,
          newBankTotal: parseFloat(editBankTotal) || 0,
        }),
      })
      if (res.ok) {
        toast.success('Payment summary corrected! Account balances updated.')
        fetchSales()
        fetchPaymentSummary()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to save payment summary')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSavingSummary(false)
    }
  }

  const handleCancelPaymentSummary = () => {
    setShowPaymentSummary(false)
  }

  /* ═══════════════════════════════════════════════════════════════════════ */
  /*  RENDER                                                                */
  /* ═══════════════════════════════════════════════════════════════════════ */

  return (
    <div className="p-4 lg:p-6 space-y-4">
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  HEADER                                                            */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setShopPage('home')} className="h-9 w-9">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Pencil className="h-5 w-5 sm:h-6 sm:w-6 text-[#e94560]" />
              Edit Sales
            </h1>
            <p className="text-sm text-muted-foreground">Shop: {shopName}</p>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => fetchSales()}>
            <RefreshCw className="h-4 w-4 mr-1" /> Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setShowPaymentSummary(!showPaymentSummary)
              if (!showPaymentSummary) fetchPaymentSummary()
            }}
            className={showPaymentSummary
              ? 'bg-gradient-to-r from-[#e94560] to-[#ff6b6b] hover:from-[#d63850] hover:to-[#e94560] text-white border-0'
              : 'bg-amber-500 hover:bg-amber-600 text-white border-0'
            }
          >
            <Wallet className="h-4 w-4 mr-1" />
            {showPaymentSummary ? 'Hide' : 'Edit'} Payment Summary
          </Button>
          <Button variant="outline" size="sm" onClick={exportExcel} className="text-green-700 border-green-300 hover:bg-green-50">
            <FileSpreadsheet className="h-4 w-4 mr-1" /> Excel
          </Button>
          <Button variant="outline" size="sm" onClick={exportPDF} className="text-red-700 border-red-300 hover:bg-red-50">
            <FileText className="h-4 w-4 mr-1" /> PDF
          </Button>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  EDIT PAYMENT SUMMARY INLINE SECTION                                */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      {showPaymentSummary && (
        <Card className="border-2 border-amber-400 shadow-md bg-gradient-to-br from-amber-50/50 to-orange-50/50">
          <CardContent className="p-4 space-y-4">
            {/* Header with date filter */}
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-amber-500 to-orange-500 flex items-center justify-center">
                  <Calculator className="h-4 w-4 text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">EDIT Payment Summary</h3>
                  <p className="text-[10px] text-gray-500">Click edit on each card to correct the payment figure</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Select
                  value={summaryPeriod}
                  onValueChange={(val) => {
                    setSummaryPeriod(val)
                    if (val !== 'custom') {
                      const now = new Date()
                      // Helper: format Date to YYYY-MM-DD in local timezone
                      const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
                      let fromStr: string, toStr: string
                      if (val === 'today') {
                        fromStr = toStr = fmt(now)
                      } else if (val === 'yesterday') {
                        const yd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
                        fromStr = toStr = fmt(yd)
                      } else if (val === 'this_week') {
                        const day = now.getDay()
                        const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((day + 6) % 7))
                        fromStr = fmt(monday)
                        toStr = fmt(now)
                      } else if (val === 'last_week') {
                        const day = now.getDay()
                        const thisMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((day + 6) % 7))
                        const lastMonday = new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - 7)
                        const lastSunday = new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - 1)
                        fromStr = fmt(lastMonday)
                        toStr = fmt(lastSunday)
                      } else if (val === 'this_month') {
                        const first = new Date(now.getFullYear(), now.getMonth(), 1)
                        fromStr = fmt(first)
                        toStr = fmt(now)
                      } else if (val === 'last_month') {
                        const first = new Date(now.getFullYear(), now.getMonth() - 1, 1)
                        const last = new Date(now.getFullYear(), now.getMonth(), 0)
                        fromStr = fmt(first)
                        toStr = fmt(last)
                      } else {
                        fromStr = toStr = fmt(now)
                      }
                      setSummaryDateFrom(fromStr)
                      setSummaryDateTo(toStr)
                    }
                  }}
                >
                  <SelectTrigger className="h-8 w-[150px] text-xs font-semibold border-2 border-amber-400 focus:ring-amber-200">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="today">Today</SelectItem>
                    <SelectItem value="yesterday">Yesterday</SelectItem>
                    <SelectItem value="this_week">This Week</SelectItem>
                    <SelectItem value="last_week">Last Week</SelectItem>
                    <SelectItem value="this_month">This Month</SelectItem>
                    <SelectItem value="last_month">Last Month</SelectItem>
                    <SelectItem value="custom">Custom Date</SelectItem>
                  </SelectContent>
                </Select>
                {summaryPeriod === 'custom' && (
                  <Input
                    type="date"
                    value={summaryCustomDate}
                    onChange={(e) => {
                      setSummaryCustomDate(e.target.value)
                      setSummaryDateFrom(e.target.value)
                      setSummaryDateTo(e.target.value)
                    }}
                    className="h-8 w-[140px] text-xs font-semibold border-2 border-gray-300 focus:border-amber-500"
                  />
                )}
                <Button size="sm" variant="outline" onClick={fetchPaymentSummary} disabled={summaryLoading} className="border-2 border-amber-400 text-amber-700 hover:bg-amber-50">
                  <RefreshCw className={`h-3.5 w-3.5 mr-1 ${summaryLoading ? 'animate-spin' : ''}`} />
                  Go
                </Button>
              </div>
            </div>

            {/* Total sales bar */}
            {summaryData && (
              <div className="bg-[#1a1a2e] text-white rounded-lg px-4 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-medium">Total Sales ({summaryDateFrom} to {summaryDateTo})</span>
                  {summaryData.corrected && summaryData.correctedBy && (
                    <span className="text-[10px] bg-emerald-500 text-white px-2 py-0.5 rounded-full font-medium">
                      Corrected by {summaryData.correctedBy}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-4">
                  {hasChanged && (
                    <span className="text-[10px] bg-amber-500 text-white px-2 py-0.5 rounded-full font-bold animate-pulse">
                      Unsaved changes
                    </span>
                  )}
                  <span className="text-lg font-bold">{formatCurrency(parseFloat(editCashTotal) + parseFloat(editMpesaTotal) + parseFloat(editBankTotal))}</span>
                </div>
              </div>
            )}

            {/* 3 Payment Mode Cards */}
            {summaryLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[...Array(3)].map((_, i) => (
                  <Skeleton key={i} className="h-36 w-full rounded-xl" />
                ))}
              </div>
            ) : summaryData && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Cash Card */}
                {(() => {
                  const isChanged = parseFloat(editCashTotal) !== summaryData.cashTotal
                  return (
                    <div className="rounded-xl border-2 border-green-400 bg-white shadow-sm overflow-hidden">
                      <div className="bg-gradient-to-r from-green-500 to-emerald-500 px-3 py-2 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Banknote className="h-4 w-4 text-white" />
                          <span className="text-sm font-bold text-white">CASH</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openCardEdit('cash')}
                          className="h-6 w-6 rounded-full bg-white/20 hover:bg-white/40 flex items-center justify-center transition-colors"
                          title="Edit Cash"
                        >
                          <Pencil className="h-3 w-3 text-white" />
                        </button>
                      </div>
                      <div className="p-3 text-center space-y-1">
                        <p className="text-xl font-black text-green-700">{formatCurrency(parseFloat(editCashTotal) || 0)}</p>
                        {isChanged && (
                          <p className="text-[10px] text-center">
                            <span className="text-red-500 line-through">{formatCurrency(summaryData.cashTotal)}</span>
                            {' → '}
                            <span className="text-green-600 font-bold">{formatCurrency(parseFloat(editCashTotal) || 0)}</span>
                          </p>
                        )}
                      </div>
                    </div>
                  )
                })()}

                {/* M-Pesa Card */}
                {(() => {
                  const isChanged = parseFloat(editMpesaTotal) !== summaryData.mpesaTotal
                  return (
                    <div className="rounded-xl border-2 border-blue-400 bg-white shadow-sm overflow-hidden">
                      <div className="bg-gradient-to-r from-blue-500 to-indigo-500 px-3 py-2 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <CreditCard className="h-4 w-4 text-white" />
                          <span className="text-sm font-bold text-white">M-PESA</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openCardEdit('mpesa')}
                          className="h-6 w-6 rounded-full bg-white/20 hover:bg-white/40 flex items-center justify-center transition-colors"
                          title="Edit M-Pesa"
                        >
                          <Pencil className="h-3 w-3 text-white" />
                        </button>
                      </div>
                      <div className="p-3 text-center space-y-1">
                        <p className="text-xl font-black text-blue-700">{formatCurrency(parseFloat(editMpesaTotal) || 0)}</p>
                        {isChanged && (
                          <p className="text-[10px] text-center">
                            <span className="text-red-500 line-through">{formatCurrency(summaryData.mpesaTotal)}</span>
                            {' → '}
                            <span className="text-blue-600 font-bold">{formatCurrency(parseFloat(editMpesaTotal) || 0)}</span>
                          </p>
                        )}
                      </div>
                    </div>
                  )
                })()}

                {/* Bank Card */}
                {(() => {
                  const isChanged = parseFloat(editBankTotal) !== summaryData.bankTotal
                  return (
                    <div className="rounded-xl border-2 border-purple-400 bg-white shadow-sm overflow-hidden">
                      <div className="bg-gradient-to-r from-purple-500 to-fuchsia-500 px-3 py-2 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Building2 className="h-4 w-4 text-white" />
                          <span className="text-sm font-bold text-white">BANK</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openCardEdit('bank')}
                          className="h-6 w-6 rounded-full bg-white/20 hover:bg-white/40 flex items-center justify-center transition-colors"
                          title="Edit Bank"
                        >
                          <Pencil className="h-3 w-3 text-white" />
                        </button>
                      </div>
                      <div className="p-3 text-center space-y-1">
                        <p className="text-xl font-black text-purple-700">{formatCurrency(parseFloat(editBankTotal) || 0)}</p>
                        {isChanged && (
                          <p className="text-[10px] text-center">
                            <span className="text-red-500 line-through">{formatCurrency(summaryData.bankTotal)}</span>
                            {' → '}
                            <span className="text-purple-600 font-bold">{formatCurrency(parseFloat(editBankTotal) || 0)}</span>
                          </p>
                        )}
                      </div>
                    </div>
                  )
                })()}
              </div>
            )}

            {/* Save & Cancel buttons */}
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={handleCancelPaymentSummary}
                className="border-2 border-gray-300 text-gray-700 hover:bg-gray-100 px-6"
              >
                <XIcon className="h-4 w-4 mr-1" />
                Cancel
              </Button>
              <Button
                onClick={handleSavePaymentSummary}
                disabled={savingSummary || !hasChanged}
                className="bg-[#1a1a2e] hover:bg-[#2a2a4e] text-white px-6"
              >
                <SaveIcon className="h-4 w-4 mr-1" />
                {savingSummary ? 'Saving...' : 'Save Payment Summary'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  EDIT CARD POPUP DIALOG                                             */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <Dialog open={!!editingCard} onOpenChange={(open) => !open && setEditingCard(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {editingCard === 'cash' && <Banknote className="h-5 w-5 text-green-600" />}
              {editingCard === 'mpesa' && <CreditCard className="h-5 w-5 text-blue-600" />}
              {editingCard === 'bank' && <Building2 className="h-5 w-5 text-purple-600" />}
              Edit {(modeLabel[editingCard || ''] || editingCard || '').toUpperCase()} Amount
            </DialogTitle>
          </DialogHeader>

          {editingCard && (
            <div className="space-y-4">
              <div className="rounded-lg border-2 border-gray-200 p-4 space-y-3">
                <div>
                  <Label className="text-sm font-medium text-muted-foreground">Current Amount</Label>
                  <div className="mt-1 px-3 py-2 bg-gray-50 rounded-md text-sm font-bold border text-gray-900">
                    {formatCurrency(
                      editingCard === 'cash' ? parseFloat(editCashTotal) || 0
                        : editingCard === 'mpesa' ? parseFloat(editMpesaTotal) || 0
                        : parseFloat(editBankTotal) || 0
                    )}
                  </div>
                </div>
                <div>
                  <Label className={`text-sm font-bold ${
                    editingCard === 'cash' ? 'text-green-700' : editingCard === 'mpesa' ? 'text-blue-700' : 'text-purple-700'
                  }`}>
                    Correct Amount (KSh)
                  </Label>
                  <Input
                    type="number"
                    min={0}
                    value={popupValue}
                    onChange={(e) => setPopupValue(e.target.value)}
                    className={`mt-1 text-center text-lg font-bold border-2 ${
                      editingCard === 'cash' ? 'border-green-400 focus:border-green-500 focus:ring-green-500'
                        : editingCard === 'mpesa' ? 'border-blue-400 focus:border-blue-500 focus:ring-blue-500'
                        : 'border-purple-400 focus:border-purple-500 focus:ring-purple-500'
                    }`}
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') saveCardEdit()
                    }}
                  />
                </div>
              </div>

              <div className="flex gap-3">
                <Button
                  className={`flex-1 text-white ${
                    editingCard === 'cash' ? 'bg-green-600 hover:bg-green-700'
                      : editingCard === 'mpesa' ? 'bg-blue-600 hover:bg-blue-700'
                      : 'bg-purple-600 hover:bg-purple-700'
                  }`}
                  onClick={saveCardEdit}
                >
                  <Check className="h-4 w-4 mr-1" />
                  Save
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => setEditingCard(null)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  FILTER SECTION                                                    */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <Card className="border-2 border-gray-200 shadow-sm">
        <CardContent className="p-4 space-y-3">
          {/* 4 Filter dropdowns in a row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {/* PERIOD dropdown (custom clickable button) */}
            <div className="relative" ref={periodDropdownRef}>
              <Label className="text-[11px] font-extrabold text-gray-900 uppercase tracking-wider mb-1 block">PERIOD</Label>
              <button
                type="button"
                onClick={() => setPeriodDropdownOpen(!periodDropdownOpen)}
                className={`flex items-center justify-between w-full rounded-md border-2 bg-white px-3 py-2 text-sm font-semibold transition-colors ${
                  selectedPeriod === 'this_month'
                    ? 'border-gray-300 text-gray-900 hover:border-gray-400'
                    : 'border-amber-400 text-amber-700 hover:border-amber-500 bg-amber-50/50'
                }`}
              >
                <span className="truncate">{periodLabels[selectedPeriod]}</span>
                <ChevronDown className="h-4 w-4 opacity-60 shrink-0 ml-1" />
              </button>
              {periodDropdownOpen && (
                <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover text-popover-foreground shadow-md">
                  <div className="p-1 max-h-64 overflow-y-auto">
                    {periodOptions.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => {
                          setSelectedPeriod(opt)
                          if (opt !== 'custom') setPeriodDropdownOpen(false)
                        }}
                        className={`w-full text-left px-3 py-2 text-sm rounded-sm hover:bg-accent hover:text-accent-foreground ${selectedPeriod === opt ? 'bg-accent text-accent-foreground font-medium' : ''}`}
                      >
                        {periodLabels[opt]}
                      </button>
                    ))}
                  </div>
                  {selectedPeriod === 'custom' && (
                    <div className="p-3 border-t-2 border-gray-200 space-y-2 bg-gray-50">
                      <div>
                        <Label className="text-[10px] font-bold text-gray-700 uppercase">Date From</Label>
                        <Input type="date" value={customDateFrom} onChange={(e) => setCustomDateFrom(e.target.value)} className="h-9 text-sm font-semibold border-2 border-gray-300 focus:border-amber-500" />
                      </div>
                      <div>
                        <Label className="text-[10px] font-bold text-gray-700 uppercase">Date To</Label>
                        <Input type="date" value={customDateTo} onChange={(e) => setCustomDateTo(e.target.value)} className="h-9 text-sm font-semibold border-2 border-gray-300 focus:border-amber-500" />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ITEMS dropdown */}
            <div>
              <Label className="text-[11px] font-extrabold text-gray-900 uppercase tracking-wider mb-1 block">ITEMS</Label>
              <Select value={itemFilter} onValueChange={setItemFilter}>
                <SelectTrigger className={`h-9 border-2 font-semibold ${itemFilter !== 'all' ? 'border-blue-400 text-blue-700 bg-blue-50/50' : 'border-gray-300 text-gray-900'}`}>
                  <SelectValue placeholder="All Items" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Items</SelectItem>
                  {uniqueItems.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* PAYMENT dropdown */}
            <div>
              <Label className="text-[11px] font-extrabold text-gray-900 uppercase tracking-wider mb-1 block">PAYMENT</Label>
              <Select value={paymentFilter} onValueChange={setPaymentFilter}>
                <SelectTrigger className={`h-9 border-2 font-semibold ${paymentFilter !== 'all' ? 'border-emerald-400 text-emerald-700 bg-emerald-50/50' : 'border-gray-300 text-gray-900'}`}>
                  <SelectValue placeholder="All Modes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Modes</SelectItem>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="mpesa">M-Pesa</SelectItem>
                  <SelectItem value="bank">Bank</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* POSTED BY dropdown */}
            <div>
              <Label className="text-[11px] font-extrabold text-gray-900 uppercase tracking-wider mb-1 block">POSTED BY</Label>
              <Select value={postedByFilter} onValueChange={setPostedByFilter}>
                <SelectTrigger className={`h-9 border-2 font-semibold ${postedByFilter !== 'all' ? 'border-purple-400 text-purple-700 bg-purple-50/50' : 'border-gray-300 text-gray-900'}`}>
                  <SelectValue placeholder="All Users" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Users</SelectItem>
                  {shopUsers.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.fullName || u.username}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Search row */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Search by item name or receipt #..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 border-2 border-gray-300 font-medium focus:border-[#e94560] focus:ring-[#e94560]"
              />
            </div>
            {hasActiveFilters && (
              <Button variant="outline" size="sm" onClick={clearFilters} className="border-2 border-red-300 text-red-600 hover:bg-red-50 hover:text-red-700 font-semibold">
                <RotateCcw className="h-4 w-4 mr-1" /> Clear
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  SALES TABLE                                                       */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <Card className="border-0 shadow-sm overflow-hidden">
        {/* Dark blue header bar */}
        <div className="bg-[#1a1a2e] text-white px-4 py-3 flex items-center justify-between">
          <span className="text-sm font-medium flex items-center gap-2">
            <Receipt className="h-4 w-4" />
            {filtered.length} Record{filtered.length !== 1 ? 's' : ''}
          </span>
          <span className="text-sm font-bold">{formatCurrency(totalSales)}</span>
        </div>

        <CardContent className="p-0">
          {loading ? (
            <div className="p-4 space-y-3">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <Receipt className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="font-medium">No sales records found</p>
              <p className="text-sm mt-1">Try adjusting your search or filters</p>
            </div>
          ) : (
            <div className="max-h-[500px] overflow-y-auto">
              {/* Mobile card view */}
              <div className="sm:hidden space-y-2 p-3">
                {filtered.map((sale) => (
                  <div
                    key={sale.id}
                    className={`rounded-lg shadow-sm border-l-4 ${borderByMode[sale.paymentMode] || 'border-l-gray-400'} bg-white p-3`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm text-gray-900 truncate">{sale.itemName}</span>
                          {(sale.editCount ?? 0) > 0 && (
                            <Badge className="bg-amber-100 text-amber-700 text-[10px] h-5">edited</Badge>
                          )}
                          <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-medium ${modeBadge[sale.paymentMode] || 'bg-gray-100 text-gray-700'}`}>
                            {modeIcon[sale.paymentMode]}
                            {modeLabel[sale.paymentMode] || sale.paymentMode}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground flex-wrap">
                          <span className="flex items-center gap-1"><Receipt className="h-3 w-3" />{sale.receiptNo}</span>
                          <span>Qty: {sale.quantity}</span>
                          <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{formatDate(sale.date)}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-sm text-gray-900">{formatCurrency(sale.totalPrice)}</div>
                        <div className="text-[10px] text-muted-foreground">by {sale.soldByName}</div>
                      </div>
                    </div>
                    <Separator className="my-2" />
                    <div className="flex gap-1 justify-end">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setPrintReceipt(sale)} title="Print">
                        <Printer className="h-3.5 w-3.5" />
                      </Button>
                      {canEdit && (
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-blue-600 hover:text-blue-800" onClick={() => handleEditOpen(sale)} title="Edit">
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {canDelete && (
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-700" onClick={() => setDeleteSale(sale)} title="Delete">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-amber-600 hover:text-amber-800" onClick={() => handleHistoryOpen(sale)} title="History">
                        <History className="h-3.5 w-3.5" />
                      </Button>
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
                      <TableHead className="text-xs font-semibold">RECEIPT#</TableHead>
                      <TableHead className="text-xs font-semibold">ITEM</TableHead>
                      <TableHead className="text-xs font-semibold text-center">QTY</TableHead>
                      <TableHead className="text-xs font-semibold text-right">EACH (KSh)</TableHead>
                      <TableHead className="text-xs font-semibold text-right">TOTAL (KSh)</TableHead>
                      <TableHead className="text-xs font-semibold">PAYMENT</TableHead>
                      <TableHead className="text-xs font-semibold">POSTED BY</TableHead>
                      <TableHead className="text-xs font-semibold text-center">ACTIONS</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((sale) => (
                      <TableRow key={sale.id} className={`border-l-4 ${borderByMode[sale.paymentMode] || 'border-l-gray-400'}`}>
                        <TableCell className="text-xs">{formatDate(sale.date)}</TableCell>
                        <TableCell className="text-xs font-mono">{sale.receiptNo}</TableCell>
                        <TableCell className="text-xs">
                          <div className="flex items-center gap-2">
                            <span className="truncate max-w-[150px]">{sale.itemName}</span>
                            {(sale.editCount ?? 0) > 0 && (
                              <Badge className="bg-amber-100 text-amber-700 text-[10px] h-5 shrink-0">edited</Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-center">{sale.quantity}</TableCell>
                        <TableCell className="text-xs text-right">{formatCurrency(sale.unitPrice)}</TableCell>
                        <TableCell className="text-xs text-right font-semibold">{formatCurrency(sale.totalPrice)}</TableCell>
                        <TableCell className="text-xs">
                          <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-medium ${modeBadge[sale.paymentMode] || 'bg-gray-100 text-gray-700'}`}>
                            {modeIcon[sale.paymentMode]}
                            {modeLabel[sale.paymentMode] || sale.paymentMode}
                          </span>
                        </TableCell>
                        <TableCell className="text-xs">{sale.soldByName}</TableCell>
                        <TableCell className="text-xs">
                          <div className="flex gap-0.5 justify-center">
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setPrintReceipt(sale)} title="Print">
                              <Printer className="h-3.5 w-3.5" />
                            </Button>
                            {canEdit && (
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-blue-600 hover:text-blue-800" onClick={() => handleEditOpen(sale)} title="Edit">
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {canDelete && (
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-700" onClick={() => setDeleteSale(sale)} title="Delete">
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-amber-600 hover:text-amber-800" onClick={() => handleHistoryOpen(sale)} title="History">
                              <History className="h-3.5 w-3.5" />
                            </Button>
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

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  EDIT SALE POPUP DIALOG                                            */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <Dialog open={!!editSale} onOpenChange={(open) => !open && setEditSale(null)}>
        <DialogContent className="sm:max-w-md">
          {/* Dark blue header */}
          <div className="bg-[#1a1a2e] -m-6 mb-0 px-6 py-4 rounded-t-lg flex items-center justify-between">
            <DialogTitle className="flex items-center gap-2 text-white text-lg font-bold">
              <Pencil className="h-5 w-5" />
              Edit Sale
            </DialogTitle>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-white hover:bg-white/20" onClick={() => setEditSale(null)}>
              <X className="h-4 w-4" />
            </Button>
          </div>

          {editSale && (
            <div className="pt-4 space-y-4">
              {/* Receipt & Date display */}
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Receipt: <span className="font-mono font-semibold text-gray-900">{editSale.receiptNo}</span></span>
                <span className="text-muted-foreground flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" />
                  {formatDate(editSale.date)}
                </span>
              </div>

              <Separator />

              {/* Payment Mode */}
              <div>
                <Label className="text-sm font-medium">Payment Mode</Label>
                <Select value={editPayment} onValueChange={setEditPayment}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">
                      <span className="flex items-center gap-2">
                        <Banknote className="h-3.5 w-3.5 text-green-600" /> Cash
                      </span>
                    </SelectItem>
                    <SelectItem value="mpesa">
                      <span className="flex items-center gap-2">
                        <CreditCard className="h-3.5 w-3.5 text-blue-600" /> M-Pesa
                      </span>
                    </SelectItem>
                    <SelectItem value="bank">
                      <span className="flex items-center gap-2">
                        <Building2 className="h-3.5 w-3.5 text-purple-600" /> Bank
                      </span>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Item section with border */}
              <div className="rounded-lg border-2 border-gray-200 p-4 space-y-3">
                <div>
                  <Label className="text-sm font-medium">Item Name</Label>
                  <Input
                    value={editItemName}
                    onChange={(e) => setEditItemName(e.target.value)}
                    className="mt-1"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-sm font-medium">Quantity</Label>
                    <Input
                      type="number"
                      min={1}
                      value={editQty}
                      onChange={(e) => {
                        const q = parseInt(e.target.value) || 1
                        setEditQty(q)
                      }}
                      className="mt-1 border-emerald-400 focus:border-emerald-500 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <Label className="text-sm font-medium">Total KSh</Label>
                    <Input
                      type="number"
                      value={editTotal}
                      onChange={(e) => setEditTotal(parseFloat(e.target.value) || 0)}
                      className="mt-1 border-pink-400 focus:border-pink-500 focus:ring-pink-500 font-bold"
                    />
                  </div>
                </div>
                <div>
                  <Label className="text-sm font-medium text-muted-foreground">Each KSh (auto-calculated)</Label>
                  <Input
                    value={formatCurrency(editEach)}
                    readOnly
                    className="mt-1 bg-gray-50 text-muted-foreground"
                  />
                </div>
              </div>

              {/* Green GRAND TOTAL bar */}
              <div className="bg-emerald-600 text-white rounded-lg px-4 py-3 flex items-center justify-between">
                <span className="font-semibold">GRAND TOTAL</span>
                <span className="font-bold text-lg">{formatCurrency(editTotal)}</span>
              </div>

              {/* Buttons */}
              <div className="flex gap-3 pt-1">
                <Button
                  className="flex-1 bg-[#1a1a2e] hover:bg-[#2a2a4e] text-white"
                  onClick={handleEditSaveRequest}
                  disabled={saving}
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </Button>
                <Button variant="outline" className="flex-1" onClick={() => setEditSale(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  EDIT CONFIRMATION DIALOG                                           */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <AlertDialog open={confirmSave} onOpenChange={setConfirmSave}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Edit</AlertDialogTitle>
            <AlertDialogDescription>
              Update sale for <strong className="text-foreground">{editSale?.itemName}</strong>? Changing from {editSale?.quantity}x{editSale ? formatCurrency(editSale.unitPrice) : '0'} ({editSale ? formatCurrency(editSale.totalPrice) : '0'}) to {editQty}x{editQty > 0 ? formatCurrency(editTotal / editQty) : '0'} ({formatCurrency(editTotal)}) via <strong className="text-foreground">{modeLabel[editPayment] || editPayment}</strong>? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleEditSave} className="bg-[#1a1a2e] hover:bg-[#2a2a4e]" disabled={saving}>
              {saving ? 'Saving...' : 'Confirm Edit'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  DELETE CONFIRMATION DIALOG                                        */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <AlertDialog open={!!deleteSale} onOpenChange={(open) => !open && setDeleteSale(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Sale</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this sale record? This action cannot be undone.
              The amount will be reversed from the {deleteSale ? modeLabel[deleteSale.paymentMode] || deleteSale.paymentMode : ''} account.
              {deleteSale && (
                <div className="mt-3 rounded-lg shadow-sm border-l-4 border-l-red-500 bg-red-50 p-3">
                  <div className="font-semibold text-sm text-red-800">{deleteSale.itemName}</div>
                  <div className="text-sm text-red-700 mt-1">
                    {formatCurrency(deleteSale.totalPrice)} &middot; {deleteSale.receiptNo}
                  </div>
                  <div className="text-xs text-red-600 mt-1 flex items-center gap-1">
                    {modeIcon[deleteSale.paymentMode]}
                    Will deduct {formatCurrency(deleteSale.totalPrice)} from {modeLabel[deleteSale.paymentMode] || deleteSale.paymentMode} account
                  </div>
                </div>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-red-600 hover:bg-red-700">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  EDIT HISTORY DIALOG                                               */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <Dialog open={!!historySale} onOpenChange={(open) => !open && setHistorySale(null)}>
        <DialogContent className="sm:max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="h-5 w-5 text-amber-600" />
              Edit History
              {historySale && <span className="text-sm font-normal text-muted-foreground ml-2">Receipt #{historySale.receiptNo}</span>}
            </DialogTitle>
          </DialogHeader>

          {historyLoading ? (
            <div className="space-y-3">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-24 w-full" />
              ))}
            </div>
          ) : historyData.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <History className="h-10 w-10 mx-auto mb-2 opacity-30" />
              <p className="font-medium">No edit history found</p>
              <p className="text-sm mt-1">This sale has not been edited</p>
            </div>
          ) : (
            <div className="space-y-3">
              {historyData.map((entry, idx) => (
                <div key={entry.id || idx} className="rounded-lg border-2 overflow-hidden">
                  {/* Who & when */}
                  <div className="bg-gray-100 px-3 py-2 text-xs text-gray-600 flex items-center justify-between">
                    <span className="font-bold">Edited by <span className="text-[#e94560]">{entry.editedByName || entry.editedBy}</span></span>
                    <span className="font-medium">{formatDateTime(entry.date)}</span>
                  </div>

                  {/* Before / After comparison */}
                  <div className="grid grid-cols-2 gap-0">
                    {/* Before (red bg) */}
                    <div className="bg-red-50 p-3 border-r border-red-100">
                      <div className="text-[10px] font-extrabold text-red-600 mb-2 uppercase tracking-wider">Before</div>
                      <div className="space-y-1.5 text-xs">
                        <div className="flex justify-between"><span className="text-gray-500">Qty:</span> <span className="font-bold text-gray-900">{entry.previousQty ?? '—'}</span></div>
                        <div className="flex justify-between"><span className="text-gray-500">Total:</span> <span className="font-bold text-gray-900">{entry.previousTotalPrice != null ? formatCurrency(entry.previousTotalPrice) : '—'}</span></div>
                        <div className="flex justify-between"><span className="text-gray-500">Mode:</span> <span className="font-bold text-gray-900">{modeLabel[entry.previousPaymentMode || ''] || entry.previousPaymentMode || '—'}</span></div>
                      </div>
                    </div>

                    {/* After (green bg) */}
                    <div className="bg-green-50 p-3">
                      <div className="text-[10px] font-extrabold text-green-600 mb-2 uppercase tracking-wider">After</div>
                      <div className="space-y-1.5 text-xs">
                        <div className="flex justify-between"><span className="text-gray-500">Qty:</span> <span className="font-bold text-gray-900">{entry.newQty ?? '—'}</span></div>
                        <div className="flex justify-between"><span className="text-gray-500">Total:</span> <span className="font-bold text-gray-900">{entry.newTotalPrice != null ? formatCurrency(entry.newTotalPrice) : '—'}</span></div>
                        <div className="flex justify-between"><span className="text-gray-500">Mode:</span> <span className="font-bold text-gray-900">{modeLabel[entry.newPaymentMode || ''] || entry.newPaymentMode || '—'}</span></div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  PRINT RECEIPT DIALOG                                              */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <Dialog open={!!printReceipt} onOpenChange={(open) => !open && setPrintReceipt(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Printer className="h-5 w-5 text-[#e94560]" />
              Receipt Preview
            </DialogTitle>
          </DialogHeader>
          {printReceipt && (
            <div className="bg-white border rounded-lg p-4" style={{ fontFamily: "'Courier New', Courier, monospace" }}>
              <div className="text-center mb-3">
                <h3 className="font-bold text-sm">{currentShop?.name || 'Shop'}</h3>
                {currentShop?.location && <p className="text-[10px] text-gray-600">{currentShop.location}</p>}
                {currentShop?.phone && <p className="text-[10px] text-gray-600">Tel: {currentShop.phone}</p>}
              </div>
              <div className="border-t border-dashed border-gray-400 my-2" />
              <div className="flex justify-between text-[10px] text-gray-600 mb-1">
                <span>#{printReceipt.receiptNo}</span>
                <span>{formatDateTime(printReceipt.date)}</span>
              </div>
              <div className="border-t border-dashed border-gray-400 my-2" />
              <div className="text-[10px]">
                <div className="font-medium">{printReceipt.itemName}</div>
                <div className="flex justify-between text-gray-600">
                  <span>{printReceipt.quantity} x {formatCurrency(printReceipt.unitPrice)}</span>
                  <span className="font-medium">{formatCurrency(printReceipt.totalPrice)}</span>
                </div>
              </div>
              <div className="border-t border-dashed border-gray-400 my-2" />
              <div className="flex justify-between font-bold text-sm">
                <span>TOTAL</span>
                <span>{formatCurrency(printReceipt.totalPrice)}</span>
              </div>
              <div className="border-t border-dashed border-gray-400 my-2" />
              <div className="flex justify-center">
                <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full ${modeBadge[printReceipt.paymentMode] || 'bg-gray-100 text-gray-700'}`}>
                  {modeIcon[printReceipt.paymentMode]}
                  {modeLabel[printReceipt.paymentMode] || printReceipt.paymentMode.toUpperCase()}
                </span>
              </div>
              <div className="border-t border-dashed border-gray-400 my-2" />
              <p className="text-[10px] text-center text-gray-500">Thank you for your purchase!</p>
            </div>
          )}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setPrintReceipt(null)}>Close</Button>
            <Button className="bg-[#1a1a2e] hover:bg-[#2a2a4e] text-white" onClick={handlePrint}>
              <Printer className="h-4 w-4 mr-1" /> Print
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
