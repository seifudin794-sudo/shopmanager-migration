import { modeLabel } from './types'
import { formatCurrency } from '@/lib/auth'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Banknote, CreditCard, Building2, Check } from 'lucide-react'

interface CardEditDialogProps {
  editingCard: 'cash' | 'mpesa' | 'bank' | null
  editCashTotal: string
  editMpesaTotal: string
  editBankTotal: string
  popupValue: string
  setEditingCard: (v: 'cash' | 'mpesa' | 'bank' | null) => void
  setPopupValue: (v: string) => void
  saveCardEdit: () => void
}

export function CardEditDialog({
  editingCard,
  editCashTotal,
  editMpesaTotal,
  editBankTotal,
  popupValue,
  setEditingCard,
  setPopupValue,
  saveCardEdit,
}: CardEditDialogProps) {
  return (
    <Dialog open={!!editingCard} onOpenChange={(open) => !open && setEditingCard(null)}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {editingCard === 'cash' && <Banknote className="h-5 w-5 text-green-600" />}
            {editingCard === 'mpesa' && <CreditCard className="h-5 w-5 text-blue-600" />}
            {editingCard === 'bank' && <Building2 className="h-5 w-5 text-purple-600" />}
            Edit {(modeLabel[editingCard || ''] || editingCard || '').toUpperCase()} Amount
          </DialogTitle>
        </DialogHeader>

        {editingCard && (
          <div className="space-y-4">
            <div className="rounded-lg border-2 border-gray-200 p-4 space-y-3">
              <div>
                <Label className="text-sm font-medium text-muted-foreground">Current Amount</Label>
                <div className="mt-1 px-3 py-2 bg-gray-50 rounded-md text-sm font-bold border text-gray-900">
                  {formatCurrency(
                    editingCard === 'cash' ? parseFloat(editCashTotal) || 0
                      : editingCard === 'mpesa' ? parseFloat(editMpesaTotal) || 0
                      : parseFloat(editBankTotal) || 0
                  )}
                </div>
              </div>
              <div>
                <Label className={`text-sm font-bold ${
                  editingCard === 'cash' ? 'text-green-700' : editingCard === 'mpesa' ? 'text-blue-700' : 'text-purple-700'
                }`}>
                  Correct Amount (KSh)
                </Label>
                <Input
                  type="number"
                  min={0}
                  value={popupValue}
                  onChange={(e) => setPopupValue(e.target.value)}
                  className={`mt-1 text-center text-lg font-bold border-2 ${
                    editingCard === 'cash' ? 'border-green-400 focus:border-green-500 focus:ring-green-500'
                      : editingCard === 'mpesa' ? 'border-blue-400 focus:border-blue-500 focus:ring-blue-500'
                      : 'border-purple-400 focus:border-purple-500 focus:ring-purple-500'
                  }`}
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') saveCardEdit()
                  }}
                />
              </div>
            </div>

            <div className="flex gap-3">
              <Button
                className={`flex-1 text-white ${
                  editingCard === 'cash' ? 'bg-green-600 hover:bg-green-700'
                    : editingCard === 'mpesa' ? 'bg-blue-600 hover:bg-blue-700'
                    : 'bg-purple-600 hover:bg-purple-700'
                }`}
                onClick={saveCardEdit}
              >
                <Check className="h-4 w-4 mr-1" />
                Save
              </Button>
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => setEditingCard(null)}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}