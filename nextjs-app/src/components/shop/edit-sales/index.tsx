'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/auth'
import type { ShopUser } from '@/lib/types'
import { Button } from '@/components/ui/button'
import {
  Pencil,
  FileSpreadsheet,
  FileText,
  ArrowLeft,
  RefreshCw,
  Wallet,
} from 'lucide-react'
import { toast } from 'sonner'
import { exportToExcel } from '@/lib/excel-utils'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { downloadPdfBlob, addThankYouFooter, generateReceiptPdf } from '@/lib/pdf-utils'
import { getDateRange, type PeriodOption } from '@/lib/date-utils'
import { modeLabel } from './types'
import type { SaleRecord, EditHistoryEntry, PaymentSummaryData } from './types'
import { PaymentSummarySection } from './PaymentSummarySection'
import { CardEditDialog } from './CardEditDialog'
import { SalesFilters } from './SalesFilters'
import { SalesTable } from './SalesTable'
import { EditSaleDialog } from './EditSaleDialog'
import { DeleteConfirmDialog } from './DeleteConfirmDialog'
import { EditHistoryDialog } from './EditHistoryDialog'
import { PrintReceiptDialog } from './PrintReceiptDialog'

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
  const [editQty, setEditQty] = useState(0)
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
  const [summaryData, setSummaryData] = useState<PaymentSummaryData | null>(null)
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
        headers: { 'Content-Type': 'application/json' },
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
    // @ts-expect-error jspdf types
    addThankYouFooter(doc, { isAutoTable: true, lastAutoTableFinalY: doc.lastAutoTable?.finalY })
    const pdfBlob = doc.output('blob')
    downloadPdfBlob(pdfBlob, 'sales_report.pdf')
  }

  /* ─── Print Receipt ─── */

  const handlePrint = () => {
    if (!printReceipt) return
    generateReceiptPdf({
      shopName: currentShop?.name || 'Shop',
      location: currentShop?.location ?? undefined,
      phone: currentShop?.phone ?? undefined,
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
      shopLogoUrl: currentShop?.logoUrl ?? undefined,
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

  const hasActiveFilters = selectedPeriod !== 'today' || paymentFilter !== 'all' || postedByFilter !== 'all' || itemFilter !== 'all' || !!search

  /* ─── Computed each price for edit ─── */

  const editEach = editQty > 0 ? editTotal / editQty : 0

  /* ─── Payment Summary Functions ─── */

  const fetchPaymentSummary = useCallback(async () => {
    if (!shopId) return
    setSummaryLoading(true)
    try {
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

    // ─── Enforce "no addition/subtraction" rule ───
    const originalTotal = summaryData.cashTotal + summaryData.mpesaTotal + summaryData.bankTotal
    const newTotal = (parseFloat(editCashTotal) || 0) + (parseFloat(editMpesaTotal) || 0) + (parseFloat(editBankTotal) || 0)
    const discrepancy = Math.abs(originalTotal - newTotal)

    if (discrepancy > 0.01) {
      toast.error(`${discrepancy.toLocaleString(undefined, { maximumFractionDigits: 0 })} missing`)
      return
    }

    setSavingSummary(true)
    try {
      const res = await fetch('/api/shop/sales/payment-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
      {/*  PAYMENT SUMMARY SECTION                                           */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <PaymentSummarySection
        showPaymentSummary={showPaymentSummary}
        summaryPeriod={summaryPeriod}
        summaryCustomDate={summaryCustomDate}
        summaryDateFrom={summaryDateFrom}
        summaryDateTo={summaryDateTo}
        summaryData={summaryData}
        summaryLoading={summaryLoading}
        editCashTotal={editCashTotal}
        editMpesaTotal={editMpesaTotal}
        editBankTotal={editBankTotal}
        savingSummary={savingSummary}
        hasChanged={!!hasChanged}
        setSummaryPeriod={setSummaryPeriod}
        setSummaryCustomDate={setSummaryCustomDate}
        setSummaryDateFrom={setSummaryDateFrom}
        setSummaryDateTo={setSummaryDateTo}
        openCardEdit={openCardEdit}
        fetchPaymentSummary={fetchPaymentSummary}
        handleSavePaymentSummary={handleSavePaymentSummary}
        handleCancelPaymentSummary={handleCancelPaymentSummary}
      />

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  CARD EDIT DIALOG                                                  */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <CardEditDialog
        editingCard={editingCard}
        editCashTotal={editCashTotal}
        editMpesaTotal={editMpesaTotal}
        editBankTotal={editBankTotal}
        popupValue={popupValue}
        setEditingCard={setEditingCard}
        setPopupValue={setPopupValue}
        saveCardEdit={saveCardEdit}
      />

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  FILTER SECTION                                                    */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <SalesFilters
        selectedPeriod={selectedPeriod}
        periodDropdownOpen={periodDropdownOpen}
        customDateFrom={customDateFrom}
        customDateTo={customDateTo}
        paymentFilter={paymentFilter}
        postedByFilter={postedByFilter}
        itemFilter={itemFilter}
        search={search}
        shopUsers={shopUsers}
        uniqueItems={uniqueItems as string[]}
        hasActiveFilters={hasActiveFilters}
        periodDropdownRef={periodDropdownRef}
        setSelectedPeriod={setSelectedPeriod}
        setPeriodDropdownOpen={setPeriodDropdownOpen}
        setCustomDateFrom={setCustomDateFrom}
        setCustomDateTo={setCustomDateTo}
        setPaymentFilter={setPaymentFilter}
        setPostedByFilter={setPostedByFilter}
        setItemFilter={setItemFilter}
        setSearch={setSearch}
        clearFilters={clearFilters}
      />

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  SALES TABLE                                                       */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <SalesTable
        filtered={filtered}
        loading={loading}
        totalSales={totalSales}
        canEdit={canEdit}
        canDelete={canDelete}
        onPrint={setPrintReceipt}
        onEdit={handleEditOpen}
        onDelete={setDeleteSale}
        onHistory={handleHistoryOpen}
      />

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  EDIT SALE DIALOG                                                  */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <EditSaleDialog
        editSale={editSale}
        editItemName={editItemName}
        editQty={editQty}
        editTotal={editTotal}
        editPayment={editPayment}
        editEach={editEach}
        saving={saving}
        confirmSave={confirmSave}
        setEditSale={setEditSale}
        setEditItemName={setEditItemName}
        setEditQty={setEditQty}
        setEditTotal={setEditTotal}
        setEditPayment={setEditPayment}
        handleEditSaveRequest={handleEditSaveRequest}
        handleEditSave={handleEditSave}
        setConfirmSave={setConfirmSave}
      />

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  DELETE CONFIRMATION DIALOG                                        */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <DeleteConfirmDialog
        deleteSale={deleteSale}
        setDeleteSale={setDeleteSale}
        handleDelete={handleDelete}
      />

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  EDIT HISTORY DIALOG                                               */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <EditHistoryDialog
        historySale={historySale}
        historyData={historyData}
        historyLoading={historyLoading}
        setHistorySale={setHistorySale}
      />

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  PRINT RECEIPT DIALOG                                              */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <PrintReceiptDialog
        printReceipt={printReceipt}
        shopName={currentShop?.name || 'Shop'}
        shopLocation={currentShop?.location}
        shopPhone={currentShop?.phone}
        setPrintReceipt={setPrintReceipt}
        handlePrint={handlePrint}
      />
    </div>
  )
}