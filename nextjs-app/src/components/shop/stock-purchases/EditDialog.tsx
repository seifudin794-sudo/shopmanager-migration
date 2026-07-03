'use client'

import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Badge } from '@/components/ui/badge'
import { Pencil, Plus, X, Package, FileUp, FileText, Upload, Banknote, Truck, Trash2 } from 'lucide-react'
import { formatCurrency } from '@/lib/auth'
import { paymentStatusBadge, PaidFromSelect } from './helpers'
import type { PurchaseItem, ItemPayment } from './types'
import type { AccountBalances } from '@/lib/types'

export interface EditDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  editSection: 'items' | 'shipping'
  // Purchase details
  purchaseDate: string
  deadline: string
  supplierName: string
  onPurchaseDateChange: (v: string) => void
  onDeadlineChange: (v: string) => void
  onSupplierNameChange: (v: string) => void
  // Edit items
  items: PurchaseItem[]
  onUpdateItem: (idx: number, field: keyof PurchaseItem, value: string | number) => void
  onAddItem: () => void
  onRemoveItem: (idx: number) => void
  itemsTotal: number
  // Edit invoice
  invoiceReceipt: string
  onInvoiceReceiptChange: (v: string) => void
  editUploadingFile: boolean
  onFileUpload: (file: File) => Promise<string | null>
  // Edit payments
  itemsPayments: ItemPayment[]
  onUpdatePayment: (idx: number, field: keyof ItemPayment, value: string | number) => void
  onAddPayment: () => void
  onRemovePayment: (idx: number) => void
  itemsPaid: number
  itemsBalance: number
  itemsStatus: string
  // Edit shipping
  shippingCostName: string
  onShippingCostNameChange: (v: string) => void
  shippingCostAmount: number
  onShippingCostAmountChange: (v: number) => void
  shippingPaidFrom: string
  onShippingPaidFromChange: (v: string) => void
  shippingAmountPaid: number
  onShippingAmountPaidChange: (v: number) => void
  shippingBalance: number
  shippingStatus: string
  // Actions
  saving: boolean
  onSaveRequest: () => void
  accountBalances: AccountBalances | null
}

