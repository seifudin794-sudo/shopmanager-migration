'use client'

import { useState, Fragment } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { History, FileText, Truck, Clock, Download } from 'lucide-react'
import { formatDate, formatCurrency, formatDateTime } from '@/lib/auth'
import type { StockPurchaseRecord } from './types'
import type { EditHistoryRecord } from '@/lib/types'

export interface PurchaseDialogsProps {
  // Confirm save (add)
  confirmSave: boolean
  onConfirmSaveChange: (open: boolean) => void
  onSave: () => void
  // Confirm save (edit)
  confirmEditSave: boolean
  onConfirmEditSaveChange: (open: boolean) => void
  onEditSave: () => void
  editSupplierName: string
  editSection: 'items' | 'shipping'
  // For confirm dialog display
  addSupplierName: string
  addFormMode: 'full' | 'stock_only' | 'shipping_only' | null
  addItemsTotal: number
  addShippingCostAmount: number
  // Delete
  deleteTarget: StockPurchaseRecord | null
  onDeleteTargetChange: (target: StockPurchaseRecord | null) => void
  onDelete: () => void
  deleting: boolean
  // History
  historyTarget: StockPurchaseRecord | null
  onHistoryTargetChange: (target: StockPurchaseRecord | null) => void
  historyRecords: EditHistoryRecord[]
  historyLoading: boolean
  // Receipt preview
  receiptPreviewOpen: boolean
  onReceiptPreviewChange: (open: boolean) => void
  receiptPreviewType: 'invoice' | 'shipping'
  receiptPreviewPath: string
}

