'use client'

import { formatCurrency } from '@/lib/auth'
import { cn } from '@/lib/utils'
import { Card, CardContent } from '@/components/ui/card'
import {
  Calculator,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
} from 'lucide-react'
import type { NetProfitData } from './types'

interface NetProfitCompactSectionProps {
  data: NetProfitData
}

export function NetProfitCompactSection({ data }: NetProfitCompactSectionProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <div className="h-3 w-3 rounded-full bg-[#e94560]" />
        <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
          <Calculator className="h-4 w-4 text-[#e94560]" />
          Net Profit Summary
        </h3>
      </div>

      {/* Income */}
      <Card className="border-2 border-emerald-200 shadow-sm overflow-hidden">
        <div className="bg-gradient-to-r from-emerald-600 to-emerald-500 px-4 py-2">
          <h4 className="text-[11px] font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <TrendingUp className="h-3.5 w-3.5" /> Income (Profit)
          </h4>
        </div>
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center justify-between p-3 bg-emerald-50 rounded-lg border border-emerald-100">
            <span className="text-sm font-semibold text-gray-800">Cash Sale Profit</span>
            <span className="text-lg font-bold text-emerald-700">{formatCurrency(data.cashSale.profit)}</span>
          </div>
          <div className="p-3 bg-orange-50 rounded-lg border border-orange-100">
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm font-semibold text-gray-800">Item Credit (Outstanding)</span>
            </div>
            <div className="grid grid-cols-3 gap-1 text-center">
              <div><p className="text-[9px] text-gray-500">Owed</p><p className="text-xs font-bold">{formatCurrency(data.itemCredit.grandTotal)}</p></div>
              <div><p className="text-[9px] text-gray-400">Collected</p><p className="text-xs font-bold text-gray-400">{formatCurrency(data.itemCredit.collected)}</p></div>
              <div><p className="text-[9px] text-gray-500">Risk</p><p className="text-xs font-bold text-orange-700">{formatCurrency(data.itemCredit.balance)}</p></div>
            </div>
          </div>
          <div className="p-3 bg-violet-50 rounded-lg border border-violet-100">
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm font-semibold text-gray-800">Cash Credit (Outstanding)</span>
            </div>
            <div className="grid grid-cols-3 gap-1 text-center">
              <div><p className="text-[9px] text-gray-500">Lent</p><p className="text-xs font-bold">{formatCurrency(data.cashCredit.totalLent)}</p></div>
              <div><p className="text-[9px] text-gray-400">Collected</p><p className="text-xs font-bold text-gray-400">{formatCurrency(data.cashCredit.collected)}</p></div>
              <div><p className="text-[9px] text-gray-500">Risk</p><p className="text-xs font-bold text-violet-700">{formatCurrency(data.cashCredit.balance)}</p></div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Expenses */}
      <Card className="border-2 border-red-200 shadow-sm overflow-hidden">
        <div className="bg-gradient-to-r from-red-600 to-red-500 px-4 py-2">
          <h4 className="text-[11px] font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <TrendingDown className="h-3.5 w-3.5" /> Expenses
          </h4>
        </div>
        <CardContent className="p-4">
          <div className="flex items-center justify-between p-3 bg-red-50 rounded-lg border border-red-100">
            <span className="text-sm font-semibold text-gray-800">Total Expenses</span>
            <span className="text-lg font-bold text-red-700">− {formatCurrency(data.expenses.total)}</span>
          </div>
        </CardContent>
      </Card>

      {/* Expected Profit (RED) */}
      <Card className="border-2 border-red-300 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-red-700 to-red-600 px-4 py-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-white">Expected Profit (Best Case)</p>
              <p className="text-[10px] text-red-200">Cash Sale Profit + Outstanding Credit Profit − Expenses</p>
            </div>
            <p className="text-2xl font-black text-white">{formatCurrency(data.expectedProfit)}</p>
          </div>
        </div>
      </Card>

      {/* Money at Risk (AMBER) - Second to Last */}
      <Card className="border-2 border-amber-200 shadow-sm overflow-hidden">
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-amber-500 flex items-center justify-center">
                <AlertTriangle className="h-4 w-4 text-white" />
              </div>
              <div>
                <p className="text-sm font-bold text-gray-900">Money at Risk (Owed to You)</p>
                <p className="text-[10px] text-gray-500">Unpaid balances + ALL unpaid extra charges</p>
              </div>
            </div>
            <p className="text-xl font-extrabold text-amber-700">{formatCurrency(data.moneyAtRisk)}</p>
          </div>
          <div className="mt-2 pt-2 border-t border-amber-100 space-y-0.5">
            <div className="flex justify-between text-[10px]">
              <span className="text-gray-400">Item Credit</span>
              <span className="font-bold text-orange-600">{formatCurrency(data.itemCredit.balance)}</span>
            </div>
            {(data.itemCredit.extraCharges || 0) > 0 && (
              <div className="flex justify-between text-[10px]">
                <span className="text-gray-400">Extra Charges (at risk)</span>
                <span className="font-bold text-amber-600">{formatCurrency(data.itemCredit.extraCharges)}</span>
              </div>
            )}
            <div className="flex justify-between text-[10px]">
              <span className="text-gray-400">Cash Credit</span>
              <span className="font-bold text-violet-600">{formatCurrency(data.cashCredit.balance)}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Real Profit (GREEN) - LAST */}
      <Card className="border-2 border-emerald-300 shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-emerald-700 to-emerald-600 px-4 py-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-white">Real Profit (In Hand)</p>
              <p className="text-[10px] text-emerald-200">Expected Profit − Money at Risk</p>
            </div>
            <p className={cn(
              'text-2xl font-black',
              data.realProfit >= 0 ? 'text-green-200' : 'text-red-200'
            )}>{formatCurrency(data.realProfit)}</p>
          </div>
        </div>
      </Card>
    </div>
  )
}