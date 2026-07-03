'use client'

import { formatCurrency, formatDate } from '@/lib/auth'
import { cn } from '@/lib/utils'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CreditCard } from 'lucide-react'
import type { ReportPreview } from './types'

interface CreditSectionProps {
  credit: NonNullable<ReportPreview['credit']>
  showTable: boolean
}

export function CreditSection({ credit, showTable }: CreditSectionProps) {
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <div className="h-3 w-3 rounded-full bg-[#f59e0b]" />
          <CreditCard className="h-4 w-4 text-[#f59e0b]" />
          Credit Summary
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="bg-[#f59e0b]/5 rounded-lg p-3 border-l-3 border-[#f59e0b]">
            <p className="text-xs text-muted-foreground">Item Credit Outstanding</p>
            <p className="text-lg font-bold">{formatCurrency(credit.creditSales.totalBalance)}</p>
            {credit.creditSales.totalWithExtra !== credit.creditSales.totalCredit && (
              <p className="text-[10px] text-muted-foreground">+ Extra: {formatCurrency(credit.creditSales.totalWithExtra - credit.creditSales.totalCredit)}</p>
            )}
          </div>
          <div className="bg-[#f59e0b]/5 rounded-lg p-3 border-l-3 border-[#f59e0b]">
            <p className="text-xs text-muted-foreground">Cash Credit Outstanding</p>
            <p className="text-lg font-bold">{formatCurrency(credit.cashCredits.totalBalance)}</p>
          </div>
          <div className="bg-[#ef4444]/5 rounded-lg p-3 border-l-3 border-[#ef4444]">
            <p className="text-xs text-muted-foreground">Unpaid Credits</p>
            <p className="text-lg font-bold text-[#ef4444]">{credit.creditSales.unpaidCount + credit.cashCredits.unpaidCount}</p>
          </div>
        </div>

        {/* Item Credit Detail Table — only for Credit Only report */}
        {showTable && credit.creditSales.items.length > 0 && (
          <div className="mt-4">
            <p className="text-sm font-bold text-gray-700 mb-2">Item Credit Sales</p>
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 sticky top-0">
                    <tr className="text-[11px] text-gray-500 uppercase">
                      <th className="text-left px-3 py-2 font-semibold">Customer</th>
                      <th className="text-left px-3 py-2 font-semibold">Item</th>
                      <th className="text-right px-3 py-2 font-semibold">Total</th>
                      <th className="text-right px-3 py-2 font-semibold">Extra</th>
                      <th className="text-right px-3 py-2 font-semibold">Balance</th>
                      <th className="text-center px-3 py-2 font-semibold">Status</th>
                      <th className="text-left px-3 py-2 font-semibold">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {credit.creditSales.items.map((item) => (
                      <>
                        <tr key={item.id} className="border-t border-gray-100 hover:bg-gray-50">
                          <td className="px-3 py-2 font-medium">{item.creditorName}</td>
                          <td className="px-3 py-2 text-gray-600">{item.itemName}</td>
                          <td className="px-3 py-2 text-right font-medium">{formatCurrency(item.total)}</td>
                          <td className="px-3 py-2 text-right">
                            {item.extraChargesTotal > 0 ? (
                              <span className="font-medium text-rose-600">+{formatCurrency(item.extraChargesTotal)}</span>
                            ) : (
                              <span className="text-gray-300">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-bold">{formatCurrency(item.balance)}</td>
                          <td className="px-3 py-2 text-center">
                            <span className={cn(
                              'text-[10px] px-2 py-0.5 rounded-full font-bold',
                              item.status === 'paid' && 'bg-emerald-100 text-emerald-700',
                              item.status === 'partial' && 'bg-amber-100 text-amber-700',
                              item.status === 'unpaid' && 'bg-red-100 text-red-700',
                            )}>{item.status}</span>
                          </td>
                          <td className="px-3 py-2 text-gray-500 text-xs">{formatDate(new Date(item.date))}</td>
                        </tr>
                        {item.extraCharges.map((ec, idx) => (
                          <tr key={`${item.id}-ec-${idx}`} className="bg-rose-50/50 border-t border-rose-100">
                            <td className="px-3 py-1.5 text-[11px] pl-6" colSpan={2}>
                              <span className="flex items-center gap-1.5">
                                <span className={cn(
                                  'text-[9px] px-1.5 py-0.5 rounded font-bold',
                                  ec.chargeType === 'cash' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'
                                )}>{ec.chargeType === 'cash' ? 'Cash Given' : 'Service'}</span>
                                <span className="text-gray-600">{ec.description}</span>
                              </span>
                            </td>
                            <td className="px-3 py-1.5"></td>
                            <td className="px-3 py-1.5 text-right text-[11px] font-medium text-rose-600">{formatCurrency(ec.amount)}</td>
                            <td className="px-3 py-1.5" colSpan={3}></td>
                          </tr>
                        ))}
                      </>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}