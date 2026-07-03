'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { useAppStore } from '@/lib/store'
import { formatCurrency } from '@/lib/auth'
import type { AccountBalances } from '@/lib/types'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import {
  ShoppingCart,
  Search,
  Plus,
  Trash2,
  Printer,
  Save,
  X,
  Package,
  Download,
  Banknote,
  CreditCard,
  Building2,
  FileText,
  ArrowLeft,
  Pencil,
  Check,
} from 'lucide-react'
import { generateReceiptPdf } from '@/lib/pdf-utils'
import { toast } from 'sonner'

/* ─── Types ─── */

interface StockItem {
  id: string
  name: string
  buyingPrice: number
  sellingPrice: number
  quantity: number
  threshold: number
}

interface CartItem {
  stockId: string
  name: string
  unitPrice: number
  quantity: number
  totalPrice: number
}

type ReceiptSize = '58mm' | '80mm'

/* ─── Helpers ─── */

const borderByMode: Record<string, string> = {
  cash: 'border-l-green-500',
  mpesa: 'border-l-blue-500',
  bank: 'border-l-purple-500',
}

const modeBadge: Record<string, string> = {
  cash: 'bg-green-100 text-green-700',
  mpesa: 'bg-blue-100 text-blue-700',
  bank: 'bg-purple-100 text-purple-700',
}

const modeIcon: Record<string, React.ReactNode> = {
  cash: <Banknote className="h-3.5 w-3.5" />,
  mpesa: <CreditCard className="h-3.5 w-3.5" />,
  bank: <Building2 className="h-3.5 w-3.5" />,
}

const modeLabel: Record<string, string> = {
  cash: 'Cash',
  mpesa: 'M-Pesa',
  bank: 'Bank',
}

/* ═══════════════════════════════════════════════════════════════════════ */

