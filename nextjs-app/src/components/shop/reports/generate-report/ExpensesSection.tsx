'use client'

import { formatCurrency } from '@/lib/auth'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
import { Bar, BarChart, Cell, XAxis, YAxis, CartesianGrid } from 'recharts'
import { TrendingDown } from 'lucide-react'
import type { ReportPreview } from './types'

interface ExpensesSectionProps {
  expenses: NonNullable<ReportPreview['expenses']>
  expenseBreakdownData: { name: string; value: number; fill: string }[]
  expenseChartConfig: ChartConfig
}

export function ExpensesSection({ expenses, expenseBreakdownData, expenseChartConfig }: ExpensesSectionProps) {
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <div className="h-3 w-3 rounded-full bg-[#ef4444]" />
          <TrendingDown className="h-4 w-4 text-[#ef4444]" />
          Expense Summary
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-[#ef4444]/5 rounded-lg p-3 border-l-3 border-[#ef4444]">
            <p className="text-xs text-muted-foreground">Total Expenses</p>
            <p className="text-lg font-bold text-[#ef4444]">{formatCurrency(expenses.totalExpenses)}</p>
          </div>
          <div className="bg-[#f59e0b]/5 rounded-lg p-3 border-l-3 border-[#f59e0b]">
            <p className="text-xs text-muted-foreground">Entries</p>
            <p className="text-lg font-bold">{expenses.totalEntries}</p>
          </div>
        </div>

        {expenseBreakdownData.length > 0 && (
          <ChartContainer config={expenseChartConfig} className="h-[250px] w-full">
            <BarChart data={expenseBreakdownData}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="name" fontSize={10} tickLine={false} axisLine={false} />
              <YAxis fontSize={10} tickLine={false} axisLine={false} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                {expenseBreakdownData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}