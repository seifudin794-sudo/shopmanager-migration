'use client'

import type { ReactNode } from 'react'
import {
  TrendingDown,
  Banknote,
  Smartphone,
  Landmark,
} from 'lucide-react'

/* ─── Status config ─── */

export function statusConfig(status: string) {
  switch (status) {
    case 'paid':
      return { label: 'Paid', bg: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500' }
    case 'partial':
      return { label: 'Partial', bg: 'bg-amber-100 text-amber-800', dot: 'bg-amber-500' }
    default:
      return { label: 'Unpaid', bg: 'bg-red-100 text-red-800', dot: 'bg-red-500' }
  }
}

/* ─── Payment source labels & icons ─── */

export const PF_LABEL: Record<string, string> = {
  daily_sales: 'Daily Sales',
  cash: 'Cash',
  mpesa: 'M-Pesa',
  bank: 'Bank',
}

export const PF_ICON: Record<string, ReactNode> = {
  daily_sales: <TrendingDown className="h-3.5 w-3.5 text-orange-600" />,
  cash: <Banknote className="h-3.5 w-3.5 text-emerald-600" />,
  mpesa: <Smartphone className="h-3.5 w-3.5 text-blue-600" />,
  bank: <Landmark className="h-3.5 w-3.5 text-purple-600" />,
}

/* ─── Edit history field labels ─── */

export const FIELD_LABELS: Record<string, string> = {
  creditorName: 'Customer Name',
  creditorPhone: 'Phone',
  itemName: 'Item',
  quantity: 'Qty',
  total: 'Total',
  eachUnit: 'Unit Price',
  deadline: 'Deadline',
  amount: 'Amount',
  cashDisbursements: 'Payments',
  authorizedBy: 'Authorized By',
  reason: 'Reason',
  status: 'Status',
  depositPaymentMode: 'Deposit Method',
  deposit: 'Deposit',
}