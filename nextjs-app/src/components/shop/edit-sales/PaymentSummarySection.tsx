import type { PaymentSummaryData } from './types'
import { modeLabel } from './types'
import { formatCurrency } from '@/lib/auth'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Calculator,
  Banknote,
  CreditCard,
  Building2,
  Pencil,
  RefreshCw,
  Save as SaveIcon,
  X as XIcon,
} from 'lucide-react'

interface PaymentSummarySectionProps {
  showPaymentSummary: boolean
  summaryPeriod: string
  summaryCustomDate: string
  summaryDateFrom: string
  summaryDateTo: string
  summaryData: PaymentSummaryData | null
  summaryLoading: boolean
  editCashTotal: string
  editMpesaTotal: string
  editBankTotal: string
  savingSummary: boolean
  hasChanged: boolean
  setSummaryPeriod: (v: string) => void
  setSummaryCustomDate: (v: string) => void
  setSummaryDateFrom: (v: string) => void
  setSummaryDateTo: (v: string) => void
  openCardEdit: (card: 'cash' | 'mpesa' | 'bank') => void
  fetchPaymentSummary: () => void
  handleSavePaymentSummary: () => void
  handleCancelPaymentSummary: () => void
}

export function PaymentSummarySection({
  showPaymentSummary,
  summaryPeriod,
  summaryCustomDate,
  summaryDateFrom,
  summaryDateTo,
  summaryData,
  summaryLoading,
  editCashTotal,
  editMpesaTotal,
  editBankTotal,
  savingSummary,
  hasChanged,
  setSummaryPeriod,
  setSummaryCustomDate,
  setSummaryDateFrom,
  setSummaryDateTo,
  openCardEdit,
  fetchPaymentSummary,
  handleSavePaymentSummary,
  handleCancelPaymentSummary,
}: PaymentSummarySectionProps) {
  if (!showPaymentSummary) return null

  return (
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
  )
}