'use client'

import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Calendar, ChevronDown } from 'lucide-react'
import { periodOptions, periodLabels, type PeriodOption } from '@/lib/date-utils'

interface PeriodFilterProps {
  selected: PeriodOption
  onChange: (v: PeriodOption) => void
  dropdownOpen: boolean
  setDropdownOpen: (v: boolean) => void
  dropdownRef: React.RefObject<HTMLDivElement | null>
  customFrom: string
  customTo: string
  setCustomFrom: (v: string) => void
  setCustomTo: (v: string) => void
}

export function PeriodFilter({
  selected, onChange,
  dropdownOpen, setDropdownOpen,
  dropdownRef,
  customFrom, customTo, setCustomFrom, setCustomTo,
}: PeriodFilterProps) {
  return (
    <div className="relative" ref={dropdownRef}>
      <Label className="text-xs font-bold text-blue-700 mb-1 block flex items-center gap-1"><Calendar className="h-3 w-3" /> PERIOD</Label>
      <button
        type="button"
        onClick={() => setDropdownOpen(!dropdownOpen)}
        className="flex items-center justify-between w-full rounded-md border-2 border-blue-300 bg-blue-50/50 px-3 py-2 text-sm font-bold text-blue-900 hover:bg-blue-100/50"
      >
        <span className="truncate">{periodLabels[selected]}</span>
        <ChevronDown className="h-4 w-4 opacity-50 shrink-0 ml-1" />
      </button>
      {dropdownOpen && (
        <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover text-popover-foreground shadow-md">
          <div className="p-1 max-h-64 overflow-y-auto">
            {periodOptions.map((opt) => (
              <button key={opt} type="button" onClick={() => { onChange(opt); if (opt !== 'custom') setDropdownOpen(false) }} className={`w-full text-left px-3 py-2 text-sm rounded-sm hover:bg-accent hover:text-accent-foreground ${selected === opt ? 'bg-accent text-accent-foreground font-medium' : ''}`}>
                {periodLabels[opt]}
              </button>
            ))}
          </div>
          {selected === 'custom' && (
            <div className="p-3 border-t space-y-2">
              <div><Label className="text-xs">Date From</Label><Input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="h-8 text-sm" /></div>
              <div><Label className="text-xs">Date To</Label><Input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="h-8 text-sm" /></div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}