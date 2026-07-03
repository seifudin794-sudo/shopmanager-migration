import type { SaleRecord } from './types'
import { modeBadge, modeIcon, modeLabel } from './types'
import { formatCurrency, formatDateTime } from '@/lib/auth'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Printer } from 'lucide-react'

interface PrintReceiptDialogProps {
  printReceipt: SaleRecord | null
  shopName: string
  shopLocation?: string
  shopPhone?: string
  setPrintReceipt: (v: SaleRecord | null) => void
  handlePrint: () => void
}

export function PrintReceiptDialog({
  printReceipt,
  shopName,
  shopLocation,
  shopPhone,
  setPrintReceipt,
  handlePrint,
}: PrintReceiptDialogProps) {
  return (
    <Dialog open={!!printReceipt} onOpenChange={(open) => !open && setPrintReceipt(null)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Printer className="h-5 w-5 text-[#e94560]" />
            Receipt Preview
          </DialogTitle>
        </DialogHeader>
        {printReceipt && (
          <div className="bg-white border rounded-lg p-4" style={{ fontFamily: "'Courier New', Courier, monospace" }}>
            <div className="text-center mb-3">
              <h3 className="font-bold text-sm">{shopName}</h3>
              {shopLocation && <p className="text-[10px] text-gray-600">{shopLocation}</p>}
              {shopPhone && <p className="text-[10px] text-gray-600">Tel: {shopPhone}</p>}
            </div>
            <div className="border-t border-dashed border-gray-400 my-2" />
            <div className="flex justify-between text-[10px] text-gray-600 mb-1">
              <span>#{printReceipt.receiptNo}</span>
              <span>{formatDateTime(printReceipt.date)}</span>
            </div>
            <div className="border-t border-dashed border-gray-400 my-2" />
            <div className="text-[10px]">
              <div className="font-medium">{printReceipt.itemName}</div>
              <div className="flex justify-between text-gray-600">
                <span>{printReceipt.quantity} x {formatCurrency(printReceipt.unitPrice)}</span>
                <span className="font-medium">{formatCurrency(printReceipt.totalPrice)}</span>
              </div>
            </div>
            <div className="border-t border-dashed border-gray-400 my-2" />
            <div className="flex justify-between font-bold text-sm">
              <span>TOTAL</span>
              <span>{formatCurrency(printReceipt.totalPrice)}</span>
            </div>
            <div className="border-t border-dashed border-gray-400 my-2" />
            <div className="flex justify-center">
              <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full ${modeBadge[printReceipt.paymentMode] || 'bg-gray-100 text-gray-700'}`}>
                {modeIcon[printReceipt.paymentMode]}
                {modeLabel[printReceipt.paymentMode] || printReceipt.paymentMode.toUpperCase()}
              </span>
            </div>
            <div className="border-t border-dashed border-gray-400 my-2" />
            <p className="text-[10px] text-center text-gray-500">Thank you for your purchase!</p>
          </div>
        )}
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => setPrintReceipt(null)}>Close</Button>
          <Button className="bg-[#1a1a2e] hover:bg-[#2a2a4e] text-white" onClick={handlePrint}>
            <Printer className="h-4 w-4 mr-1" /> Print
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}