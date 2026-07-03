import type { EditHistoryRecord } from '@/lib/types'

export interface PurchaseItem {
  name: string
  qty: number
  totalPrice: number
}

export interface ItemPayment {
  paidFrom: string // cash, mpesa, bank
  amount: number
}

export interface StockPurchaseRecord {
  id: string
  shopId: string
  purchaseDate: string
  deadline: string | null
  supplierName: string
  items: string // JSON array of PurchaseItem
  itemsTotalAmount: number
  itemsPayments: string // JSON array of ItemPayment
  itemsAmountPaid: number
  itemsBalance: number
  itemsPaymentStatus: string
  invoiceReceipt: string
  shippingReceipt?: string
  shippingCostName: string
  shippingCostAmount: number
  shippingCostPaidFrom: string
  shippingCostAmountPaid: number
  shippingCostBalance: number
  shippingPaymentStatus: string
  recordedBy: string
  recordedByName: string
  createdAt: string
  updatedAt: string
  editHistory?: EditHistoryRecord[]
  payments?: StockPurchasePaymentRecord[]
}

export interface StockPurchasePaymentRecord {
  id: string
  paymentType: string
  amount: number
  paymentMode: string
  date: string
}