'use client'

import { useState, useRef, useEffect } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Smile } from 'lucide-react'

// Comprehensive emoji sets organized by category for shop-related icons
const EMOJI_SETS: Record<string, string[]> = {
  'Shops & Retail': ['🏪', '🛒', '🛍️', '🛒', '🏬', '🏪', '🏪', '🏬', '🏗️', '🏭', '💊', '👗', '💄', '🍽️', '📱', '🔧', '📦', '🎨', '🏠', '🏢', '🏪', '🏪', '🏪'],
  'Food & Drink': ['🍕', '🍔', '🌮', '🍣', '🍜', '🍰', '🧁', '🍩', '☕', '🍵', '🥤', '🍺', '🍷', '🥛', '🍎', '🥕', '🍖', '🐟', '🧀', '🍞', '🥗', '🍦', '🍿', '🥜', '🍯', '🥚', '🍚', '🥘', '🫕', '🧈'],
  'Health & Beauty': ['💊', '🩺', '🩹', '🩻', '🧴', '🧷', '💅', '💇', '💄', '👄', '👁️', '🦷', '🩸', '🧬', '🫀', '🫁', '🧠', '🦴', '💆', '🧖', '🚿', '🛁', '🧼', '🧽'],
  'Electronics & Tech': ['📱', '💻', '🖥️', '⌨️', '🖱️', '🖨️', '📷', '📹', '🎥', '📺', '🎮', '🕹️', '🔋', '🔌', '💡', '🔦', '📡', '🛰️', '🎧', '🔊', '📟', '⏰', '📡', '🧲'],
  'Clothing & Fashion': ['👗', '👔', '👖', '👚', '🥋', '🧥', '🥼', '🦺', '🧣', '🧤', '🧦', '👒', '🎩', '🪖', '👑', '👟', '👠', '👡', '🥾', '🧢', '💍', '💎', '👜', '👛', '🧣'],
  'Services & Business': ['🔧', '🔨', '⛏️', '🛠️', '🔩', '⚙️', '🧰', '🏗️', '🏠', '🏡', '🏢', '🏭', '🏦', '🏨', '🏥', '🏫', '⛪', '🕌', '🏛️', '🏛️', '🪑', '🛋️', '🛏️', '🪟'],
  'Transport & Vehicles': ['🚗', '🚕', '🚌', '🚎', '🏎️', '🚓', '🚑', '🚒', '🚐', '🛻', '🚚', '🚛', '🚜', '🛵', '🏍️', '🚲', '🛴', '🛞', '⛽', '🚢', '✈️', '🚁', '🚀', '🛸'],
  'Nature & Animals': ['🌿', '🌱', '🌳', '🌲', '🌴', '🌵', '🌾', '🌻', '🌺', '🌸', '💐', '🌼', '🪷', '🪻', '🐾', '🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨'],
  'Objects & Symbols': ['📦', '📫', '📬', '🗑️', '🔒', '🔑', '🛡️', '⚠️', '💡', '📌', '📎', '📏', '✂️', '📄', '📋', '📁', '🗓️', '📆', '💰', '💳', '💎', '🏆', '🎖️', '🎯'],
}

// Flatten all emojis for search
const ALL_EMOJIS = Object.values(EMOJI_SETS).flat()
const UNIQUE_EMOJIS = [...new Set(ALL_EMOJIS)]

interface EmojiPickerProps {
  value: string
  onChange: (emoji: string) => void
}

export function EmojiPicker({ value, onChange }: EmojiPickerProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [activeTab, setActiveTab] = useState('Shops & Retail')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 100)
    }
  }, [open])

  const filteredEmojis = search.trim()
    ? UNIQUE_EMOJIS
    : EMOJI_SETS[activeTab] || UNIQUE_EMOJIS

  const categories = Object.keys(EMOJI_SETS)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="h-10 w-14 justify-center text-xl border border-gray-200 hover:border-sky-300 hover:bg-sky-50 bg-gray-50 shrink-0"
        >
          {value || '📦'}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0 bg-white border border-gray-200 rounded-xl shadow-lg" align="start">
        {/* Search */}
        <div className="p-2 border-b border-gray-100">
          <div className="relative">
            <Input
              ref={inputRef}
              placeholder="Search emoji..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-8 text-sm bg-gray-50 border-gray-200 pl-8 pr-8"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                ×
              </button>
            )}
            <Smile className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
          </div>
        </div>

        {/* Category Tabs - only show when not searching */}
        {!search && (
          <div className="flex gap-0.5 px-2 pt-2 overflow-x-auto">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setActiveTab(cat)}
                className={`text-[10px] px-2 py-1 rounded-full whitespace-nowrap transition-colors ${
                  activeTab === cat
                    ? 'bg-sky-100 text-sky-700 font-medium'
                    : 'text-gray-500 hover:bg-gray-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        {/* Emoji Grid */}
        <ScrollArea className="h-52">
          <div className="grid grid-cols-8 gap-0.5 p-2">
            {filteredEmojis.map((emoji, idx) => (
              <button
                key={`${emoji}-${idx}`}
                onClick={() => {
                  onChange(emoji)
                  setOpen(false)
                  setSearch('')
                }}
                className={`h-8 w-8 flex items-center justify-center rounded-md text-lg hover:bg-sky-100 transition-colors ${
                  value === emoji ? 'bg-sky-100 ring-1 ring-sky-300' : ''
                }`}
              >
                {emoji}
              </button>
            ))}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  )
}
