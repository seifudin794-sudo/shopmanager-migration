import type { SaleRecord } from './types'
import { modeLabel, modeIcon } from './types'
import { formatCurrency } from '@/lib/auth'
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

interface DeleteConfirmDialogProps {
  deleteSale: SaleRecord | null
  setDeleteSale: (v: SaleRecord | null) => void
  handleDelete: () => void
}

export function DeleteConfirmDialog({
  deleteSale,
  setDeleteSale,
  handleDelete,
}: DeleteConfirmDialogProps) {
  return (
    <AlertDialog open={!!deleteSale} onOpenChange={(open) => !open && setDeleteSale(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete Sale</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete this sale record? This action cannot be undone.
            The amount will be reversed from the {deleteSale ? modeLabel[deleteSale.paymentMode] || deleteSale.paymentMode : ''} account.
            {deleteSale && (
              <div className="mt-3 rounded-lg shadow-sm border-l-4 border-l-red-500 bg-red-50 p-3">
                <div className="font-semibold text-sm text-red-800">{deleteSale.itemName}</div>
                <div className="text-sm text-red-700 mt-1">
                  {formatCurrency(deleteSale.totalPrice)} &middot; {deleteSale.receiptNo}
                </div>
                <div className="text-xs text-red-600 mt-1 flex items-center gap-1">
                  {modeIcon[deleteSale.paymentMode]}
                  Will deduct {formatCurrency(deleteSale.totalPrice)} from {modeLabel[deleteSale.paymentMode] || deleteSale.paymentMode} account
                </div>
              </div>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={handleDelete} className="bg-red-600 hover:bg-red-700">
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}