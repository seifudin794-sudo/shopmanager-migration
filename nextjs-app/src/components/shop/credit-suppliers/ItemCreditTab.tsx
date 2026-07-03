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
  Plus, Trash2, Printer, Save, X, Search, Banknote, ShoppingCart,
  Pencil, Check, Phone, Calendar, CreditCard, FileText,
  AlertCircle, ChevronDown, TrendingDown, History, Smartphone, Landmark,
} from 'lucide-react'
import { formatCurrency, formatDate } from '@/lib/auth'
import { toast } from 'sonner'
import { getBal } from '@/lib/account-utils'
import { type PeriodOption } from '@/lib/date-utils'
import type { StockItem, CartItem, ExtraCharge, GroupedEntry, AccountBalances } from './types'
import { statusConfig, PF_LABEL } from './constants'
import { PeriodFilter } from './PeriodFilter'
import { DeductFromSelect } from './DeductFromSelect'

/* ─── Props ─── */

export interface ItemCreditTabProps {
  /* Permissions & loading */
  canCreate: boolean
  canEdit: boolean
  canDelete: boolean
  loading: boolean
  saving: boolean
  /* Show/hide form */
  showAddForm: boolean
  setShowAddForm: (v: boolean) => void
  /* Customer info */
  creditorName: string
  setCreditorName: (v: string) => void
  creditorPhone: string
  setCreditorPhone: (v: string) => void
  deadline: string
  setDeadline: (v: string) => void
  /* Stock search */
  search: string
  setSearch: (v: string) => void
  showDropdown: boolean
  setShowDropdown: (v: boolean) => void
  selectedItem: StockItem | null
  onSelectItem: (item: StockItem | null) => void
  onClearSelection: () => void
  qty: string
  setQty: (v: string) => void
  manualTotal: string
  setManualTotal: (v: string) => void
  onAddToCart: () => void
  onFormKeyDown: (e: React.KeyboardEvent) => void
  /* Cart */
  cart: CartItem[]
  onRemoveFromCart: (i: number) => void
  onEditCartItem: (i: number) => void
  /* Extra charges */
  showExtraCharges: boolean
  setShowExtraCharges: (v: boolean) => void
  extraCharges: ExtraCharge[]
  ecDescription: string
  setEcDescription: (v: string) => void
  ecAmount: string
  setEcAmount: (v: string) => void
  ecChargeType: 'cash' | 'service'
  setEcChargeType: (v: 'cash' | 'service') => void
  ecDeductFrom: string
  setEcDeductFrom: (v: string) => void
  onAddExtraCharge: () => void
  onRemoveExtraCharge: (i: number) => void
  /* Deposit */
  deposit: string
  setDeposit: (v: string) => void
  depositPaymentMethod: string
  setDepositPaymentMethod: (v: string) => void
  /* Data */
  filteredStock: StockItem[]
  accountBalances: AccountBalances | null
  itemsTotal: number
  extraChargesTotal: number
  depositAmount: number
  grandTotal: number
  /* Records */
  groupedEntries: GroupedEntry[]
  uniqueUsers: string[]
  /* Filters */
  selectedPeriod: PeriodOption
  setSelectedPeriod: (v: PeriodOption) => void
  periodDropdownOpen: boolean
  setPeriodDropdownOpen: (v: boolean) => void
  customDateFrom: string
  setCustomDateFrom: (v: string) => void
  customDateTo: string
  setCustomDateTo: (v: string) => void
  filterUser: string
  setFilterUser: (v: string) => void
  filterStatus: string
  setFilterStatus: (v: string) => void
  onClearFilters: () => void
  /* Table actions */
  onSave: (andPrint: boolean) => void
  onDeleteCredit: (id: string) => void
  onEditCredit: (record: import('./types').CreditSaleRecord) => void
  onPrintCredit: (record: import('./types').CreditSaleRecord) => void
  onOpenHistory: (id: string, title: string) => void
  /* Refs */
  dropdownRef: React.RefObject<HTMLDivElement | null>
  periodDropdownRef: React.RefObject<HTMLDivElement | null>
}

/* ═══════════════════════════════════════════════════════════════════════ */

