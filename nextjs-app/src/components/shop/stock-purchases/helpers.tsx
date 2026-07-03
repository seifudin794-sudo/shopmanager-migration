'use client'

import { Banknote, Smartphone, Landmark } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatCurrency } from '@/lib/auth'
import { getBal } from '@/lib/account-utils'
import type { AccountBalances } from '@/lib/types'

// ─── Pure functions ───

export function parseJSON<T>(json: string, fallback: T): T {
  try { return JSON.parse(json || '[]') as T } catch { return fallback }
}

export function paymentStatusBadge(status: string) {
  switch (status) {
    case 'paid': return { label: 'Paid', bg: 'bg-emerald-100 text-emerald-800', border: '#10b981' }
    case 'partial': return { label: 'Partial', bg: 'bg-amber-100 text-amber-800', border: '#f59e0b' }
    default: return { label: 'Unpaid', bg: 'bg-red-100 text-red-800', border: '#ef4444' }
  }
}

export function paidFromLabel(account: string): string {
  switch (account) {
    case 'mpesa': return 'M-Pesa'
    case 'bank': return 'Bank'
    case 'cash': return 'Cash'
    default: return account
  }
}

// ─── Small reusable components ───

export function PaidFromSelect({ value, onValueChange, accountBalances, className }: {
  value: string
  onValueChange: (v: string) => void
  accountBalances: AccountBalances | null
  className?: string
}) {
  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger className={className || 'w-full'}>
        <SelectValue placeholder="Select source" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="cash">
          <span className="flex items-center gap-2"><Banknote className="h-3.5 w-3.5 text-emerald-600" /> Cash ({formatCurrency(getBal('cash', accountBalances))})</span>
        </SelectItem>
        <SelectItem value="mpesa">
          <span className="flex items-center gap-2"><Smartphone className="h-3.5 w-3.5 text-blue-600" /> M-Pesa ({formatCurrency(getBal('mpesa', accountBalances))})</span>
        </SelectItem>
        <SelectItem value="bank">
          <span className="flex items-center gap-2"><Landmark className="h-3.5 w-3.5 text-purple-600" /> Bank ({formatCurrency(getBal('bank', accountBalances))})</span>
        </SelectItem>
      </SelectContent>
    </Select>
  )
}

export function TableRowGroup({ children }: { children: React.ReactNode; key?: React.Key }) {
  return <>{children}</>
}