export function PurchaseDialogs({
  confirmSave, onConfirmSaveChange, onSave,
  confirmEditSave, onConfirmEditSaveChange, onEditSave,
  editSupplierName, editSection,
  addSupplierName, addFormMode, addItemsTotal, addShippingCostAmount,
  deleteTarget, onDeleteTargetChange, onDelete, deleting,
  historyTarget, onHistoryTargetChange, historyRecords, historyLoading,
  receiptPreviewOpen, onReceiptPreviewChange, receiptPreviewType, receiptPreviewPath,
}: PurchaseDialogsProps) {
  const [imgError, setImgError] = useState(false)

  return (
    <>
      {/* Confirm Save Dialog (Add) */}
      <AlertDialog open={confirmSave} onOpenChange={onConfirmSaveChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Stock Purchase</AlertDialogTitle>
            <AlertDialogDescription>
              Record stock purchase from <strong className="text-foreground">{addSupplierName}</strong>
              {addFormMode !== 'shipping_only' && <> with items totaling <strong className="text-foreground">{formatCurrency(addItemsTotal)}</strong></>}
              {addFormMode !== 'stock_only' && addShippingCostAmount > 0 && <> plus shipping <strong className="text-foreground">{formatCurrency(addShippingCostAmount)}</strong></>}?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onSave} className="bg-[#1a1a2e] hover:bg-[#2a2a4e]">
              Confirm Purchase
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirm Save Dialog (Edit) */}
      <AlertDialog open={confirmEditSave} onOpenChange={onConfirmEditSaveChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save Changes</AlertDialogTitle>
            <AlertDialogDescription>
              Save changes to stock purchase from <strong className="text-foreground">{editSupplierName}</strong> ({editSection === 'items' ? 'Items' : 'Shipping'})?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onEditSave} className="bg-[#1a1a2e] hover:bg-[#2a2a4e]">
              Save Changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && onDeleteTargetChange(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Stock Purchase</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete the stock purchase from <strong>{deleteTarget?.supplierName}</strong>? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onDelete} className="bg-red-600 hover:bg-red-700" disabled={deleting}>
              {deleting ? 'Deleting...' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* History Dialog */}
      <Dialog open={!!historyTarget} onOpenChange={(open) => !open && onHistoryTargetChange(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="h-5 w-5 text-[#e94560]" /> Edit History
            </DialogTitle>
          </DialogHeader>
          {historyTarget && (
            <div className="space-y-3 mt-2">
              <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-3 mb-3">
                <p className="font-medium text-sm">{historyTarget.supplierName}</p>
                <p className="text-xs text-muted-foreground">{formatDate(historyTarget.purchaseDate)} &middot; {formatCurrency(historyTarget.itemsTotalAmount)}</p>
              </div>
              {historyLoading ? (
                <div className="space-y-2">
                  {[...Array(3)].map((_, i) => (
                    <Skeleton key={i} className="h-10 w-full" />
                  ))}
                </div>
              ) : historyRecords.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Clock className="h-8 w-8 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">No edit history available</p>
                </div>
              ) : (
                <div className="max-h-96 overflow-y-auto custom-scrollbar">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">Date & Time</TableHead>
                        <TableHead className="text-xs">Edited By</TableHead>
                        <TableHead className="text-xs">Field Changed</TableHead>
                        <TableHead className="text-xs">Previous Value</TableHead>
                        <TableHead className="text-xs">New Value</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {historyRecords.map((record) => {
                        let changesList: string[] = []
                        let prevObj: Record<string, unknown> = {}
                        let newObj: Record<string, unknown> = {}
                        try { changesList = JSON.parse(record.changes || '[]') } catch { changesList = [] }
                        try { prevObj = JSON.parse(record.previousValues || '{}') } catch { prevObj = {} }
                        try { newObj = JSON.parse(record.newValues || '{}') } catch { newObj = {} }

                        const formatFieldValue = (field: string, value: unknown): string => {
                          if (value === null || value === undefined) return '—'
                          if (typeof value === 'number') {
                            if (field.toLowerCase().includes('amount') || field.toLowerCase().includes('balance') || field.toLowerCase().includes('price') || field.toLowerCase().includes('cost')) {
                              return formatCurrency(value)
                            }
                            return String(value)
                          }
                          if (typeof value === 'string') {
                            // Try parsing as date
                            if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
                              return formatDateTime(value)
                            }
                            // Try parsing as JSON (arrays like items/payments)
                            try {
                              const parsed = JSON.parse(value)
                              if (Array.isArray(parsed)) {
                                return parsed.map((item, idx) => {
                                  if (typeof item === 'object' && item !== null) {
                                    return Object.entries(item).map(([k, v]) => `${k}: ${v}`).join(', ')
                                  }
                                  return `[${idx}] ${item}`
                                }).join(' | ')
                              }
                              return String(value)
                            } catch {
                              return value
                            }
                          }
                          return String(value)
                        }

                        const friendlyFieldName = (field: string): string => {
                          const map: Record<string, string> = {
                            supplierName: 'Supplier Name',
                            purchaseDate: 'Purchase Date',
                            deadline: 'Deadline',
                            invoiceReceipt: 'Invoice Receipt',
                            shippingCostName: 'Shipping Name',
                            shippingCostPaidFrom: 'Shipping Paid From',
                            items: 'Items',
                            itemsPayments: 'Item Payments',
                            itemsTotalAmount: 'Items Total',
                            itemsAmountPaid: 'Items Paid',
                            itemsBalance: 'Items Balance',
                            itemsPaymentStatus: 'Items Status',
                            shippingCostAmount: 'Shipping Cost',
                            shippingCostAmountPaid: 'Shipping Paid',
                            shippingCostBalance: 'Shipping Balance',
                            shippingPaymentStatus: 'Shipping Status',
                          }
                          return map[field] || field
                        }

                        return (
                          <Fragment key={record.id}>
                            {changesList.map((field) => (
                              <TableRow key={`${record.id}-${field}`}>
                                {field === changesList[0] ? (
                                  <TableCell className="text-xs align-top" rowSpan={changesList.length}>
                                    {formatDateTime(record.date)}
                                  </TableCell>
                                ) : null}
                                {field === changesList[0] ? (
                                  <TableCell className="text-xs font-medium align-top" rowSpan={changesList.length}>
                                    {record.editedByName}
                                  </TableCell>
                                ) : null}
                                <TableCell className="text-xs font-medium">{friendlyFieldName(field)}</TableCell>
                                <TableCell className="text-xs text-red-600 dark:text-red-400 max-w-[150px] break-words">
                                  {formatFieldValue(field, prevObj[field])}
                                </TableCell>
                                <TableCell className="text-xs text-emerald-600 dark:text-emerald-400 max-w-[150px] break-words">
                                  {formatFieldValue(field, newObj[field])}
                                </TableCell>
                              </TableRow>
                            ))}
                          </Fragment>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Receipt Preview Dialog */}
      <Dialog open={receiptPreviewOpen} onOpenChange={(open) => { if (!open) setImgError(false); onReceiptPreviewChange(open) }}>
        <DialogContent className="max-w-lg" key={receiptPreviewPath}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {receiptPreviewType === 'invoice' ? (
                <><FileText className="h-5 w-5 text-blue-600" /> Invoice Receipt</>
              ) : (
                <><Truck className="h-5 w-5 text-orange-600" /> Shipping Receipt</>
              )}
            </DialogTitle>
          </DialogHeader>
          {receiptPreviewPath && (
            <div className="space-y-4 mt-2">
              {/* Preview */}
              <div className="border rounded-lg overflow-hidden bg-gray-50 flex items-center justify-center min-h-[200px] max-h-[400px]">
                {receiptPreviewPath.toLowerCase().endsWith('.pdf') ? (
                  <div className="flex flex-col items-center gap-3 p-8 text-center">
                    <FileText className="h-12 w-12 text-orange-500 opacity-60" />
                    <p className="text-sm text-muted-foreground">PDF file — click Download to view</p>
                  </div>
                ) : imgError ? (
                  <div className="flex flex-col items-center gap-3 p-8 text-center">
                    <FileText className="h-12 w-12 text-gray-400 opacity-60" />
                    <p className="text-sm text-muted-foreground">Unable to preview this file</p>
                  </div>
                ) : (
                  <img
                    src={receiptPreviewPath}
                    alt={receiptPreviewType === 'invoice' ? 'Invoice Receipt' : 'Shipping Receipt'}
                    className="max-w-full max-h-[400px] object-contain"
                    onError={() => setImgError(true)}
                  />
                )}
              </div>
              {/* Download button */}
              <Button
                className="w-full bg-[#1a1a2e] hover:bg-[#2a2a4e] text-white"
                onClick={() => window.open(receiptPreviewPath, '_blank')}
              >
                <Download className="h-4 w-4 mr-2" /> Download Receipt
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}