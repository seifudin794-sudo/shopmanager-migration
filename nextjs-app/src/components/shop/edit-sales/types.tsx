import { Banknote, CreditCard, Building2 } from 'lucide-react'

/* ─── Types ─── */

export interface SaleRecord {
  id: string
  itemName: string
  quantity: number
  unitPrice: number
  totalPrice: number
  paymentMode: string
  soldByName: string
  date: string
  receiptNo: string
  editCount?: number
}

export interface EditHistoryEntry {
  id: string
  editedBy: string
  editedByName: string
  previousQty: number | null
  previousTotalPrice: number | null
  previousPaymentMode: string | null
  newQty: number | null
  newTotalPrice: number | null
  newPaymentMode: string | null
  date: string
}

export interface PaymentSummaryData {
  cashTotal: number
  mpesaTotal: number
  bankTotal: number
  total: number
  corrected: boolean
  correctedBy?: string
  correctedAt?: string
}

/* ─── Helpers ─── */

export const borderByMode: Record<string, string> = {
  cash: 'border-l-green-500',
  mpesa: 'border-l-blue-500',
  bank: 'border-l-purple-500',
}

export const modeBadge: Record<string, string> = {
  cash: 'bg-green-100 text-green-700',
  mpesa: 'bg-blue-100 text-blue-700',
  bank: 'bg-purple-100 text-purple-700',
}

export const modeIcon: Record<string, React.ReactNode> = {
  cash: <Banknote className="h-3 w-3" />,
  mpesa: <CreditCard className="h-3 w-3" />,
  bank: <Building2 className="h-3 w-3" />,
}

export const modeLabel: Record<string, string> = {
  cash: 'Cash',
  mpesa: 'M-Pesa',
  bank: 'Bank',
}