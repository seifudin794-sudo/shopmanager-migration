'use client'

import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Badge } from '@/components/ui/badge'
import { Plus, X, Package, FileUp, FileText, Upload, Banknote, Truck, Trash2, AlertCircle } from 'lucide-react'
import { formatCurrency } from '@/lib/auth'
import { getBal } from '@/lib/account-utils'
import { paymentStatusBadge, paidFromLabel, PaidFromSelect } from './helpers'
import type { PurchaseItem, ItemPayment } from './types'
import type { AccountBalances } from '@/lib/types'

export interface AddFormProps {
  formMode: 'full' | 'stock_only' | 'shipping_only' | null
  purchaseDate: string
  deadline: string
  supplierName: string
  onPurchaseDateChange: (v: string) => void
  onDeadlineChange: (v: string) => void
  onSupplierNameChange: (v: string) => void
  items: PurchaseItem[]
  onUpdateItem: (idx: number, field: keyof PurchaseItem, value: string | number) => void
  onAddItem: () => void
  onRemoveItem: (idx: number) => void
  itemsTotal: number
  invoiceReceipt: string
  onInvoiceReceiptChange: (v: string) => void
  uploadingFile: boolean
  onFileUpload: (file: File) => Promise<string | null>
  itemsPayments: ItemPayment[]
  onUpdatePayment: (idx: number, field: keyof ItemPayment, value: string | number) => void
  onAddPayment: () => void
  onRemovePayment: (idx: number) => void
  itemsPaid: number
  itemsBalance: number
  itemsStatus: string
  shippingCostName: string
  shippingPaidFrom: string
  shippingCostAmount: number
  shippingAmountPaid: number
  onShippingCostNameChange: (v: string) => void
  onShippingPaidFromChange: (v: string) => void
  onShippingCostAmountChange: (v: number) => void
  onShippingAmountPaidChange: (v: number) => void
  shippingReceipt: string
  onShippingReceiptChange: (v: string) => void
  shippingBalance: number
  shippingStatus: string
  saving: boolean
  onSaveRequest: () => void
  onCancel: () => void
  accountBalances: AccountBalances | null
}