export function EditDialog({
  open, onOpenChange, editSection,
  purchaseDate, deadline, supplierName,
  onPurchaseDateChange, onDeadlineChange, onSupplierNameChange,
  items, onUpdateItem, onAddItem, onRemoveItem, itemsTotal,
  invoiceReceipt, onInvoiceReceiptChange, editUploadingFile, onFileUpload,
  itemsPayments, onUpdatePayment, onAddPayment, onRemovePayment,
  itemsPaid, itemsBalance, itemsStatus,
  shippingCostName, onShippingCostNameChange,
  shippingCostAmount, onShippingCostAmountChange,
  shippingPaidFrom, onShippingPaidFromChange,
  shippingAmountPaid, onShippingAmountPaidChange,
  shippingBalance, shippingStatus,
  saving, onSaveRequest,
  accountBalances,
}: EditDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="h-5 w-5 text-[#e94560]" /> Edit Stock Purchase
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-6 mt-4">
          {/* Type indicator badge */}
          <div className="flex items-center gap-2">
            {editSection === 'items' && (
              <Badge className="bg-blue-500 text-white text-xs font-bold">Editing Items</Badge>
            )}
            {editSection === 'shipping' && (
              <Badge className="bg-orange-500 text-white text-xs font-bold">Editing Shipping/Other</Badge>
            )}
          </div>

          {/* Purchase Details — always shown */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-[#e94560] uppercase tracking-wider">Purchase Details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs font-bold text-[#e94560] uppercase tracking-wider">Date <span className="text-red-500">*</span></Label>
                <Input type="date" value={purchaseDate} onChange={(e) => onPurchaseDateChange(e.target.value)} className="mt-1 border-2 border-[#e94560] bg-[#e94560]/5 font-medium" />
              </div>
              <div>
                <Label className="text-xs font-bold text-[#e94560] uppercase tracking-wider">Deadline</Label>
                <Input type="date" value={deadline} onChange={(e) => onDeadlineChange(e.target.value)} className="mt-1 border-2 border-[#e94560] bg-[#e94560]/5 font-medium" />
              </div>
              <div>
                <Label className="text-xs font-bold text-[#e94560] uppercase tracking-wider">Supplier Name <span className="text-red-500">*</span></Label>
                <Input value={supplierName} onChange={(e) => onSupplierNameChange(e.target.value)} className="mt-1 border-2 border-[#e94560] bg-[#e94560]/5 font-medium" />
              </div>
            </div>
          </div>

          {editSection === 'items' && (
            <>
              <Separator />

              {/* Items */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-blue-700 uppercase tracking-wider">Items</h3>
                <div className="space-y-2">
                  <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-xs font-bold text-blue-700 uppercase tracking-wider px-1">
                    <span className="col-span-5">Name</span>
                    <span className="col-span-2">Quantity</span>
                    <span className="col-span-3">Total Price</span>
                    <span className="col-span-1" />
                  </div>
                  {items.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <div className="sm:col-span-5">
                        <Input placeholder="Item name" value={item.name} onChange={(e) => onUpdateItem(idx, 'name', e.target.value)} className="border-2 border-blue-400 bg-blue-50/50 font-medium" />
                      </div>
                      <div className="sm:col-span-2">
                        <Input type="number" min={0} value={item.qty || ''} onChange={(e) => onUpdateItem(idx, 'qty', e.target.value)} className="border-2 border-blue-400 bg-blue-50/50 font-medium" />
                      </div>
                      <div className="sm:col-span-3">
                        <Input type="number" min={0} value={item.totalPrice || ''} onChange={(e) => onUpdateItem(idx, 'totalPrice', e.target.value)} placeholder="0.00" className="border-2 border-blue-400 bg-blue-50/50 font-medium" />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => onRemoveItem(idx)} disabled={items.length <= 1}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                <Button variant="outline" size="sm" className="text-[#e94560] border-[#e94560]/30 hover:bg-[#e94560]/5" onClick={onAddItem}>
                  <Plus className="h-4 w-4 mr-1" /> Add Item
                </Button>
                <div className="bg-emerald-600 text-white rounded-lg px-4 py-2.5 flex items-center justify-between">
                  <span className="font-semibold text-sm">Items Total</span>
                  <span className="font-bold text-lg">{formatCurrency(itemsTotal)}</span>
                </div>
              </div>

              <Separator />

              {/* Invoice/Receipt Upload */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide flex items-center gap-2">
                  <FileUp className="h-4 w-4 text-[#e94560]" /> Invoice / Receipt
                </h3>
                {invoiceReceipt ? (
                  <div className="flex items-center gap-3 bg-gray-50 border rounded-lg p-3">
                    <FileText className="h-5 w-5 text-gray-500 shrink-0" />
                    <span className="text-sm text-gray-700 truncate flex-1">{invoiceReceipt.split('/').pop()}</span>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:bg-red-50" onClick={() => onInvoiceReceiptChange('')}>
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <div>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      id="edit-invoice-upload"
                      onChange={async (e) => {
                        const file = e.target.files?.[0]
                        if (file) {
                          const path = await onFileUpload(file)
                          if (path) onInvoiceReceiptChange(path)
                        }
                        e.target.value = ''
                      }}
                    />
                    <Button
                      variant="outline"
                      className="w-full border-dashed border-2 border-gray-300 hover:border-[#e94560] hover:bg-[#e94560]/5"
                      disabled={editUploadingFile}
                      onClick={() => document.getElementById('edit-invoice-upload')?.click()}
                    >
                      {editUploadingFile ? (
                        <span className="flex items-center gap-2">
                          <span className="h-4 w-4 border-2 border-gray-300 border-t-[#e94560] rounded-full animate-spin" />
                          Uploading...
                        </span>
                      ) : (
                        <>
                          <Upload className="h-4 w-4 mr-2" /> Upload Invoice / Receipt
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </div>

              <Separator />

              {/* Payment for Items */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-emerald-700 uppercase tracking-wider flex items-center gap-2">
                  <Banknote className="h-4 w-4 text-emerald-600" /> Payment for Items
                </h3>
                <div className="space-y-2">
                  <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-xs font-bold text-emerald-700 uppercase tracking-wider px-1">
                    <span className="col-span-6">Paid From</span>
                    <span className="col-span-4">Amount</span>
                    <span className="col-span-1" />
                  </div>
                  {itemsPayments.map((payment, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <div className="sm:col-span-6">
                        <PaidFromSelect value={payment.paidFrom} onValueChange={(v) => onUpdatePayment(idx, 'paidFrom', v)} accountBalances={accountBalances} className="border-2 border-emerald-400 bg-emerald-50/50 font-medium" />
                      </div>
                      <div className="sm:col-span-4">
                        <Input type="number" min={0} value={payment.amount || ''} onChange={(e) => onUpdatePayment(idx, 'amount', e.target.value)} placeholder="0.00" className="border-2 border-emerald-400 bg-emerald-50/50 font-medium" />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-700 hover:bg-red-50" onClick={() => onRemovePayment(idx)} disabled={itemsPayments.length <= 1}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                <Button variant="outline" size="sm" className="text-[#e94560] border-[#e94560]/30 hover:bg-[#e94560]/5" onClick={onAddPayment}>
                  <Plus className="h-4 w-4 mr-1" /> Add Payment
                </Button>

                <div className="bg-gray-50 rounded-lg p-4 space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Items Total</span>
                    <span className="font-medium">{formatCurrency(itemsTotal)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Total Items Paid</span>
                    <span className="font-medium text-emerald-700">{formatCurrency(itemsPaid)}</span>
                  </div>
                  <Separator />
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-gray-900">Items Balance</span>
                    <div className="flex items-center gap-2">
                      <span className={`font-bold ${itemsBalance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                        {formatCurrency(itemsBalance)}
                      </span>
                      <Badge className={`${paymentStatusBadge(itemsStatus).bg} text-xs`}>
                        {paymentStatusBadge(itemsStatus).label}
                      </Badge>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {editSection === 'shipping' && (
            <>
              <Separator />

              {/* Shipping & Other Costs */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-orange-700 uppercase tracking-wider flex items-center gap-2">
                  <Truck className="h-4 w-4 text-orange-600" /> Shipping & Other Costs
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-bold text-orange-700 uppercase tracking-wider">Cost Name</Label>
                    <Input value={shippingCostName} onChange={(e) => onShippingCostNameChange(e.target.value)} placeholder="e.g. Transport" className="mt-1 border-2 border-orange-400 bg-orange-50/50 font-medium" />
                  </div>
                  <div>
                    <Label className="text-xs font-bold text-orange-700 uppercase tracking-wider">Total Amount</Label>
                    <Input type="number" min={0} value={shippingCostAmount || ''} onChange={(e) => onShippingCostAmountChange(Math.max(0, parseFloat(e.target.value) || 0))} placeholder="0.00" className="mt-1 border-2 border-orange-400 bg-orange-50/50 font-medium" />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs font-bold text-orange-700 uppercase tracking-wider">Paid From</Label>
                    <div className="mt-1"><PaidFromSelect value={shippingPaidFrom} onValueChange={onShippingPaidFromChange} accountBalances={accountBalances} className="border-2 border-orange-400 bg-orange-50/50 font-medium" /></div>
                  </div>
                  <div>
                    <Label className="text-xs font-bold text-orange-700 uppercase tracking-wider">Amount Paid</Label>
                    <Input type="number" min={0} value={shippingAmountPaid || ''} onChange={(e) => onShippingAmountPaidChange(Math.max(0, parseFloat(e.target.value) || 0))} placeholder="0.00" className="mt-1 border-2 border-orange-400 bg-orange-50/50 font-medium" />
                  </div>
                </div>

                {shippingCostAmount > 0 && (
                  <div className="bg-gray-50 rounded-lg p-4 space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Shipping Total</span>
                      <span className="font-medium">{formatCurrency(shippingCostAmount)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">Shipping Paid</span>
                      <span className="font-medium text-emerald-700">{formatCurrency(shippingAmountPaid)}</span>
                    </div>
                    <Separator />
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-gray-900">Shipping Balance</span>
                      <div className="flex items-center gap-2">
                        <span className={`font-bold ${shippingBalance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                          {formatCurrency(shippingBalance)}
                        </span>
                        <Badge className={`${paymentStatusBadge(shippingStatus).bg} text-xs`}>
                          {paymentStatusBadge(shippingStatus).label}
                        </Badge>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          <Separator />

          {/* Save/Cancel */}
          <div className="flex gap-3">
            <Button className="flex-1 bg-[#e94560] hover:bg-[#d63850] text-white" onClick={onSaveRequest} disabled={saving || editUploadingFile}>
              {saving ? (
                <span className="flex items-center gap-2">
                  <span className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Saving...
                </span>
              ) : 'Save Changes'}
            </Button>
            <Button variant="outline" className="flex-1" onClick={() => onOpenChange(false)}>Cancel</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}