import type { RefObject } from 'react'
import type { ShopUser } from '@/lib/types'
import { periodOptions, periodLabels } from '@/lib/date-utils'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { Search, ChevronDown, RotateCcw } from 'lucide-react'

interface SalesFiltersProps {
  selectedPeriod: string
  periodDropdownOpen: boolean
  customDateFrom: string
  customDateTo: string
  paymentFilter: string
  postedByFilter: string
  itemFilter: string
  search: string
  shopUsers: ShopUser[]
  uniqueItems: string[]
  hasActiveFilters: boolean
  periodDropdownRef: RefObject<HTMLDivElement | null>
  setSelectedPeriod: (v: any) => void
  setPeriodDropdownOpen: (v: boolean) => void
  setCustomDateFrom: (v: string) => void
  setCustomDateTo: (v: string) => void
  setPaymentFilter: (v: string) => void
  setPostedByFilter: (v: string) => void
  setItemFilter: (v: string) => void
  setSearch: (v: string) => void
  clearFilters: () => void
}

export function SalesFilters({
  selectedPeriod,
  periodDropdownOpen,
  customDateFrom,
  customDateTo,
  paymentFilter,
  postedByFilter,
  itemFilter,
  search,
  shopUsers,
  uniqueItems,
  hasActiveFilters,
  periodDropdownRef,
  setSelectedPeriod,
  setPeriodDropdownOpen,
  setCustomDateFrom,
  setCustomDateTo,
  setPaymentFilter,
  setPostedByFilter,
  setItemFilter,
  setSearch,
  clearFilters,
}: SalesFiltersProps) {
  return (
    <Card className="border-2 border-gray-200 shadow-sm">
      <CardContent className="p-4 space-y-3">
        {/* 4 Filter dropdowns in a row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {/* PERIOD dropdown (custom clickable button) */}
          <div className="relative" ref={periodDropdownRef}>
            <Label className="text-[11px] font-extrabold text-gray-900 uppercase tracking-wider mb-1 block">PERIOD</Label>
            <button
              type="button"
              onClick={() => setPeriodDropdownOpen(!periodDropdownOpen)}
              className={`flex items-center justify-between w-full rounded-md border-2 bg-white px-3 py-2 text-sm font-semibold transition-colors ${
                selectedPeriod === 'this_month'
                  ? 'border-gray-300 text-gray-900 hover:border-gray-400'
                  : 'border-amber-400 text-amber-700 hover:border-amber-500 bg-amber-50/50'
              }`}
            >
              <span className="truncate">{periodLabels[selectedPeriod as keyof typeof periodLabels]}</span>
              <ChevronDown className="h-4 w-4 opacity-60 shrink-0 ml-1" />
            </button>
            {periodDropdownOpen && (
              <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover text-popover-foreground shadow-md">
                <div className="p-1 max-h-64 overflow-y-auto">
                  {periodOptions.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        setSelectedPeriod(opt)
                        if (opt !== 'custom') setPeriodDropdownOpen(false)
                      }}
                      className={`w-full text-left px-3 py-2 text-sm rounded-sm hover:bg-accent hover:text-accent-foreground ${selectedPeriod === opt ? 'bg-accent text-accent-foreground font-medium' : ''}`}
                    >
                      {periodLabels[opt]}
                    </button>
                  ))}
                </div>
                {selectedPeriod === 'custom' && (
                  <div className="p-3 border-t-2 border-gray-200 space-y-2 bg-gray-50">
                    <div>
                      <Label className="text-[10px] font-bold text-gray-700 uppercase">Date From</Label>
                      <Input type="date" value={customDateFrom} onChange={(e) => setCustomDateFrom(e.target.value)} className="h-9 text-sm font-semibold border-2 border-gray-300 focus:border-amber-500" />
                    </div>
                    <div>
                      <Label className="text-[10px] font-bold text-gray-700 uppercase">Date To</Label>
                      <Input type="date" value={customDateTo} onChange={(e) => setCustomDateTo(e.target.value)} className="h-9 text-sm font-semibold border-2 border-gray-300 focus:border-amber-500" />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ITEMS dropdown */}
          <div>
            <Label className="text-[11px] font-extrabold text-gray-900 uppercase tracking-wider mb-1 block">ITEMS</Label>
            <Select value={itemFilter} onValueChange={setItemFilter}>
              <SelectTrigger className={`h-9 border-2 font-semibold ${itemFilter !== 'all' ? 'border-blue-400 text-blue-700 bg-blue-50/50' : 'border-gray-300 text-gray-900'}`}>
                <SelectValue placeholder="All Items" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Items</SelectItem>
                {uniqueItems.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* PAYMENT dropdown */}
          <div>
            <Label className="text-[11px] font-extrabold text-gray-900 uppercase tracking-wider mb-1 block">PAYMENT</Label>
            <Select value={paymentFilter} onValueChange={setPaymentFilter}>
              <SelectTrigger className={`h-9 border-2 font-semibold ${paymentFilter !== 'all' ? 'border-emerald-400 text-emerald-700 bg-emerald-50/50' : 'border-gray-300 text-gray-900'}`}>
                <SelectValue placeholder="All Modes" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Modes</SelectItem>
                <SelectItem value="cash">Cash</SelectItem>
                <SelectItem value="mpesa">M-Pesa</SelectItem>
                <SelectItem value="bank">Bank</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* POSTED BY dropdown */}
          <div>
            <Label className="text-[11px] font-extrabold text-gray-900 uppercase tracking-wider mb-1 block">POSTED BY</Label>
            <Select value={postedByFilter} onValueChange={setPostedByFilter}>
              <SelectTrigger className={`h-9 border-2 font-semibold ${postedByFilter !== 'all' ? 'border-purple-400 text-purple-700 bg-purple-50/50' : 'border-gray-300 text-gray-900'}`}>
                <SelectValue placeholder="All Users" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Users</SelectItem>
                {shopUsers.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.fullName || u.username}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Search row */}
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <Input
              placeholder="Search by item name or receipt #..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 border-2 border-gray-300 font-medium focus:border-[#e94560] focus:ring-[#e94560]"
            />
          </div>
          {hasActiveFilters && (
            <Button variant="outline" size="sm" onClick={clearFilters} className="border-2 border-red-300 text-red-600 hover:bg-red-50 hover:text-red-700 font-semibold">
              <RotateCcw className="h-4 w-4 mr-1" /> Clear
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}