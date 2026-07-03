'use client'

import { useEffect, useState, useCallback, useMemo } from 'react'
import { useAppStore, type AccountBalanceData } from '@/lib/store'
import { formatCurrency, formatDateTime } from '@/lib/auth'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Separator } from '@/components/ui/separator'
import {
  Wallet,
  Banknote,
  Building2,
  ArrowRightLeft,
  History,
  ShieldCheck,
  CalendarDays,
  Eye,
  EyeOff,
  Lock,
  ArrowDownUp,
  ChevronRight,
  ArrowLeft,
  Plus,
  Minus,
  CircleDot,
} from 'lucide-react'
import { toast } from 'sonner'
import { toDateStr } from '@/lib/date-utils'

// ─── Types ───
interface AccountTransaction {
  id: string
  type: string
  fromAccount: string
  toAccount: string
  amount: number
  description: string
  recordedByName: string
  date: string
}

type AccountKey = 'cash' | 'mpesa' | 'bank'

type AddWithdrawAction = 'add' | 'withdraw'

interface AddWithdrawDialogState {
  open: boolean
  account: AccountKey
  action: AddWithdrawAction
}

// ─── Constants ───
const ACCOUNT_CONFIG = {
  cash: {
    label: 'Cash Account',
    icon: Banknote,
    gradient: 'from-emerald-500 to-emerald-600',
    ring: 'ring-emerald-500/20',
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    iconColor: 'text-white',
  },
  mpesa: {
    label: 'M-Pesa Account',
    icon: Wallet,
    gradient: 'from-green-500 to-green-600',
    ring: 'ring-green-500/20',
    bg: 'bg-green-50',
    text: 'text-green-700',
    iconColor: 'text-white',
  },
  bank: {
    label: 'Bank Account',
    icon: Building2,
    gradient: 'from-slate-600 to-slate-700',
    ring: 'ring-slate-500/20',
    bg: 'bg-slate-50',
    text: 'text-slate-700',
    iconColor: 'text-white',
  },
} as const

