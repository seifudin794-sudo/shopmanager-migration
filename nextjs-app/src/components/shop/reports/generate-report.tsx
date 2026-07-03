'use client'

import { useState, useCallback, useEffect } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/auth'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent, ChartLegend, ChartLegendContent } from '@/components/ui/chart'
import { Bar, BarChart, Pie, PieChart, Cell, XAxis, YAxis, CartesianGrid } from 'recharts'
import { Skeleton } from '@/components/ui/skeleton'
import {
  FileText,
  Download,
  Eye,
  Calendar,
  TrendingUp,
  TrendingDown,
  Package,
  CreditCard,
  Truck,
  Calculator,
  ArrowLeft,
  Banknote,
  ShoppingCart,
  AlertTriangle,
  CheckCircle2,
  Lock,
  ShieldCheck,
} from 'lucide-react'
import { toast } from 'sonner'
import * as XLSX from 'xlsx'
import { toDateStr, getUtcOffsetMinutes } from '@/lib/date-utils'
import { cn } from '@/lib/utils'
import { createReportDoc, addKPICards, addTableSection, addSectionBanner, finalizeReport, addThankYouFooter, downloadPdfBlob, addHeroCard, addMetricBoxes, addSubCardPair, addDetailCard } from '@/lib/pdf-utils'

/* ─── Types ─── */

type ReportType = 'net_profit' | 'all' | 'all_net' | 'sales' | 'expenses' | 'stock' | 'credit' | 'supplier'

interface ReportPreview {
  sales?: {
    totalRevenue: number
    totalTransactions: number
    cashTotal: number
    mpesaTotal: number
    bankTotal: number
    creditSaleTotal: number
    creditSaleCount: number
    bestSellingItems: { name: string; quantity: number; revenue: number }[]
    sales: { id: string; itemName: string; quantity: number; totalPrice: number; paymentMode: string; date: string }[]
  }
  expenses?: {
    totalExpenses: number
    totalEntries: number
    expenseTypeBreakdown: { type: string; total: number }[]
    expenses: { id: string; expenseType: string; reason: string; amount: number; date: string }[]
  }
  stock?: {
    totalItems: number
    totalQuantity: number
    totalStockValue: number
    totalRetailValue: number
    lowStockCount: number
    lowStockItems: { id: string; name: string; quantity: number; threshold: number }[]
    items: { id: string; name: string; quantity: number; buyingPrice: number; sellingPrice: number; stockValue: number }[]
  }
  credit?: {
    creditSales: {
      totalCredit: number
      totalWithExtra: number
      totalBalance: number
      unpaidCount: number
      partialCount: number
      paidCount: number
      items: {
        id: string; creditorName: string; itemName: string; total: number
        extraCharges: Array<{ description: string; amount: number; chargeType: string; deductFrom: string }>
        extraChargesTotal: number; grandTotal: number
        balance: number; status: string; date: string
      }[]
    }
    cashCredits: {
      totalAmount: number
      totalBalance: number
      unpaidCount: number
      partialCount: number
      paidCount: number
      items: { id: string; creditorName: string; amount: number; balance: number; status: string; date: string }[]
    }
  }
  supplier?: {
    totalCost: number
    totalPaid: number
    totalBalance: number
    totalRecords: number
    items: { id: string; supplierName: string; itemName: string; totalCost: number; amountPaid: number; balance: number; date: string }[]
    stockPurchasesItems?: { totalCost: number; totalPaid: number; balance: number; records: number }
    stockPurchasesShipping?: { totalCost: number; totalPaid: number; balance: number }
  }
  netProfit?: number
  outstandingBalances?: {
    creditBalance: number
    cashCreditBalance: number
    supplierBalance: number
  }
}

interface NetProfitData {
  cashSale: {
    profit: number
    cashOnlyProfit: number
    paidCreditProfit: number
    paidServiceCharges: number
    paidCashGiven: number
    revenue: number
    costOfGoods: number
    count: number
    fullyPaidCreditCount: number
  }
  itemCredit: {
    profit: number
    outstandingProfit: number
    total: number
    grandTotal: number
    collected: number
    balance: number
    extraCharges: number
    serviceCharges: number
    cashGiven: number
    deductedCharges: number
    fullyPaidCount: number
    unpaidCount: number
    partialCount: number
    totalCount: number
  }
  cashCredit: {
    totalLent: number
    collected: number
    balance: number
    fullyPaidCount: number
    unpaidCount: number
    partialCount: number
    totalCount: number
  }
  expenses: { total: number; count: number }
  moneyAtRisk: number
  expectedProfit: number
  realProfit: number
}

const COLORS = ['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899', '#f97316']

/* ─── Date helpers (using shared utilities) ─── */

const getDateRange = (period: string, from?: string, to?: string) => {
  const now = new Date()
  switch (period) {
    case 'today': { const d = toDateStr(now); return { dateFrom: d, dateTo: d } }
    case 'yesterday': { const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1); return { dateFrom: toDateStr(y), dateTo: toDateStr(y) } }
    case 'this_week': { const day = now.getDay(); const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((day + 6) % 7)); return { dateFrom: toDateStr(mon), dateTo: toDateStr(now) } }
    case 'last_week': { const day = now.getDay(); const thisMon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((day + 6) % 7)); const lastMon = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - 7); const lastSun = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - 1); return { dateFrom: toDateStr(lastMon), dateTo: toDateStr(lastSun) } }
    case 'this_month': { const f = new Date(now.getFullYear(), now.getMonth(), 1); return { dateFrom: toDateStr(f), dateTo: toDateStr(now) } }
    case 'last_month': { const f = new Date(now.getFullYear(), now.getMonth() - 1, 1); const l = new Date(now.getFullYear(), now.getMonth(), 0); return { dateFrom: toDateStr(f), dateTo: toDateStr(l) } }
    case 'this_year': return { dateFrom: `${now.getFullYear()}-01-01`, dateTo: toDateStr(now) }
    case 'last_year': return { dateFrom: `${now.getFullYear() - 1}-01-01`, dateTo: `${now.getFullYear() - 1}-12-31` }
    case 'custom': return { dateFrom: from || toDateStr(now), dateTo: to || toDateStr(now) }
    default: return { dateFrom: toDateStr(now), dateTo: toDateStr(now) }
  }
}

/* ═══════════════════════════════════════════════════════════════════════ */

