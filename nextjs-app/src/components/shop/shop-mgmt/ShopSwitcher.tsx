import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Building2, MapPin, RefreshCw } from 'lucide-react'

interface ShopSwitcherProps {
  myShops: any[]
  currentShop: any
  switching: boolean
  handleShopSwitch: (shopId: string) => void
}

export function ShopSwitcher({ myShops, currentShop, switching, handleShopSwitch }: ShopSwitcherProps) {
  return (
    <Card className="shadow-sm rounded-xl border-2 border-[#e94560]/20 dark:border-[#e94560]/30 bg-gradient-to-r from-[#e94560]/[0.03] to-orange-500/[0.03] dark:from-[#e94560]/[0.06] dark:to-orange-500/[0.06]">
      <CardContent className="p-4 lg:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          {/* Left: Icon + label */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center justify-center h-12 w-12 rounded-xl bg-[#e94560]/10">
              <Building2 className="h-6 w-6 text-[#e94560]" />
            </div>
            <div>
              <Label className="text-sm font-semibold text-gray-900 dark:text-white">Select Shop</Label>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {myShops.length} {myShops.length === 1 ? 'shop' : 'shops'} available
              </p>
            </div>
          </div>

          {/* Right: Dropdown */}
          <div className="flex-1 min-w-0">
            {switching ? (
              <div className="flex items-center gap-2 h-11 px-4 rounded-xl bg-[#e94560]/5 border border-[#e94560]/20">
                <RefreshCw className="h-4 w-4 text-[#e94560] animate-spin" />
                <span className="text-sm text-[#e94560] font-medium">Switching...</span>
              </div>
            ) : (
              <Select
                value={currentShop?.id || ''}
                onValueChange={handleShopSwitch}
              >
                <SelectTrigger className="h-11 rounded-xl bg-white dark:bg-white/5 border-gray-200 dark:border-white/10 font-semibold text-gray-900 dark:text-white hover:border-[#e94560]/40 dark:hover:border-[#e94560]/40 transition-colors">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-[#e94560] shrink-0" />
                    <SelectValue placeholder="Choose a shop" />
                  </div>
                </SelectTrigger>
                <SelectContent className="rounded-xl max-h-64">
                  <SelectGroup>
                    <SelectLabel className="text-xs font-medium text-gray-400 px-3 py-1.5">
                      Your Shops ({myShops.length})
                    </SelectLabel>
                    {myShops.map((shop) => (
                      <SelectItem
                        key={shop.id}
                        value={shop.id}
                        className="rounded-lg mx-1 my-0.5 py-2.5 cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          <Building2 className="h-4 w-4 text-gray-400 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <span className="font-semibold truncate block">{shop.name}</span>
                            <span className="text-xs text-gray-500 dark:text-gray-400 truncate block">
                              {[shop.city, shop.location].filter(Boolean).join(', ') || shop.category || 'No location'}
                            </span>
                          </div>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
          </div>
        </div>

        {/* Current shop info strip */}
        {currentShop && (
          <div className="mt-3 pt-3 border-t border-gray-200/50 dark:border-white/5 flex items-center gap-4 flex-wrap text-sm">
            <span className="flex items-center gap-1.5 text-gray-600 dark:text-gray-300">
              <MapPin className="h-3.5 w-3.5 text-[#e94560]" />
              {[currentShop.city, currentShop.location].filter(Boolean).join(', ') || 'No location set'}
            </span>
            {currentShop.category && (
              <span className="text-gray-400 dark:text-gray-500">• {currentShop.category}</span>
            )}
            {currentShop.currency && (
              <span className="text-gray-400 dark:text-gray-500">• {currentShop.currency}</span>
            )}
            <Badge className="bg-[#e94560]/10 text-[#e94560] hover:bg-[#e94560]/15 text-xs font-medium px-2 py-0.5 rounded-full ml-auto">
              Active
            </Badge>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
