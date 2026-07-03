'use client'

import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { Truck, Calendar, ChevronDown, Pencil, Trash2, History, FileText } from 'lucide-react'
import { formatCurrency, formatDate } from '@/lib/auth'
import { paymentStatusBadge, TableRowGroup } from './helpers'
import type { StockPurchaseRecord } from './types'
import { periodLabels, periodOptions, type PeriodOption } from '@/lib/date-utils'

export interface RecordsTableProps {
  loading: boolean
  filteredPurchases: StockPurchaseRecord[]
  canEdit: boolean
  canDelete: boolean
  onEditOpen: (purchase: StockPurchaseRecord, section: 'items' | 'shipping') => void
  onDeleteClick: (purchase: StockPurchaseRecord) => void
  onHistoryClick: (purchase: StockPurchaseRecord) => void
  onReceiptPreview: (type: 'invoice' | 'shipping', path: string) => void
  // Filter props
  selectedPeriod: PeriodOption
  onPeriodChange: (v: PeriodOption) => void
  periodDropdownOpen: boolean
  onPeriodDropdownToggle: () => void
  customDateFrom: string
  onCustomDateFromChange: (v: string) => void
  customDateTo: string
  onCustomDateToChange: (v: string) => void
  userFilter: string
  onUserFilterChange: (v: string) => void
  uniqueUsers: { id: string; name: string }[]
  // Ref
  periodDropdownRef: React.RefObject<HTMLDivElement | null>
}

