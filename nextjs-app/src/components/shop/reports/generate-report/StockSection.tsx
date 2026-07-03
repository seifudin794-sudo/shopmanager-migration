'use client'

import { formatCurrency } from '@/lib/auth'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Package } from 'lucide-react'
import type { ReportPreview } from './types'

interface StockSectionProps {
  stock: NonNullable<ReportPreview['stock']>
}

export function StockSection({ stock }: StockSectionProps) {
  return (
    <>
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <div className="h-3 w-3 rounded-full bg-[#8b5cf6]" />
            <Package className="h-4 w-4 text-[#8b5cf6]" />
            Stock Summary
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#8b5cf6]/5 rounded-lg p-3 border-l-3 border-[#8b5cf6]">
              <p className="text-xs text-muted-foreground">Total Items</p>
              <p className="text-lg font-bold">{stock.totalItems}</p>
            </div>
            <div className="bg-[#06b6d4]/5 rounded-lg p-3 border-l-3 border-[#06b6d4]">
              <p className="text-xs text-muted-foreground">Total Quantity</p>
              <p className="text-lg font-bold">{stock.totalQuantity}</p>
            </div>
            <div className="bg-[#10b981]/5 rounded-lg p-3 border-l-3 border-[#10b981]">
              <p className="text-xs text-muted-foreground">Stock Value</p>
              <p className="text-lg font-bold">{formatCurrency(stock.totalStockValue)}</p>
            </div>
            <div className="bg-[#ef4444]/5 rounded-lg p-3 border-l-3 border-[#ef4444]">
              <p className="text-xs text-muted-foreground">Low Stock</p>
              <p className="text-lg font-bold text-[#ef4444]">{stock.lowStockCount}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Sale Value & Estimated Profit */}
      <div className="grid grid-cols-2 gap-3">
        <Card className="border-0 shadow-sm bg-emerald-50">
          <CardContent className="p-4">
            <p className="text-xs font-bold text-emerald-600 uppercase">Sale Value</p>
            <p className="text-xl font-extrabold text-emerald-700">{formatCurrency(stock.totalRetailValue)}</p>
            <p className="text-[10px] text-gray-500">Selling Price × Quantity</p>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm bg-teal-50">
          <CardContent className="p-4">
            <p className="text-xs font-bold text-teal-600 uppercase">Estimated Profit</p>
            <p className="text-xl font-extrabold text-teal-700">{formatCurrency((stock.totalRetailValue || 0) - (stock.totalStockValue || 0))}</p>
            <p className="text-[10px] text-gray-500">Sale Value - Stock Value</p>
          </CardContent>
        </Card>
      </div>
    </>
  )
}