const TRANSACTION_TYPE_STYLES: Record<string, { badge: string; dot: string; label: string }> = {
  transfer: { badge: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400', dot: 'bg-blue-500', label: 'Transfer' },
  manual_adjustment: { badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400', dot: 'bg-amber-500', label: 'Manual Adj.' },
  sale_income: { badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400', dot: 'bg-emerald-500', label: 'Sale Income' },
  expense_payment: { badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-400', dot: 'bg-rose-500', label: 'Expense Payment' },
  stock_purchase: { badge: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-400', dot: 'bg-violet-500', label: 'Stock Purchase' },
  credit_payment: { badge: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-400', dot: 'bg-cyan-500', label: 'Credit Payment' },
  supplier_payment: { badge: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400', dot: 'bg-orange-500', label: 'Supplier Payment' },
  cash_added: { badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400', dot: 'bg-emerald-500', label: 'Cash Added' },
  cash_withdrawn: { badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-400', dot: 'bg-rose-500', label: 'Cash Withdrawn' },
}

const ACCOUNT_LABELS: Record<string, string> = {
  cash: 'Cash',
  mpesa: 'M-Pesa',
  bank: 'Bank',
  external: 'External',
}

type DatePreset = 'today' | 'this_week' | 'this_month' | 'last_30_days' | 'custom'

type TxTypeFilter =
  | 'all'
  | 'cash_added'
  | 'cash_withdrawn'
  | 'transfer'
  | 'credit_payment'
  | 'supplier_payment'
  | 'expense_payment'
  | 'stock_purchase'

const TX_TYPE_FILTER_OPTIONS: { key: TxTypeFilter; label: string }[] = [
  { key: 'all', label: 'All Transactions' },
  { key: 'cash_added', label: 'Cash Added' },
  { key: 'cash_withdrawn', label: 'Cash Withdrawn' },
  { key: 'transfer', label: 'Transfers' },
  { key: 'credit_payment', label: 'Credit Payments' },
  { key: 'supplier_payment', label: 'Supplier Payments' },
  { key: 'expense_payment', label: 'Expense Payments' },
  { key: 'stock_purchase', label: 'Stock Purchases' },
]

const DATE_PRESET_OPTIONS: { key: DatePreset; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'this_week', label: 'This Week' },
  { key: 'this_month', label: 'This Month' },
  { key: 'last_30_days', label: 'Last 30 Days' },
  { key: 'custom', label: 'Custom' },
]

// ─── Component ───
export function AccountBalances() {
  const { currentShop, user, setShopPage } = useAppStore()
  const shopId = currentShop?.id || user?.shopId

  // Data state
  const [balances, setBalances] = useState<AccountBalanceData | null>(null)
  const [transactions, setTransactions] = useState<AccountTransaction[]>([])
  const [loading, setLoading] = useState(true)
  const [txLoading, setTxLoading] = useState(true)

  // Transfer form state
  const [fromAccount, setFromAccount] = useState<AccountKey | ''>('')
  const [toAccount, setToAccount] = useState<AccountKey | ''>('')
  const [transferAmount, setTransferAmount] = useState<number>(0)
  const [transferDesc, setTransferDesc] = useState('')
  const [transferring, setTransferring] = useState(false)

  // Transfer confirmation dialog state
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [passwordError, setPasswordError] = useState('')

  // Add/Withdraw dialog state
  const [addWithdrawDialog, setAddWithdrawDialog] = useState<AddWithdrawDialogState>({
    open: false,
    account: 'cash',
    action: 'add',
  })
  const [awAmount, setAwAmount] = useState<number>(0)
  const [awDescription, setAwDescription] = useState('')
  const [awPassword, setAwPassword] = useState('')
  const [awShowPassword, setAwShowPassword] = useState(false)
  const [awVerifying, setAwVerifying] = useState(false)
  const [awSubmitting, setAwSubmitting] = useState(false)
  const [awError, setAwError] = useState('')

  // Date filter state
  const [datePreset, setDatePreset] = useState<DatePreset>('today')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')

  // Transaction type filter
  const [txTypeFilter, setTxTypeFilter] = useState<TxTypeFilter>('all')

  // ─── Fetch balances ───
  const fetchBalances = useCallback(async () => {
    if (!shopId) return
    setLoading(true)
    try {
      const res = await fetch(`/api/shop/accounts-balances?shopId=${shopId}`)
      if (res.ok) {
        const json = await res.json()
        setBalances(json.data)
      }
    } catch {
      toast.error('Failed to load account balances')
    } finally {
      setLoading(false)
    }
  }, [shopId])

  // ─── Fetch transactions with date filter ───
  const fetchTransactions = useCallback(async (fromDate?: string, toDate?: string) => {
    if (!shopId) return
    setTxLoading(true)
    try {
      let url = `/api/shop/account-transactions?shopId=${shopId}`
      if (fromDate) url += `&fromDate=${fromDate}`
      if (toDate) url += `&toDate=${toDate}`
      const res = await fetch(url)
      if (res.ok) {
        const json = await res.json()
        setTransactions(json.data || [])
      }
    } catch {
      // silently fail
    } finally {
      setTxLoading(false)
    }
  }, [shopId])

  useEffect(() => {
    fetchBalances()
  }, [fetchBalances])

  // ─── Compute date range from preset ───
  const getDateRange = useCallback((preset: DatePreset, from?: string, to?: string): { fromDate?: string; toDate?: string } => {
    const today = new Date()

    switch (preset) {
      case 'today':
        return { fromDate: toDateStr(today), toDate: toDateStr(today) }
      case 'this_week': {
        const start = new Date(today)
        start.setDate(today.getDate() - today.getDay() + 1) // Monday
        return { fromDate: toDateStr(start), toDate: toDateStr(today) }
      }
      case 'this_month':
        return { fromDate: toDateStr(new Date(today.getFullYear(), today.getMonth(), 1)), toDate: toDateStr(today) }
      case 'last_30_days': {
        const start = new Date(today)
        start.setDate(today.getDate() - 30)
        return { fromDate: toDateStr(start), toDate: toDateStr(today) }
      }
      case 'custom':
        return { fromDate: from, toDate: to }
      default:
        return {}
    }
  }, [])

  // Fetch transactions when date filter changes
  useEffect(() => {
    const { fromDate, toDate } = getDateRange(datePreset, customFrom, customTo)
    fetchTransactions(fromDate, toDate)
  }, [datePreset, customFrom, customTo, getDateRange, fetchTransactions])

  // Listen for refresh events
  useEffect(() => {
    const handler = () => {
      fetchBalances()
      const { fromDate, toDate } = getDateRange(datePreset, customFrom, customTo)
      fetchTransactions(fromDate, toDate)
    }
    window.addEventListener('shop-refresh', handler)
    return () => window.removeEventListener('shop-refresh', handler)
  }, [fetchBalances, fetchTransactions, getDateRange, datePreset, customFrom, customTo])

  // ─── Get balance for an account ───
  const getBalance = (account: AccountKey): number => {
    if (!balances) return 0
    switch (account) {
      case 'cash': return balances.cashBalance
      case 'mpesa': return balances.mpesaBalance
      case 'bank': return balances.bankBalance
    }
  }

  // ─── Open Add/Withdraw dialog ───
  const openAddWithdrawDialog = (account: AccountKey, action: AddWithdrawAction) => {
    setAddWithdrawDialog({ open: true, account, action })
    setAwAmount(0)
    setAwDescription('')
    setAwPassword('')
    setAwShowPassword(false)
    setAwError('')
    setAwVerifying(false)
    setAwSubmitting(false)
  }

  // ─── Handle Add/Withdraw submit ───
  const handleAddWithdraw = async () => {
    if (!shopId) return

    if (awAmount <= 0) {
      setAwError('Amount must be greater than zero')
      return
    }

    if (!awPassword.trim()) {
      setAwError('Please enter the superadmin password')
      return
    }

    // Check insufficient balance for withdraw
    if (addWithdrawDialog.action === 'withdraw') {
      const currentBalance = getBalance(addWithdrawDialog.account)
      if (awAmount > currentBalance) {
        setAwError(`Insufficient balance. Available: ${formatCurrency(currentBalance)}`)
        return
      }
    }

    setAwError('')
    setAwVerifying(true)

    try {
      // Step 1: Verify superadmin password
      const verifyRes = await fetch('/api/shop/verify-superadmin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: awPassword, shopId }),
      })

      if (!verifyRes.ok) {
        const errData = await verifyRes.json()
        setAwError(errData.error || 'Invalid superadmin password')
        setAwVerifying(false)
        return
      }

      // Step 2: Execute the operation
      setAwSubmitting(true)
      const { account, action } = addWithdrawDialog
      const txType = action === 'add' ? 'cash_added' : 'cash_withdrawn'

      const res = await fetch('/api/shop/accounts-balances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId,
          type: txType,
          account,
          action,
          amount: awAmount,
          description: awDescription || `${action === 'add' ? 'Added' : 'Withdrew'} ${formatCurrency(awAmount)} to/from ${ACCOUNT_CONFIG[account].label}`,
        }),
      })

      if (res.ok) {
        const actionLabel = action === 'add' ? 'added' : 'withdrawn'
        toast.success(`${formatCurrency(awAmount)} ${actionLabel} to ${ACCOUNT_CONFIG[account].label}`)
        setAddWithdrawDialog((prev) => ({ ...prev, open: false }))
        fetchBalances()
        const { fromDate, toDate } = getDateRange(datePreset, customFrom, customTo)
        fetchTransactions(fromDate, toDate)
      } else {
        const err = await res.json()
        setAwError(err.error || `Failed to ${action === 'add' ? 'add' : 'withdraw'} money`)
      }
    } catch {
      setAwError('Network error. Please try again.')
    } finally {
      setAwVerifying(false)
      setAwSubmitting(false)
    }
  }

  // ─── Open confirmation dialog ───
  const openConfirmDialog = () => {
    if (!fromAccount || !toAccount || fromAccount === toAccount) {
      toast.error('Please select different accounts')
      return
    }
    if (transferAmount <= 0) {
      toast.error('Amount must be greater than zero')
      return
    }
    const sourceBalance = getBalance(fromAccount)
    if (transferAmount > sourceBalance) {
      toast.error(`Insufficient balance in ${ACCOUNT_CONFIG[fromAccount].label}`)
      return
    }
    setConfirmPassword('')
    setPasswordError('')
    setShowPassword(false)
    setConfirmOpen(true)
  }

  // ─── Handle transfer with password confirmation ───
  const handleConfirmTransfer = async () => {
    if (!confirmPassword.trim()) {
      setPasswordError('Please enter your password to confirm')
      return
    }
    setVerifying(true)
    setPasswordError('')

    try {
      // Step 1: Verify password
      const verifyRes = await fetch('/api/shop/verify-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: confirmPassword }),
      })

      if (!verifyRes.ok) {
        const errData = await verifyRes.json()
        setPasswordError(errData.error || 'Incorrect password')
        setVerifying(false)
        return
      }

      // Step 2: Execute transfer
      setTransferring(true)
      const res = await fetch('/api/shop/accounts-balances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId,
          type: 'transfer',
          fromAccount,
          toAccount,
          amount: transferAmount,
          description: transferDesc || `Transfer ${formatCurrency(transferAmount)} from ${ACCOUNT_LABELS[fromAccount]} to ${ACCOUNT_LABELS[toAccount]}`,
        }),
      })

      if (res.ok) {
        toast.success('Transfer successful!')
        setFromAccount('')
        setToAccount('')
        setTransferAmount(0)
        setTransferDesc('')
        setConfirmOpen(false)
        fetchBalances()
        const { fromDate, toDate } = getDateRange(datePreset, customFrom, customTo)
        fetchTransactions(fromDate, toDate)
      } else {
        const err = await res.json()
        toast.error(err.error || 'Transfer failed')
      }
    } catch {
      toast.error('Network error during transfer')
    } finally {
      setVerifying(false)
      setTransferring(false)
    }
  }

  const totalBalance = balances ? balances.cashBalance + balances.mpesaBalance + balances.bankBalance : 0

  // ─── Filter transactions for history ───
  const filteredTransactions = useMemo(() => {
    // Exclude only sale_income and manual_adjustment
    let filtered = transactions.filter((tx) => {
      return !['sale_income', 'manual_adjustment'].includes(tx.type)
    })

    // Apply transaction type filter
    if (txTypeFilter !== 'all') {
      filtered = filtered.filter((tx) => tx.type === txTypeFilter)
    }

    return filtered
  }, [transactions, txTypeFilter])

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* ─── Page Header ─── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setShopPage('home')} className="h-9 w-9">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Wallet className="h-6 w-6 text-[#e94560]" />
            Account Balances
          </h1>
        </div>
        <div className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-gray-800 to-gray-900 rounded-lg shadow-sm">
          <span className="text-sm text-gray-300">Total Balance</span>
          <span className="text-lg font-bold text-white">{formatCurrency(totalBalance)}</span>
        </div>
      </div>

      <Tabs defaultValue="balances" className="space-y-6">
        <TabsList className="bg-gray-100 dark:bg-white/5 p-1">
          <TabsTrigger value="balances" className="data-[state=active]:bg-white data-[state=active]:shadow-sm rounded-md dark:data-[state=active]:bg-white/10">
            <Wallet className="h-4 w-4 mr-2" />
            Balances
          </TabsTrigger>
          <TabsTrigger value="history" className="data-[state=active]:bg-white data-[state=active]:shadow-sm rounded-md dark:data-[state=active]:bg-white/10">
            <History className="h-4 w-4 mr-2" />
            History
          </TabsTrigger>
        </TabsList>

        {/* ═══════════════════════════════════════════════════
            TAB 1: ACCOUNT BALANCES
        ═══════════════════════════════════════════════════ */}
        <TabsContent value="balances" className="space-y-6">
          {/* ─── Balance Cards with Add/Withdraw buttons ─── */}
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-48 rounded-2xl" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(Object.keys(ACCOUNT_CONFIG) as AccountKey[]).map((key) => {
                const config = ACCOUNT_CONFIG[key]
                const Icon = config.icon
                const balance = getBalance(key)

                return (
                  <Card
                    key={key}
                    className="border-0 shadow-lg overflow-hidden group hover:-translate-y-0.5 transition-all duration-200 dark:bg-white/5 dark:border-white/10"
                  >
                    {/* Gradient top bar */}
                    <div className={`h-1.5 bg-gradient-to-r ${config.gradient}`} />
                    <CardContent className="p-5">
                      <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-3">
                          <div className={`p-2.5 rounded-xl bg-gradient-to-br ${config.gradient} shadow-md`}>
                            <Icon className="h-5 w-5 text-white" />
                          </div>
                          <div>
                            <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                              {config.label}
                            </p>
                            <p className="text-2xl font-extrabold text-gray-900 dark:text-white mt-0.5">
                              {formatCurrency(balance)}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Add / Withdraw buttons */}
                      <div className="flex items-center gap-2 pt-3 border-t border-gray-100 dark:border-white/10">
                        <button
                          onClick={() => openAddWithdrawDialog(key, 'add')}
                          className="bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition-colors duration-200 flex items-center gap-1.5"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Money
                        </button>
                        <button
                          onClick={() => openAddWithdrawDialog(key, 'withdraw')}
                          className="bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition-colors duration-200 flex items-center gap-1.5"
                        >
                          <Minus className="h-3.5 w-3.5" />
                          Withdraw Money
                        </button>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════
              TRANSFER BETWEEN ACCOUNTS
          ═══════════════════════════════════════════════════ */}
          <div className="relative">
            {/* Background glow effect */}
            <div className="absolute -inset-0.5 bg-gradient-to-r from-[#e94560] via-orange-500 to-[#e94560] rounded-2xl opacity-20 blur-sm" />

            <Card className="relative border-0 shadow-xl overflow-hidden dark:bg-white/5 dark:border-white/10">
              {/* Gradient header bar */}
              <div className="bg-gradient-to-r from-[#e94560] via-orange-500 to-[#e94560] p-[2px]">
                <div className="bg-white dark:bg-gray-900 rounded-t-xl" />
              </div>

              <CardHeader className="pb-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-gradient-to-br from-[#e94560] to-orange-500 shadow-lg">
                    <ArrowDownUp className="h-5 w-5 text-white" />
                  </div>
                  <div>
                    <CardTitle className="text-xl font-extrabold bg-gradient-to-r from-[#e94560] to-orange-500 bg-clip-text text-transparent">
                      Transfer Between Accounts
                    </CardTitle>
                    <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
                      Move funds securely between your accounts
                    </p>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-5">
                {/* Transfer row with visual arrow */}
                <div className="flex items-center gap-3">
                  {/* From Account */}
                  <div className="flex-1 space-y-1.5">
                    <Label className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
                      From Account
                    </Label>
                    <Select value={fromAccount} onValueChange={(v) => setFromAccount(v as AccountKey)}>
                      <SelectTrigger className="h-12 bg-emerald-50/50 border-2 border-emerald-400 font-bold text-gray-900 dark:bg-white/5 dark:border-emerald-600 dark:text-white shadow-sm">
                        <SelectValue placeholder="Select source" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cash">
                          <span className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            Cash
                          </span>
                        </SelectItem>
                        <SelectItem value="mpesa">
                          <span className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-green-500" />
                            M-Pesa
                          </span>
                        </SelectItem>
                        <SelectItem value="bank">
                          <span className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-slate-500" />
                            Bank
                          </span>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    {fromAccount && (
                      <p className="text-xs text-gray-400 dark:text-gray-500">
                        Available: <span className="font-semibold text-gray-600 dark:text-gray-300">{formatCurrency(getBalance(fromAccount))}</span>
                      </p>
                    )}
                  </div>

                  {/* Arrow indicator */}
                  <div className="flex-shrink-0 mt-5">
                    <div className="p-2 rounded-full bg-gradient-to-br from-[#e94560]/10 to-orange-500/10">
                      <ChevronRight className="h-5 w-5 text-[#e94560]" />
                    </div>
                  </div>

                  {/* To Account */}
                  <div className="flex-1 space-y-1.5">
                    <Label className="text-xs font-bold text-orange-700 uppercase tracking-wider">
                      To Account
                    </Label>
                    <Select value={toAccount} onValueChange={(v) => setToAccount(v as AccountKey)}>
                      <SelectTrigger className="h-12 bg-orange-50/50 border-2 border-orange-400 font-bold text-gray-900 dark:bg-white/5 dark:border-orange-600 dark:text-white shadow-sm">
                        <SelectValue placeholder="Select destination" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cash">
                          <span className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            Cash
                          </span>
                        </SelectItem>
                        <SelectItem value="mpesa">
                          <span className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-green-500" />
                            M-Pesa
                          </span>
                        </SelectItem>
                        <SelectItem value="bank">
                          <span className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-slate-500" />
                            Bank
                          </span>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <Separator className="dark:bg-white/10" />

                {/* Amount & Description */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-[#e94560] uppercase tracking-wider">
                      Amount
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      placeholder="0.00"
                      value={transferAmount || ''}
                      onChange={(e) => setTransferAmount(parseFloat(e.target.value) || 0)}
                      className="h-12 text-lg font-bold bg-[#e94560]/5 border-2 border-[#e94560] text-gray-900 dark:bg-white/5 dark:text-white shadow-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-gray-600 dark:text-gray-400 uppercase tracking-wider">
                      Description (optional)
                    </Label>
                    <Input
                      placeholder="Reason for transfer"
                      value={transferDesc}
                      onChange={(e) => setTransferDesc(e.target.value)}
                      className="h-12 bg-gray-50/50 border-2 border-gray-400 font-medium text-gray-900 dark:bg-white/5 dark:border-white/20 dark:text-white shadow-sm"
                    />
                  </div>
                </div>

                {/* Validation hints */}
                {fromAccount && toAccount && fromAccount === toAccount && (
                  <div className="flex items-center gap-2 px-3 py-2 bg-rose-50 dark:bg-rose-900/20 rounded-lg">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                    <p className="text-sm text-rose-600 dark:text-rose-400 font-medium">Source and destination cannot be the same</p>
                  </div>
                )}
                {fromAccount && transferAmount > 0 && transferAmount > getBalance(fromAccount) && (
                  <div className="flex items-center gap-2 px-3 py-2 bg-rose-50 dark:bg-rose-900/20 rounded-lg">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                    <p className="text-sm text-rose-600 dark:text-rose-400 font-medium">
                      Insufficient balance — Available: {formatCurrency(getBalance(fromAccount))}
                    </p>
                  </div>
                )}

                {/* Transfer button */}
                <div className="flex justify-end">
                  <Button
                    className="bg-gradient-to-r from-[#e94560] to-orange-500 hover:from-[#d63850] hover:to-orange-600 text-white h-11 px-8 font-bold shadow-lg shadow-[#e94560]/20 hover:shadow-xl hover:shadow-[#e94560]/30 transition-all duration-200"
                    onClick={openConfirmDialog}
                    disabled={!fromAccount || !toAccount || transferAmount <= 0 || fromAccount === toAccount}
                  >
                    <ArrowRightLeft className="h-4 w-4 mr-2" />
                    Transfer Now
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* ═══════════════════════════════════════════════════
            TAB 2: TRANSACTION HISTORY
        ═══════════════════════════════════════════════════ */}
        <TabsContent value="history" className="space-y-4">
          {/* ─── Filter Row (single Card, one row, responsive) ─── */}
          <Card className="border-0 shadow-sm dark:bg-white/5 dark:border-white/10">
            <CardContent className="p-4">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                {/* Date Filter */}
                <div className="flex items-center gap-2 flex-shrink-0">
                  <CalendarDays className="h-4 w-4 text-gray-500 dark:text-gray-400" />
                  <Select value={datePreset} onValueChange={(v) => setDatePreset(v as DatePreset)}>
                    <SelectTrigger className="h-9 w-[160px] text-xs font-semibold dark:bg-white/5 dark:border-white/10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DATE_PRESET_OPTIONS.map((opt) => (
                        <SelectItem key={opt.key} value={opt.key}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Custom date inputs (inline when Custom selected) */}
                {datePreset === 'custom' && (
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <Input
                      type="date"
                      value={customFrom}
                      onChange={(e) => setCustomFrom(e.target.value)}
                      className="h-9 w-36 text-xs dark:bg-white/5 dark:border-white/10 dark:text-white"
                    />
                    <span className="text-gray-400 dark:text-gray-500 text-xs">to</span>
                    <Input
                      type="date"
                      value={customTo}
                      onChange={(e) => setCustomTo(e.target.value)}
                      className="h-9 w-36 text-xs dark:bg-white/5 dark:border-white/10 dark:text-white"
                    />
                  </div>
                )}

                {/* Separator on desktop */}
                <div className="hidden sm:block w-px h-6 bg-gray-200 dark:bg-white/10" />

                {/* Transaction Type Filter */}
                <div className="flex items-center gap-2 flex-shrink-0">
                  <CircleDot className="h-4 w-4 text-[#e94560]" />
                  <Select value={txTypeFilter} onValueChange={(v) => setTxTypeFilter(v as TxTypeFilter)}>
                    <SelectTrigger className="h-9 w-[180px] text-xs font-semibold dark:bg-white/5 dark:border-white/10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TX_TYPE_FILTER_OPTIONS.map((opt) => (
                        <SelectItem key={opt.key} value={opt.key}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* ─── Transaction Table ─── */}
          {txLoading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-16 rounded-xl" />
              ))}
            </div>
          ) : filteredTransactions.length === 0 ? (
            <Card className="border-0 shadow-sm dark:bg-white/5 dark:border-white/10">
              <CardContent className="py-20 text-center">
                <div className="w-16 h-16 rounded-2xl bg-gray-100 dark:bg-white/10 flex items-center justify-center mx-auto mb-4">
                  <History className="h-8 w-8 text-gray-300 dark:text-gray-600" />
                </div>
                <p className="text-gray-500 dark:text-gray-400 text-lg font-semibold">No transactions found</p>
                <p className="text-gray-400 dark:text-gray-500 text-sm mt-1">
                  Transactions will appear here for cash added, cash withdrawn, credit payments, supplier payments, expenses, stock purchases, and account transfers.
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card className="border-0 shadow-sm overflow-hidden dark:bg-white/5 dark:border-white/10">
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="bg-gray-50 dark:bg-white/5 border-b border-gray-100 dark:border-white/10">
                      <th className="text-left px-5 py-3 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Type</th>
                      <th className="text-left px-5 py-3 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">From → To</th>
                      <th className="text-right px-5 py-3 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Amount</th>
                      <th className="text-left px-5 py-3 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Description</th>
                      <th className="text-left px-5 py-3 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Recorded By</th>
                      <th className="text-right px-5 py-3 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50 dark:divide-white/5">
                    {filteredTransactions.map((tx) => {
                      const style = TRANSACTION_TYPE_STYLES[tx.type] || {
                        badge: 'bg-gray-100 text-gray-800 dark:bg-white/10 dark:text-gray-300',
                        dot: 'bg-gray-400',
                        label: tx.type,
                      }

                      return (
                        <tr key={tx.id} className="hover:bg-gray-50/50 dark:hover:bg-white/5 transition-colors">
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-2">
                              <span className={`w-2 h-2 rounded-full ${style.dot}`} />
                              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${style.badge}`}>
                                {style.label}
                              </span>
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            <span className="text-sm font-medium text-gray-800 dark:text-gray-300">
                              {ACCOUNT_LABELS[tx.fromAccount] || tx.fromAccount}
                            </span>
                            <ArrowRightLeft className="inline h-3 w-3 text-gray-400 dark:text-gray-600 mx-1.5" />
                            <span className="text-sm font-medium text-gray-800 dark:text-gray-300">
                              {ACCOUNT_LABELS[tx.toAccount] || tx.toAccount}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <span className="text-sm font-bold text-gray-900 dark:text-white">
                              {formatCurrency(tx.amount)}
                            </span>
                          </td>
                          <td className="px-5 py-3.5">
                            <span className="text-sm text-gray-500 dark:text-gray-400 line-clamp-1 max-w-[200px]">
                              {tx.description || '—'}
                            </span>
                          </td>
                          <td className="px-5 py-3.5">
                            <span className="text-sm text-gray-600 dark:text-gray-300 font-medium">
                              {tx.recordedByName || '—'}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <span className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                              {formatDateTime(tx.date)}
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card View */}
              <div className="md:hidden divide-y divide-gray-100 dark:divide-white/5 max-h-[500px] overflow-y-auto">
                {filteredTransactions.map((tx) => {
                  const style = TRANSACTION_TYPE_STYLES[tx.type] || {
                    badge: 'bg-gray-100 text-gray-800 dark:bg-white/10 dark:text-gray-300',
                    dot: 'bg-gray-400',
                    label: tx.type,
                  }

                  return (
                    <div key={tx.id} className="p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full ${style.dot}`} />
                          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${style.badge}`}>
                            {style.label}
                          </span>
                        </div>
                        <span className="text-sm font-bold text-gray-900 dark:text-white">{formatCurrency(tx.amount)}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300">
                        <span className="font-medium">{ACCOUNT_LABELS[tx.fromAccount] || tx.fromAccount}</span>
                        <ArrowRightLeft className="h-3 w-3 text-gray-400 dark:text-gray-600" />
                        <span className="font-medium">{ACCOUNT_LABELS[tx.toAccount] || tx.toAccount}</span>
                      </div>
                      {tx.description && (
                        <p className="text-xs text-gray-400 dark:text-gray-500 truncate">{tx.description}</p>
                      )}
                      <div className="flex items-center justify-between text-xs text-gray-400 dark:text-gray-500">
                        <span>By {tx.recordedByName || '—'}</span>
                        <span>{formatDateTime(tx.date)}</span>
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Count footer */}
              <div className="px-5 py-3 bg-gray-50 dark:bg-white/5 border-t border-gray-100 dark:border-white/10">
                <p className="text-xs text-gray-400 dark:text-gray-500">
                  Showing <span className="font-semibold text-gray-600 dark:text-gray-300">{filteredTransactions.length}</span> transaction{filteredTransactions.length !== 1 ? 's' : ''}
                  {txTypeFilter !== 'all' && (
                    <span className="ml-1">({TX_TYPE_FILTER_OPTIONS.find((f) => f.key === txTypeFilter)?.label})</span>
                  )}
                </p>
              </div>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* ═══════════════════════════════════════════════════
          TRANSFER CONFIRMATION DIALOG (with user's own Password)
      ═══════════════════════════════════════════════════ */}
      <Dialog open={confirmOpen} onOpenChange={(open) => !open && setConfirmOpen(false)}>
        <DialogContent className="max-w-md dark:bg-gray-900">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <div className="p-1.5 rounded-lg bg-gradient-to-br from-[#e94560] to-orange-500">
                <ShieldCheck className="h-4 w-4 text-white" />
              </div>
              Confirm Transfer
            </DialogTitle>
          </DialogHeader>

          {/* Transfer summary */}
          <div className="space-y-4">
            <div className="bg-gradient-to-br from-gray-50 to-gray-100 dark:from-white/5 dark:to-white/10 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">From</span>
                <span className="text-sm font-bold text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: ACCOUNT_CONFIG[fromAccount as AccountKey]?.gradient ? '#10b981' : '#6b7280' }} />
                  {ACCOUNT_LABELS[fromAccount] || fromAccount}
                </span>
              </div>
              <div className="flex justify-center">
                <div className="p-1.5 rounded-full bg-[#e94560]/10">
                  <ArrowDownUp className="h-4 w-4 text-[#e94560]" />
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">To</span>
                <span className="text-sm font-bold text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: ACCOUNT_CONFIG[toAccount as AccountKey]?.gradient ? '#10b981' : '#6b7280' }} />
                  {ACCOUNT_LABELS[toAccount] || toAccount}
                </span>
              </div>
              <Separator className="dark:bg-white/10" />
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Amount</span>
                <span className="text-xl font-extrabold bg-gradient-to-r from-[#e94560] to-orange-500 bg-clip-text text-transparent">
                  {formatCurrency(transferAmount)}
                </span>
              </div>
            </div>

            {/* Password confirmation */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5" />
                Enter your password to confirm
              </Label>
              <div className="relative">
                <Input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Your password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value)
                    setPasswordError('')
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleConfirmTransfer()
                  }}
                  className="h-11 pr-10 bg-gray-50 border-gray-200 dark:bg-white/5 dark:border-white/10 dark:text-white"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {passwordError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-medium flex items-center gap-1.5">
                  <span className="w-1 h-1 rounded-full bg-rose-500" />
                  {passwordError}
                </p>
              )}
            </div>

            <p className="text-xs text-gray-400 dark:text-gray-500 text-center">
              This action cannot be undone. Please double-check the details above.
            </p>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setConfirmOpen(false)}
              className="flex-1 h-11 dark:bg-white/5 dark:border-white/10 dark:text-white dark:hover:bg-white/10"
              disabled={verifying || transferring}
            >
              Cancel
            </Button>
            <Button
              className="flex-1 h-11 bg-gradient-to-r from-[#e94560] to-orange-500 hover:from-[#d63850] hover:to-orange-600 text-white font-bold shadow-lg shadow-[#e94560]/20"
              onClick={handleConfirmTransfer}
              disabled={verifying || transferring || !confirmPassword.trim()}
            >
              {verifying || transferring ? (
                <>
                  <span className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-2" />
                  Processing...
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4 mr-2" />
                  Confirm & Transfer
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ═══════════════════════════════════════════════════
          ADD / WITHDRAW MONEY DIALOG (with Superadmin Password)
      ═══════════════════════════════════════════════════ */}
      <Dialog
        open={addWithdrawDialog.open}
        onOpenChange={(open) => !open && setAddWithdrawDialog((prev) => ({ ...prev, open: false }))}
      >
        <DialogContent className="max-w-md dark:bg-gray-900">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <div className={`p-1.5 rounded-lg ${
                addWithdrawDialog.action === 'add'
                  ? 'bg-gradient-to-br from-emerald-500 to-emerald-600'
                  : 'bg-gradient-to-br from-rose-500 to-rose-600'
              }`}>
                {addWithdrawDialog.action === 'add' ? (
                  <Plus className="h-4 w-4 text-white" />
                ) : (
                  <Minus className="h-4 w-4 text-white" />
                )}
              </div>
              {addWithdrawDialog.action === 'add'
                ? `Add Money to ${ACCOUNT_CONFIG[addWithdrawDialog.account].label}`
                : `Withdraw from ${ACCOUNT_CONFIG[addWithdrawDialog.account].label}`}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {/* Account info display */}
            <div className="bg-gradient-to-br from-gray-50 to-gray-100 dark:from-white/5 dark:to-white/10 rounded-xl p-4">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-xl bg-gradient-to-br ${ACCOUNT_CONFIG[addWithdrawDialog.account].gradient}`}>
                  {(() => {
                    const Icon = ACCOUNT_CONFIG[addWithdrawDialog.account].icon
                    return <Icon className="h-5 w-5 text-white" />
                  })()}
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                    {ACCOUNT_CONFIG[addWithdrawDialog.account].label}
                  </p>
                  <p className="text-lg font-extrabold text-gray-900 dark:text-white">
                    Current Balance: {formatCurrency(getBalance(addWithdrawDialog.account))}
                  </p>
                </div>
              </div>
            </div>

            {/* Amount */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                Amount *
              </Label>
              <Input
                type="number"
                min={0}
                placeholder="0.00"
                value={awAmount || ''}
                onChange={(e) => setAwAmount(parseFloat(e.target.value) || 0)}
                className="h-11 text-lg font-bold bg-gray-50 border-gray-200 dark:bg-white/5 dark:border-white/10 dark:text-white"
                autoFocus
              />
            </div>

            {/* Description */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                Description (optional)
              </Label>
              <Input
                placeholder="Reason for this transaction"
                value={awDescription}
                onChange={(e) => setAwDescription(e.target.value)}
                className="h-11 bg-gray-50 border-gray-200 dark:bg-white/5 dark:border-white/10 dark:text-white"
              />
            </div>

            {/* Superadmin Password */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5" />
                Superadmin Password *
              </Label>
              <div className="relative">
                <Input
                  type={awShowPassword ? 'text' : 'password'}
                  placeholder="Enter superadmin password"
                  value={awPassword}
                  onChange={(e) => {
                    setAwPassword(e.target.value)
                    setAwError('')
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddWithdraw()
                  }}
                  className="h-11 pr-10 bg-gray-50 border-gray-200 dark:bg-white/5 dark:border-white/10 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setAwShowPassword(!awShowPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                >
                  {awShowPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Error state */}
            {awError && (
              <div className="flex items-start gap-2 px-3 py-2 bg-rose-50 dark:bg-rose-900/20 rounded-lg">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 mt-1.5 flex-shrink-0" />
                <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{awError}</p>
              </div>
            )}

            <p className="text-xs text-gray-400 dark:text-gray-500 text-center">
              {addWithdrawDialog.action === 'add'
                ? 'This will add funds to the selected account. Please verify all details.'
                : 'This will deduct funds from the selected account. Please verify all details.'}
            </p>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setAddWithdrawDialog((prev) => ({ ...prev, open: false }))}
              className="flex-1 h-11 dark:bg-white/5 dark:border-white/10 dark:text-white dark:hover:bg-white/10"
              disabled={awVerifying || awSubmitting}
            >
              Cancel
            </Button>
            <Button
              className={`flex-1 h-11 text-white font-bold shadow-lg ${
                addWithdrawDialog.action === 'add'
                  ? 'bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 shadow-emerald-500/20'
                  : 'bg-gradient-to-r from-rose-500 to-rose-600 hover:from-rose-600 hover:to-rose-700 shadow-rose-500/20'
              }`}
              onClick={handleAddWithdraw}
              disabled={awVerifying || awSubmitting || awAmount <= 0 || !awPassword.trim()}
            >
              {awVerifying || awSubmitting ? (
                <>
                  <span className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-2" />
                  {awVerifying ? 'Verifying...' : 'Processing...'}
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4 mr-2" />
                  {addWithdrawDialog.action === 'add' ? 'Add Money' : 'Withdraw Money'}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