export function CashSale() {
  const { currentShop, hasPermission, user, setShopPage } = useAppStore()
  const shopId = currentShop?.id || user?.shopId

  const [stockItems, setStockItems] = useState<StockItem[]>([])
  const [accountBalances, setAccountBalances] = useState<AccountBalances | null>(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [showDropdown, setShowDropdown] = useState(false)
  const [selectedItem, setSelectedItem] = useState<StockItem | null>(null)
  const [qty, setQty] = useState<string>('')
  const [manualTotal, setManualTotal] = useState<string>('')

  // Edit popup
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [editIndex, setEditIndex] = useState<number | null>(null)
  const [editQty, setEditQty] = useState<string>('')
  const [editTotal, setEditTotal] = useState<string>('')

  // Cart & payment
  const [cart, setCart] = useState<CartItem[]>([])
  const [paymentMode, setPaymentMode] = useState<string>('cash')
  const [saving, setSaving] = useState(false)
  const [confirmSave, setConfirmSave] = useState(false)
  const [pendingPrint, setPendingPrint] = useState(false)

  // Receipt state
  const [showReceipt, setShowReceipt] = useState(false)
  const [lastReceiptNo, setLastReceiptNo] = useState('')
  const [savedCart, setSavedCart] = useState<CartItem[]>([])
  const [savedGrandTotal, setSavedGrandTotal] = useState(0)
  const [savedPaymentMode, setSavedPaymentMode] = useState('cash')
  const [receiptSize, setReceiptSize] = useState<ReceiptSize>('80mm')

  const dropdownRef = useRef<HTMLDivElement>(null)

  const canSell = hasPermission('create_sale')

  /* ─── Fetch stock + account balances ─── */

  const fetchStock = useCallback(async () => {
    if (!shopId) return
    try {
      const res = await fetch(`/api/shop/stock?shopId=${shopId}`)
      if (res.ok) {
        const json = await res.json()
        setStockItems(json.data || json.stock || json || [])
      }
    } catch {
      // error
    } finally {
      setLoading(false)
    }
  }, [shopId])

  const fetchBalances = useCallback(async () => {
    if (!shopId) return
    try {
      const res = await fetch(`/api/shop/accounts-balances?shopId=${shopId}`)
      if (res.ok) {
        const json = await res.json()
        setAccountBalances(json.data || null)
      }
    } catch {
      // error
    }
  }, [shopId])

  useEffect(() => {
    fetchStock()
    fetchBalances()
  }, [fetchStock, fetchBalances])

  // shop-refresh listener
  useEffect(() => {
    const handler = () => { fetchStock(); fetchBalances() }
    window.addEventListener('shop-refresh', handler)
    return () => window.removeEventListener('shop-refresh', handler)
  }, [fetchStock, fetchBalances])

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const filteredStock = stockItems.filter((item) =>
    item.name.toLowerCase().includes(search.toLowerCase())
  )

  /* ─── Select item from dropdown ─── */

  const handleSelectItem = (item: StockItem) => {
    setSelectedItem(item)
    setSearch(item.name)
    setShowDropdown(false)
  }

  const handleClearSelection = () => {
    setSelectedItem(null)
    setSearch('')
    setShowDropdown(false)
  }

  /* ─── Add to Cart ─── */

  const handleAddToCart = () => {
    if (!selectedItem) {
      toast.error('Please select an item from the dropdown')
      return
    }
    const q = parseInt(qty) || 0
    if (q <= 0) {
      toast.error('Quantity must be at least 1')
      return
    }
    const total = parseFloat(manualTotal) || 0
    if (total <= 0) {
      toast.error('Total price must be greater than 0')
      return
    }

    const unitPrice = total / q // Manual total, derive unit price

    // Check if item already in cart — merge if so
    const existingIndex = cart.findIndex((c) => c.stockId === selectedItem.id)
    if (existingIndex >= 0) {
      const updated = [...cart]
      updated[existingIndex] = {
        ...updated[existingIndex],
        quantity: updated[existingIndex].quantity + q,
        totalPrice: updated[existingIndex].totalPrice + total,
        unitPrice: (updated[existingIndex].totalPrice + total) / (updated[existingIndex].quantity + q),
      }
      setCart(updated)
    } else {
      setCart([...cart, { stockId: selectedItem.id, name: selectedItem.name, unitPrice, quantity: q, totalPrice: total }])
    }

    // Reset form
    setSelectedItem(null)
    setSearch('')
    setQty('')
    setManualTotal('')
    toast.success('Item added to sale')
  }

  /* ─── Enter key handler ─── */

  const handleFormKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleAddToCart()
    }
  }

  /* ─── Cart operations ─── */

  const removeFromCart = (index: number) => {
    setCart(cart.filter((_, i) => i !== index))
  }

  const openEditDialog = (index: number) => {
    const item = cart[index]
    setEditIndex(index)
    setEditQty(String(item.quantity))
    setEditTotal(String(item.totalPrice))
    setEditDialogOpen(true)
  }

  const saveEditDialog = () => {
    if (editIndex === null) return
    const q = parseInt(editQty) || 0
    if (q <= 0) {
      toast.error('Quantity must be at least 1')
      return
    }
    const total = parseFloat(editTotal) || 0
    if (total <= 0) {
      toast.error('Total price must be greater than 0')
      return
    }

    const updated = [...cart]
    updated[editIndex] = {
      ...updated[editIndex],
      quantity: q,
      totalPrice: total,
      unitPrice: total / q,
    }
    setCart(updated)
    setEditDialogOpen(false)
    setEditIndex(null)
    toast.success('Item updated')
  }

  const grandTotal = cart.reduce((sum, item) => sum + item.totalPrice, 0)

  /* ─── Save Sale ─── */

  const handleSaveSaleRequest = (andPrint = false) => {
    if (cart.length === 0) {
      toast.error('Cart is empty – add items before saving')
      return
    }
    if (!paymentMode) {
      toast.error('Please select a payment mode')
      return
    }
    setPendingPrint(andPrint)
    setConfirmSave(true)
  }

  const handleSaveSale = useCallback(async () => {
    setConfirmSave(false)
    if (cart.length === 0) return
    if (!shopId) return

    setSaving(true)
    try {
      // Save each cart item as a separate sale record
      let lastReceipt = ''

      for (let i = 0; i < cart.length; i++) {
        const c = cart[i]
        const res = await fetch('/api/shop/sales', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shopId,
            stockId: c.stockId,
            itemName: c.name,
            quantity: c.quantity,
            unitPrice: c.unitPrice,
            totalPrice: c.totalPrice,
            paymentMode,
            soldBy: user?.id,
            soldByName: user?.fullName || user?.username,
          }),
        })

        if (res.ok) {
          const json = await res.json()
          const data = json.data || json
          lastReceipt = data.receiptNo || `RCP-${Date.now()}`
        } else {
          const errJson = await res.json()
          toast.error(errJson.error || 'Failed to save sale')
          setSaving(false)
          return
        }
      }

      // Update account balance
      try {
        await fetch('/api/shop/accounts-balances', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shopId,
            type: 'manual_adjustment',
            account: paymentMode,
            action: 'add',
            amount: grandTotal,
            description: `Sale - Receipt ${lastReceipt}`,
          }),
        })
      } catch {
        // account update failed silently
      }

      // Save receipt data before clearing cart
      setSavedCart([...cart])
      setSavedGrandTotal(grandTotal)
      setSavedPaymentMode(paymentMode)
      setLastReceiptNo(lastReceipt)
      setCart([])
      fetchBalances()
      toast.success('Sale recorded successfully!')

      if (pendingPrint) {
        setShowReceipt(true)
      }
    } catch {
      toast.error('Network error')
    } finally {
      setSaving(false)
    }
  }, [cart, shopId, paymentMode, user, grandTotal, fetchBalances, pendingPrint])

  /* ─── Receipt PDF generation ─── */

  const handleDownloadPDF = () => {
    const items = savedCart.map(item => ({
      name: item.name,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      totalPrice: item.totalPrice,
    }))
    generateReceiptPdf({
      shopName: currentShop?.name || 'Shop',
      location: currentShop?.location ?? undefined,
      phone: currentShop?.phone ?? undefined,
      receiptNo: lastReceiptNo,
      date: new Date().toLocaleString(),
      items,
      total: savedGrandTotal,
      paymentMode: savedPaymentMode,
      footer: currentShop?.receiptFooter ?? undefined,
      shopLogoUrl: currentShop?.logoUrl ?? undefined,
    }, `receipt_${lastReceiptNo}.pdf`)
  }

  /* ─── Permission gate ─── */

  if (!canSell) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="p-8 text-center">
            <ShoppingCart className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-semibold">Access Denied</h3>
            <p className="text-muted-foreground mt-1">You don&apos;t have permission to create sales.</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  /* ═══════════════════════════════════════════════════════════════════════ */
  /*  RENDER                                                                */
  /* ═══════════════════════════════════════════════════════════════════════ */

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 mr-1"
            onClick={() => setShopPage('home')}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <ShoppingCart className="h-6 w-6 text-[#e94560]" />
          Cash Sale
        </h1>
        <div className="flex items-center gap-3">
          {currentShop?.name && (
            <span className="text-sm text-muted-foreground">
              Shop: <span className="font-medium text-gray-900">{currentShop.name}</span>
            </span>
          )}
          <Badge variant="outline" className="text-sm">
            {cart.length} item{cart.length !== 1 ? 's' : ''} in cart
          </Badge>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* ─── Left: Add Items & Cart ─── */}
        <div className="lg:col-span-2 space-y-4">

          {/* ─── Add Items Card ─── */}
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Plus className="h-4 w-4 text-emerald-600" />
                Add Items
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Horizontal form: QTY | ITEM NAME | TOTAL PRICE */}
              <div
                className="flex gap-2 items-end"
                onKeyDown={handleFormKeyDown}
              >
                {/* QTY — 20% */}
                <div className="w-[20%] min-w-[60px]">
                  <Label className="text-xs font-semibold text-emerald-700 mb-1 block">QTY</Label>
                  <Input
                    type="number"
                    min={0}
                    placeholder="0"
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    className="border-2 border-emerald-400 text-center font-semibold focus:ring-emerald-400"
                  />
                </div>

                {/* ITEM NAME — 60%, searchable dropdown */}
                <div className="w-[60%] relative" ref={dropdownRef}>
                  <Label className="text-xs font-semibold text-gray-700 mb-1 block">ITEM NAME</Label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search items..."
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value)
                        setSelectedItem(null)
                        setShowDropdown(true)
                      }}
                      onFocus={() => {
                        if (!selectedItem) setShowDropdown(true)
                      }}
                      className={`pl-9 pr-8 border-2 ${selectedItem ? 'border-emerald-400 bg-emerald-50/30' : 'border-gray-300'}`}
                    />
                    {selectedItem ? (
                      <button
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded-full bg-gray-200 hover:bg-gray-300 transition-colors"
                        onClick={handleClearSelection}
                        type="button"
                      >
                        <X className="h-3.5 w-3.5 text-gray-600" />
                      </button>
                    ) : (
                      <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    )}
                  </div>

                  {/* Selected item indicator */}
                  {selectedItem && (
                    <div className="flex items-center gap-1.5 mt-1.5 text-xs text-emerald-700">
                      <Check className="h-3.5 w-3.5" />
                      <span className="font-medium">{selectedItem.name}</span>
                      <span className="text-muted-foreground">— Stock: {selectedItem.quantity}</span>
                      <span className="text-pink-600 font-medium">{formatCurrency(selectedItem.sellingPrice)}</span>
                    </div>
                  )}

                  {/* Searchable dropdown */}
                  {showDropdown && !selectedItem && (
                    <div className="absolute z-50 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-56 overflow-y-auto custom-scrollbar">
                      {loading ? (
                        <div className="p-3 space-y-2">
                          {[...Array(3)].map((_, i) => (
                            <Skeleton key={i} className="h-8 w-full" />
                          ))}
                        </div>
                      ) : filteredStock.length === 0 ? (
                        <div className="p-3 text-sm text-muted-foreground text-center">No items found</div>
                      ) : (
                        filteredStock.map((item) => (
                          <button
                            key={item.id}
                            className="w-full text-left px-3 py-2.5 hover:bg-gray-50 flex items-center justify-between text-sm border-b border-gray-50 last:border-0 transition-colors"
                            onClick={() => handleSelectItem(item)}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-medium text-blue-700 truncate">{item.name}</span>
                            </div>
                            <div className="flex items-center gap-3 flex-shrink-0 ml-2">
                              <span className={`text-xs px-1.5 py-0.5 rounded ${
                                item.quantity <= item.threshold
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-gray-100 text-gray-600'
                              }`}>
                                {item.quantity} left
                              </span>
                              <span className="text-pink-600 font-semibold text-xs">
                                {formatCurrency(item.sellingPrice)}
                              </span>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>

                {/* TOTAL PRICE (KSH) — 20% */}
                <div className="w-[20%] min-w-[80px]">
                  <Label className="text-xs font-semibold text-pink-700 mb-1 block">TOTAL (KSH)</Label>
                  <Input
                    type="number"
                    placeholder="0"
                    value={manualTotal}
                    onChange={(e) => setManualTotal(e.target.value)}
                    className="border-2 border-pink-400 text-center font-bold focus:ring-pink-400"
                  />
                </div>
              </div>

              {/* Add button */}
              <Button
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={handleAddToCart}
              >
                <Plus className="h-4 w-4 mr-2" />
                Add Item to Sale
              </Button>

              <p className="text-xs text-muted-foreground text-center">
                Enter quantity and total price manually
              </p>
            </CardContent>
          </Card>

          {/* ─── Items in This Sale Card ─── */}
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-[#e94560]" />
                Items in This Sale
                {cart.length > 0 && (
                  <Badge className="bg-[#e94560] text-white text-xs ml-1">{cart.length}</Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {cart.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <ShoppingCart className="h-10 w-10 mx-auto mb-2 opacity-30" />
                  <p>No items added yet. Use the form above to add items.</p>
                </div>
              ) : (
                <div className="max-h-96 overflow-y-auto custom-scrollbar space-y-0">
                  {cart.map((item, idx) => (
                    <div key={idx}>
                      <div className="flex items-center justify-between py-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {/* Qty circle badge */}
                          <span className="flex-shrink-0 inline-flex items-center justify-center h-8 w-8 rounded-full bg-emerald-100 text-emerald-700 text-sm font-bold">
                            {item.quantity}
                          </span>
                          <div className="min-w-0">
                            <div className="font-medium text-sm truncate">{item.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {formatCurrency(item.unitPrice)} each
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 ml-3 flex-shrink-0">
                          <span className="font-bold text-sm">{formatCurrency(item.totalPrice)}</span>
                          {/* Edit button */}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-blue-500 hover:text-blue-700 hover:bg-blue-50"
                            onClick={() => openEditDialog(idx)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          {/* Delete button */}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-red-500 hover:text-red-700 hover:bg-red-50"
                            onClick={() => removeFromCart(idx)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                      {idx < cart.length - 1 && <Separator />}
                    </div>
                  ))}

                  {/* Grand Total bar */}
                  <div className="mt-3 rounded-lg bg-gradient-to-r from-[#e94560]/5 to-[#e94560]/10 border border-[#e94560]/20 p-4 flex items-center justify-between">
                    <span className="font-bold text-gray-900 text-base">Grand Total</span>
                    <span className="text-2xl font-bold text-[#e94560]">{formatCurrency(grandTotal)}</span>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ─── Right: Payment & Actions ─── */}
        <div className="space-y-4">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Banknote className="h-4 w-4 text-gray-500" />
                Payment
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Payment Mode with account balance hints */}
              <div>
                <Label className="text-sm font-medium">Payment Mode</Label>
                <Select value={paymentMode} onValueChange={setPaymentMode}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">
                      <span className="flex items-center gap-2">
                        <Banknote className="h-3.5 w-3.5 text-green-600" />
                        Cash
                      </span>
                    </SelectItem>
                    <SelectItem value="mpesa">
                      <span className="flex items-center gap-2">
                        <CreditCard className="h-3.5 w-3.5 text-blue-600" />
                        M-Pesa
                      </span>
                    </SelectItem>
                    <SelectItem value="bank">
                      <span className="flex items-center gap-2">
                        <Building2 className="h-3.5 w-3.5 text-purple-600" />
                        Bank
                      </span>
                    </SelectItem>
                  </SelectContent>
                </Select>
  
              </div>

              {/* Summary */}
              <div className="bg-gray-50 rounded-lg p-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Items</span>
                  <span className="font-medium">{cart.length}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Total Qty</span>
                  <span className="font-medium">{cart.reduce((s, c) => s + c.quantity, 0)}</span>
                </div>
                <Separator />
                <div className="flex justify-between">
                  <span className="font-semibold">Total</span>
                  <span className="text-lg font-bold text-[#e94560]">{formatCurrency(grandTotal)}</span>
                </div>
              </div>

              {/* Action buttons */}
              <Button
                className="w-full bg-[#e94560] hover:bg-[#d63850] text-white"
                size="lg"
                disabled={cart.length === 0 || saving}
                onClick={() => handleSaveSaleRequest(false)}
              >
                <Save className="h-4 w-4 mr-2" />
                {saving ? 'Saving...' : 'Save Sale'}
              </Button>

              <Button
                className="w-full"
                variant="outline"
                size="lg"
                disabled={cart.length === 0 || saving}
                onClick={() => handleSaveSaleRequest(true)}
              >
                <Printer className="h-4 w-4 mr-2" />
                Save & Print Receipt
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  Edit Item Popup Dialog                                              */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-5 w-5 text-blue-500" />
              Edit Item
            </DialogTitle>
          </DialogHeader>

          {editIndex !== null && cart[editIndex] && (
            <div className="space-y-4">
              {/* Item name (read-only) */}
              <div>
                <Label className="text-sm text-muted-foreground">Item Name</Label>
                <div className="mt-1 px-3 py-2 bg-gray-50 rounded-md text-sm font-medium border">
                  {cart[editIndex].name}
                </div>
              </div>

              {/* Quantity */}
              <div>
                <Label className="text-sm font-semibold text-emerald-700">Quantity</Label>
                <Input
                  type="number"
                  min={0}
                  value={editQty}
                  onChange={(e) => setEditQty(e.target.value)}
                  className="mt-1 border-2 border-emerald-400 font-semibold focus:ring-emerald-400"
                />
              </div>

              {/* Total Price */}
              <div>
                <Label className="text-sm font-semibold text-pink-700">Total Price KSh</Label>
                <Input
                  type="number"
                  value={editTotal}
                  onChange={(e) => setEditTotal(e.target.value)}
                  className="mt-1 border-2 border-pink-400 font-bold focus:ring-pink-400"
                />
              </div>

              {/* Save / Cancel */}
              <div className="flex gap-2">
                <Button
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                  onClick={saveEditDialog}
                >
                  <Check className="h-4 w-4 mr-1" />
                  Save Changes
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => setEditDialogOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  Confirm Save Sale Dialog                                             */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <AlertDialog open={confirmSave} onOpenChange={setConfirmSave}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Sale</AlertDialogTitle>
            <AlertDialogDescription>
              Record {cart.length} item{cart.length !== 1 ? 's' : ''} for a grand total of{' '}
              <strong className="text-foreground">{formatCurrency(grandTotal)}</strong>{' '}
              via <strong className="text-foreground">{modeLabel[paymentMode] || paymentMode}</strong>? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="bg-gray-50 rounded-lg p-3 max-h-40 overflow-y-auto text-sm space-y-1">
            {cart.map((item, idx) => (
              <div key={idx} className="flex justify-between">
                <span className="truncate mr-2">{item.name} x{item.quantity}</span>
                <span className="font-medium shrink-0">{formatCurrency(item.totalPrice)}</span>
              </div>
            ))}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleSaveSale} className="bg-[#e94560] hover:bg-[#d63850]">
              Confirm Sale
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/*  Receipt Modal                                                       */}
      {/* ═══════════════════════════════════════════════════════════════════ */}

      <Dialog open={showReceipt} onOpenChange={setShowReceipt}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-[#e94560]" />
              Receipt Preview
            </DialogTitle>
          </DialogHeader>

          {/* Receipt size toggle */}
          <div className="flex gap-2 mb-2">
            <Button
              size="sm"
              variant={receiptSize === '58mm' ? 'default' : 'outline'}
              className={receiptSize === '58mm' ? 'bg-[#e94560] hover:bg-[#d63850]' : ''}
              onClick={() => setReceiptSize('58mm')}
            >
              58mm Receipt
            </Button>
            <Button
              size="sm"
              variant={receiptSize === '80mm' ? 'default' : 'outline'}
              className={receiptSize === '80mm' ? 'bg-[#e94560] hover:bg-[#d63850]' : ''}
              onClick={() => setReceiptSize('80mm')}
            >
              80mm Receipt
            </Button>
          </div>

          {/* Receipt content */}
          <div className="flex justify-center bg-gray-100 rounded-lg p-4">
            <div
              className="bg-white border border-gray-200 rounded shadow-sm"
              style={{
                width: receiptSize === '58mm' ? 220 : 300,
                fontFamily: "'Courier New', Courier, monospace",
              }}
            >
              <div className="p-4">
                {/* Header */}
                <div className="text-center mb-3">
                  <h3 className="font-bold text-sm">{currentShop?.name || 'Shop'}</h3>
                  {currentShop?.location && (
                    <p className="text-[10px] text-gray-600">{currentShop.location}</p>
                  )}
                  {currentShop?.phone && (
                    <p className="text-[10px] text-gray-600">Tel: {currentShop.phone}</p>
                  )}
                </div>

                <div className="border-t border-dashed border-gray-400 my-2" />

                {/* Meta */}
                <div className="flex justify-between text-[10px] text-gray-600 mb-1">
                  <span>#{lastReceiptNo}</span>
                  <span>{new Date().toLocaleString()}</span>
                </div>

                <div className="border-t border-dashed border-gray-400 my-2" />

                {/* Items */}
                <div className="space-y-1">
                  {savedCart.map((item, i) => (
                    <div key={i} className="text-[10px]">
                      <div className="flex justify-between">
                        <span className="flex-1 truncate font-medium">{item.name}</span>
                      </div>
                      <div className="flex justify-between text-gray-600">
                        <span>{item.quantity} x {formatCurrency(item.unitPrice)}</span>
                        <span className="font-medium">{formatCurrency(item.totalPrice)}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="border-t border-dashed border-gray-400 my-2" />

                {/* Total */}
                <div className="flex justify-between font-bold text-sm">
                  <span>TOTAL</span>
                  <span>{formatCurrency(savedGrandTotal)}</span>
                </div>

                <div className="border-t border-dashed border-gray-400 my-2" />

                {/* Payment mode badge */}
                <div className="flex justify-center">
                  <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full ${modeBadge[savedPaymentMode] || 'bg-gray-100 text-gray-700'}`}>
                    {modeIcon[savedPaymentMode]}
                    {modeLabel[savedPaymentMode] || savedPaymentMode.toUpperCase()}
                  </span>
                </div>

                {/* Footer */}
                {currentShop?.receiptFooter && (
                  <>
                    <div className="border-t border-dashed border-gray-400 my-2" />
                    <p className="text-[10px] text-center text-gray-600">{currentShop.receiptFooter}</p>
                  </>
                )}

                <div className="border-t border-dashed border-gray-400 my-2" />
                <p className="text-[10px] text-center text-gray-500">Thank you for your purchase!</p>
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex gap-2 mt-2">
            <Button
              className="flex-1 bg-[#e94560] hover:bg-[#d63850]"
              onClick={handleDownloadPDF}
            >
              <Printer className="h-4 w-4 mr-2" />
              Print
            </Button>
            <Button
              variant="outline"
              className="flex-1"
              onClick={handleDownloadPDF}
            >
              <Download className="h-4 w-4 mr-2" />
              Download PDF
            </Button>
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => {
                const text = [
                  currentShop?.name,
                  currentShop?.location,
                  currentShop?.phone,
                  '---',
                  `Receipt: ${lastReceiptNo}`,
                  `Date: ${new Date().toLocaleString()}`,
                  '---',
                  ...savedCart.map((c) => `${c.name} x${c.quantity}: ${formatCurrency(c.totalPrice)}`),
                  '---',
                  `TOTAL: ${formatCurrency(savedGrandTotal)}`,
                  `Payment: ${savedPaymentMode.toUpperCase()}`,
                  currentShop?.receiptFooter || '',
                  'Thank you!',
                ].filter(Boolean).join('\n')
                navigator.clipboard.writeText(text)
                toast.success('Receipt copied to clipboard')
              }}
            >
              Copy Text
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
