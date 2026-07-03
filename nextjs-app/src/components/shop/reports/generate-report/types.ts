export type ReportType = 'net_profit' | 'all' | 'all_net' | 'sales' | 'expenses' | 'stock' | 'credit' | 'supplier'

export interface ReportPreview {
  sales?: {
    totalRevenue: number
    totalTransactions: number
    cashTotal: number
    mpesaTotal: number
    bankTotal: number
    creditSaleTotal: number
    creditSaleCount: number
    bestSellingItems: { name: string; quantity: number; revenue: number }[]
    sales: { id: string; itemName: string; quantity: number; totalPrice: number; paymentMode: string; date: string }[]
  }
  expenses?: {
    totalExpenses: number
    totalEntries: number
    expenseTypeBreakdown: { type: string; total: number }[]
    expenses: { id: string; expenseType: string; reason: string; amount: number; date: string }[]
  }
  stock?: {
    totalItems: number
    totalQuantity: number
    totalStockValue: number
    totalRetailValue: number
    lowStockCount: number
    lowStockItems: { id: string; name: string; quantity: number; threshold: number }[]
    items: { id: string; name: string; quantity: number; buyingPrice: number; sellingPrice: number; stockValue: number }[]
  }
  credit?: {
    creditSales: {
      totalCredit: number
      totalWithExtra: number
      totalBalance: number
      unpaidCount: number
      partialCount: number
      paidCount: number
      items: {
        id: string; creditorName: string; itemName: string; total: number
        extraCharges: Array<{ description: string; amount: number; chargeType: string; deductFrom: string }>
        extraChargesTotal: number; grandTotal: number
        balance: number; status: string; date: string
      }[]
    }
    cashCredits: {
      totalAmount: number
      totalBalance: number
      unpaidCount: number
      partialCount: number
      paidCount: number
      items: { id: string; creditorName: string; amount: number; balance: number; status: string; date: string }[]
    }
  }
  supplier?: {
    totalCost: number
    totalPaid: number
    totalBalance: number
    totalRecords: number
    items: { id: string; supplierName: string; itemName: string; totalCost: number; amountPaid: number; balance: number; date: string }[]
    stockPurchasesItems?: { totalCost: number; totalPaid: number; balance: number; records: number }
    stockPurchasesShipping?: { totalCost: number; totalPaid: number; balance: number }
  }
  netProfit?: number
  outstandingBalances?: {
    creditBalance: number
    cashCreditBalance: number
    supplierBalance: number
  }
}

export interface NetProfitData {
  cashSale: {
    profit: number
    cashOnlyProfit: number
    paidCreditProfit: number
    paidServiceCharges: number
    paidCashGiven: number
    revenue: number
    costOfGoods: number
    count: number
    fullyPaidCreditCount: number
  }
  itemCredit: {
    profit: number
    outstandingProfit: number
    total: number
    grandTotal: number
    collected: number
    balance: number
    extraCharges: number
    serviceCharges: number
    cashGiven: number
    deductedCharges: number
    fullyPaidCount: number
    unpaidCount: number
    partialCount: number
    totalCount: number
  }
  cashCredit: {
    totalLent: number
    collected: number
    balance: number
    fullyPaidCount: number
    unpaidCount: number
    partialCount: number
    totalCount: number
  }
  expenses: { total: number; count: number }
  moneyAtRisk: number
  expectedProfit: number
  realProfit: number
}

export const COLORS = ['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899', '#f97316']