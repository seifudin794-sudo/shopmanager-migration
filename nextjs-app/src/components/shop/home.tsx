'use client'

import { useState } from 'react'
import { useAppStore } from '@/lib/store'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import {
  ShoppingCart,
  Pencil,
  Receipt,
  Package,
  HandCoins,
  Banknote,
  Truck,
  Scale,
  Headset,
  AlertTriangle,
  Phone,
  MessageCircle,
  Mail,
} from 'lucide-react'

// ─── Action Card Definitions ───

interface ActionCardDef {
  title: string
  description: string
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>
  color: string
  page: string | null
  permission: string
  module?: string | string[]  // shop feature module(s) required
}

const actionCards: ActionCardDef[] = [
  // Row 1
  {
    title: 'CASH SALE',
    description: 'Record new cash sale',
    icon: ShoppingCart,
    color: '#10b981',
    page: 'cash-sale',
    permission: 'create_sale',
    module: 'sales',
  },
  {
    title: 'EDIT CASH SALE',
    description: 'Modify existing sales',
    icon: Pencil,
    color: '#14b8a6',
    page: 'edit-sales',
    permission: 'view_all_sales',
    module: 'sales',
  },
  {
    title: 'EXPENSE',
    description: 'Record shop expenses',
    icon: Receipt,
    color: '#ef4444',
    page: 'expenses',
    permission: 'add_expense',
    module: 'expenses',
  },
  // Row 2
  {
    title: 'ADD STOCK',
    description: 'Add new inventory',
    icon: Package,
    color: '#f59e0b',
    page: 'stock',
    permission: 'add_product',
    module: 'stock',
  },
  {
    title: 'ADD CREDIT SALE',
    description: 'Record item and cash credit sales',
    icon: HandCoins,
    color: '#8b5cf6',
    page: 'credit-suppliers',
    permission: 'create_item_credit',
    module: ['item_credit', 'cash_credit'],
  },
  {
    title: 'STOCK PURCHASES',
    description: 'Record all your stock purchases',
    icon: Truck,
    color: '#6366f1',
    page: 'stock-purchases',
    permission: 'add_product',
    module: 'suppliers',
  },
  // Row 3
  {
    title: 'PAYMENT OF CREDIT AND SUPPLIERS',
    description: 'Process payments of credit and suppliers',
    icon: Banknote,
    color: '#3b82f6',
    page: 'payments',
    permission: 'record_item_credit_payment',
    module: ['item_credit', 'cash_credit', 'suppliers'],
  },
  {
    title: 'ACCOUNT BALANCES',
    description: 'Check all your account balances',
    icon: Scale,
    color: '#0d9488',
    page: 'account-balances',
    permission: 'view_daily_summary',
    module: 'sales',
  },
  {
    title: 'ANY PROBLEM? CONTACT US',
    description: 'Get help and support',
    icon: Headset,
    color: '#f43f5e',
    page: null,
    permission: '',
  },
]

// ─── Main Component ───

