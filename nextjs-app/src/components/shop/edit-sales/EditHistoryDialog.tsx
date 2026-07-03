import type { SaleRecord, EditHistoryEntry } from './types'
import { modeLabel } from './types'
import { formatCurrency, formatDateTime } from '@/lib/auth'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { History } from 'lucide-react'

interface EditHistoryDialogProps {
  historySale: SaleRecord | null
  historyData: EditHistoryEntry[]
  historyLoading: boolean
  setHistorySale: (v: SaleRecord | null) => void
}

export function EditHistoryDialog({
  historySale,
  historyData,
  historyLoading,
  setHistorySale,
}: EditHistoryDialogProps) {
  return (
    <Dialog open={!!historySale} onOpenChange={(open) => !open && setHistorySale(null)}>
      <DialogContent className="sm:max-w-lg max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="h-5 w-5 text-amber-600" />
            Edit History
            {historySale && <span className="text-sm font-normal text-muted-foreground ml-2">Receipt #{historySale.receiptNo}</span>}
          </DialogTitle>
        </DialogHeader>

        {historyLoading ? (
          <div className="space-y-3">
            {[...Array(3)].map((_, i) => (
              <Skeleton key={i} className="h-24 w-full" />
            ))}
          </div>
        ) : historyData.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <History className="h-10 w-10 mx-auto mb-2 opacity-30" />
            <p className="font-medium">No edit history found</p>
            <p className="text-sm mt-1">This sale has not been edited</p>
          </div>
        ) : (
          <div className="space-y-3">
            {historyData.map((entry, idx) => (
              <div key={entry.id || idx} className="rounded-lg border-2 overflow-hidden">
                {/* Who & when */}
                <div className="bg-gray-100 px-3 py-2 text-xs text-gray-600 flex items-center justify-between">
                  <span className="font-bold">Edited by <span className="text-[#e94560]">{entry.editedByName || entry.editedBy}</span></span>
                  <span className="font-medium">{formatDateTime(entry.date)}</span>
                </div>

                {/* Before / After comparison */}
                <div className="grid grid-cols-2 gap-0">
                  {/* Before (red bg) */}
                  <div className="bg-red-50 p-3 border-r border-red-100">
                    <div className="text-[10px] font-extrabold text-red-600 mb-2 uppercase tracking-wider">Before</div>
                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between"><span className="text-gray-500">Qty:</span> <span className="font-bold text-gray-900">{entry.previousQty ?? '—'}</span></div>
                      <div className="flex justify-between"><span className="text-gray-500">Total:</span> <span className="font-bold text-gray-900">{entry.previousTotalPrice != null ? formatCurrency(entry.previousTotalPrice) : '—'}</span></div>
                      <div className="flex justify-between"><span className="text-gray-500">Mode:</span> <span className="font-bold text-gray-900">{modeLabel[entry.previousPaymentMode || ''] || entry.previousPaymentMode || '—'}</span></div>
                    </div>
                  </div>

                  {/* After (green bg) */}
                  <div className="bg-green-50 p-3">
                    <div className="text-[10px] font-extrabold text-green-600 mb-2 uppercase tracking-wider">After</div>
                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between"><span className="text-gray-500">Qty:</span> <span className="font-bold text-gray-900">{entry.newQty ?? '—'}</span></div>
                      <div className="flex justify-between"><span className="text-gray-500">Total:</span> <span className="font-bold text-gray-900">{entry.newTotalPrice != null ? formatCurrency(entry.newTotalPrice) : '—'}</span></div>
                      <div className="flex justify-between"><span className="text-gray-500">Mode:</span> <span className="font-bold text-gray-900">{modeLabel[entry.newPaymentMode || ''] || entry.newPaymentMode || '—'}</span></div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}