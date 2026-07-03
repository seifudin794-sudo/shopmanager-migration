'use client'

import { formatCurrency } from '@/lib/auth'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Truck } from 'lucide-react'
import type { ReportPreview } from './types'

interface SupplierSectionProps {
  supplier: NonNullable<ReportPreview['supplier']>
}

export function SupplierSection({ supplier }: SupplierSectionProps) {
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <div className="h-3 w-3 rounded-full bg-[#06b6d4]" />
          <Truck className="h-4 w-4 text-[#06b6d4]" />
          Supplier Summary
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="bg-[#06b6d4]/5 rounded-lg p-3 border-l-3 border-[#06b6d4]">
            <p className="text-xs text-muted-foreground">Total Cost</p>
            <p className="text-lg font-bold">{formatCurrency(supplier.totalCost)}</p>
          </div>
          <div className="bg-[#10b981]/5 rounded-lg p-3 border-l-3 border-[#10b981]">
            <p className="text-xs text-muted-foreground">Paid</p>
            <p className="text-lg font-bold text-[#10b981]">{formatCurrency(supplier.totalPaid)}</p>
          </div>
          <div className="bg-[#ef4444]/5 rounded-lg p-3 border-l-3 border-[#ef4444]">
            <p className="text-xs text-muted-foreground">Outstanding</p>
            <p className="text-lg font-bold text-[#ef4444]">{formatCurrency(supplier.totalBalance)}</p>
          </div>
        </div>
        {/* Shipping Cost vs Stock Items - Two separate rows */}
        {supplier.stockPurchasesItems && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-gray-100">
            <div className="bg-violet-50 rounded-lg p-4 border border-violet-100">
              <p className="text-xs font-bold text-violet-600 uppercase mb-2">📦 Stock Items</p>
              <div className="space-y-1">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Total Cost</span>
                  <span className="font-bold">{formatCurrency(supplier.stockPurchasesItems.totalCost)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Paid</span>
                  <span className="font-semibold text-emerald-600">{formatCurrency(supplier.stockPurchasesItems.totalPaid)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Balance</span>
                  <span className="font-semibold text-red-600">{formatCurrency(supplier.stockPurchasesItems.balance)}</span>
                </div>
                <p className="text-[10px] text-gray-400">{supplier.stockPurchasesItems.records} purchase records</p>
              </div>
            </div>
            <div className="bg-cyan-50 rounded-lg p-4 border border-cyan-100">
              <p className="text-xs font-bold text-cyan-600 uppercase mb-2">🚚 Shipping Costs</p>
              <div className="space-y-1">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Total Cost</span>
                  <span className="font-bold">{formatCurrency(supplier.stockPurchasesShipping!.totalCost)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Paid</span>
                  <span className="font-semibold text-emerald-600">{formatCurrency(supplier.stockPurchasesShipping!.totalPaid)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">Balance</span>
                  <span className="font-semibold text-red-600">{formatCurrency(supplier.stockPurchasesShipping!.balance)}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}