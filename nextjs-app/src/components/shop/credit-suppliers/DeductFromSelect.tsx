'use client'

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  TrendingDown,
  Banknote,
  Smartphone,
  Landmark,
} from 'lucide-react'
import type { AccountBalances } from '@/lib/types'
import { formatCurrency } from '@/lib/auth'
import { getBal } from '@/lib/account-utils'

const PF_LABEL: Record<string, string> = { daily_sales: 'Daily Sales', cash: 'Cash', mpesa: 'M-Pesa', bank: 'Bank' }

interface DeductFromSelectProps {
  value: string
  onValueChange: (v: string) => void
  accountBalances: AccountBalances | null
  className?: string
  dailySalesSource?: string
  onDailySalesSourceChange?: (v: string) => void
}

export function DeductFromSelect({
  value,
  onValueChange,
  accountBalances,
  className,
  dailySalesSource,
  onDailySalesSourceChange,
}: DeductFromSelectProps) {
  return (
    <div className="flex gap-2">
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger className={className || 'border-2 border-pink-400 focus:ring-pink-400'}>
          <SelectValue placeholder="Select source" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="daily_sales"><span className="flex items-center gap-2"><TrendingDown className="h-3.5 w-3.5 text-orange-600" /> From Daily Sales</span></SelectItem>
          <SelectItem value="cash"><span className="flex items-center gap-2"><Banknote className="h-3.5 w-3.5 text-emerald-600" /> Cash ({formatCurrency(getBal('cash', accountBalances))})</span></SelectItem>
          <SelectItem value="mpesa"><span className="flex items-center gap-2"><Smartphone className="h-3.5 w-3.5 text-teal-600" /> M-Pesa ({formatCurrency(getBal('mpesa', accountBalances))})</span></SelectItem>
          <SelectItem value="bank"><span className="flex items-center gap-2"><Landmark className="h-3.5 w-3.5 text-purple-600" /> Bank ({formatCurrency(getBal('bank', accountBalances))})</span></SelectItem>
        </SelectContent>
      </Select>
      {value === 'daily_sales' && onDailySalesSourceChange && (
        <Select value={dailySalesSource || 'cash'} onValueChange={onDailySalesSourceChange}>
          <SelectTrigger className="border-2 border-orange-400 focus:ring-orange-400 font-bold text-xs">
            <SelectValue placeholder="Source" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="cash"><span className="flex items-center gap-2"><Banknote className="h-3.5 w-3.5 text-emerald-600" /> Cash</span></SelectItem>
            <SelectItem value="mpesa"><span className="flex items-center gap-2"><Smartphone className="h-3.5 w-3.5 text-teal-600" /> M-Pesa</span></SelectItem>
            <SelectItem value="bank"><span className="flex items-center gap-2"><Landmark className="h-3.5 w-3.5 text-purple-600" /> Bank</span></SelectItem>
          </SelectContent>
        </Select>
      )}
    </div>
  )
}