export function GenerateReport() {
  const { currentShop, user, setShopPage, myShops, hasPermission } = useAppStore()
  const shopId = currentShop?.id || user?.shopId
  const [selectedShopId, setSelectedShopId] = useState(shopId || '')

  // Date filter (dropdown style)
  const [datePeriod, setDatePeriod] = useState('today')
  const [customDateFrom, setCustomDateFrom] = useState('')
  const [customDateTo, setCustomDateTo] = useState('')

  const { dateFrom, dateTo } = getDateRange(datePeriod, customDateFrom, customDateTo)

  const [reportType, setReportType] = useState<ReportType>('sales')
  const [generating, setGenerating] = useState(false)
  const [preview, setPreview] = useState<ReportPreview | null>(null)
  const [netProfitData, setNetProfitData] = useState<NetProfitData | null>(null)
  const [netProfitLoading, setNetProfitLoading] = useState(false)

  // Password dialog for All Reports + Net
  const [showPasswordDialog, setShowPasswordDialog] = useState(false)
  const [passwordInput, setPasswordInput] = useState('')
  const [passwordVerifying, setPasswordVerifying] = useState(false)

  // Store verified admin password for PDF encryption
  const [verifiedPassword, setVerifiedPassword] = useState('')

  // Fetch full report
  const handleGenerate = useCallback(async () => {
    const effectiveShopId = selectedShopId || shopId
    if (!effectiveShopId) return
    setGenerating(true)
    try {
      const utcOffset = String(-getUtcOffsetMinutes())
      const params = new URLSearchParams({ shopId: effectiveShopId, type: reportType === 'net_profit' ? 'all' : reportType, utcOffset })
      if (dateFrom) params.set('dateFrom', dateFrom)
      if (dateTo) params.set('dateTo', dateTo)
      const res = await fetch(`/api/shop/reports/generate?${params}`)
      if (res.ok) {
        const json = await res.json()
        setPreview(json.data || json)
        toast.success('Report generated successfully')
      } else {
        toast.error('Failed to generate report')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setGenerating(false)
    }
  }, [selectedShopId, shopId, dateFrom, dateTo, reportType])

  // Fetch net profit data
  const fetchNetProfit = useCallback(async () => {
    const effectiveShopId = selectedShopId || shopId
    if (!effectiveShopId) return
    setNetProfitLoading(true)
    try {
      const utcOffset = String(-getUtcOffsetMinutes())
      const params = new URLSearchParams({ shopId: effectiveShopId, utcOffset })
      if (dateFrom) params.set('dateFrom', dateFrom)
      if (dateTo) params.set('dateTo', dateTo)
      const res = await fetch(`/api/shop/reports/net-profit?${params}`)
      if (res.ok) {
        const json = await res.json()
        setNetProfitData(json.data || null)
      }
    } catch { /* */ } finally {
      setNetProfitLoading(false)
    }
  }, [selectedShopId, shopId, dateFrom, dateTo])

  // Handle generate click - check if password needed
  const handleGenerateClick = () => {
    if (reportType === 'net_profit' || reportType === 'all_net') {
      setShowPasswordDialog(true)
      setPasswordInput('')
    } else {
      handleGenerate()
    }
  }

  // Verify password and proceed
  const handlePasswordSubmit = async () => {
    if (!passwordInput.trim()) return
    setPasswordVerifying(true)
    try {
      const res = await fetch('/api/shop/verify-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: passwordInput }),
      })
      if (res.ok) {
        setShowPasswordDialog(false)
        setPasswordInput('')
        toast.success('Access granted')
        setVerifiedPassword(passwordInput) // Store password for PDF encryption
        setNetProfitUnlocked(true)
        if (reportType === 'net_profit') {
          await fetchNetProfit()
        } else {
          await Promise.all([handleGenerate(), fetchNetProfit()])
        }
      } else {
        toast.error('Incorrect password. Access denied.')
      }
    } catch {
      toast.error('Verification failed')
    } finally {
      setPasswordVerifying(false)
    }
  }

  // Auto-fetch net profit on date change
  const handleDateChange = (newPeriod: string) => {
    setDatePeriod(newPeriod)
    setPreview(null)
    setNetProfitData(null)
    setNetProfitUnlocked(false)
    setVerifiedPassword('') // Clear stored password on date change
    // The useEffect will re-fetch net profit on the next render with new dates
  }

  // Only auto-fetch net profit after password has been verified
  // net_profit standalone requires password first via handleGenerateClick → handlePasswordSubmit
  const [netProfitUnlocked, setNetProfitUnlocked] = useState(false)

  useEffect(() => {
    if (shopId && netProfitUnlocked && (reportType === 'net_profit' || reportType === 'all_net')) {
      fetchNetProfit()
    }
  }, [shopId, dateFrom, dateTo, reportType, netProfitUnlocked, fetchNetProfit])

  /* ═══ PDF EXPORTS ═══ */

  /* ─── Shared section builders: same code used by individual & comprehensive PDFs ─── */

  /** Draws the Sales section (banner + hero card + cash/credit sub cards). */
  const drawSalesSection = (doc: ReturnType<typeof createReportDoc>, y: number, s: NonNullable<ReportPreview['sales']>): number => {
    y = addSectionBanner(doc, y, 'Sales Summary', [16, 185, 129])
    y = addHeroCard(doc, y,
      'Total Sales Revenue',
      formatCurrency(s.totalRevenue),
      `${s.totalTransactions} transactions`,
      [16, 185, 129], [5, 150, 105],
    )
    y = addSubCardPair(doc, y,
      {
        title: 'Cash Sales', value: formatCurrency(s.cashTotal), color: [16, 185, 129],
        details: [
          { label: 'Cash (Physical)', value: formatCurrency(s.cashTotal) },
          { label: 'M-Pesa', value: formatCurrency(s.mpesaTotal) },
          { label: 'Bank', value: formatCurrency(s.bankTotal) },
        ],
      },
      {
        title: 'Credit Sales', value: formatCurrency(s.creditSaleTotal || 0), color: [245, 158, 11],
        details: [{ label: 'Transactions', value: `${s.creditSaleCount || 0} credit transactions` }],
      },
    )
    return y
  }

  /** Draws the Expenses section (banner + metric boxes + breakdown table). */
  const drawExpensesSection = (doc: ReturnType<typeof createReportDoc>, y: number, e: NonNullable<ReportPreview['expenses']>): number => {
    y = addSectionBanner(doc, y + 4, 'Expense Summary', [239, 68, 68])
    y = addMetricBoxes(doc, y, [
      { label: 'Total Expenses', value: formatCurrency(e.totalExpenses), color: [239, 68, 68], valueColor: [239, 68, 68] },
      { label: 'Entries', value: String(e.totalEntries), color: [245, 158, 11] },
    ], 2)
    if (e.expenseTypeBreakdown?.length) {
      y = addTableSection(doc, y + 2,
        ['Expense Type', 'Total'],
        e.expenseTypeBreakdown.map(item => [item.type || '-', formatCurrency(item.total)]),
        'Expense Breakdown'
      )
    }
    return y
  }

  /** Draws the Stock section (banner + 4 metric boxes + sale value + estimated profit cards). */
  const drawStockSection = (doc: ReturnType<typeof createReportDoc>, y: number, s: NonNullable<ReportPreview['stock']>): number => {
    y = addSectionBanner(doc, y + 4, 'Stock Summary', [139, 92, 246])
    y = addMetricBoxes(doc, y, [
      { label: 'Total Items', value: String(s.totalItems), color: [139, 92, 246] },
      { label: 'Total Quantity', value: String(s.totalQuantity), color: [6, 182, 212] },
      { label: 'Stock Value', value: formatCurrency(s.totalStockValue), color: [16, 185, 129] },
      { label: 'Low Stock', value: String(s.lowStockCount), color: [239, 68, 68], valueColor: [239, 68, 68] },
    ], 4)
    y = addDetailCard(doc, y, 'Sale Value', [236, 253, 245], [5, 150, 105],
      [{ label: 'Selling Price x Quantity', value: formatCurrency(s.totalRetailValue) }])
    y = addDetailCard(doc, y, 'Estimated Profit', [204, 251, 241], [13, 148, 136],
      [{ label: 'Sale Value - Stock Value', value: formatCurrency((s.totalRetailValue || 0) - (s.totalStockValue || 0)) }])
    return y
  }

  /** Draws the Credit section (banner + 3 metric boxes). */
  const drawCreditSection = (doc: ReturnType<typeof createReportDoc>, y: number, c: NonNullable<ReportPreview['credit']>): number => {
    y = addSectionBanner(doc, y + 4, 'Credit Summary', [245, 158, 11])
    y = addMetricBoxes(doc, y, [
      { label: 'Item Credit Outstanding', value: formatCurrency(c.creditSales.totalBalance), color: [245, 158, 11] },
      { label: 'Cash Credit Outstanding', value: formatCurrency(c.cashCredits.totalBalance), color: [245, 158, 11] },
      { label: 'Unpaid Credits', value: String(c.creditSales.unpaidCount + c.cashCredits.unpaidCount), color: [239, 68, 68], valueColor: [239, 68, 68] },
    ], 3)
    return y
  }

  /** Draws the Supplier section (banner + 3 metric boxes + detail cards). */
  const drawSupplierSection = (doc: ReturnType<typeof createReportDoc>, y: number, s: NonNullable<ReportPreview['supplier']>): number => {
    y = addSectionBanner(doc, y + 4, 'Supplier Summary', [6, 182, 212])
    y = addMetricBoxes(doc, y, [
      { label: 'Total Cost', value: formatCurrency(s.totalCost), color: [6, 182, 212] },
      { label: 'Paid', value: formatCurrency(s.totalPaid), color: [16, 185, 129], valueColor: [16, 185, 129] },
      { label: 'Outstanding', value: formatCurrency(s.totalBalance), color: [239, 68, 68], valueColor: [239, 68, 68] },
    ], 3)
    if (s.stockPurchasesItems) {
      y = addDetailCard(doc, y, 'Stock Items', [245, 243, 255], [139, 92, 246], [
        { label: 'Total Cost', value: formatCurrency(s.stockPurchasesItems.totalCost) },
        { label: 'Paid', value: formatCurrency(s.stockPurchasesItems.totalPaid) },
        { label: 'Balance', value: formatCurrency(s.stockPurchasesItems.balance) },
        { label: 'Records', value: `${s.stockPurchasesItems.records} purchase records` },
      ])
      if (s.stockPurchasesShipping) {
        y = addDetailCard(doc, y, 'Shipping Costs', [207, 250, 254], [6, 182, 212], [
          { label: 'Total Cost', value: formatCurrency(s.stockPurchasesShipping.totalCost) },
          { label: 'Paid', value: formatCurrency(s.stockPurchasesShipping.totalPaid) },
          { label: 'Balance', value: formatCurrency(s.stockPurchasesShipping.balance) },
        ])
      }
    }
    return y
  }

  /** Draws the full Net Profit section — exact same layout as the standalone net profit PDF. */
  const drawNetProfitSection = (doc: ReturnType<typeof createReportDoc>, y: number, np: NonNullable<NetProfitData>): number => {
    // Total Sales Overview
    y = addSectionBanner(doc, y + 4, 'Total Sales Overview', [37, 99, 235])
    y = addMetricBoxes(doc, y, [
      { label: 'Total Sales', value: formatCurrency(np.cashSale.revenue + (np.itemCredit.total || 0)), color: [37, 99, 235] },
      { label: 'Cash Sales', value: formatCurrency(np.cashSale.revenue), color: [16, 185, 129], valueColor: [4, 120, 87] },
      { label: 'Credit Sales', value: formatCurrency(np.itemCredit.total || 0), color: [249, 115, 22], valueColor: [194, 65, 12] },
    ], 3)

    // Income (Profit)
    y = addSectionBanner(doc, y + 2, 'Income (Profit)', [16, 185, 129])
    y = addDetailCard(doc, y, 'Cash Sale Profit', [236, 253, 245], [4, 120, 87], [
      { label: 'Revenue', value: formatCurrency(np.cashSale.revenue) },
      { label: 'Cost of Goods', value: formatCurrency(np.cashSale.costOfGoods) },
      { label: 'Transactions', value: `${np.cashSale.count} cash + ${np.cashSale.fullyPaidCreditCount} fully paid credits` },
      { label: 'Profit', value: formatCurrency(np.cashSale.profit) },
    ])
    y = addDetailCard(doc, y, 'Item Credit (Outstanding)', [255, 247, 237], [154, 52, 18], [
      { label: 'Total Owed', value: formatCurrency(np.itemCredit.grandTotal) },
      { label: 'Collected', value: formatCurrency(np.itemCredit.collected) },
      { label: 'Credit Profit', value: formatCurrency(np.itemCredit.profit || 0) },
      { label: 'Balance (Risk)', value: formatCurrency(np.itemCredit.balance) },
      { label: 'Status', value: `${np.itemCredit.unpaidCount} unpaid · ${np.itemCredit.partialCount} partial · ${np.itemCredit.fullyPaidCount} fully paid` },
    ])
    y = addDetailCard(doc, y, 'Cash Credit (Outstanding)', [245, 243, 255], [109, 40, 217], [
      { label: 'Total Lent', value: formatCurrency(np.cashCredit.totalLent) },
      { label: 'Collected', value: formatCurrency(np.cashCredit.collected) },
      { label: 'Balance (Risk)', value: formatCurrency(np.cashCredit.balance) },
      { label: 'Status', value: `${np.cashCredit.unpaidCount} unpaid · ${np.cashCredit.partialCount} partial · ${np.cashCredit.fullyPaidCount} returned` },
    ])

    // Deduction: Expenses
    y = addSectionBanner(doc, y + 2, 'Deduction: Expenses', [220, 38, 38])
    y = addDetailCard(doc, y, 'Total Expenses', [254, 242, 242], [185, 28, 28], [
      { label: 'Total', value: formatCurrency(np.expenses.total) },
      { label: 'Entries', value: `${np.expenses.count} expense entries` },
    ])

    // Expected Profit
    y = addSectionBanner(doc, y + 2, 'Expected Profit (Best Case)', [185, 28, 28])
    y = addHeroCard(doc, y,
      'Cash Sale Profit + Outstanding Credit Profit - Expenses',
      formatCurrency(np.expectedProfit),
      'If ALL outstanding credit gets fully paid',
      [185, 28, 28], [153, 27, 27],
    )

    // Money at Risk
    y = addSectionBanner(doc, y + 2, 'Money at Risk (Owed to You)', [245, 158, 11])
    y = addDetailCard(doc, y, 'Risk Breakdown', [255, 251, 235], [180, 83, 9], [
      { label: 'Total at Risk', value: formatCurrency(np.moneyAtRisk) },
      { label: 'Item Credit Balance', value: formatCurrency(np.itemCredit.balance) },
      { label: 'Extra Charges (at risk)', value: formatCurrency(np.itemCredit.extraCharges || 0) },
      { label: 'Cash Credit Balance', value: formatCurrency(np.cashCredit.balance) },
    ])

    // Real Profit
    y = addSectionBanner(doc, y + 2, 'Real Profit (In Hand)', [4, 120, 87])
    y = addHeroCard(doc, y,
      'Expected Profit - Money at Risk',
      formatCurrency(np.realProfit),
      'Only what you truly have in hand',
      np.realProfit >= 0 ? [4, 120, 87] : [185, 28, 28],
      np.realProfit >= 0 ? [5, 150, 105] : [153, 27, 27],
    )

    return y
  }

  // PDF export handler
  const handlePdfExport = () => {
    if (reportType === 'net_profit') {
      exportNetProfitPDF()
    } else if (reportType === 'all_net' || reportType === 'all') {
      exportComprehensivePDF()
    } else {
      exportSimplePDF()
    }
  }

  /** Individual report PDF (sales / expenses / stock / credit / supplier). */
  const exportSimplePDF = () => {
    if (!preview) return
    const toastId = toast.loading('Generating PDF...')
    try {
      const doc = createReportDoc(`${reportType.charAt(0).toUpperCase() + reportType.slice(1)} Report`, `${dateFrom} to ${dateTo}`)
      let y = 40

      if (reportType === 'sales' && preview.sales) y = drawSalesSection(doc, y, preview.sales)
      else if (reportType === 'expenses' && preview.expenses) y = drawExpensesSection(doc, y, preview.expenses)
      else if (reportType === 'stock' && preview.stock) y = drawStockSection(doc, y, preview.stock)
      else if (reportType === 'credit' && preview.credit) y = drawCreditSection(doc, y, preview.credit)
      else if (reportType === 'supplier' && preview.supplier) y = drawSupplierSection(doc, y, preview.supplier)

      finalizeReport(doc, `${reportType}_report.pdf`)
      toast.success('PDF downloaded successfully', { id: toastId })
    } catch (err) {
      toast.error('Failed to generate PDF', { id: toastId })
    }
  }

  /** Standalone Net Profit PDF. */
  const exportNetProfitPDF = () => {
    if (!netProfitData) return
    const toastId = toast.loading('Generating encrypted PDF...')
    try {
      const doc = createReportDoc('Net Profit Report', `${dateFrom} to ${dateTo}`)
      const y = drawNetProfitSection(doc, 40, netProfitData)
      addThankYouFooter(doc)
      const pdfBlob = doc.output('blob')
      downloadPdfBlob(pdfBlob, 'net_profit_report.pdf')
      toast.success('Encrypted PDF downloaded successfully', { id: toastId })
    } catch (err) {
      toast.error('Failed to generate PDF', { id: toastId })
    }
  }

  /** Comprehensive PDF — exact combination of individual report sections. */
  const exportComprehensivePDF = () => {
    if (!preview) return
    const toastId = toast.loading('Generating PDF...')
    try {
      const doc = createReportDoc(
        reportType === 'all_net' ? 'All Reports + Net Profit' : 'Comprehensive Report',
        `${dateFrom} to ${dateTo}`
      )
      let y = 40

      // Each section uses the EXACT same builder as the individual report
      if (preview.sales) y = drawSalesSection(doc, y, preview.sales)
      if (preview.expenses) y = drawExpensesSection(doc, y, preview.expenses)
      if (preview.stock) y = drawStockSection(doc, y, preview.stock)
      if (preview.credit) y = drawCreditSection(doc, y, preview.credit)
      if (preview.supplier) y = drawSupplierSection(doc, y, preview.supplier)
      // Net Profit section: exact same layout as standalone net profit PDF
      if (reportType === 'all_net' && netProfitData) y = drawNetProfitSection(doc, y, netProfitData)

      finalizeReport(doc, reportType === 'all_net' ? 'all_reports_net_profit.pdf' : 'comprehensive_report.pdf')
      toast.success(reportType === 'all_net' ? 'Encrypted PDF downloaded successfully' : 'PDF downloaded successfully', { id: toastId })
    } catch (err) {
      toast.error('Failed to generate PDF', { id: toastId })
    }
  }

  // NOTE: Uses multiple sheets (Sales, Expenses, Stock) in a single workbook —
  // cannot use the shared exportToExcel from @/lib/excel-utils which only supports single-sheet exports.
  const exportExcel = () => {
    if (!preview) return
    const wb = XLSX.utils.book_new()

    if (preview.sales) {
      const ws = XLSX.utils.json_to_sheet([{
        Total: preview.sales.totalRevenue,
        Count: preview.sales.totalTransactions,
        Cash: preview.sales.cashTotal,
        Mpesa: preview.sales.mpesaTotal,
        Bank: preview.sales.bankTotal,
      }])
      XLSX.utils.book_append_sheet(wb, ws, 'Sales')
    }
    if (preview.expenses) {
      const ws = XLSX.utils.json_to_sheet([{
        Total: preview.expenses.totalExpenses,
        Count: preview.expenses.totalEntries,
      }])
      XLSX.utils.book_append_sheet(wb, ws, 'Expenses')
    }
    if (preview.stock) {
      const ws = XLSX.utils.json_to_sheet([{
        TotalItems: preview.stock.totalItems,
        LowStock: preview.stock.lowStockCount,
        TotalValue: preview.stock.totalStockValue,
      }])
      XLSX.utils.book_append_sheet(wb, ws, 'Stock')
    }

    XLSX.writeFile(wb, 'comprehensive_report.xlsx')
  }

  // Build chart data from preview
  const salesPaymentData = preview?.sales ? [
    { name: 'Cash', value: preview.sales.cashTotal || 0 },
    { name: 'M-Pesa', value: preview.sales.mpesaTotal || 0 },
    { name: 'Bank', value: preview.sales.bankTotal || 0 },
  ].filter(d => d.value > 0) : []

  const salesPaymentChartConfig = salesPaymentData.reduce((acc, item, idx) => {
    const colors = ['#10b981', '#3b82f6', '#8b5cf6']
    acc[item.name] = { label: item.name, color: colors[idx] }
    return acc
  }, {} as ChartConfig)

  const expenseBreakdownData = preview?.expenses?.expenseTypeBreakdown?.map((e, idx) => ({
    name: e.type?.length > 10 ? e.type.substring(0, 10) + '…' : e.type,
    value: e.total,
    fill: COLORS[idx % COLORS.length],
  })) || []

  const expenseChartConfig2 = expenseBreakdownData.reduce((acc, item) => {
    acc[item.name] = { label: item.name, color: item.fill }
    return acc
  }, {} as ChartConfig)

  const bestSellingData = preview?.sales?.bestSellingItems?.slice(0, 7).map(item => ({
    name: item.name?.length > 10 ? item.name.substring(0, 10) + '…' : item.name,
    revenue: item.revenue,
    quantity: item.quantity,
  })) || []

  const bestSellingChartConfig = {
    revenue: { label: 'Revenue', color: '#10b981' },
  } satisfies ChartConfig

  // Report type options — filtered by user permissions
  const canGenReport = hasPermission('generate_report')
  const canGenNetProfit = hasPermission('generate_net_profit_report')
  const canGenAllNet = hasPermission('generate_all_reports_net')

  const reportOptions: { value: ReportType; label: string; desc: string; locked?: boolean }[] = [
    ...(canGenReport ? [
      { value: 'sales' as ReportType, label: 'Sales Only', desc: 'Sales summary and breakdown' },
      { value: 'expenses' as ReportType, label: 'Expenses Only', desc: 'Expense summary and breakdown' },
      { value: 'stock' as ReportType, label: 'Stock Only', desc: 'Current stock inventory' },
      { value: 'credit' as ReportType, label: 'Credit Only', desc: 'Item & cash credit balances' },
      { value: 'supplier' as ReportType, label: 'Suppliers Only', desc: 'Supplier payment status' },
      { value: 'all' as ReportType, label: 'All Reports', desc: 'Comprehensive full report' },
    ] : []),
    ...(canGenNetProfit ? [
      { value: 'net_profit' as ReportType, label: 'Net Profit Report', desc: 'Profit breakdown & analysis' },
    ] : []),
    ...(canGenAllNet ? [
      { value: 'all_net' as ReportType, label: 'All Reports + Net', desc: 'Full report with net profit' },
    ] : []),
  ]

  // Auto-select first available option if current selection is not in list
  const validReportTypes = reportOptions.map(o => o.value)
  if (!validReportTypes.includes(reportType) && validReportTypes.length > 0) {
    setReportType(validReportTypes[0])
  }

  const isNetProfit = reportType === 'net_profit'
  const isAllNet = reportType === 'all_net'
  const np = netProfitData
  const isAllType = reportType === 'all' || reportType === 'all_net'

  return (
    <div className="p-4 lg:p-6 space-y-5">
      {/* ─── Header ─── */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => setShopPage('home')} className="h-9 w-9">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
          <FileText className="h-5 w-5 text-[#e94560]" />
          Generate Report
        </h1>
      </div>

      {/* ─── Filters Card ─── */}
      <Card className="border-2 border-slate-200 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-slate-800 to-slate-700 px-5 py-3">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#e94560]" />
            Report Configuration
          </h3>
        </div>
        <CardContent className="p-5">
          {/* ─── Single row: Date Filter | Report Type | Generate ─── */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
            {/* Date Period */}
            <div className="flex-1 min-w-0">
              <Label className="text-[10px] font-bold text-gray-500 uppercase mb-1 block">Date Period</Label>
              <div className="flex items-center gap-2 flex-wrap">
                <Select value={datePeriod} onValueChange={handleDateChange}>
                  <SelectTrigger className="h-10 w-full sm:w-[170px] border-2 border-[#e94560] text-sm font-semibold focus:ring-[#e94560]/20">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="today">Today</SelectItem>
                    <SelectItem value="yesterday">Yesterday</SelectItem>
                    <SelectItem value="this_week">This Week</SelectItem>
                    <SelectItem value="last_week">Last Week</SelectItem>
                    <SelectItem value="this_month">This Month</SelectItem>
                    <SelectItem value="last_month">Last Month</SelectItem>
                    <SelectItem value="this_year">This Year</SelectItem>
                    <SelectItem value="last_year">Last Year</SelectItem>
                    <SelectItem value="custom">Custom Date</SelectItem>
                  </SelectContent>
                </Select>
                {datePeriod === 'custom' && (
                  <div className="flex items-center gap-2">
                    <input type="date" value={customDateFrom} onChange={(e) => setCustomDateFrom(e.target.value)}
                      className="h-10 px-3 text-sm border-2 border-gray-300 rounded-md focus:border-[#e94560]" />
                    <input type="date" value={customDateTo} onChange={(e) => setCustomDateTo(e.target.value)}
                      className="h-10 px-3 text-sm border-2 border-gray-300 rounded-md focus:border-[#e94560]" />
                  </div>
                )}
              </div>
            </div>

            {/* Shop Filter (for multi-shop users) */}
            {myShops.length > 1 && (
              <div className="w-full sm:w-[180px]">
                <Label className="text-[10px] font-bold text-gray-500 uppercase mb-1 block">Shop</Label>
                <Select value={selectedShopId} onValueChange={(v) => { setSelectedShopId(v); setPreview(null); setNetProfitData(null) }}>
                  <SelectTrigger className="h-10 border-2 border-gray-300">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {myShops.map((shop) => (
                      <SelectItem key={shop.id} value={shop.id}>
                        <span className="font-medium">{shop.name}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Report Type */}
            <div className="w-full sm:w-[220px]">
              <Label className="text-[10px] font-bold text-gray-500 uppercase mb-1 block">Report Type</Label>
              <Select value={reportType} onValueChange={(v) => { setReportType(v as ReportType); setPreview(null); setNetProfitData(null) }}>
                <SelectTrigger className="h-10 border-2 border-gray-300">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {reportOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      <span className="flex items-center gap-1.5">
                        {opt.locked && <Lock className="h-3 w-3 text-amber-500" />}
                        <span className="font-semibold">{opt.label}</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Generate Button */}
            <div className="w-full sm:w-auto">
              <Button
                className="bg-[#e94560] hover:bg-[#d63850] w-full sm:w-auto h-10 px-6"
                onClick={handleGenerateClick}
                disabled={isNetProfit ? netProfitLoading : generating}
              >
                <Eye className="h-4 w-4 mr-2" />
                {isNetProfit ? (netProfitLoading ? 'Loading...' : 'View Report') :
                 isAllNet ? 'Generate Report' :
                 (generating ? 'Generating...' : 'Generate Report')}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* NET PROFIT REPORT ─── */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      {isNetProfit && (
        <div className="space-y-5">
          {/* Export */}
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={exportNetProfitPDF} className="border-2 border-rose-300 text-rose-700 hover:bg-rose-50">
              <Download className="h-4 w-4 mr-1" /> PDF
            </Button>
          </div>

          {netProfitLoading && !np ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-28" />)}
            </div>
          ) : np && (
            <div className="space-y-4">
              {/* ─── ROW 0: Total Sales Overview ─── */}
              <Card className="border-2 border-blue-200 shadow-md overflow-hidden">
                <div className="bg-gradient-to-r from-blue-600 to-blue-500 px-5 py-3">
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <ShoppingCart className="h-4 w-4" /> Total Sales Overview
                  </h3>
                </div>
                <CardContent className="p-5">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="text-center p-3 bg-blue-50 rounded-xl border border-blue-100">
                      <p className="text-[10px] text-gray-500 font-medium uppercase">Total Sales</p>
                      <p className="text-lg font-extrabold text-gray-900">{formatCurrency(np.cashSale.revenue + (np.itemCredit.total || 0))}</p>
                      <p className="text-[9px] text-gray-400">Cash + Credit combined</p>
                    </div>
                    <div className="text-center p-3 bg-emerald-50 rounded-xl border border-emerald-100">
                      <p className="text-[10px] text-gray-500 font-medium uppercase">Cash Sales</p>
                      <p className="text-lg font-extrabold text-emerald-700">{formatCurrency(np.cashSale.revenue)}</p>
                      <p className="text-[9px] text-gray-400">{np.cashSale.count} transactions</p>
                    </div>
                    <div className="text-center p-3 bg-orange-50 rounded-xl border border-orange-100">
                      <p className="text-[10px] text-gray-500 font-medium uppercase">Credit Sales</p>
                      <p className="text-lg font-extrabold text-orange-700">{formatCurrency(np.itemCredit.total || 0)}</p>
                      <p className="text-[9px] text-gray-400">{np.itemCredit.totalCount} records</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* ─── ROW 1: Income Sources ─── */}
              <Card className="border-2 border-emerald-200 shadow-md overflow-hidden">
                <div className="bg-gradient-to-r from-emerald-600 to-emerald-500 px-5 py-3">
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <TrendingUp className="h-4 w-4" /> Income (Profit)
                  </h3>
                </div>
                <CardContent className="p-5 space-y-4">
                  {/* Cash Sale Profit — includes fully paid credit sale profit */}
                  <div className="flex items-center justify-between p-4 bg-emerald-50 rounded-xl border border-emerald-100">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-lg bg-emerald-500 flex items-center justify-center">
                        <ShoppingCart className="h-5 w-5 text-white" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-gray-900">Cash Sale Profit</p>
                        <p className="text-[11px] text-gray-500">{np.cashSale.count} cash sales + {np.cashSale.fullyPaidCreditCount} fully paid credits · Rev {formatCurrency(np.cashSale.revenue)} · Cost {formatCurrency(np.cashSale.costOfGoods)}</p>
                      </div>
                    </div>
                    <p className="text-xl font-extrabold text-emerald-700">{formatCurrency(np.cashSale.profit)}</p>
                  </div>

                  {/* Item Credit Outstanding — unpaid/partial credit sales */}
                  <div className="p-4 bg-orange-50 rounded-xl border border-orange-100">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-lg bg-orange-500 flex items-center justify-center">
                          <CreditCard className="h-5 w-5 text-white" />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-gray-900">Item Credit (Outstanding)</p>
                          <p className="text-[11px] text-gray-500">{np.itemCredit.unpaidCount} unpaid · {np.itemCredit.partialCount} partial · {np.itemCredit.fullyPaidCount} fully paid</p>
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-2 mt-2">
                      <div className="text-center p-2 bg-white rounded-lg border border-orange-100">
                        <p className="text-[10px] text-gray-500 font-medium">Total Owed</p>
                        <p className="text-sm font-bold text-gray-900">{formatCurrency(np.itemCredit.grandTotal)}</p>
                        {(np.itemCredit.extraCharges || 0) > 0 && <p className="text-[8px] text-gray-400">incl. {formatCurrency(np.itemCredit.extraCharges)} EC</p>}
                      </div>
                      <div className="text-center p-2 bg-white rounded-lg border border-orange-100">
                        <p className="text-[10px] text-gray-500 font-medium">Collected</p>
                        <p className="text-sm font-bold text-gray-400">{formatCurrency(np.itemCredit.collected)}</p>
                        <p className="text-[8px] text-gray-400">(not counted)</p>
                      </div>
                      <div className="text-center p-2 bg-emerald-50 rounded-lg border border-emerald-100">
                        <p className="text-[10px] text-gray-500 font-medium">Credit Profit</p>
                        <p className="text-sm font-bold text-emerald-700">{formatCurrency(np.itemCredit.profit || 0)}</p>
                        <p className="text-[8px] text-gray-400">profit on credit items</p>
                      </div>
                      <div className="text-center p-2 bg-white rounded-lg border border-orange-100">
                        <p className="text-[10px] text-gray-500 font-medium">Balance (Risk)</p>
                        <p className="text-sm font-bold text-orange-700">{formatCurrency(np.itemCredit.balance)}</p>
                        <p className="text-[8px] text-gray-400">&nbsp;</p>
                      </div>
                    </div>
                    {np.itemCredit.extraCharges > 0 && (
                      <div className="mt-2 pt-2 border-t border-orange-100 space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="flex items-center gap-1">
                            <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-blue-100 text-blue-700">Service</span>
                            <span className="text-blue-600">Charges (profit)</span>
                          </span>
                          <span className="font-bold text-blue-700">{formatCurrency(np.itemCredit.serviceCharges)}</span>
                        </div>
                        {np.itemCredit.cashGiven > 0 && (
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="flex items-center gap-1">
                              <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-emerald-100 text-emerald-700">Cash</span>
                              <span className="text-emerald-600">Given (at risk)</span>
                            </span>
                            <span className="font-bold text-emerald-700">{formatCurrency(np.itemCredit.cashGiven)}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Cash Credit Outstanding — unpaid/partial cash credits */}
                  <div className="p-4 bg-violet-50 rounded-xl border border-violet-100">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-lg bg-violet-500 flex items-center justify-center">
                          <Banknote className="h-5 w-5 text-white" />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-gray-900">Cash Credit (Outstanding)</p>
                          <p className="text-[11px] text-gray-500">{np.cashCredit.unpaidCount} unpaid · {np.cashCredit.partialCount} partial · {np.cashCredit.fullyPaidCount} returned</p>
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 mt-2">
                      <div className="text-center p-2 bg-white rounded-lg border border-violet-100">
                        <p className="text-[10px] text-gray-500 font-medium">Total Lent</p>
                        <p className="text-sm font-bold text-gray-900">{formatCurrency(np.cashCredit.totalLent)}</p>
                      </div>
                      <div className="text-center p-2 bg-white rounded-lg border border-violet-100">
                        <p className="text-[10px] text-gray-500 font-medium">Collected</p>
                        <p className="text-sm font-bold text-gray-400">{formatCurrency(np.cashCredit.collected)} <span className="text-[9px]">(not counted)</span></p>
                      </div>
                      <div className="text-center p-2 bg-white rounded-lg border border-violet-100">
                        <p className="text-[10px] text-gray-500 font-medium">Balance (Risk)</p>
                        <p className="text-sm font-bold text-violet-700">{formatCurrency(np.cashCredit.balance)}</p>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* ─── ROW 2: Expenses ─── */}
              <Card className="border-2 border-red-200 shadow-md overflow-hidden">
                <div className="bg-gradient-to-r from-red-600 to-red-500 px-5 py-3">
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <TrendingDown className="h-4 w-4" /> Deduction: Expenses
                  </h3>
                </div>
                <CardContent className="p-5">
                  <div className="flex items-center justify-between p-4 bg-red-50 rounded-xl border border-red-100">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-lg bg-red-500 flex items-center justify-center">
                        <AlertTriangle className="h-5 w-5 text-white" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-gray-900">Total Expenses</p>
                        <p className="text-[11px] text-gray-500">{np.expenses.count} expense entries</p>
                      </div>
                    </div>
                    <p className="text-xl font-extrabold text-red-700">− {formatCurrency(np.expenses.total)}</p>
                  </div>
                </CardContent>
              </Card>

              {/* ─── ROW 3: Expected Profit (RED) ─── */}
              <Card className="border-2 border-red-300 shadow-lg overflow-hidden">
                <div className="bg-gradient-to-r from-red-700 to-red-600 px-5 py-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="h-12 w-12 rounded-xl bg-white/20 flex items-center justify-center">
                        <Calculator className="h-6 w-6 text-white" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-white">Expected Profit (Best Case)</p>
                        <p className="text-[11px] text-red-200">Cash Sale Profit + Outstanding Credit Profit − Expenses</p>
                        <p className="text-[10px] text-red-200 mt-0.5">If ALL outstanding credit gets fully paid</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-3xl font-black text-white">{formatCurrency(np.expectedProfit)}</p>
                    </div>
                  </div>
                </div>
              </Card>

              {/* ─── ROW 4: Money at Risk (AMBER) - Second to Last ─── */}
              <Card className="border-2 border-amber-200 shadow-md overflow-hidden">
                <CardContent className="p-5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-lg bg-amber-500 flex items-center justify-center">
                        <AlertTriangle className="h-5 w-5 text-white" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-gray-900">Money at Risk (Owed to You)</p>
                        <p className="text-[11px] text-gray-500">Unpaid balances + ALL unpaid extra charges + cash credit</p>
                      </div>
                    </div>
                    <p className="text-2xl font-extrabold text-amber-700">{formatCurrency(np.moneyAtRisk)}</p>
                  </div>
                  <div className="mt-3 pt-3 border-t border-amber-100 flex items-center justify-between text-[11px]">
                    <span className="text-gray-500">Item Credit Balance</span>
                    <span className="font-bold text-orange-600">{formatCurrency(np.itemCredit.balance)}</span>
                  </div>
                  {(np.itemCredit.extraCharges || 0) > 0 && (
                    <div className="flex items-center justify-between text-[11px] mt-1">
                      <span className="text-gray-500 flex items-center gap-1">
                        <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-amber-100 text-amber-700">EC</span>
                        Extra Charges (at risk)
                      </span>
                      <span className="font-bold text-amber-600">{formatCurrency(np.itemCredit.extraCharges)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[11px] mt-1">
                    <span className="text-gray-500">Cash Credit Balance</span>
                    <span className="font-bold text-violet-600">{formatCurrency(np.cashCredit.balance)}</span>
                  </div>
                </CardContent>
              </Card>

              {/* ─── ROW 5: Real Profit (GREEN) - LAST ─── */}
              <Card className="border-2 border-emerald-300 shadow-lg overflow-hidden">
                <div className="bg-gradient-to-r from-emerald-700 to-emerald-600 px-5 py-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="h-12 w-12 rounded-xl bg-white/20 flex items-center justify-center">
                        <CheckCircle2 className="h-6 w-6 text-white" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-white">Real Profit (In Hand)</p>
                        <p className="text-[11px] text-emerald-200">Expected Profit − Money at Risk</p>
                        <p className="text-[10px] text-emerald-200 mt-0.5">Only what you truly have in hand</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className={cn(
                        'text-3xl font-black',
                        np.realProfit >= 0 ? 'text-green-200' : 'text-red-200'
                      )}>{formatCurrency(np.realProfit)}</p>
                    </div>
                  </div>
                </div>
              </Card>
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════ */}
      {/* COMPREHENSIVE REPORT (all / all_net / other types) ─── */}
      {/* ═══════════════════════════════════════════════════════════════ */}
      {!isNetProfit && (
        <div className="space-y-6">
          {/* Report Preview */}
          {preview && (
            <div className="space-y-6">
              {/* Preview Header */}
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">Report Preview</h2>
                <div className="flex gap-2">
                  {!isAllNet && (
                    <Button variant="outline" size="sm" onClick={exportExcel}>
                      <Download className="h-4 w-4 mr-1" /> Excel
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={handlePdfExport}>
                    <Download className="h-4 w-4 mr-1" /> PDF
                  </Button>
                </div>
              </div>

              {/* Report Banner */}
              <Card className="border-0 shadow-sm bg-gradient-to-r from-[#1e293b] to-[#334155]">
                <CardContent className="p-6 text-center text-white">
                  <h3 className="text-xl font-bold">{currentShop?.name || 'Shop'}</h3>
                  <p className="text-sm text-white/70 mt-1">
                    {isAllNet ? 'All Reports + Net Profit' : 'Comprehensive Report'} — {dateFrom} to {dateTo}
                  </p>
                  <p className="text-xs text-white/50 mt-1">Generated: {formatDateTime(new Date())}</p>
                  {isAllNet && (
                    <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/30">
                      <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
                      <span className="text-xs text-amber-300 font-medium">Confidential — Superadmin Authorized</span>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Net Profit Section (shown in all_net, or all type when net profit loaded) */}
              {isAllNet && netProfitData && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <div className="h-3 w-3 rounded-full bg-[#e94560]" />
                    <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                      <Calculator className="h-4 w-4 text-[#e94560]" />
                      Net Profit Summary
                    </h3>
                  </div>

                  {/* Income */}
                  <Card className="border-2 border-emerald-200 shadow-sm overflow-hidden">
                    <div className="bg-gradient-to-r from-emerald-600 to-emerald-500 px-4 py-2">
                      <h4 className="text-[11px] font-bold text-white uppercase tracking-wider flex items-center gap-2">
                        <TrendingUp className="h-3.5 w-3.5" /> Income (Profit)
                      </h4>
                    </div>
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-center justify-between p-3 bg-emerald-50 rounded-lg border border-emerald-100">
                        <span className="text-sm font-semibold text-gray-800">Cash Sale Profit</span>
                        <span className="text-lg font-bold text-emerald-700">{formatCurrency(netProfitData.cashSale.profit)}</span>
                      </div>
                      <div className="p-3 bg-orange-50 rounded-lg border border-orange-100">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm font-semibold text-gray-800">Item Credit (Outstanding)</span>
                        </div>
                        <div className="grid grid-cols-3 gap-1 text-center">
                          <div><p className="text-[9px] text-gray-500">Owed</p><p className="text-xs font-bold">{formatCurrency(netProfitData.itemCredit.grandTotal)}</p></div>
                          <div><p className="text-[9px] text-gray-400">Collected</p><p className="text-xs font-bold text-gray-400">{formatCurrency(netProfitData.itemCredit.collected)}</p></div>
                          <div><p className="text-[9px] text-gray-500">Risk</p><p className="text-xs font-bold text-orange-700">{formatCurrency(netProfitData.itemCredit.balance)}</p></div>
                        </div>
                      </div>
                      <div className="p-3 bg-violet-50 rounded-lg border border-violet-100">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm font-semibold text-gray-800">Cash Credit (Outstanding)</span>
                        </div>
                        <div className="grid grid-cols-3 gap-1 text-center">
                          <div><p className="text-[9px] text-gray-500">Lent</p><p className="text-xs font-bold">{formatCurrency(netProfitData.cashCredit.totalLent)}</p></div>
                          <div><p className="text-[9px] text-gray-400">Collected</p><p className="text-xs font-bold text-gray-400">{formatCurrency(netProfitData.cashCredit.collected)}</p></div>
                          <div><p className="text-[9px] text-gray-500">Risk</p><p className="text-xs font-bold text-violet-700">{formatCurrency(netProfitData.cashCredit.balance)}</p></div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Expenses */}
                  <Card className="border-2 border-red-200 shadow-sm overflow-hidden">
                    <div className="bg-gradient-to-r from-red-600 to-red-500 px-4 py-2">
                      <h4 className="text-[11px] font-bold text-white uppercase tracking-wider flex items-center gap-2">
                        <TrendingDown className="h-3.5 w-3.5" /> Expenses
                      </h4>
                    </div>
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between p-3 bg-red-50 rounded-lg border border-red-100">
                        <span className="text-sm font-semibold text-gray-800">Total Expenses</span>
                        <span className="text-lg font-bold text-red-700">− {formatCurrency(netProfitData.expenses.total)}</span>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Expected Profit (RED) */}
                  <Card className="border-2 border-red-300 shadow-md overflow-hidden">
                    <div className="bg-gradient-to-r from-red-700 to-red-600 px-4 py-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-bold text-white">Expected Profit (Best Case)</p>
                          <p className="text-[10px] text-red-200">Cash Sale Profit + Outstanding Credit Profit − Expenses</p>
                        </div>
                        <p className="text-2xl font-black text-white">{formatCurrency(netProfitData.expectedProfit)}</p>
                      </div>
                    </div>
                  </Card>

                  {/* Money at Risk (AMBER) - Second to Last */}
                  <Card className="border-2 border-amber-200 shadow-sm overflow-hidden">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="h-8 w-8 rounded-lg bg-amber-500 flex items-center justify-center">
                            <AlertTriangle className="h-4 w-4 text-white" />
                          </div>
                          <div>
                            <p className="text-sm font-bold text-gray-900">Money at Risk (Owed to You)</p>
                            <p className="text-[10px] text-gray-500">Unpaid balances + ALL unpaid extra charges</p>
                          </div>
                        </div>
                        <p className="text-xl font-extrabold text-amber-700">{formatCurrency(netProfitData.moneyAtRisk)}</p>
                      </div>
                      <div className="mt-2 pt-2 border-t border-amber-100 space-y-0.5">
                        <div className="flex justify-between text-[10px]">
                          <span className="text-gray-400">Item Credit</span>
                          <span className="font-bold text-orange-600">{formatCurrency(netProfitData.itemCredit.balance)}</span>
                        </div>
                        {(netProfitData.itemCredit.extraCharges || 0) > 0 && (
                          <div className="flex justify-between text-[10px]">
                            <span className="text-gray-400">Extra Charges (at risk)</span>
                            <span className="font-bold text-amber-600">{formatCurrency(netProfitData.itemCredit.extraCharges)}</span>
                          </div>
                        )}
                        <div className="flex justify-between text-[10px]">
                          <span className="text-gray-400">Cash Credit</span>
                          <span className="font-bold text-violet-600">{formatCurrency(netProfitData.cashCredit.balance)}</span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Real Profit (GREEN) - LAST */}
                  <Card className="border-2 border-emerald-300 shadow-md overflow-hidden">
                    <div className="bg-gradient-to-r from-emerald-700 to-emerald-600 px-4 py-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-bold text-white">Real Profit (In Hand)</p>
                          <p className="text-[10px] text-emerald-200">Expected Profit − Money at Risk</p>
                        </div>
                        <p className={cn(
                          'text-2xl font-black',
                          netProfitData.realProfit >= 0 ? 'text-green-200' : 'text-red-200'
                        )}>{formatCurrency(netProfitData.realProfit)}</p>
                      </div>
                    </div>
                  </Card>
                </div>
              )}

              {/* Divider between net profit and other sections */}
              {isAllNet && netProfitData && <div className="border-t border-gray-200 my-2" />}

              {/* Sales Section */}
              {(isAllType || reportType === 'sales') && preview.sales && (
                <Card className="border-0 shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <div className="h-3 w-3 rounded-full bg-[#10b981]" />
                      <TrendingUp className="h-4 w-4 text-[#10b981]" />
                      Sales Summary
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {/* BIG Total Card */}
                    <div className="bg-gradient-to-br from-[#10b981] to-[#059669] rounded-xl p-5 text-white shadow-lg">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-emerald-100 text-sm font-medium">Total Sales Revenue</p>
                          <p className="text-3xl font-black mt-1">{formatCurrency(preview.sales.totalRevenue)}</p>
                          <p className="text-emerald-200 text-xs mt-1">{preview.sales.totalTransactions} transactions</p>
                        </div>
                        <div className="h-16 w-16 rounded-full bg-white/10 flex items-center justify-center">
                          <ShoppingCart className="h-8 w-8 text-white" />
                        </div>
                      </div>
                    </div>

                    {/* Cash Sale vs Credit Sale Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Cash Sale Card */}
                      <Card className="border-2 border-emerald-200 shadow-sm overflow-hidden">
                        <div className="bg-gradient-to-r from-emerald-50 to-emerald-100/50 px-4 py-3">
                          <div className="flex items-center gap-2">
                            <Banknote className="h-4 w-4 text-emerald-600" />
                            <h4 className="text-sm font-bold text-emerald-800">Cash Sales</h4>
                          </div>
                        </div>
                        <CardContent className="p-4">
                          <p className="text-2xl font-extrabold text-emerald-700">{formatCurrency(preview.sales.cashTotal)}</p>
                          <div className="mt-3 space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-gray-500">Cash (Physical)</span>
                              <span className="font-bold text-gray-800">{formatCurrency(preview.sales.cashTotal)}</span>
                            </div>
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-gray-500">M-Pesa</span>
                              <span className="font-bold text-gray-800">{formatCurrency(preview.sales.mpesaTotal)}</span>
                            </div>
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-gray-500">Bank</span>
                              <span className="font-bold text-gray-800">{formatCurrency(preview.sales.bankTotal)}</span>
                            </div>
                          </div>
                          {/* Payment Method Legend */}
                          <div className="mt-3 pt-3 border-t border-gray-100">
                            <p className="text-[10px] font-bold text-gray-400 uppercase mb-1.5">Payment Methods</p>
                            <div className="flex gap-2 flex-wrap">
                              {preview.sales.cashTotal > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Cash
                                </span>
                              )}
                              {preview.sales.mpesaTotal > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-[10px] font-bold">
                                  <span className="h-1.5 w-1.5 rounded-full bg-green-500" /> M-Pesa
                                </span>
                              )}
                              {preview.sales.bankTotal > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-100 text-teal-700 text-[10px] font-bold">
                                  <span className="h-1.5 w-1.5 rounded-full bg-teal-500" /> Bank
                                </span>
                              )}
                            </div>
                          </div>
                        </CardContent>
                      </Card>

                      {/* Credit Sale Card */}
                      <Card className="border-2 border-amber-200 shadow-sm overflow-hidden">
                        <div className="bg-gradient-to-r from-amber-50 to-amber-100/50 px-4 py-3">
                          <div className="flex items-center gap-2">
                            <CreditCard className="h-4 w-4 text-amber-600" />
                            <h4 className="text-sm font-bold text-amber-800">Credit Sales</h4>
                          </div>
                        </div>
                        <CardContent className="p-4">
                          <p className="text-2xl font-extrabold text-amber-700">{formatCurrency(preview.sales.creditSaleTotal || 0)}</p>
                          <p className="text-xs text-gray-500 mt-1">{preview.sales.creditSaleCount || 0} credit transactions</p>
                          <div className="mt-3 pt-3 border-t border-gray-100">
                            <div className="flex items-center gap-1.5">
                              <AlertTriangle className="h-3 w-3 text-amber-500" />
                              <p className="text-[10px] text-amber-600 font-medium">Outstanding balance to collect</p>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    </div>

                    {/* Charts */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {salesPaymentData.length > 0 && (
                        <ChartContainer config={salesPaymentChartConfig} className="h-[250px] w-full">
                          <PieChart>
                            <ChartTooltip content={<ChartTooltipContent />} />
                            <Pie data={salesPaymentData} cx="50%" cy="50%" innerRadius={50} outerRadius={85} dataKey="value" nameKey="name" strokeWidth={2} stroke="#fff">
                              {salesPaymentData.map((_, idx) => (
                                <Cell key={idx} fill={['#10b981', '#3b82f6', '#8b5cf6'][idx]} />
                              ))}
                            </Pie>
                            <ChartLegend content={<ChartLegendContent />} />
                          </PieChart>
                        </ChartContainer>
                      )}

                      {bestSellingData.length > 0 && (
                        <ChartContainer config={bestSellingChartConfig} className="h-[250px] w-full">
                          <BarChart data={bestSellingData}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="name" fontSize={10} tickLine={false} axisLine={false} />
                            <YAxis fontSize={10} tickLine={false} axisLine={false} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                            <ChartTooltip content={<ChartTooltipContent />} />
                            <Bar dataKey="revenue" fill="var(--color-revenue)" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ChartContainer>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Expenses Section */}
              {(isAllType || reportType === 'expenses') && preview.expenses && (
                <Card className="border-0 shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <div className="h-3 w-3 rounded-full bg-[#ef4444]" />
                      <TrendingDown className="h-4 w-4 text-[#ef4444]" />
                      Expense Summary
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-[#ef4444]/5 rounded-lg p-3 border-l-3 border-[#ef4444]">
                        <p className="text-xs text-muted-foreground">Total Expenses</p>
                        <p className="text-lg font-bold text-[#ef4444]">{formatCurrency(preview.expenses.totalExpenses)}</p>
                      </div>
                      <div className="bg-[#f59e0b]/5 rounded-lg p-3 border-l-3 border-[#f59e0b]">
                        <p className="text-xs text-muted-foreground">Entries</p>
                        <p className="text-lg font-bold">{preview.expenses.totalEntries}</p>
                      </div>
                    </div>

                    {expenseBreakdownData.length > 0 && (
                      <ChartContainer config={expenseChartConfig2} className="h-[250px] w-full">
                        <BarChart data={expenseBreakdownData}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="name" fontSize={10} tickLine={false} axisLine={false} />
                          <YAxis fontSize={10} tickLine={false} axisLine={false} />
                          <ChartTooltip content={<ChartTooltipContent />} />
                          <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                            {expenseBreakdownData.map((entry, idx) => (
                              <Cell key={idx} fill={entry.fill} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ChartContainer>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Stock Section */}
              {(isAllType || reportType === 'stock') && preview.stock && (
                <Card className="border-0 shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <div className="h-3 w-3 rounded-full bg-[#8b5cf6]" />
                      <Package className="h-4 w-4 text-[#8b5cf6]" />
                      Stock Summary
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="bg-[#8b5cf6]/5 rounded-lg p-3 border-l-3 border-[#8b5cf6]">
                        <p className="text-xs text-muted-foreground">Total Items</p>
                        <p className="text-lg font-bold">{preview.stock.totalItems}</p>
                      </div>
                      <div className="bg-[#06b6d4]/5 rounded-lg p-3 border-l-3 border-[#06b6d4]">
                        <p className="text-xs text-muted-foreground">Total Quantity</p>
                        <p className="text-lg font-bold">{preview.stock.totalQuantity}</p>
                      </div>
                      <div className="bg-[#10b981]/5 rounded-lg p-3 border-l-3 border-[#10b981]">
                        <p className="text-xs text-muted-foreground">Stock Value</p>
                        <p className="text-lg font-bold">{formatCurrency(preview.stock.totalStockValue)}</p>
                      </div>
                      <div className="bg-[#ef4444]/5 rounded-lg p-3 border-l-3 border-[#ef4444]">
                        <p className="text-xs text-muted-foreground">Low Stock</p>
                        <p className="text-lg font-bold text-[#ef4444]">{preview.stock.lowStockCount}</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Stock Section - Sale Value & Estimated Profit */}
              {(isAllType || reportType === 'stock') && preview.stock && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Card className="border-0 shadow-sm bg-emerald-50">
                    <CardContent className="p-4">
                      <p className="text-xs font-bold text-emerald-600 uppercase">Sale Value</p>
                      <p className="text-xl font-extrabold text-emerald-700">{formatCurrency(preview.stock.totalRetailValue)}</p>
                      <p className="text-[10px] text-gray-500">Selling Price × Quantity</p>
                    </CardContent>
                  </Card>
                  <Card className="border-0 shadow-sm bg-teal-50">
                    <CardContent className="p-4">
                      <p className="text-xs font-bold text-teal-600 uppercase">Estimated Profit</p>
                      <p className="text-xl font-extrabold text-teal-700">{formatCurrency((preview.stock.totalRetailValue || 0) - (preview.stock.totalStockValue || 0))}</p>
                      <p className="text-[10px] text-gray-500">Sale Value - Stock Value</p>
                    </CardContent>
                  </Card>
                </div>
              </>
              )}

              {/* Credit Section */}
              {(isAllType || reportType === 'credit') && preview.credit && (
                <Card className="border-0 shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <div className="h-3 w-3 rounded-full bg-[#f59e0b]" />
                      <CreditCard className="h-4 w-4 text-[#f59e0b]" />
                      Credit Summary
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div className="bg-[#f59e0b]/5 rounded-lg p-3 border-l-3 border-[#f59e0b]">
                        <p className="text-xs text-muted-foreground">Item Credit Outstanding</p>
                        <p className="text-lg font-bold">{formatCurrency(preview.credit.creditSales.totalBalance)}</p>
                        {preview.credit.creditSales.totalWithExtra !== preview.credit.creditSales.totalCredit && (
                          <p className="text-[10px] text-muted-foreground">+ Extra: {formatCurrency(preview.credit.creditSales.totalWithExtra - preview.credit.creditSales.totalCredit)}</p>
                        )}
                      </div>
                      <div className="bg-[#f59e0b]/5 rounded-lg p-3 border-l-3 border-[#f59e0b]">
                        <p className="text-xs text-muted-foreground">Cash Credit Outstanding</p>
                        <p className="text-lg font-bold">{formatCurrency(preview.credit.cashCredits.totalBalance)}</p>
                      </div>
                      <div className="bg-[#ef4444]/5 rounded-lg p-3 border-l-3 border-[#ef4444]">
                        <p className="text-xs text-muted-foreground">Unpaid Credits</p>
                        <p className="text-lg font-bold text-[#ef4444]">{preview.credit.creditSales.unpaidCount + preview.credit.cashCredits.unpaidCount}</p>
                      </div>
                    </div>

                    {/* Item Credit Detail Table — only for Credit Only report */}
                    {reportType === 'credit' && preview.credit.creditSales.items.length > 0 && (
                      <div className="mt-4">
                        <p className="text-sm font-bold text-gray-700 mb-2">Item Credit Sales</p>
                        <div className="border border-gray-200 rounded-lg overflow-hidden">
                          <div className="overflow-x-auto max-h-80 overflow-y-auto">
                            <table className="w-full text-sm">
                              <thead className="bg-gray-50 sticky top-0">
                                <tr className="text-[11px] text-gray-500 uppercase">
                                  <th className="text-left px-3 py-2 font-semibold">Customer</th>
                                  <th className="text-left px-3 py-2 font-semibold">Item</th>
                                  <th className="text-right px-3 py-2 font-semibold">Total</th>
                                  <th className="text-right px-3 py-2 font-semibold">Extra</th>
                                  <th className="text-right px-3 py-2 font-semibold">Balance</th>
                                  <th className="text-center px-3 py-2 font-semibold">Status</th>
                                  <th className="text-left px-3 py-2 font-semibold">Date</th>
                                </tr>
                              </thead>
                              <tbody>
                                {preview.credit.creditSales.items.map((item) => (
                                  <>
                                    <tr key={item.id} className="border-t border-gray-100 hover:bg-gray-50">
                                      <td className="px-3 py-2 font-medium">{item.creditorName}</td>
                                      <td className="px-3 py-2 text-gray-600">{item.itemName}</td>
                                      <td className="px-3 py-2 text-right font-medium">{formatCurrency(item.total)}</td>
                                      <td className="px-3 py-2 text-right">
                                        {item.extraChargesTotal > 0 ? (
                                          <span className="font-medium text-rose-600">+{formatCurrency(item.extraChargesTotal)}</span>
                                        ) : (
                                          <span className="text-gray-300">—</span>
                                        )}
                                      </td>
                                      <td className="px-3 py-2 text-right font-bold">{formatCurrency(item.balance)}</td>
                                      <td className="px-3 py-2 text-center">
                                        <span className={cn(
                                          'text-[10px] px-2 py-0.5 rounded-full font-bold',
                                          item.status === 'paid' && 'bg-emerald-100 text-emerald-700',
                                          item.status === 'partial' && 'bg-amber-100 text-amber-700',
                                          item.status === 'unpaid' && 'bg-red-100 text-red-700',
                                        )}>{item.status}</span>
                                      </td>
                                      <td className="px-3 py-2 text-gray-500 text-xs">{formatDate(new Date(item.date))}</td>
                                    </tr>
                                    {item.extraCharges.map((ec, idx) => (
                                      <tr key={`${item.id}-ec-${idx}`} className="bg-rose-50/50 border-t border-rose-100">
                                        <td className="px-3 py-1.5 text-[11px] pl-6" colSpan={2}>
                                          <span className="flex items-center gap-1.5">
                                            <span className={cn(
                                              'text-[9px] px-1.5 py-0.5 rounded font-bold',
                                              ec.chargeType === 'cash' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'
                                            )}>{ec.chargeType === 'cash' ? 'Cash Given' : 'Service'}</span>
                                            <span className="text-gray-600">{ec.description}</span>
                                          </span>
                                        </td>
                                        <td className="px-3 py-1.5"></td>
                                        <td className="px-3 py-1.5 text-right text-[11px] font-medium text-rose-600">{formatCurrency(ec.amount)}</td>
                                        <td className="px-3 py-1.5" colSpan={3}></td>
                                      </tr>
                                    ))}
                                  </>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Supplier Section */}
              {(isAllType || reportType === 'supplier') && preview.supplier && (
                <Card className="border-0 shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <div className="h-3 w-3 rounded-full bg-[#06b6d4]" />
                      <Truck className="h-4 w-4 text-[#06b6d4]" />
                      Supplier Summary
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div className="bg-[#06b6d4]/5 rounded-lg p-3 border-l-3 border-[#06b6d4]">
                        <p className="text-xs text-muted-foreground">Total Cost</p>
                        <p className="text-lg font-bold">{formatCurrency(preview.supplier.totalCost)}</p>
                      </div>
                      <div className="bg-[#10b981]/5 rounded-lg p-3 border-l-3 border-[#10b981]">
                        <p className="text-xs text-muted-foreground">Paid</p>
                        <p className="text-lg font-bold text-[#10b981]">{formatCurrency(preview.supplier.totalPaid)}</p>
                      </div>
                      <div className="bg-[#ef4444]/5 rounded-lg p-3 border-l-3 border-[#ef4444]">
                        <p className="text-xs text-muted-foreground">Outstanding</p>
                        <p className="text-lg font-bold text-[#ef4444]">{formatCurrency(preview.supplier.totalBalance)}</p>
                      </div>
                    </div>
                    {/* Shipping Cost vs Stock Items - Two separate rows */}
                    {preview.supplier.stockPurchasesItems && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-gray-100">
                        <div className="bg-violet-50 rounded-lg p-4 border border-violet-100">
                          <p className="text-xs font-bold text-violet-600 uppercase mb-2">📦 Stock Items</p>
                          <div className="space-y-1">
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-500">Total Cost</span>
                              <span className="font-bold">{formatCurrency(preview.supplier.stockPurchasesItems.totalCost)}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-500">Paid</span>
                              <span className="font-semibold text-emerald-600">{formatCurrency(preview.supplier.stockPurchasesItems.totalPaid)}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-500">Balance</span>
                              <span className="font-semibold text-red-600">{formatCurrency(preview.supplier.stockPurchasesItems.balance)}</span>
                            </div>
                            <p className="text-[10px] text-gray-400">{preview.supplier.stockPurchasesItems.records} purchase records</p>
                          </div>
                        </div>
                        <div className="bg-cyan-50 rounded-lg p-4 border border-cyan-100">
                          <p className="text-xs font-bold text-cyan-600 uppercase mb-2">🚚 Shipping Costs</p>
                          <div className="space-y-1">
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-500">Total Cost</span>
                              <span className="font-bold">{formatCurrency(preview.supplier.stockPurchasesShipping?.totalCost ?? 0)}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-500">Paid</span>
                              <span className="font-semibold text-emerald-600">{formatCurrency(preview.supplier.stockPurchasesShipping?.totalPaid ?? 0)}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-500">Balance</span>
                              <span className="font-semibold text-red-600">{formatCurrency(preview.supplier.stockPurchasesShipping?.balance ?? 0)}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {!preview && !generating && !isNetProfit && (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <FileText className="h-12 w-12 text-gray-300 mb-3" />
              <p className="text-gray-500 text-sm">Select a report type and click <strong>Generate Report</strong> to view results</p>
            </div>
          )}
        </div>
      )}

      {/* ═══ Password Dialog ═══ */}
      <Dialog open={showPasswordDialog} onOpenChange={(open) => { if (!open) setShowPasswordDialog(false) }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-amber-500" />
              Superadmin Verification Required
            </DialogTitle>
            <DialogDescription>
              This report contains sensitive net profit data. Enter your password to proceed.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label htmlFor="password" className="text-xs font-bold text-gray-500 uppercase">Password</Label>
              <Input
                id="password"
                type="password"
                placeholder="Enter your password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handlePasswordSubmit() }}
                autoFocus
                className="h-11 border-2 border-gray-300 focus:border-[#e94560]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowPasswordDialog(false)} disabled={passwordVerifying}>
                Cancel
              </Button>
              <Button
                className="bg-[#e94560] hover:bg-[#d63850]"
                onClick={handlePasswordSubmit}
                disabled={passwordVerifying || !passwordInput.trim()}
              >
                <Lock className="h-4 w-4 mr-1.5" />
                {passwordVerifying ? 'Verifying...' : 'Unlock Report'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