export function RecordsTable({
  loading, filteredPurchases, canEdit, canDelete,
  onEditOpen, onDeleteClick, onHistoryClick, onReceiptPreview,
  selectedPeriod, onPeriodChange, periodDropdownOpen, onPeriodDropdownToggle,
  customDateFrom, onCustomDateFromChange, customDateTo, onCustomDateToChange,
  userFilter, onUserFilterChange, uniqueUsers,
  periodDropdownRef,
}: RecordsTableProps) {
  return (
    <>
      {/* ═══ FILTER SECTION — COLORED ═══ */}
      <Card className="border-0 shadow-sm bg-gradient-to-r from-gray-50 to-white">
        <CardContent className="p-4 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {/* PERIOD — blue tint */}
            <div className="relative" ref={periodDropdownRef}>
              <Label className="text-xs font-bold text-blue-700 mb-1 block flex items-center gap-1"><Calendar className="h-3 w-3" /> PERIOD</Label>
              <button
                type="button"
                onClick={onPeriodDropdownToggle}
                className="flex items-center justify-between w-full rounded-md border-2 border-blue-300 bg-blue-50/50 px-3 py-2 text-sm font-medium text-blue-900 hover:bg-blue-100/50"
              >
                <span className="truncate">{periodLabels[selectedPeriod]}</span>
                <ChevronDown className="h-4 w-4 opacity-50 shrink-0 ml-1" />
              </button>
              {periodDropdownOpen && (
                <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover text-popover-foreground shadow-md">
                  <div className="p-1 max-h-64 overflow-y-auto">
                    {periodOptions.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => { onPeriodChange(opt); if (opt !== 'custom') onPeriodDropdownToggle() }}
                        className={`w-full text-left px-3 py-2 text-sm rounded-sm hover:bg-accent hover:text-accent-foreground ${selectedPeriod === opt ? 'bg-accent text-accent-foreground font-medium' : ''}`}
                      >
                        {periodLabels[opt]}
                      </button>
                    ))}
                  </div>
                  {selectedPeriod === 'custom' && (
                    <div className="p-3 border-t space-y-2">
                      <div><Label className="text-xs">Date From</Label><Input type="date" value={customDateFrom} onChange={(e) => onCustomDateFromChange(e.target.value)} className="h-8 text-sm" /></div>
                      <div><Label className="text-xs">Date To</Label><Input type="date" value={customDateTo} onChange={(e) => onCustomDateToChange(e.target.value)} className="h-8 text-sm" /></div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* USER FILTER — purple tint */}
            <div>
              <Label className="text-xs font-bold text-purple-700 mb-1 block">RECORDED BY</Label>
              <Select value={userFilter} onValueChange={onUserFilterChange}>
                <SelectTrigger className="h-9 border-2 border-purple-300 bg-purple-50/50 text-purple-900 font-medium">
                  <SelectValue placeholder="All Users" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Users</SelectItem>
                  {uniqueUsers.map((u) => (
                    <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ═══ RECORDS TABLE ═══ */}
      <Card className="border-0 shadow-sm flex-1">
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4 space-y-3">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : filteredPurchases.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center mb-4">
                <Truck className="h-8 w-8 text-gray-400" />
              </div>
              <h3 className="text-lg font-semibold text-gray-700">No stock purchases found</h3>
              <p className="text-sm text-muted-foreground mt-1">Record your first stock purchase to get started</p>
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto custom-scrollbar">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Date</TableHead>
                    <TableHead className="text-xs">Name</TableHead>
                    <TableHead className="text-xs">Type</TableHead>
                    <TableHead className="text-xs text-center">Receipts</TableHead>
                    <TableHead className="text-xs text-right">Total</TableHead>
                    <TableHead className="text-xs text-right">Paid</TableHead>
                    <TableHead className="text-xs text-right">Balance</TableHead>
                    <TableHead className="text-xs">Deadline</TableHead>
                    <TableHead className="text-xs">Status</TableHead>
                    <TableHead className="text-xs text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPurchases.map((purchase) => {
                    const itemsCfg = paymentStatusBadge(purchase.itemsPaymentStatus)
                    const hasShipping = purchase.shippingCostAmount > 0
                    const shippingCfg = paymentStatusBadge(purchase.shippingPaymentStatus)
                    const pairId = purchase.id

                    return (
                      <TableRowGroup key={String(pairId)}>
                        {/* Items Row */}
                        <TableRow className="bg-[#f8fafc]" style={{ borderLeftWidth: '3px', borderLeftColor: itemsCfg.border }}>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatDate(purchase.purchaseDate)}
                          </TableCell>
                          <TableCell className="text-xs font-semibold text-gray-900">
                            {purchase.supplierName}
                          </TableCell>
                          <TableCell className="text-xs">
                            <Badge className="bg-blue-100 text-blue-800 text-[10px]">Stock Items</Badge>
                          </TableCell>
                          <TableCell className="text-xs text-center">
                            <div className="flex items-center gap-1 justify-center">
                              {purchase.invoiceReceipt && (
                                <Button variant="ghost" size="icon" className="h-6 w-6 text-blue-600 hover:bg-blue-50" title="Invoice Receipt" onClick={() => onReceiptPreview('invoice', purchase.invoiceReceipt)}>
                                  <FileText className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              {purchase.shippingReceipt && (
                                <Button variant="ghost" size="icon" className="h-6 w-6 text-orange-600 hover:bg-orange-50" title="Shipping Receipt" onClick={() => onReceiptPreview('shipping', purchase.shippingReceipt!)}>
                                  <Truck className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-right font-medium">
                            {formatCurrency(purchase.itemsTotalAmount)}
                          </TableCell>
                          <TableCell className="text-xs text-right font-medium text-emerald-700">
                            {formatCurrency(purchase.itemsAmountPaid)}
                          </TableCell>
                          <TableCell className="text-xs text-right font-semibold text-red-600">
                            {formatCurrency(purchase.itemsBalance)}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {purchase.deadline ? formatDate(purchase.deadline) : '—'}
                          </TableCell>
                          <TableCell className="text-xs">
                            <Badge className={`${itemsCfg.bg} text-[10px]`}>{itemsCfg.label}</Badge>
                          </TableCell>
                          <TableCell className="text-xs text-right">
                            <div className="flex gap-1 justify-end">
                              {canEdit && (
                                <Button variant="ghost" size="icon" className="h-7 w-7" title="Edit Items" onClick={() => onEditOpen(purchase, 'items')}>
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              {canDelete && (
                                <Button variant="ghost" size="icon" className="h-7 w-7" title="Delete" onClick={() => onDeleteClick(purchase)}>
                                  <Trash2 className="h-3.5 w-3.5 text-red-500" />
                                </Button>
                              )}
                              <Button variant="ghost" size="icon" className="h-7 w-7" title="History" onClick={() => onHistoryClick(purchase)}>
                                <History className="h-3.5 w-3.5 text-gray-500" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>

                        {/* Shipping Row — only if shipping cost exists */}
                        {hasShipping && (
                          <TableRow className="bg-[#fef7f0]" style={{ borderLeftWidth: '3px', borderLeftColor: shippingCfg.border }}>
                            <TableCell className="text-xs text-muted-foreground">
                              {formatDate(purchase.purchaseDate)}
                            </TableCell>
                            <TableCell className="text-xs font-semibold text-gray-900">
                              {purchase.shippingCostName || 'Shipping'}
                            </TableCell>
                            <TableCell className="text-xs">
                              <Badge className="bg-orange-100 text-orange-800 text-[10px]">Shipping/Other</Badge>
                            </TableCell>
                            <TableCell className="text-xs text-center">
                              <div className="flex items-center gap-1 justify-center">
                                {purchase.shippingReceipt && (
                                  <Button variant="ghost" size="icon" className="h-6 w-6 text-orange-600 hover:bg-orange-50" title="Shipping Receipt" onClick={() => onReceiptPreview('shipping', purchase.shippingReceipt!)}>
                                    <Truck className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs text-right font-medium">
                              {formatCurrency(purchase.shippingCostAmount)}
                            </TableCell>
                            <TableCell className="text-xs text-right font-medium text-emerald-700">
                              {formatCurrency(purchase.shippingCostAmountPaid)}
                            </TableCell>
                            <TableCell className="text-xs text-right font-semibold text-red-600">
                                {formatCurrency(purchase.shippingCostBalance)}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {purchase.deadline ? formatDate(purchase.deadline) : '—'}
                            </TableCell>
                            <TableCell className="text-xs">
                              <Badge className={`${shippingCfg.bg} text-[10px]`}>{shippingCfg.label}</Badge>
                            </TableCell>
                            <TableCell className="text-xs text-right">
                              <div className="flex gap-1 justify-end">
                                {canEdit && (
                                  <Button variant="ghost" size="icon" className="h-7 w-7" title="Edit Shipping" onClick={() => onEditOpen(purchase, 'shipping')}>
                                    <Pencil className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                                {canDelete && (
                                  <Button variant="ghost" size="icon" className="h-7 w-7" title="Delete" onClick={() => onDeleteClick(purchase)}>
                                    <Trash2 className="h-3.5 w-3.5 text-red-500" />
                                  </Button>
                                )}
                                <Button variant="ghost" size="icon" className="h-7 w-7" title="History" onClick={() => onHistoryClick(purchase)}>
                                  <History className="h-3.5 w-3.5 text-gray-500" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </TableRowGroup>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  )
}