export function AddForm({
  formMode, purchaseDate, deadline, supplierName,
  onPurchaseDateChange, onDeadlineChange, onSupplierNameChange,
  items, onUpdateItem, onAddItem, onRemoveItem, itemsTotal,
  invoiceReceipt, onInvoiceReceiptChange, uploadingFile, onFileUpload,
  itemsPayments, onUpdatePayment, onAddPayment, onRemovePayment,
  itemsPaid, itemsBalance, itemsStatus,
  shippingCostName, shippingPaidFrom, shippingCostAmount, shippingAmountPaid,
  onShippingCostNameChange, onShippingPaidFromChange, onShippingCostAmountChange, onShippingAmountPaidChange,
  shippingReceipt, onShippingReceiptChange,
  shippingBalance, shippingStatus,
  saving, onSaveRequest, onCancel,
  accountBalances,
}: AddFormProps) {
  return (
    <Card className="border-0 shadow-sm overflow-hidden">
      {/* Dark header */}
      <div className="bg-[#1a1a2e] text-white px-4 py-3 flex items-center justify-between">
        <span className="text-sm font-bold flex items-center gap-2"><Plus className="h-4 w-4" /> {formMode === 'stock_only' ? 'Add Stock Only' : formMode === 'shipping_only' ? 'Add Shipping Only' : 'Add Stock Purchase'}</span>
        <Button variant="ghost" size="icon" className="h-7 w-7 text-white hover:bg-white/20" onClick={onCancel}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      <CardContent className="p-4 space-y-6">

        {/* ─── Section 1: Purchase Details ─── */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold text-[#e94560] uppercase tracking-wider flex items-center gap-2">
            <Package className="h-4 w-4 text-[#e94560]" /> Purchase Details
          </h3>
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
              <Label className="text-xs font-bold text-[#e94560] uppercase tracking-wider">{formMode === 'shipping_only' ? 'Carrier / Shipping Company' : 'Supplier Name'} <span className="text-red-500">*</span></Label>
              <Input value={supplierName} onChange={(e) => onSupplierNameChange(e.target.value)} placeholder={formMode === 'shipping_only' ? 'e.g. G4S, DHL, ABC Transport' : 'e.g. ABC Suppliers'} className="mt-1 border-2 border-[#e94560] bg-[#e94560]/5 font-medium" />
            </div>
          </div>
        </div>

        {formMode !== 'shipping_only' && (
          <>
            <Separator />

            {/* ─── Section 2: Items ─── */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold text-blue-700 uppercase tracking-wider flex items-center gap-2">
                <Package className="h-4 w-4 text-blue-600" /> Items
              </h3>
              <div className="space-y-2">
                {/* Header row - hidden on mobile */}
                <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-xs font-bold text-blue-700 uppercase tracking-wider px-1">
                  <span className="col-span-5">Name</span>
                  <span className="col-span-2">Quantity</span>
                  <span className="col-span-3">Total Price</span>
                  <span className="col-span-1" />
                </div>
                {items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-5">
                      <Label className="sm:hidden text-xs font-bold text-blue-700 uppercase tracking-wider">Name</Label>
                      <Input placeholder="Item name" value={item.name} onChange={(e) => onUpdateItem(idx, 'name', e.target.value)} className="border-2 border-blue-400 bg-blue-50/50 font-medium" />
                    </div>
                    <div className="sm:col-span-2">
                      <Label className="sm:hidden text-xs font-bold text-blue-700 uppercase tracking-wider">Quantity</Label>
                      <Input type="number" min={0} value={item.qty || ''} onChange={(e) => onUpdateItem(idx, 'qty', e.target.value)} className="border-2 border-blue-400 bg-blue-50/50 font-medium" />
                    </div>
                    <div className="sm:col-span-3">
                      <Label className="sm:hidden text-xs font-bold text-blue-700 uppercase tracking-wider">Total Price</Label>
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

              {/* Items Total */}
              <div className="bg-emerald-600 text-white rounded-lg px-4 py-2.5 flex items-center justify-between">
                <span className="font-semibold text-sm">Items Total</span>
                <span className="font-bold text-lg">{formatCurrency(itemsTotal)}</span>
              </div>
            </div>

            <Separator />

            {/* ─── Section 3: Invoice/Receipt Upload ─── */}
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
                    id="add-invoice-upload"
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
                    disabled={uploadingFile}
                    onClick={() => document.getElementById('add-invoice-upload')?.click()}
                  >
                    {uploadingFile ? (
                      <span className="flex items-center gap-2">
                        <span className="h-4 w-4 border-2 border-gray-300 border-t-[#e94560] rounded-full animate-spin" />
                        Uploading...
                      </span>
                    ) : (
                      <>
                        <Upload className="h-4 w-4 mr-2" /> Upload Invoice / Receipt (Image or PDF)
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>

            <Separator />

            {/* ─── Section 4: Payment for Items ─── */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold text-emerald-700 uppercase tracking-wider flex items-center gap-2">
                <Banknote className="h-4 w-4 text-emerald-600" /> Payment for Items
              </h3>
              <div className="space-y-2">
                {/* Header - hidden on mobile */}
                <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-xs font-bold text-emerald-700 uppercase tracking-wider px-1">
                  <span className="col-span-6">Paid From</span>
                  <span className="col-span-4">Amount</span>
                  <span className="col-span-1" />
                </div>
                {itemsPayments.map((payment, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-6">
                      <Label className="sm:hidden text-xs font-bold text-emerald-700 uppercase tracking-wider">Paid From</Label>
                      <PaidFromSelect value={payment.paidFrom} onValueChange={(v) => onUpdatePayment(idx, 'paidFrom', v)} accountBalances={accountBalances} className="border-2 border-emerald-400 bg-emerald-50/50 font-medium" />
                    </div>
                    <div className="sm:col-span-4">
                      <Label className="sm:hidden text-xs font-bold text-emerald-700 uppercase tracking-wider">Amount</Label>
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

              {/* Payment summary */}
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

            <Separator />
          </>
        )}

        {formMode !== 'stock_only' && (
          <>
            <Separator />

            {/* ─── Section 5: Shipping & Other Costs ─── */}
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

              {/* Shipping Receipt Upload — only in full mode */}
              {formMode === 'full' && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-2">
                    <FileUp className="h-4 w-4 text-orange-500" /> Shipping Receipt
                  </h4>
                  {shippingReceipt ? (
                    <div className="flex items-center gap-3 bg-orange-50 border border-orange-200 rounded-lg p-3">
                      <FileText className="h-5 w-5 text-orange-500 shrink-0" />
                      <span className="text-sm text-gray-700 truncate flex-1">{shippingReceipt.split('/').pop()}</span>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:bg-red-50" onClick={() => onShippingReceiptChange('')}>
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <div>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        className="hidden"
                        id="add-shipping-receipt-upload"
                        onChange={async (e) => {
                          const file = e.target.files?.[0]
                          if (file) {
                            const path = await onFileUpload(file)
                            if (path) onShippingReceiptChange(path)
                          }
                          e.target.value = ''
                        }}
                      />
                      <Button
                        variant="outline"
                        className="w-full border-dashed border-2 border-orange-200 hover:border-orange-400 hover:bg-orange-50/50"
                        disabled={uploadingFile}
                        onClick={() => document.getElementById('add-shipping-receipt-upload')?.click()}
                      >
                        {uploadingFile ? (
                          <span className="flex items-center gap-2">
                            <span className="h-4 w-4 border-2 border-orange-200 border-t-orange-500 rounded-full animate-spin" />
                            Uploading...
                          </span>
                        ) : (
                          <>
                            <Upload className="h-4 w-4 mr-2" /> Upload Shipping Receipt (Image or PDF)
                          </>
                        )}
                      </Button>
                    </div>
                  )}
                </div>
              )}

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

              {/* Shipping balance summary */}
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

              {/* Insufficient balance warning for shipping */}
              {shippingCostAmount > 0 && shippingAmountPaid > 0 && shippingAmountPaid > getBal(shippingPaidFrom, accountBalances) && (
                <div className="flex items-center gap-2 p-2.5 bg-red-50 border border-red-200 rounded-lg">
                  <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                  <span className="text-sm text-red-800">Insufficient {paidFromLabel(shippingPaidFrom)} balance. Available: <strong>{formatCurrency(getBal(shippingPaidFrom, accountBalances))}</strong></span>
                </div>
              )}
            </div>
          </>
        )}

        {/* ─── Receipt Upload for Shipping Only mode ─── */}
        {formMode === 'shipping_only' && (
          <>
            <Separator />

            {/* ─── Invoice/Receipt Upload ─── */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide flex items-center gap-2">
                <FileUp className="h-4 w-4 text-[#e94560]" /> Receipt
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
                    id="add-shippingonly-receipt-upload"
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
                    disabled={uploadingFile}
                    onClick={() => document.getElementById('add-shippingonly-receipt-upload')?.click()}
                  >
                    {uploadingFile ? (
                      <span className="flex items-center gap-2">
                        <span className="h-4 w-4 border-2 border-gray-300 border-t-[#e94560] rounded-full animate-spin" />
                        Uploading...
                      </span>
                    ) : (
                      <>
                        <Upload className="h-4 w-4 mr-2" /> Upload Receipt (Image or PDF)
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>
          </>
        )}

        <Separator />

        {/* ─── Section 6: Save ─── */}
        <div className="flex gap-3">
          <Button className="flex-1 bg-[#1a1a2e] hover:bg-[#2a2a4e] text-white" onClick={onSaveRequest} disabled={saving || uploadingFile}>
            {saving ? (
              <span className="flex items-center gap-2">
                <span className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Saving...
              </span>
            ) : formMode === 'stock_only' ? 'Save Stock Purchase' : formMode === 'shipping_only' ? 'Save Shipping Cost' : 'Save Stock Purchase'}
          </Button>
          <Button variant="outline" className="flex-1" onClick={onCancel}>Cancel</Button>
        </div>
      </CardContent>
    </Card>
  )
}