export function ItemCreditTab(props: ItemCreditTabProps) {
  const {
    canCreate, canEdit, canDelete, loading, saving,
    showAddForm, setShowAddForm,
    creditorName, setCreditorName, creditorPhone, setCreditorPhone, deadline, setDeadline,
    search, setSearch, showDropdown, setShowDropdown,
    selectedItem, onSelectItem, onClearSelection,
    qty, setQty, manualTotal, setManualTotal, onAddToCart, onFormKeyDown,
    cart, onRemoveFromCart, onEditCartItem,
    showExtraCharges, setShowExtraCharges,
    extraCharges, ecDescription, setEcDescription,
    ecAmount, setEcAmount, ecChargeType, setEcChargeType,
    ecDeductFrom, setEcDeductFrom, onAddExtraCharge, onRemoveExtraCharge,
    deposit, setDeposit,
    depositPaymentMethod, setDepositPaymentMethod,
    filteredStock, accountBalances,
    itemsTotal, extraChargesTotal, depositAmount, grandTotal,
    groupedEntries, uniqueUsers,
    selectedPeriod, setSelectedPeriod,
    periodDropdownOpen, setPeriodDropdownOpen,
    customDateFrom, setCustomDateFrom, customDateTo, setCustomDateTo,
    filterUser, setFilterUser, filterStatus, setFilterStatus, onClearFilters,
    onSave, onDeleteCredit, onEditCredit, onPrintCredit, onOpenHistory,
    dropdownRef, periodDropdownRef,
  } = props

  return (
    <div className="space-y-5">

      {/* ─── Add Credit Sale Button ─── */}
      {canCreate && (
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
      {canCreate && showAddForm && (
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
              <div className="flex gap-2 items-end" onKeyDown={onFormKeyDown}>
                {/* QTY */}
                <div className="w-[20%] min-w-[60px]">
                  <Label className="text-xs font-semibold text-emerald-700 mb-1 block">QTY</Label>
                  <Input
                    type="number"
                    min={0}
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
                        onSelectItem(null)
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
                        onClick={onClearSelection}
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
                            onClick={() => onSelectItem(item)}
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
                onClick={onAddToCart}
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
                        <Button variant="ghost" size="icon" className="h-6 w-6 text-blue-500 hover:text-blue-700 hover:bg-blue-50" onClick={() => onEditCartItem(idx)}>
                          <Pencil className="h-3 w-3" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-6 w-6 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => onRemoveFromCart(idx)}>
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
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onAddExtraCharge() } }}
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
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onAddExtraCharge() } }}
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
                      <DeductFromSelect value={ecDeductFrom} onValueChange={setEcDeductFrom} accountBalances={accountBalances} className="border-2 border-pink-400 focus:ring-pink-400" />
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
                  onClick={onAddExtraCharge}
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
                          <Button variant="ghost" size="icon" className="h-6 w-6 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => onRemoveExtraCharge(idx)}>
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
                      <Button variant="ghost" size="icon" className="h-5 w-5 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => onRemoveExtraCharge(idx)}>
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
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                <div>
                  <Label className="text-xs font-bold text-emerald-700 mb-1 block">PAYMENT METHOD</Label>
                  <Select value={depositPaymentMethod} onValueChange={setDepositPaymentMethod}>
                    <SelectTrigger className="border-2 border-emerald-400 focus:ring-emerald-400 font-bold">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash"><span className="flex items-center gap-2"><Banknote className="h-3.5 w-3.5 text-emerald-600" /> Cash</span></SelectItem>
                      <SelectItem value="mpesa"><span className="flex items-center gap-2"><Smartphone className="h-3.5 w-3.5 text-teal-600" /> M-Pesa</span></SelectItem>
                      <SelectItem value="bank"><span className="flex items-center gap-2"><Landmark className="h-3.5 w-3.5 text-purple-600" /> Bank</span></SelectItem>
                    </SelectContent>
                  </Select>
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
                onClick={() => onSave(false)}
              >
                <Save className="h-4 w-4 mr-2" />
                {saving ? 'Saving...' : 'Save'}
              </Button>
              <Button
                variant="outline"
                className="flex-1 border-2 border-purple-400 text-purple-700 hover:bg-purple-50 font-bold"
                disabled={(cart.length === 0 && extraCharges.length === 0) || saving}
                onClick={() => onSave(true)}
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
                onClick={onClearFilters}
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
                        {canEdit && (
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-blue-500 hover:text-blue-700 hover:bg-blue-50" onClick={() => onEditCredit(entry.firstRecord)} title="Edit">
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {canDelete && (
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => onDeleteCredit(entry.firstRecord.id)} title="Delete">
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-purple-500 hover:text-purple-700 hover:bg-purple-50" onClick={() => onPrintCredit(entry.firstRecord)} title="Print">
                          <Printer className="h-3 w-3" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-amber-600 hover:text-amber-800 hover:bg-amber-50" onClick={() => onOpenHistory(entry.firstRecord.id, `History — ${entry.creditorName}`)} title="History">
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