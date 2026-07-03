import type { SaleRecord } from './types'
import { borderByMode, modeBadge, modeIcon, modeLabel } from './types'
import { formatCurrency, formatDate } from '@/lib/auth'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Separator } from '@/components/ui/separator'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { Receipt, Calendar, Printer, Pencil, Trash2, History } from 'lucide-react'

interface SalesTableProps {
  filtered: SaleRecord[]
  loading: boolean
  totalSales: number
  canEdit: boolean
  canDelete: boolean
  onPrint: (sale: SaleRecord) => void
  onEdit: (sale: SaleRecord) => void
  onDelete: (sale: SaleRecord) => void
  onHistory: (sale: SaleRecord) => void
}

export function SalesTable({
  filtered,
  loading,
  totalSales,
  canEdit,
  canDelete,
  onPrint,
  onEdit,
  onDelete,
  onHistory,
}: SalesTableProps) {
  return (
    <Card className="border-0 shadow-sm overflow-hidden">
      {/* Dark blue header bar */}
      <div className="bg-[#1a1a2e] text-white px-4 py-3 flex items-center justify-between">
        <span className="text-sm font-medium flex items-center gap-2">
          <Receipt className="h-4 w-4" />
          {filtered.length} Record{filtered.length !== 1 ? 's' : ''}
        </span>
        <span className="text-sm font-bold">{formatCurrency(totalSales)}</span>
      </div>

      <CardContent className="p-0">
        {loading ? (
          <div className="p-4 space-y-3">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <Receipt className="h-12 w-12 mx-auto mb-3 opacity-30" />
            <p className="font-medium">No sales records found</p>
            <p className="text-sm mt-1">Try adjusting your search or filters</p>
          </div>
        ) : (
          <div className="max-h-[500px] overflow-y-auto">
            {/* Mobile card view */}
            <div className="sm:hidden space-y-2 p-3">
              {filtered.map((sale) => (
                <div
                  key={sale.id}
                  className={`rounded-lg shadow-sm border-l-4 ${borderByMode[sale.paymentMode] || 'border-l-gray-400'} bg-white p-3`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-gray-900 truncate">{sale.itemName}</span>
                        {(sale.editCount ?? 0) > 0 && (
                          <Badge className="bg-amber-100 text-amber-700 text-[10px] h-5">edited</Badge>
                        )}
                        <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-medium ${modeBadge[sale.paymentMode] || 'bg-gray-100 text-gray-700'}`}>
                          {modeIcon[sale.paymentMode]}
                          {modeLabel[sale.paymentMode] || sale.paymentMode}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground flex-wrap">
                        <span className="flex items-center gap-1"><Receipt className="h-3 w-3" />{sale.receiptNo}</span>
                        <span>Qty: {sale.quantity}</span>
                        <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{formatDate(sale.date)}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-bold text-sm text-gray-900">{formatCurrency(sale.totalPrice)}</div>
                      <div className="text-[10px] text-muted-foreground">by {sale.soldByName}</div>
                    </div>
                  </div>
                  <Separator className="my-2" />
                  <div className="flex gap-1 justify-end">
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onPrint(sale)} title="Print">
                      <Printer className="h-3.5 w-3.5" />
                    </Button>
                    {canEdit && (
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-blue-600 hover:text-blue-800" onClick={() => onEdit(sale)} title="Edit">
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    {canDelete && (
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-700" onClick={() => onDelete(sale)} title="Delete">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-amber-600 hover:text-amber-800" onClick={() => onHistory(sale)} title="History">
                      <History className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table view */}
            <div className="hidden sm:block">
              <Table>
                <TableHeader>
                  <TableRow className="bg-gray-50 hover:bg-gray-50">
                    <TableHead className="text-xs font-semibold">DATE</TableHead>
                    <TableHead className="text-xs font-semibold">RECEIPT#</TableHead>
                    <TableHead className="text-xs font-semibold">ITEM</TableHead>
                    <TableHead className="text-xs font-semibold text-center">QTY</TableHead>
                    <TableHead className="text-xs font-semibold text-right">EACH (KSh)</TableHead>
                    <TableHead className="text-xs font-semibold text-right">TOTAL (KSh)</TableHead>
                    <TableHead className="text-xs font-semibold">PAYMENT</TableHead>
                    <TableHead className="text-xs font-semibold">POSTED BY</TableHead>
                    <TableHead className="text-xs font-semibold text-center">ACTIONS</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((sale) => (
                    <TableRow key={sale.id} className={`border-l-4 ${borderByMode[sale.paymentMode] || 'border-l-gray-400'}`}>
                      <TableCell className="text-xs">{formatDate(sale.date)}</TableCell>
                      <TableCell className="text-xs font-mono">{sale.receiptNo}</TableCell>
                      <TableCell className="text-xs">
                        <div className="flex items-center gap-2">
                          <span className="truncate max-w-[150px]">{sale.itemName}</span>
                          {(sale.editCount ?? 0) > 0 && (
                            <Badge className="bg-amber-100 text-amber-700 text-[10px] h-5 shrink-0">edited</Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-center">{sale.quantity}</TableCell>
                      <TableCell className="text-xs text-right">{formatCurrency(sale.unitPrice)}</TableCell>
                      <TableCell className="text-xs text-right font-semibold">{formatCurrency(sale.totalPrice)}</TableCell>
                      <TableCell className="text-xs">
                        <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-medium ${modeBadge[sale.paymentMode] || 'bg-gray-100 text-gray-700'}`}>
                          {modeIcon[sale.paymentMode]}
                          {modeLabel[sale.paymentMode] || sale.paymentMode}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs">{sale.soldByName}</TableCell>
                      <TableCell className="text-xs">
                        <div className="flex gap-0.5 justify-center">
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onPrint(sale)} title="Print">
                            <Printer className="h-3.5 w-3.5" />
                          </Button>
                          {canEdit && (
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-blue-600 hover:text-blue-800" onClick={() => onEdit(sale)} title="Edit">
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {canDelete && (
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-700" onClick={() => onDelete(sale)} title="Delete">
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-amber-600 hover:text-amber-800" onClick={() => onHistory(sale)} title="History">
                            <History className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}