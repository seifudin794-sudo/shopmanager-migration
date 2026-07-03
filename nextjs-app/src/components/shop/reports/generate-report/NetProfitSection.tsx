'use client'

import { formatCurrency } from '@/lib/auth'
import { cn } from '@/lib/utils'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Download,
  TrendingUp,
  TrendingDown,
  ShoppingCart,
  CreditCard,
  Banknote,
  Calculator,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react'
import type { NetProfitData } from './types'

interface NetProfitSectionProps {
  np: NetProfitData
  loading: boolean
  onExportPDF: () => void
}

export function NetProfitSection({ np, loading, onExportPDF }: NetProfitSectionProps) {
  return (
    <div className="space-y-5">
      {/* Export */}
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={onExportPDF} className="border-2 border-rose-300 text-rose-700 hover:bg-rose-50">
          <Download className="h-4 w-4 mr-1" /> PDF
        </Button>
      </div>

      {loading && !np ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-28" />)}
        </div>
      ) : np && (
        <div className="space-y-4">
          {/* ─── ROW 0: Total Sales Overview ─── */}
          <Card className="border-2 border-blue-200 shadow-md overflow-hidden">
            <div className="bg-gradient-to-r from-blue-600 to-blue-500 px-5 py-3">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <ShoppingCart className="h-4 w-4" /> Total Sales Overview
              </h3>
            </div>
            <CardContent className="p-5">
              <div className="grid grid-cols-3 gap-3">
                <div className="text-center p-3 bg-blue-50 rounded-xl border border-blue-100">
                  <p className="text-[10px] text-gray-500 font-medium uppercase">Total Sales</p>
                  <p className="text-lg font-extrabold text-gray-900">{formatCurrency(np.cashSale.revenue + (np.itemCredit.total || 0))}</p>
                  <p className="text-[9px] text-gray-400">Cash + Credit combined</p>
                </div>
                <div className="text-center p-3 bg-emerald-50 rounded-xl border border-emerald-100">
                  <p className="text-[10px] text-gray-500 font-medium uppercase">Cash Sales</p>
                  <p className="text-lg font-extrabold text-emerald-700">{formatCurrency(np.cashSale.revenue)}</p>
                  <p className="text-[9px] text-gray-400">{np.cashSale.count} transactions</p>
                </div>
                <div className="text-center p-3 bg-orange-50 rounded-xl border border-orange-100">
                  <p className="text-[10px] text-gray-500 font-medium uppercase">Credit Sales</p>
                  <p className="text-lg font-extrabold text-orange-700">{formatCurrency(np.itemCredit.total || 0)}</p>
                  <p className="text-[9px] text-gray-400">{np.itemCredit.totalCount} records</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* ─── ROW 1: Income Sources ─── */}
          <Card className="border-2 border-emerald-200 shadow-md overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-600 to-emerald-500 px-5 py-3">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <TrendingUp className="h-4 w-4" /> Income (Profit)
              </h3>
            </div>
            <CardContent className="p-5 space-y-4">
              {/* Cash Sale Profit — includes fully paid credit sale profit */}
              <div className="flex items-center justify-between p-4 bg-emerald-50 rounded-xl border border-emerald-100">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-emerald-500 flex items-center justify-center">
                    <ShoppingCart className="h-5 w-5 text-white" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-gray-900">Cash Sale Profit</p>
                    <p className="text-[11px] text-gray-500">{np.cashSale.count} cash sales + {np.cashSale.fullyPaidCreditCount} fully paid credits · Rev {formatCurrency(np.cashSale.revenue)} · Cost {formatCurrency(np.cashSale.costOfGoods)}</p>
                  </div>
                </div>
                <p className="text-xl font-extrabold text-emerald-700">{formatCurrency(np.cashSale.profit)}</p>
              </div>

              {/* Item Credit Outstanding — unpaid/partial credit sales */}
              <div className="p-4 bg-orange-50 rounded-xl border border-orange-100">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-lg bg-orange-500 flex items-center justify-center">
                      <CreditCard className="h-5 w-5 text-white" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-gray-900">Item Credit (Outstanding)</p>
                      <p className="text-[11px] text-gray-500">{np.itemCredit.unpaidCount} unpaid · {np.itemCredit.partialCount} partial · {np.itemCredit.fullyPaidCount} fully paid</p>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-2 mt-2">
                  <div className="text-center p-2 bg-white rounded-lg border border-orange-100">
                    <p className="text-[10px] text-gray-500 font-medium">Total Owed</p>
                    <p className="text-sm font-bold text-gray-900">{formatCurrency(np.itemCredit.grandTotal)}</p>
                    {(np.itemCredit.extraCharges || 0) > 0 && <p className="text-[8px] text-gray-400">incl. {formatCurrency(np.itemCredit.extraCharges)} EC</p>}
                  </div>
                  <div className="text-center p-2 bg-white rounded-lg border border-orange-100">
                    <p className="text-[10px] text-gray-500 font-medium">Collected</p>
                    <p className="text-sm font-bold text-gray-400">{formatCurrency(np.itemCredit.collected)}</p>
                    <p className="text-[8px] text-gray-400">(not counted)</p>
                  </div>
                  <div className="text-center p-2 bg-emerald-50 rounded-lg border border-emerald-100">
                    <p className="text-[10px] text-gray-500 font-medium">Credit Profit</p>
                    <p className="text-sm font-bold text-emerald-700">{formatCurrency(np.itemCredit.profit || 0)}</p>
                    <p className="text-[8px] text-gray-400">profit on credit items</p>
                  </div>
                  <div className="text-center p-2 bg-white rounded-lg border border-orange-100">
                    <p className="text-[10px] text-gray-500 font-medium">Balance (Risk)</p>
                    <p className="text-sm font-bold text-orange-700">{formatCurrency(np.itemCredit.balance)}</p>
                    <p className="text-[8px] text-gray-400">&nbsp;</p>
                  </div>
                </div>
                {np.itemCredit.extraCharges > 0 && (
                  <div className="mt-2 pt-2 border-t border-orange-100 space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1">
                        <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-blue-100 text-blue-700">Service</span>
                        <span className="text-blue-600">Charges (profit)</span>
                      </span>
                      <span className="font-bold text-blue-700">{formatCurrency(np.itemCredit.serviceCharges)}</span>
                    </div>
                    {np.itemCredit.cashGiven > 0 && (
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="flex items-center gap-1">
                          <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-emerald-100 text-emerald-700">Cash</span>
                          <span className="text-emerald-600">Given (at risk)</span>
                        </span>
                        <span className="font-bold text-emerald-700">{formatCurrency(np.itemCredit.cashGiven)}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Cash Credit Outstanding — unpaid/partial cash credits */}
              <div className="p-4 bg-violet-50 rounded-xl border border-violet-100">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-lg bg-violet-500 flex items-center justify-center">
                      <Banknote className="h-5 w-5 text-white" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-gray-900">Cash Credit (Outstanding)</p>
                      <p className="text-[11px] text-gray-500">{np.cashCredit.unpaidCount} unpaid · {np.cashCredit.partialCount} partial · {np.cashCredit.fullyPaidCount} returned</p>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 mt-2">
                  <div className="text-center p-2 bg-white rounded-lg border border-violet-100">
                    <p className="text-[10px] text-gray-500 font-medium">Total Lent</p>
                    <p className="text-sm font-bold text-gray-900">{formatCurrency(np.cashCredit.totalLent)}</p>
                  </div>
                  <div className="text-center p-2 bg-white rounded-lg border border-violet-100">
                    <p className="text-[10px] text-gray-500 font-medium">Collected</p>
                    <p className="text-sm font-bold text-gray-400">{formatCurrency(np.cashCredit.collected)} <span className="text-[9px]">(not counted)</span></p>
                  </div>
                  <div className="text-center p-2 bg-white rounded-lg border border-violet-100">
                    <p className="text-[10px] text-gray-500 font-medium">Balance (Risk)</p>
                    <p className="text-sm font-bold text-violet-700">{formatCurrency(np.cashCredit.balance)}</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* ─── ROW 2: Expenses ─── */}
          <Card className="border-2 border-red-200 shadow-md overflow-hidden">
            <div className="bg-gradient-to-r from-red-600 to-red-500 px-5 py-3">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <TrendingDown className="h-4 w-4" /> Deduction: Expenses
              </h3>
            </div>
            <CardContent className="p-5">
              <div className="flex items-center justify-between p-4 bg-red-50 rounded-xl border border-red-100">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-red-500 flex items-center justify-center">
                    <AlertTriangle className="h-5 w-5 text-white" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-gray-900">Total Expenses</p>
                    <p className="text-[11px] text-gray-500">{np.expenses.count} expense entries</p>
                  </div>
                </div>
                <p className="text-xl font-extrabold text-red-700">− {formatCurrency(np.expenses.total)}</p>
              </div>
            </CardContent>
          </Card>

          {/* ─── ROW 3: Expected Profit (RED) ─── */}
          <Card className="border-2 border-red-300 shadow-lg overflow-hidden">
            <div className="bg-gradient-to-r from-red-700 to-red-600 px-5 py-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 rounded-xl bg-white/20 flex items-center justify-center">
                    <Calculator className="h-6 w-6 text-white" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">Expected Profit (Best Case)</p>
                    <p className="text-[11px] text-red-200">Cash Sale Profit + Outstanding Credit Profit − Expenses</p>
                    <p className="text-[10px] text-red-200 mt-0.5">If ALL outstanding credit gets fully paid</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-3xl font-black text-white">{formatCurrency(np.expectedProfit)}</p>
                </div>
              </div>
            </div>
          </Card>

          {/* ─── ROW 4: Money at Risk (AMBER) - Second to Last ─── */}
          <Card className="border-2 border-amber-200 shadow-md overflow-hidden">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-amber-500 flex items-center justify-center">
                    <AlertTriangle className="h-5 w-5 text-white" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-gray-900">Money at Risk (Owed to You)</p>
                    <p className="text-[11px] text-gray-500">Unpaid balances + ALL unpaid extra charges + cash credit</p>
                  </div>
                </div>
                <p className="text-2xl font-extrabold text-amber-700">{formatCurrency(np.moneyAtRisk)}</p>
              </div>
              <div className="mt-3 pt-3 border-t border-amber-100 flex items-center justify-between text-[11px]">
                <span className="text-gray-500">Item Credit Balance</span>
                <span className="font-bold text-orange-600">{formatCurrency(np.itemCredit.balance)}</span>
              </div>
              {(np.itemCredit.extraCharges || 0) > 0 && (
                <div className="flex items-center justify-between text-[11px] mt-1">
                  <span className="text-gray-500 flex items-center gap-1">
                    <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-amber-100 text-amber-700">EC</span>
                    Extra Charges (at risk)
                  </span>
                  <span className="font-bold text-amber-600">{formatCurrency(np.itemCredit.extraCharges)}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-[11px] mt-1">
                <span className="text-gray-500">Cash Credit Balance</span>
                <span className="font-bold text-violet-600">{formatCurrency(np.cashCredit.balance)}</span>
              </div>
            </CardContent>
          </Card>

          {/* ─── ROW 5: Real Profit (GREEN) - LAST ─── */}
          <Card className="border-2 border-emerald-300 shadow-lg overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-700 to-emerald-600 px-5 py-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 rounded-xl bg-white/20 flex items-center justify-center">
                    <CheckCircle2 className="h-6 w-6 text-white" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">Real Profit (In Hand)</p>
                    <p className="text-[11px] text-emerald-200">Expected Profit − Money at Risk</p>
                    <p className="text-[10px] text-emerald-200 mt-0.5">Only what you truly have in hand</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className={cn(
                    'text-3xl font-black',
                    np.realProfit >= 0 ? 'text-green-200' : 'text-red-200'
                  )}>{formatCurrency(np.realProfit)}</p>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}