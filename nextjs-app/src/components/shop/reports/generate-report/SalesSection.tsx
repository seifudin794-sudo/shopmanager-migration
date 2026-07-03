'use client'

import { formatCurrency } from '@/lib/auth'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent, ChartLegend, ChartLegendContent } from '@/components/ui/chart'
import { Bar, BarChart, Pie, PieChart, Cell, XAxis, YAxis, CartesianGrid } from 'recharts'
import {
  TrendingUp,
  ShoppingCart,
  Banknote,
  CreditCard,
  AlertTriangle,
} from 'lucide-react'
import type { ReportPreview } from './types'

interface SalesSectionProps {
  sales: NonNullable<ReportPreview['sales']>
  salesPaymentData: { name: string; value: number }[]
  salesPaymentChartConfig: ChartConfig
  bestSellingData: { name: string; revenue: number; quantity: number }[]
  bestSellingChartConfig: ChartConfig
}

export function SalesSection({ sales, salesPaymentData, salesPaymentChartConfig, bestSellingData, bestSellingChartConfig }: SalesSectionProps) {
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <div className="h-3 w-3 rounded-full bg-[#10b981]" />
          <TrendingUp className="h-4 w-4 text-[#10b981]" />
          Sales Summary
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* BIG Total Card */}
        <div className="bg-gradient-to-br from-[#10b981] to-[#059669] rounded-xl p-5 text-white shadow-lg">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-emerald-100 text-sm font-medium">Total Sales Revenue</p>
              <p className="text-3xl font-black mt-1">{formatCurrency(sales.totalRevenue)}</p>
              <p className="text-emerald-200 text-xs mt-1">{sales.totalTransactions} transactions</p>
            </div>
            <div className="h-16 w-16 rounded-full bg-white/10 flex items-center justify-center">
              <ShoppingCart className="h-8 w-8 text-white" />
            </div>
          </div>
        </div>

        {/* Cash Sale vs Credit Sale Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Cash Sale Card */}
          <Card className="border-2 border-emerald-200 shadow-sm overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-50 to-emerald-100/50 px-4 py-3">
              <div className="flex items-center gap-2">
                <Banknote className="h-4 w-4 text-emerald-600" />
                <h4 className="text-sm font-bold text-emerald-800">Cash Sales</h4>
              </div>
            </div>
            <CardContent className="p-4">
              <p className="text-2xl font-extrabold text-emerald-700">{formatCurrency(sales.cashTotal)}</p>
              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-gray-500">Cash (Physical)</span>
                  <span className="font-bold text-gray-800">{formatCurrency(sales.cashTotal)}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-gray-500">M-Pesa</span>
                  <span className="font-bold text-gray-800">{formatCurrency(sales.mpesaTotal)}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-gray-500">Bank</span>
                  <span className="font-bold text-gray-800">{formatCurrency(sales.bankTotal)}</span>
                </div>
              </div>
              {/* Payment Method Legend */}
              <div className="mt-3 pt-3 border-t border-gray-100">
                <p className="text-[10px] font-bold text-gray-400 uppercase mb-1.5">Payment Methods</p>
                <div className="flex gap-2 flex-wrap">
                  {sales.cashTotal > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Cash
                    </span>
                  )}
                  {sales.mpesaTotal > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-[10px] font-bold">
                      <span className="h-1.5 w-1.5 rounded-full bg-green-500" /> M-Pesa
                    </span>
                  )}
                  {sales.bankTotal > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-100 text-teal-700 text-[10px] font-bold">
                      <span className="h-1.5 w-1.5 rounded-full bg-teal-500" /> Bank
                    </span>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Credit Sale Card */}
          <Card className="border-2 border-amber-200 shadow-sm overflow-hidden">
            <div className="bg-gradient-to-r from-amber-50 to-amber-100/50 px-4 py-3">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-amber-600" />
                <h4 className="text-sm font-bold text-amber-800">Credit Sales</h4>
              </div>
            </div>
            <CardContent className="p-4">
              <p className="text-2xl font-extrabold text-amber-700">{formatCurrency(sales.creditSaleTotal || 0)}</p>
              <p className="text-xs text-gray-500 mt-1">{sales.creditSaleCount || 0} credit transactions</p>
              <div className="mt-3 pt-3 border-t border-gray-100">
                <div className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3 w-3 text-amber-500" />
                  <p className="text-[10px] text-amber-600 font-medium">Outstanding balance to collect</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {salesPaymentData.length > 0 && (
            <ChartContainer config={salesPaymentChartConfig} className="h-[250px] w-full">
              <PieChart>
                <ChartTooltip content={<ChartTooltipContent />} />
                <Pie data={salesPaymentData} cx="50%" cy="50%" innerRadius={50} outerRadius={85} dataKey="value" nameKey="name" strokeWidth={2} stroke="#fff">
                  {salesPaymentData.map((_, idx) => (
                    <Cell key={idx} fill={['#10b981', '#3b82f6', '#8b5cf6'][idx]} />
                  ))}
                </Pie>
                <ChartLegend content={<ChartLegendContent />} />
              </PieChart>
            </ChartContainer>
          )}

          {bestSellingData.length > 0 && (
            <ChartContainer config={bestSellingChartConfig} className="h-[250px] w-full">
              <BarChart data={bestSellingData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" fontSize={10} tickLine={false} axisLine={false} />
                <YAxis fontSize={10} tickLine={false} axisLine={false} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="revenue" fill="var(--color-revenue)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ChartContainer>
          )}
        </div>
      </CardContent>
    </Card>
  )
}