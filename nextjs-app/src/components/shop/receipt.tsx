'use client'

import { formatCurrency, formatDate } from '@/lib/auth'

interface ReceiptItem {
  name: string
  quantity: number
  unitPrice: number
  totalPrice: number
}

interface ReceiptProps {
  shopName: string
  location: string
  phone: string
  date: string
  receiptNo: string
  items: ReceiptItem[]
  total: number
  paymentMode: string
  footer?: string
  format?: '58mm' | '80mm'
  onPrint?: () => void
  onShare?: () => void
}

export function Receipt({
  shopName,
  location,
  phone,
  date,
  receiptNo,
  items,
  total,
  paymentMode,
  footer,
  format = '80mm',
  onPrint,
  onShare,
}: ReceiptProps) {
  const isNarrow = format === '58mm'

  return (
    <div className="bg-white">
      <div
        className={`mx-auto bg-white p-4 ${isNarrow ? 'max-w-[58mm]' : 'max-w-[80mm]'}`}
        id="receipt-content"
      >
        {/* Header */}
        <div className="text-center mb-3">
          <h3 className="font-bold text-sm">{shopName}</h3>
          {location && <p className="text-[10px] text-gray-600">{location}</p>}
          {phone && <p className="text-[10px] text-gray-600">Tel: {phone}</p>}
        </div>

        {/* Divider */}
        <div className="border-t border-dashed border-gray-400 my-2" />

        {/* Meta */}
        <div className="flex justify-between text-[10px] text-gray-600 mb-1">
          <span>#{receiptNo}</span>
          <span>{date}</span>
        </div>

        <div className="border-t border-dashed border-gray-400 my-2" />

        {/* Items */}
        <div className="space-y-1">
          {items.map((item, i) => (
            <div key={i} className="text-[10px]">
              <div className="flex justify-between">
                <span className="flex-1 truncate">{item.name}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>{item.quantity} x {formatCurrency(item.unitPrice)}</span>
                <span className="font-medium">{formatCurrency(item.totalPrice)}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-dashed border-gray-400 my-2" />

        {/* Total */}
        <div className="flex justify-between font-bold text-sm">
          <span>TOTAL</span>
          <span>{formatCurrency(total)}</span>
        </div>

        <div className="border-t border-dashed border-gray-400 my-2" />

        {/* Payment */}
        <div className="text-[10px] text-gray-600 text-center">
          <p>Payment: {paymentMode.toUpperCase()}</p>
        </div>

        {/* Footer */}
        {footer && (
          <>
            <div className="border-t border-dashed border-gray-400 my-2" />
            <p className="text-[10px] text-center text-gray-600">{footer}</p>
          </>
        )}

        <div className="border-t border-dashed border-gray-400 my-2" />
        <p className="text-[10px] text-center text-gray-500">Thank you for your purchase!</p>
      </div>

      {/* Print-specific CSS */}
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #receipt-content,
          #receipt-content * {
            visibility: visible;
          }
          #receipt-content {
            position: absolute;
            left: 0;
            top: 0;
          }
        }
      `}</style>
    </div>
  )
}
