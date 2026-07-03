import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'
import { invalidateShopData } from '@/lib/response-cache'

// ── Types ────────────────────────────────────────────────────────────────
interface StockItem {
  name: string
  qty: number
  totalPrice: number
}

interface ItemPayment {
  paidFrom: string
  amount: number
}

type AccountField = 'cashBalance' | 'mpesaBalance' | 'bankBalance'



function getAccountField(account: string): AccountField | null {
  switch (account) {
    case 'cash': return 'cashBalance'
    case 'mpesa': return 'mpesaBalance'
    case 'bank': return 'bankBalance'
    default: return null
  }
}

function getPaymentStatus(total: number, paid: number): 'paid' | 'partial' | 'unpaid' {
  if (paid <= 0) return 'unpaid'
  if (paid >= total) return 'paid'
  return 'partial'
}

async function deductFromAccount(
  shopId: string,
  account: string,
  amount: number,
  description: string,
  referenceId: string,
  userId: string,
  userName: string
) {
  const field = getAccountField(account)
  if (!field || amount <= 0) return

  const accountBalance = await db.accountBalance.findUnique({ where: { shopId } })
  if (accountBalance) {
    await db.accountBalance.update({
      where: { shopId },
      data: { [field]: { decrement: amount } },
    })
    await db.accountTransaction.create({
      data: {
        shopId,
        accountBalanceId: accountBalance.id,
        type: 'stock_purchase',
        fromAccount: account,
        toAccount: '',
        amount,
        description,
        referenceId,
        recordedBy: userId,
        recordedByName: userName,
      },
    })
  }
}

// ── GET: List all stock purchases for a shop ────────────────────────────
export async function GET(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { searchParams } = new URL(request.url)
    const shopId = searchParams.get('shopId')
    const dateFrom = searchParams.get('dateFrom')
    const dateTo = searchParams.get('dateTo')
    const status = searchParams.get('status')

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied to this shop' }, { status: 403 })
    }

    if (!hasPermission(user, 'add_product') && !hasPermission(user, 'receive_stock') && user.role !== 'owner' && user.role !== 'superadmin') {
      return NextResponse.json({ success: false, error: 'No permission to view stock purchases' }, { status: 403 })
    }

    // Pagination
    const page = parseInt(searchParams.get('page') || '1')
    const limit = Math.min(parseInt(searchParams.get('limit') || '500'), 1000)
    const skip = (page - 1) * limit

    const where: Record<string, unknown> = { shopId }

    // Date filtering
    if (dateFrom || dateTo) {
      const dateFilter: Record<string, Date> = {}
      if (dateFrom) dateFilter.gte = new Date(dateFrom)
      if (dateTo) dateFilter.lte = new Date(dateTo)
      where.purchaseDate = dateFilter
    }

    // Status filtering (matches either itemsPaymentStatus or shippingPaymentStatus)
    if (status) {
      where.OR = [
        { itemsPaymentStatus: status },
        { shippingPaymentStatus: status },
      ]
    }

    const purchases = await db.stockPurchase.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip,
      include: {
        editHistory: { orderBy: { date: 'desc' } },
        payments: { orderBy: { date: 'desc' } },
      },
    })

    return NextResponse.json({
      success: true,
      data: purchases.map((p) => ({
        id: p.id,
        shopId: p.shopId,
        purchaseDate: p.purchaseDate.toISOString(),
        deadline: p.deadline?.toISOString() || null,
        supplierName: p.supplierName,
        items: p.items,
        itemsTotalAmount: p.itemsTotalAmount,
        itemsPayments: p.itemsPayments,
        itemsAmountPaid: p.itemsAmountPaid,
        itemsBalance: p.itemsBalance,
        itemsPaymentStatus: p.itemsPaymentStatus,
        invoiceReceipt: p.invoiceReceipt,
        shippingCostName: p.shippingCostName,
        shippingCostAmount: p.shippingCostAmount,
        shippingCostPaidFrom: p.shippingCostPaidFrom,
        shippingCostAmountPaid: p.shippingCostAmountPaid,
        shippingCostBalance: p.shippingCostBalance,
        shippingPaymentStatus: p.shippingPaymentStatus,
        recordedBy: p.recordedBy,
        recordedByName: p.recordedByName,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
        editHistory: p.editHistory.map((e) => ({
          id: e.id,
          stockPurchaseId: e.stockPurchaseId,
          editedBy: e.editedBy,
          editedByName: e.editedByName,
          previousValues: e.previousValues,
          newValues: e.newValues,
          changes: e.changes,
          date: e.date.toISOString(),
        })),
        payments: p.payments.map((pay) => ({
          id: pay.id,
          stockPurchaseId: pay.stockPurchaseId,
          paymentType: pay.paymentType,
          amount: pay.amount,
          paymentMode: pay.paymentMode,
          recordedBy: pay.recordedBy,
          recordedByName: pay.recordedByName,
          date: pay.date.toISOString(),
        })),
      })),
    })
  } catch (error) {
    console.error('Stock purchases GET error:', error)
    return NextResponse.json({ success: false, error: 'Failed to fetch stock purchases' }, { status: 500 })
  }
}

