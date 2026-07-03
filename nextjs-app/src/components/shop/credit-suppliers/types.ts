import type { AccountBalances, EditHistoryRecord } from '@/lib/types'

/* ─── Data Interfaces ─── */

export interface StockItem {
  id: string
  name: string
  buyingPrice: number
  sellingPrice: number
  quantity: number
  threshold: number
}

export interface CartItem {
  stockId: string
  name: string
  unitPrice: number
  quantity: number
  totalPrice: number
  itemSource: string
}

export interface ExtraCharge {
  description: string
  amount: number
  chargeType: 'cash' | 'service'
  deductFrom: string
}

export interface CreditSaleRecord {
  id: string
  creditorName: string
  creditorPhone: string
  itemSource: string
  stockId: string
  itemName: string
  quantity: number
  total: number
  eachUnit: number
  extraCharges: string
  deadline: string | null
  receiptNo: string
  status: string
  balance: number
  recordedBy: string
  recordedByName: string
  date: string
  editHistory?: EditHistoryRecord[]
  grandTotal?: number
}

export interface CashCreditRecord {
  id: string
  shopId: string
  creditorName: string
  creditorPhone: string
  amount: number
  cashDisbursements: string
  authorizedBy: string
  authorizedByName: string
  reason: string
  deadline: string | null
  receiptNo: string
  status: string
  balance: number
  recordedBy: string
  recordedByName: string
  date: string
  editHistory?: EditHistoryRecord[]
}

export interface CashDisbursement {
  amount: number
  paidFrom: string
  dailySalesAccount?: string // when paidFrom is 'daily_sales', which actual account to deduct from
}

/* ─── Computed / Derived Types ─── */

export interface GroupedEntry {
  receiptNo: string
  date: string
  creditorName: string
  creditorPhone: string
  itemNames: string
  totalAmount: number
  balance: number
  deadline: string | null
  status: string
  records: CreditSaleRecord[]
  firstRecord: CreditSaleRecord
  editHistory: EditHistoryRecord[]
  extraChargesList: ExtraCharge[]
  ecTotal: number
  ecServiceTotal: number
  ecCashTotal: number
}

export interface ReceiptData {
  receiptNo: string
  creditorName: string
  creditorPhone: string
  items: CartItem[]
  extraCharges: ExtraCharge[]
  grandTotal: number
  deadline: string
  date: string
}

export type { AccountBalances, EditHistoryRecord }