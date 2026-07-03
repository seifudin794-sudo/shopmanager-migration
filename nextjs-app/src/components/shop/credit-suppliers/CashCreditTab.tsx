'use client'

import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Plus, Trash2, Save, X, Phone, Calendar,
  Banknote, Pencil, FileText, User, AlertCircle, History,
} from 'lucide-react'
import { formatCurrency, formatDate } from '@/lib/auth'
import { getBal } from '@/lib/account-utils'
import { type PeriodOption } from '@/lib/date-utils'
import type { CashCreditRecord, CashDisbursement, AccountBalances } from './types'
import { statusConfig, PF_LABEL, PF_ICON } from './constants'
import { PeriodFilter } from './PeriodFilter'
import { DeductFromSelect } from './DeductFromSelect'

/* ─── Props ─── */

export interface CashCreditTabProps {
  /* Permissions & loading */
  canCreate: boolean
  canEdit: boolean
  canDelete: boolean
  loading: boolean
  saving: boolean
  /* Show/hide form */
  showCashAddForm: boolean
  setShowCashAddForm: (v: boolean) => void
  /* Form state */
  ccDate: string
  setCcDate: (v: string) => void
  ccName: string
  setCcName: (v: string) => void
  ccPhone: string
  setCcPhone: (v: string) => void
  ccDeadline: string
  setCcDeadline: (v: string) => void
  ccReason: string
  setCcReason: (v: string) => void
  /* Disbursements */
  ccDisbursements: CashDisbursement[]
  addCcDisbursement: () => void
  removeCcDisbursement: (i: number) => void
  updateCcDisbursement: (i: number, field: 'amount' | 'paidFrom' | 'dailySalesAccount', value: string | number) => void
  ccTotalAmount: number
  /* Data */
  accountBalances: AccountBalances | null
  cashCredits: CashCreditRecord[]
  uniqueCcUsers: string[]
  authorizedByName: string
  /* Filters */
  ccSelectedPeriod: PeriodOption
  setCcSelectedPeriod: (v: PeriodOption) => void
  ccPeriodDropdownOpen: boolean
  setCcPeriodDropdownOpen: (v: boolean) => void
  ccCustomDateFrom: string
  setCcCustomDateFrom: (v: string) => void
  ccCustomDateTo: string
  setCcCustomDateTo: (v: string) => void
  ccFilterUser: string
  setCcFilterUser: (v: string) => void
  ccFilterStatus: string
  setCcFilterStatus: (v: string) => void
  onClearCcFilters: () => void
  /* Actions */
  onSave: () => void
  onCancelForm: () => void
  onDeleteCashCredit: (id: string) => void
  onEditCashCredit: (record: CashCreditRecord) => void
  onOpenHistory: (id: string, title: string) => void
  /* Ref */
  ccPeriodDropdownRef: React.RefObject<HTMLDivElement | null>
}

/* ═══════════════════════════════════════════════════════════════════════ */

export function CashCreditTab(props: CashCreditTabProps) {
  const {
    canCreate, canEdit, canDelete, loading, saving,
    showCashAddForm, setShowCashAddForm,
    ccDate, setCcDate, ccName, setCcName, ccPhone, setCcPhone, ccDeadline, setCcDeadline,
    ccReason, setCcReason,
    ccDisbursements, addCcDisbursement, removeCcDisbursement, updateCcDisbursement, ccTotalAmount,
    accountBalances, cashCredits, uniqueCcUsers, authorizedByName,
    ccSelectedPeriod, setCcSelectedPeriod,
    ccPeriodDropdownOpen, setCcPeriodDropdownOpen,
    ccCustomDateFrom, setCcCustomDateFrom, ccCustomDateTo, setCcCustomDateTo,
    ccFilterUser, setCcFilterUser, ccFilterStatus, setCcFilterStatus, onClearCcFilters,
    onSave, onCancelForm, onDeleteCashCredit, onEditCashCredit, onOpenHistory,
    ccPeriodDropdownRef,
  } = props

  return (
    <div className="space-y-5">

      {/* ─── Add Cash Credit Button ─── */}
      {canCreate && (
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
      {canCreate && showCashAddForm && (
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
                <div key={idx} className="grid grid-cols-[1fr_auto_auto] gap-3 items-end">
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
                      accountBalances={accountBalances}
                      className="border-2 border-pink-400 focus:ring-pink-400"
                      dailySalesSource={d.dailySalesAccount || 'cash'}
                      onDailySalesSourceChange={(v) => updateCcDisbursement(idx, 'dailySalesAccount', v)}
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
                      Authorized by: <strong>{authorizedByName}</strong>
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
                onClick={onSave}
              >
                <Save className="h-4 w-4 mr-2" />
                {saving ? 'Saving...' : 'Save Cash Credit'}
              </Button>
              <Button
                variant="outline"
                className="flex-1"
                onClick={onCancelForm}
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
                onClick={onClearCcFilters}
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
                        {canEdit && (
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-blue-500 hover:text-blue-700 hover:bg-blue-50" onClick={() => onEditCashCredit(record)} title="Edit">
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {canDelete && (
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => onDeleteCashCredit(record.id)} title="Delete">
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-amber-600 hover:text-amber-800 hover:bg-amber-50" onClick={() => onOpenHistory(record.id, `History — ${record.creditorName}`)} title="History">
                          <History className="h-3 w-3" />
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
  )
}