// ── POST: Create a new stock purchase ───────────────────────────────────
export async function POST(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    if (!hasPermission(user, 'add_product') && !hasPermission(user, 'receive_stock') && user.role !== 'owner' && user.role !== 'superadmin') {
      return NextResponse.json({ success: false, error: 'No permission to add stock purchases' }, { status: 403 })
    }

    const body = await request.json()
    const {
      shopId,
      purchaseDate,
      deadline,
      supplierName,
      items,
      itemsPayments,
      invoiceReceipt,
      shippingCostName,
      shippingCostAmount,
      shippingCostPaidFrom,
      shippingCostAmountPaid,
      recordedBy,
      recordedByName,
    } = body

    // ── Validation ──────────────────────────────────────────────────
    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }
    if (!supplierName || supplierName.trim() === '') {
      return NextResponse.json({ success: false, error: 'supplierName is required' }, { status: 400 })
    }

    // Parse and validate items
    const itemsList: StockItem[] = typeof items === 'string' ? JSON.parse(items) : (items || [])
    if (!Array.isArray(itemsList) || itemsList.length === 0) {
      return NextResponse.json({ success: false, error: 'At least one item is required' }, { status: 400 })
    }

    // Parse items payments
    const itemsPaymentsList: ItemPayment[] = typeof itemsPayments === 'string'
      ? JSON.parse(itemsPayments)
      : (itemsPayments || [])

    // ── Calculate items totals ──────────────────────────────────────
    const itemsTotalAmount = itemsList.reduce((sum, item) => sum + (Number(item.totalPrice) || 0), 0)
    const itemsAmountPaid = itemsPaymentsList.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    const itemsBalance = itemsTotalAmount - itemsAmountPaid
    const itemsPaymentStatus = getPaymentStatus(itemsTotalAmount, itemsAmountPaid)

    // ── Calculate shipping totals ───────────────────────────────────
    const shippingCost = Number(shippingCostAmount) || 0
    const shippingPaid = Number(shippingCostAmountPaid) || 0
    const shippingCostBalance = shippingCost - shippingPaid
    const shippingPaymentStatus = getPaymentStatus(shippingCost, shippingPaid)

    // ── Create the purchase ─────────────────────────────────────────
    const purchase = await db.stockPurchase.create({
      data: {
        shopId,
        purchaseDate: purchaseDate ? new Date(purchaseDate) : new Date(),
        deadline: deadline ? new Date(deadline) : null,
        supplierName: supplierName || '',
        items: JSON.stringify(itemsList),
        itemsTotalAmount,
        itemsPayments: JSON.stringify(itemsPaymentsList),
        itemsAmountPaid,
        itemsBalance,
        itemsPaymentStatus,
        invoiceReceipt: invoiceReceipt || '',
        shippingCostName: shippingCostName || '',
        shippingCostAmount: shippingCost,
        shippingCostPaidFrom: shippingCostPaidFrom || '',
        shippingCostAmountPaid: shippingPaid,
        shippingCostBalance,
        shippingPaymentStatus,
        recordedBy: recordedBy || user.id,
        recordedByName: recordedByName || user.fullName || user.username,
      },
    })

    // ── Create StockPurchasePayment records for initial items payments ──
    const recorderId = recordedBy || user.id
    const recorderName = recordedByName || user.fullName || user.username
    const purchaseDateObj = purchaseDate ? new Date(purchaseDate) : new Date()

    for (const payment of itemsPaymentsList) {
      const payAmt = Number(payment.amount) || 0
      if (payAmt > 0) {
        await db.stockPurchasePayment.create({
          data: {
            shopId,
            stockPurchaseId: purchase.id,
            paymentType: 'items',
            amount: payAmt,
            paymentMode: payment.paidFrom?.toLowerCase() || 'cash',
            date: purchaseDateObj,
            recordedBy: recorderId,
            recordedByName: recorderName,
          },
        })
      }
    }

    // ── Create StockPurchasePayment record for initial shipping payment ──
    if (shippingPaid > 0) {
      await db.stockPurchasePayment.create({
        data: {
          shopId,
          stockPurchaseId: purchase.id,
          paymentType: 'shipping',
          amount: shippingPaid,
          paymentMode: shippingCostPaidFrom?.toLowerCase() || 'cash',
          date: purchaseDateObj,
          recordedBy: recorderId,
          recordedByName: recorderName,
        },
      })
    }

    // ── Deduct from account balances for item payments ──────────────
    for (const payment of itemsPaymentsList) {
      const account = payment.paidFrom?.toLowerCase()
      if (account === 'cash' || account === 'mpesa' || account === 'bank') {
        await deductFromAccount(
          shopId,
          account,
          Number(payment.amount) || 0,
          `Stock purchase items - ${supplierName || 'Unknown supplier'}`,
          purchase.id,
          recorderId,
          recorderName
        )
      }
    }

    // ── Deduct from account balance for shipping cost ───────────────
    if (shippingPaid > 0 && shippingCostPaidFrom) {
      const account = shippingCostPaidFrom.toLowerCase()
      if (account === 'cash' || account === 'mpesa' || account === 'bank') {
        await deductFromAccount(
          shopId,
          account,
          shippingPaid,
          `Stock purchase shipping - ${shippingCostName || supplierName || 'Unknown'}`,
          purchase.id,
          recorderId,
          recorderName
        )
      }
    }

    // ── Activity log ────────────────────────────────────────────────
    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'add_stock_purchase',
        details: `Stock purchase from ${supplierName || 'Unknown supplier'} - KSh ${itemsTotalAmount}`,
      },
    })

    invalidateShopData(shopId)

    return NextResponse.json({
      success: true,
      data: {
        id: purchase.id,
        shopId: purchase.shopId,
        purchaseDate: purchase.purchaseDate.toISOString(),
        deadline: purchase.deadline?.toISOString() || null,
        supplierName: purchase.supplierName,
        items: purchase.items,
        itemsTotalAmount: purchase.itemsTotalAmount,
        itemsPayments: purchase.itemsPayments,
        itemsAmountPaid: purchase.itemsAmountPaid,
        itemsBalance: purchase.itemsBalance,
        itemsPaymentStatus: purchase.itemsPaymentStatus,
        invoiceReceipt: purchase.invoiceReceipt,
        shippingCostName: purchase.shippingCostName,
        shippingCostAmount: purchase.shippingCostAmount,
        shippingCostPaidFrom: purchase.shippingCostPaidFrom,
        shippingCostAmountPaid: purchase.shippingCostAmountPaid,
        shippingCostBalance: purchase.shippingCostBalance,
        shippingPaymentStatus: purchase.shippingPaymentStatus,
        recordedBy: purchase.recordedBy,
        recordedByName: purchase.recordedByName,
        createdAt: purchase.createdAt.toISOString(),
        updatedAt: purchase.updatedAt.toISOString(),
      },
    }, { status: 201 })
  } catch (error) {
    console.error('Stock purchase POST error:', error)
    return NextResponse.json({ success: false, error: 'Failed to record stock purchase' }, { status: 500 })
  }
}
