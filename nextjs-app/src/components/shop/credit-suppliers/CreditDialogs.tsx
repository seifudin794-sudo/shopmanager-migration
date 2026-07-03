'use client'

import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Pencil, Check, Printer, FileText, History, Clock, Trash2, Plus, Banknote, Smartphone, Landmark,
} from 'lucide-react'
import { formatCurrency, formatDateTime } from '@/lib/auth'
import { getBal } from '@/lib/account-utils'
import type { AccountBalances } from '@/lib/types'
import type { CartItem, CashCreditRecord, CashDisbursement, CreditSaleRecord, EditHistoryRecord, ReceiptData } from './types'
import { FIELD_LABELS } from './constants'

/* ═══════════════════════════════════════════════════════════════════════ */

/*  Edit Cart Item Dialog  */

interface EditCartItemDialogProps {
  open: boolean
  onOpenChange: (v: boolean) => void
  editIndex: number | null
  cart: CartItem[]
  editQty: string
  setEditQty: (v: string) => void
  editTotal: string
  setEditTotal: (v: string) => void
  onSave: () => void
}

export function EditCartItemDialog({
  open, onOpenChange, editIndex, cart,
  editQty, setEditQty, editTotal, setEditTotal,
  onSave,
}: EditCartItemDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="h-5 w-5 text-purple-500" />
            Edit Cart Item
          </DialogTitle>
        </DialogHeader>

        {editIndex !== null && cart[editIndex] && (
          <div className="space-y-4">
            <div>
              <Label className="text-sm text-muted-foreground">Item Name</Label>
              <div className="mt-1 px-3 py-2 bg-gray-50 dark:bg-gray-900 rounded-md text-sm font-medium border">
                {cart[editIndex].name}
              </div>
            </div>
            <div>
              <Label className="text-sm font-semibold text-emerald-700">Quantity</Label>
              <Input
                type="number"
                min={0}
                value={editQty}
                onChange={(e) => setEditQty(e.target.value)}
                className="mt-1 border-2 border-emerald-400 font-semibold focus:ring-emerald-400"
              />
            </div>
            <div>
              <Label className="text-sm font-semibold text-pink-700">Total Price KSh</Label>
              <Input
                type="number"
                value={editTotal}
                onChange={(e) => setEditTotal(e.target.value)}
                className="mt-1 border-2 border-pink-400 font-bold focus:ring-pink-400"
              />
            </div>
            <div className="flex gap-2">
              <Button className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white" onClick={onSave}>
                <Check className="h-4 w-4 mr-1" /> Save
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => onOpenChange(false)}>Cancel</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

/* ═══════════════════════════════════════════════════════════════════════ */

/*  Edit Item Credit Record Dialog  */

interface EditCreditRecordDialogProps {
  open: boolean
  onOpenChange: (v: boolean) => void
  record: CreditSaleRecord | null
  editRecName: string
  setEditRecName: (v: string) => void
  editRecPhone: string
  setEditRecPhone: (v: string) => void
  editRecItemName: string
  editRecQty: number
  setEditRecQty: (v: number) => void
  editRecTotal: number
  setEditRecTotal: (v: number) => void
  editRecDeadline: string
  setEditRecDeadline: (v: string) => void
  editRecDepositPaymentMode: string
  setEditRecDepositPaymentMode: (v: string) => void
  saving: boolean
  onSave: () => void
}

export function EditCreditRecordDialog({
  open, onOpenChange, record,
  editRecName, setEditRecName,
  editRecPhone, setEditRecPhone,
  editRecItemName,
  editRecQty, setEditRecQty,
  editRecTotal, setEditRecTotal,
  editRecDeadline, setEditRecDeadline,
  editRecDepositPaymentMode, setEditRecDepositPaymentMode,
  saving, onSave,
}: EditCreditRecordDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="h-5 w-5 text-purple-500" />
            Edit Credit Record
          </DialogTitle>
        </DialogHeader>
        {record && (
          <div className="space-y-4">
            <div>
              <Label className="text-xs font-bold text-purple-700 mb-1 block">CUSTOMER NAME *</Label>
              <Input value={editRecName} onChange={(e) => setEditRecName(e.target.value)} className="border-2 border-purple-400 focus:ring-purple-400 font-medium" />
            </div>
            <div>
              <Label className="text-xs font-bold text-teal-700 mb-1 block">PHONE NUMBER</Label>
              <Input value={editRecPhone} onChange={(e) => setEditRecPhone(e.target.value)} className="border-2 border-teal-400 focus:ring-teal-400 font-medium" />
            </div>
            <div>
              <Label className="text-sm text-muted-foreground">Item Name</Label>
              <div className="mt-1 px-3 py-2 bg-gray-50 dark:bg-gray-900 rounded-md text-sm font-medium border">{editRecItemName}</div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-sm font-semibold text-emerald-700">Quantity</Label>
                <Input type="number" min={0} value={editRecQty || ''} onChange={(e) => setEditRecQty(parseInt(e.target.value) || 0)} className="mt-1 border-2 border-emerald-400 font-semibold focus:ring-emerald-400" />
              </div>
              <div>
                <Label className="text-sm font-semibold text-pink-700">Total KSh</Label>
                <Input type="number" value={editRecTotal} onChange={(e) => setEditRecTotal(parseFloat(e.target.value) || 0)} className="mt-1 border-2 border-pink-400 font-bold focus:ring-pink-400" />
              </div>
            </div>
            <div>
              <Label className="text-xs font-bold text-orange-700 mb-1 block">DEADLINE</Label>
              <Input type="date" value={editRecDeadline} onChange={(e) => setEditRecDeadline(e.target.value)} className="border-2 border-orange-400 focus:ring-orange-400 font-medium" />
            </div>
            <div>
              <Label className="text-xs font-bold text-emerald-700 mb-1 block">DEPOSIT PAYMENT METHOD</Label>
              <Select value={editRecDepositPaymentMode} onValueChange={setEditRecDepositPaymentMode}>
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
            <div className="flex gap-2">
              <Button className="flex-1 bg-purple-600 hover:bg-purple-700 text-white font-bold" onClick={onSave} disabled={saving}>
                {saving ? 'Saving...' : 'Save Changes'}
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => onOpenChange(false)}>Cancel</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

/* ═══════════════════════════════════════════════════════════════════════ */

/*  Edit Cash Credit Record Dialog  */

interface EditCashCreditDialogProps {
  open: boolean
  onOpenChange: (v: boolean) => void
  record: CashCreditRecord | null
  editCcName: string
  setEditCcName: (v: string) => void
  editCcPhone: string
  setEditCcPhone: (v: string) => void
  editCcAmount: string
  setEditCcAmount: (v: string) => void
  editCcDeadline: string
  setEditCcDeadline: (v: string) => void
  editCcDisbursements: CashDisbursement[]
  addEditCcDisbursement: () => void
  removeEditCcDisbursement: (i: number) => void
  updateEditCcDisbursement: (i: number, field: 'amount' | 'paidFrom' | 'dailySalesAccount', value: string | number) => void
  accountBalances: AccountBalances | null
  saving: boolean
  onSave: () => void
}

export function EditCashCreditDialog({
  open, onOpenChange, record,
  editCcName, setEditCcName,
  editCcPhone, setEditCcPhone,
  editCcAmount, setEditCcAmount,
  editCcDeadline, setEditCcDeadline,
  editCcDisbursements,
  addEditCcDisbursement, removeEditCcDisbursement, updateEditCcDisbursement,
  accountBalances,
  saving, onSave,
}: EditCashCreditDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="h-5 w-5 text-orange-500" />
            Edit Cash Credit
          </DialogTitle>
        </DialogHeader>
        {record && (
          <div className="space-y-4">
            <div>
              <Label className="text-xs font-bold text-orange-700 mb-1 block">CUSTOMER NAME *</Label>
              <Input value={editCcName} onChange={(e) => setEditCcName(e.target.value)} className="border-2 border-orange-400 focus:ring-orange-400 font-medium" />
            </div>
            <div>
              <Label className="text-xs font-bold text-teal-700 mb-1 block">PHONE NUMBER</Label>
              <Input value={editCcPhone} onChange={(e) => setEditCcPhone(e.target.value)} className="border-2 border-teal-400 focus:ring-teal-400 font-medium" />
            </div>
            <div>
              <Label className="text-xs font-bold text-emerald-700 mb-1 block">AMOUNT (KSH)</Label>
              <Input type="number" value={editCcAmount} onChange={(e) => setEditCcAmount(e.target.value)} className="border-2 border-emerald-400 focus:ring-emerald-400 font-bold text-center" />
            </div>
            <div>
              <Label className="text-xs font-bold text-purple-700 mb-1 block">DEADLINE</Label>
              <Input type="date" value={editCcDeadline} onChange={(e) => setEditCcDeadline(e.target.value)} className="border-2 border-purple-400 focus:ring-purple-400 font-medium" />
            </div>

            {/* Disbursements editor */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold text-pink-700">PAYMENT DISBURSEMENTS</Label>
                <Button type="button" variant="ghost" size="sm" className="h-7 text-orange-600 hover:text-orange-800" onClick={addEditCcDisbursement}>
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add
                </Button>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar">
                {editCcDisbursements.map((d, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_auto_auto] gap-2 items-end">
                    <div>
                      <Label className="text-[10px] font-bold text-gray-500 mb-0.5 block">
                        {idx === 0 ? 'AMOUNT (KSH)' : `AMOUNT ${idx + 1}`}
                      </Label>
                      <Input
                        type="number"
                        placeholder="0"
                        value={d.amount || ''}
                        onChange={(e) => updateEditCcDisbursement(idx, 'amount', e.target.value)}
                        className="border border-emerald-400 text-center font-bold text-sm h-9"
                      />
                    </div>
                    <div className="min-w-[140px]">
                      <Label className="text-[10px] font-bold text-gray-500 mb-0.5 block">PAID FROM</Label>
                      <Select value={d.paidFrom} onValueChange={(v) => updateEditCcDisbursement(idx, 'paidFrom', v)}>
                        <SelectTrigger className="h-9 border border-pink-400 text-xs">
                          <SelectValue placeholder="Source" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="daily_sales">Daily Sales</SelectItem>
                          <SelectItem value="cash">Cash ({formatCurrency(getBal('cash', accountBalances))})</SelectItem>
                          <SelectItem value="mpesa">M-Pesa ({formatCurrency(getBal('mpesa', accountBalances))})</SelectItem>
                          <SelectItem value="bank">Bank ({formatCurrency(getBal('bank', accountBalances))})</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex items-end pb-0.5">
                      {editCcDisbursements.length > 1 && (
                        <Button type="button" variant="ghost" size="icon" className="h-9 w-9 text-red-500 hover:text-red-700" onClick={() => removeEditCcDisbursement(idx)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex gap-2">
              <Button className="flex-1 bg-orange-600 hover:bg-orange-700 text-white font-bold" onClick={onSave} disabled={saving}>
                {saving ? 'Saving...' : 'Save Changes'}
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => onOpenChange(false)}>Cancel</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

/* ═══════════════════════════════════════════════════════════════════════ */

/*  History Dialog — Table format  */

interface HistoryDialogProps {
  open: boolean
  onOpenChange: (v: boolean) => void
  title: string
  records: EditHistoryRecord[]
}

export function HistoryDialog({ open, onOpenChange, title, records }: HistoryDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="h-5 w-5 text-amber-600" />
            {title}
          </DialogTitle>
        </DialogHeader>
        {records.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <History className="h-10 w-10 mx-auto mb-2 opacity-30" />
            <p className="font-medium">No edit history</p>
            <p className="text-sm">This record has not been edited</p>
          </div>
        ) : (
          <div className="max-h-96 overflow-y-auto custom-scrollbar">
            <Table>
              <TableHeader>
                <TableRow className="bg-gray-50 dark:bg-gray-900">
                  <TableHead className="font-bold text-gray-700 dark:text-gray-300 text-xs">Date & Time</TableHead>
                  <TableHead className="font-bold text-gray-700 dark:text-gray-300 text-xs">Edited By</TableHead>
                  <TableHead className="font-bold text-gray-700 dark:text-gray-300 text-xs">Field Changed</TableHead>
                  <TableHead className="font-bold text-gray-700 dark:text-gray-300 text-xs">Previous Value</TableHead>
                  <TableHead className="font-bold text-gray-700 dark:text-gray-300 text-xs">New Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.flatMap((h) => {
                  let prevVals: Record<string, unknown> = {}
                  let newVals: Record<string, unknown> = {}
                  let changes: string[] = []
                  try { prevVals = JSON.parse(h.previousValues || '{}') } catch { /* */ }
                  try { newVals = JSON.parse(h.newValues || '{}') } catch { /* */ }
                  try { changes = JSON.parse(h.changes || '[]') } catch { /* */ }

                  return changes.map((field, ci) => (
                    <TableRow key={`${h.id}-${ci}`}>
                      {ci === 0 ? (
                        <TableCell className="text-xs font-medium text-gray-600 dark:text-gray-400 align-top" rowSpan={changes.length}>
                          <div className="flex items-center gap-1.5">
                            <Clock className="h-3 w-3 text-amber-600" />
                            {formatDateTime(h.date)}
                          </div>
                        </TableCell>
                      ) : null}
                      {ci === 0 ? (
                        <TableCell className="text-xs font-bold text-gray-900 dark:text-gray-100 align-top" rowSpan={changes.length}>
                          {h.editedByName}
                        </TableCell>
                      ) : null}
                      <TableCell>
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-bold border-amber-300 text-amber-800 dark:border-amber-700 dark:text-amber-400">
                          {FIELD_LABELS[field] || field}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-red-600 dark:text-red-400 line-through">{String(prevVals[field] ?? '—')}</TableCell>
                      <TableCell className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">{String(newVals[field] ?? '—')}</TableCell>
                    </TableRow>
                  ))
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

/* ═══════════════════════════════════════════════════════════════════════ */

/*  Receipt Modal — uses window.print()  */

interface ReceiptModalProps {
  open: boolean
  onOpenChange: (v: boolean) => void
  receiptData: ReceiptData | null
  shopName: string
  shopLocation?: string
  shopPhone?: string
  receiptFooter?: string
  onPrint: () => void
}

export function ReceiptModal({
  open, onOpenChange, receiptData,
  shopName, shopLocation, shopPhone, receiptFooter,
}: ReceiptModalProps) {

  const handlePrint = () => {
    window.print()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg print:hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-purple-600" />
            Credit Invoice Preview
          </DialogTitle>
        </DialogHeader>

        {receiptData && (
          <>
            <div id="receipt-print-area" className="flex justify-center bg-gray-100 dark:bg-gray-900 rounded-lg p-4">
              <div
                className="bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 rounded shadow-sm"
                style={{ width: 300, fontFamily: "'Courier New', Courier, monospace" }}
              >
                <div className="p-4 print-area-content">
                  <div className="text-center mb-3">
                    <h3 className="font-bold text-sm">{shopName}</h3>
                    {shopLocation && <p className="text-[10px] text-gray-600 dark:text-gray-400">{shopLocation}</p>}
                    {shopPhone && <p className="text-[10px] text-gray-600 dark:text-gray-400">Tel: {shopPhone}</p>}
                  </div>
                  <div className="border-t border-dashed border-gray-400 my-2" />
                  <div className="text-center">
                    <span className="inline-block bg-red-50 dark:bg-red-900/30 border border-red-300 dark:border-red-700 px-2 py-0.5 rounded text-[10px] font-bold text-red-600 dark:text-red-400">CREDIT INVOICE</span>
                  </div>
                  <div className="border-t border-dashed border-gray-400 my-2" />
                  <div className="flex justify-between text-[10px] text-gray-600 dark:text-gray-400 mb-1">
                    <span>#{receiptData.receiptNo}</span>
                    <span>{new Date(receiptData.date).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-[10px] mb-0.5">
                    <span>Customer:</span>
                    <span className="font-medium">{receiptData.creditorName}</span>
                  </div>
                  {receiptData.creditorPhone && (
                    <div className="flex justify-between text-[10px] text-gray-600 dark:text-gray-400">
                      <span>Phone:</span>
                      <span>{receiptData.creditorPhone}</span>
                    </div>
                  )}
                  {receiptData.deadline && (
                    <div className="flex justify-between text-[10px]">
                      <span>Deadline:</span>
                      <span className="font-bold text-red-600 dark:text-red-400">{new Date(receiptData.deadline).toLocaleDateString()}</span>
                    </div>
                  )}
                  <div className="border-t border-dashed border-gray-400 my-2" />
                  {receiptData.items.map((item, i) => (
                    <div key={i} className="text-[10px]">
                      <div className="font-medium">{item.name}</div>
                      <div className="flex justify-between text-gray-600 dark:text-gray-400">
                        <span>{item.quantity} x {formatCurrency(item.unitPrice)}</span>
                        <span className="font-medium">{formatCurrency(item.totalPrice)}</span>
                      </div>
                    </div>
                  ))}
                  {receiptData.extraCharges.length > 0 && (
                    <>
                      <div className="border-t border-dashed border-gray-400 my-2" />
                      <div className="text-[10px] font-bold">EXTRA CHARGES</div>
                      {receiptData.extraCharges.map((ec, i) => (
                        <div key={i} className="flex justify-between text-[10px] text-gray-600 dark:text-gray-400">
                          <span>{ec.description} ({ec.chargeType === 'cash' ? 'Cash' : 'Service'})</span>
                          <span className="font-medium">{formatCurrency(ec.amount)}</span>
                        </div>
                      ))}
                    </>
                  )}
                  <div className="border-t border-dashed border-gray-400 my-2" />
                  <div className="flex justify-between font-bold text-sm">
                    <span>TOTAL OWED</span>
                    <span className="text-red-600 dark:text-red-400">{formatCurrency(receiptData.grandTotal)}</span>
                  </div>
                  <div className="border-t border-dashed border-gray-400 my-2" />
                  {receiptFooter && (
                    <>
                      <p className="text-[10px] text-center text-gray-600 dark:text-gray-400">{receiptFooter}</p>
                      <div className="border-t border-dashed border-gray-400 my-2" />
                    </>
                  )}
                  <p className="text-[10px] text-center text-gray-500 dark:text-gray-500">This is a credit sale invoice</p>
                </div>
              </div>
            </div>

            <div className="flex gap-2">
              <Button className="flex-1 bg-purple-600 hover:bg-purple-700" onClick={handlePrint}>
                <Printer className="h-4 w-4 mr-2" /> Print
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => onOpenChange(false)}>Close</Button>
            </div>
          </>
        )}
      </DialogContent>

      {/* Print-only stylesheet - renders only the receipt content */}
      {receiptData && open && (
        <style dangerouslySetInnerHTML={{ __html: `
          @media print {
            body > *:not(#receipt-print-area) {
              display: none !important;
            }
            #receipt-print-area {
              display: block !important;
              position: fixed;
              top: 0; left: 0; right: 0; bottom: 0;
              background: white;
              z-index: 99999;
              display: flex;
              justify-content: center;
              align-items: flex-start;
              padding: 20px;
            }
            .print-area-content {
              padding: 16px;
            }
          }
        ` }} />
      )}
    </Dialog>
  )
}