export function ShopHome() {
  const { currentShop, setShopPage, hasPermission, hasModule, hasAnyModule } = useAppStore()
  const [showContactDialog, setShowContactDialog] = useState(false)

  const visibleCards = actionCards.filter((card) => {
    if (!card.permission) return true
    // Check permission
    if (!hasPermission(card.permission)) return false
    // Check module — use hasAnyModule for array, hasModule for single string
    if (card.module) {
      if (Array.isArray(card.module)) {
        return hasAnyModule(...card.module)
      }
      return hasModule(card.module)
    }
    return true
  })

  const showSubscriptionWarning =
    currentShop?.status === 'expiring' || currentShop?.status === 'grace'

  const handleCardClick = (card: ActionCardDef) => {
    if (card.page === null) {
      setShowContactDialog(true)
      return
    }
    setShopPage(card.page as Parameters<typeof setShopPage>[0])
  }

  return (
    <div className="p-4 lg:p-6 max-w-7xl mx-auto">
      {/* Subscription Warning */}
      {showSubscriptionWarning && (
        <div className="flex items-center gap-3 p-4 bg-amber-50 border border-amber-200 rounded-xl mb-6">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
          <p className="text-sm text-amber-800">
            {currentShop?.status === 'expiring'
              ? 'Your subscription is expiring soon. Please renew to avoid service interruption.'
              : 'Your subscription has expired. You are in the grace period. Renew now to restore full access.'}
          </p>
        </div>
      )}

      {/* Quick Action Cards - 3x3 Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {visibleCards.map((card) => {
          const Icon = card.icon
          return (
            <Card
              key={card.title}
              className="bg-white shadow-sm rounded-xl border-0 cursor-pointer transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5 overflow-hidden"
              style={{
                borderTop: `3px solid ${card.color}`,
              }}
              onClick={() => handleCardClick(card)}
            >
              <CardContent className="p-2.5 flex flex-col items-center text-center gap-1.5">
                <div
                  className="p-2.5 rounded-xl shrink-0"
                  style={{ backgroundColor: `${card.color}15` }}
                >
                  <Icon className="h-5 w-5" style={{ color: card.color }} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-gray-800 text-[11px] tracking-wide leading-tight">{card.title}</h3>
                  <p className="text-[9px] text-gray-400 mt-0.5 leading-relaxed">{card.description}</p>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* Contact Us Dialog */}
      <Dialog open={showContactDialog} onOpenChange={setShowContactDialog}>
        <DialogContent className="sm:max-w-lg p-0 overflow-hidden rounded-2xl">
          {/* Horizontal Gradient Header */}
          <div className="bg-gradient-to-r from-[#f43f5e] to-[#e11d48] px-5 py-4 text-white">
            <DialogHeader>
              <DialogTitle className="text-lg font-bold flex items-center gap-2 text-white">
                <Headset className="h-5 w-5" />
                Need Help? Contact Us
              </DialogTitle>
              <DialogDescription className="text-rose-100 text-xs">
                We're here to help. Reach out through any of the channels below.
              </DialogDescription>
            </DialogHeader>
          </div>

          {/* Contact Sections - Horizontal Layout */}
          <div className="p-5 space-y-3">
            {/* Call Us Section */}
            <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-xl border border-blue-100">
              <div className="p-2 bg-blue-100 rounded-lg shrink-0">
                <Phone className="h-5 w-5 text-blue-600" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-semibold text-blue-600 uppercase tracking-wide">Call Us</p>
                <a
                  href="tel:+254720830177"
                  className="text-sm font-bold text-gray-900 hover:text-blue-600 transition-colors"
                >
                  +254 720 830 177
                </a>
              </div>
              <Button asChild size="sm" className="bg-blue-600 hover:bg-blue-700 font-semibold shrink-0">
                <a href="tel:+254720830177">Call</a>
              </Button>
            </div>

            {/* WhatsApp Section */}
            <div className="flex items-center gap-3 p-3 bg-emerald-50 rounded-xl border border-emerald-100">
              <div className="p-2 bg-emerald-100 rounded-lg shrink-0">
                <MessageCircle className="h-5 w-5 text-emerald-600" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-semibold text-emerald-600 uppercase tracking-wide">WhatsApp</p>
                <a
                  href="https://wa.link/lk9vr7"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-bold text-gray-900 hover:text-emerald-600 transition-colors"
                >
                  Chat on WhatsApp
                </a>
              </div>
              <Button asChild size="sm" className="bg-emerald-600 hover:bg-emerald-700 font-semibold shrink-0">
                <a href="https://wa.link/lk9vr7" target="_blank" rel="noopener noreferrer">Open</a>
              </Button>
            </div>

            {/* WhatsApp QR Code Section - Horizontal */}
            <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl border border-gray-200">
              <img
                src="https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=https://wa.link/lk9vr7"
                alt="WhatsApp QR Code"
                className="w-20 h-20 rounded-xl border border-gray-200 shrink-0"
                width={80}
                height={80}
              />
              <p className="text-xs text-gray-500 leading-relaxed">
                📱 Scan QR code with your phone camera to chat with us on WhatsApp
              </p>
            </div>

            {/* Email Section */}
            <div className="flex items-center gap-3 p-3 bg-rose-50 rounded-xl border border-rose-100">
              <div className="p-2 bg-rose-100 rounded-lg shrink-0">
                <Mail className="h-5 w-5 text-rose-600" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-semibold text-rose-600 uppercase tracking-wide">Email</p>
                <a
                  href="mailto:seit@example.com"
                  className="text-sm font-bold text-gray-900 hover:text-rose-600 transition-colors"
                >
                  seit@example.com
                </a>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
