import type { SaleRecord } from './types'
import { modeLabel } from './types'
import { formatCurrency, formatDate } from '@/lib/auth'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Pencil, X, Banknote, CreditCard, Building2, Calendar } from 'lucide-react'

interface EditSaleDialogProps {
  editSale: SaleRecord | null
  editItemName: string
  editQty: number
  editTotal: number
  editPayment: string
  editEach: number
  saving: boolean
  confirmSave: boolean
  setEditSale: (v: SaleRecord | null) => void
  setEditItemName: (v: string) => void
  setEditQty: (v: number) => void
  setEditTotal: (v: number) => void
  setEditPayment: (v: string) => void
  handleEditSaveRequest: () => void
  handleEditSave: () => void
  setConfirmSave: (v: boolean) => void
}

export function EditSaleDialog({
  editSale,
  editItemName,
  editQty,
  editTotal,
  editPayment,
  editEach,
  saving,
  confirmSave,
  setEditSale,
  setEditItemName,
  setEditQty,
  setEditTotal,
  setEditPayment,
  handleEditSaveRequest,
  handleEditSave,
  setConfirmSave,
}: EditSaleDialogProps) {
  return (
    <>
      {/* Edit Sale Dialog */}
      <Dialog open={!!editSale} onOpenChange={(open) => !open && setEditSale(null)}>
        <DialogContent className="sm:max-w-md">
          {/* Dark blue header */}
          <div className="bg-[#1a1a2e] -m-6 mb-0 px-6 py-4 rounded-t-lg flex items-center justify-between">
            <DialogTitle className="flex items-center gap-2 text-white text-lg font-bold">
              <Pencil className="h-5 w-5" />
              Edit Sale
            </DialogTitle>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-white hover:bg-white/20" onClick={() => setEditSale(null)}>
              <X className="h-4 w-4" />
            </Button>
          </div>

          {editSale && (
            <div className="pt-4 space-y-4">
              {/* Receipt & Date display */}
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Receipt: <span className="font-mono font-semibold text-gray-900">{editSale.receiptNo}</span></span>
                <span className="text-muted-foreground flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" />
                  {formatDate(editSale.date)}
                </span>
              </div>

              <Separator />

              {/* Payment Mode */}
              <div>
                <Label className="text-sm font-medium">Payment Mode</Label>
                <Select value={editPayment} onValueChange={setEditPayment}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">
                      <span className="flex items-center gap-2">
                        <Banknote className="h-3.5 w-3.5 text-green-600" /> Cash
                      </span>
                    </SelectItem>
                    <SelectItem value="mpesa">
                      <span className="flex items-center gap-2">
                        <CreditCard className="h-3.5 w-3.5 text-blue-600" /> M-Pesa
                      </span>
                    </SelectItem>
                    <SelectItem value="bank">
                      <span className="flex items-center gap-2">
                        <Building2 className="h-3.5 w-3.5 text-purple-600" /> Bank
                      </span>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Item section with border */}
              <div className="rounded-lg border-2 border-gray-200 p-4 space-y-3">
                <div>
                  <Label className="text-sm font-medium">Item Name</Label>
                  <Input
                    value={editItemName}
                    onChange={(e) => setEditItemName(e.target.value)}
                    className="mt-1"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-sm font-medium">Quantity</Label>
                    <Input
                      type="number"
                      min={0}
                      value={editQty || ''}
                      onChange={(e) => {
                        const q = parseInt(e.target.value) || 0
                        setEditQty(q)
                      }}
                      className="mt-1 border-emerald-400 focus:border-emerald-500 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <Label className="text-sm font-medium">Total KSh</Label>
                    <Input
                      type="number"
                      value={editTotal}
                      onChange={(e) => setEditTotal(parseFloat(e.target.value) || 0)}
                      className="mt-1 border-pink-400 focus:border-pink-500 focus:ring-pink-500 font-bold"
                    />
                  </div>
                </div>
                <div>
                  <Label className="text-sm font-medium text-muted-foreground">Each KSh (auto-calculated)</Label>
                  <Input
                    value={formatCurrency(editEach)}
                    readOnly
                    className="mt-1 bg-gray-50 text-muted-foreground"
                  />
                </div>
              </div>

              {/* Green GRAND TOTAL bar */}
              <div className="bg-emerald-600 text-white rounded-lg px-4 py-3 flex items-center justify-between">
                <span className="font-semibold">GRAND TOTAL</span>
                <span className="font-bold text-lg">{formatCurrency(editTotal)}</span>
              </div>

              {/* Buttons */}
              <div className="flex gap-3 pt-1">
                <Button
                  className="flex-1 bg-[#1a1a2e] hover:bg-[#2a2a4e] text-white"
                  onClick={handleEditSaveRequest}
                  disabled={saving}
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </Button>
                <Button variant="outline" className="flex-1" onClick={() => setEditSale(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirm Edit Alert Dialog */}
      <AlertDialog open={confirmSave} onOpenChange={setConfirmSave}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Edit</AlertDialogTitle>
            <AlertDialogDescription>
              Update sale for <strong className="text-foreground">{editSale?.itemName}</strong>? Changing from {editSale?.quantity}x{editSale ? formatCurrency(editSale.unitPrice) : '0'} ({editSale ? formatCurrency(editSale.totalPrice) : '0'}) to {editQty}x{editQty > 0 ? formatCurrency(editTotal / editQty) : '0'} ({formatCurrency(editTotal)}) via <strong className="text-foreground">{modeLabel[editPayment] || editPayment}</strong>? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleEditSave} className="bg-[#1a1a2e] hover:bg-[#2a2a4e]" disabled={saving}>
              {saving ? 'Saving...' : 'Confirm Edit'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}