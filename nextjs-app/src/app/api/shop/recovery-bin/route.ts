import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { invalidateShopData } from '@/lib/response-cache'

// ── Helpers ──────────────────────────────────────────────────────────────

type AccountField = 'cashBalance' | 'mpesaBalance' | 'bankBalance'

function getAccountField(account: string): AccountField | null {
  switch (account) {
    case 'cash': return 'cashBalance'
    case 'mpesa': return 'mpesaBalance'
    case 'bank': return 'bankBalance'
    default: return null
  }
}

async function deductFromAccount(
  shopId: string,
  account: string,
  amount: number,
  txType: string,
  description: string,
  referenceId: string,
  userId: string,
  userName: string
) {
  const field = getAccountField(account)
  if (!field || amount <= 0) return

  let accountBalance = await db.accountBalance.findUnique({ where: { shopId } })
  if (!accountBalance) {
    accountBalance = await db.accountBalance.create({
      data: { shopId, cashBalance: 0, mpesaBalance: 0, bankBalance: 0 },
    })
  }

  await db.accountBalance.update({
    where: { shopId },
    data: { [field]: { decrement: amount } },
  })

  await db.accountTransaction.create({
    data: {
      shopId,
      accountBalanceId: accountBalance.id,
      type: txType,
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

async function restoreStock(
  shopId: string,
  stockId: string | null,
  quantity: number,
  itemName: string,
) {
  if (!stockId) return
  const stockItem = await db.stock.findFirst({ where: { id: stockId, shopId } })
  if (stockItem) {
    await db.stock.update({
      where: { id: stockId },
      data: { quantity: Math.max(0, stockItem.quantity - quantity) },
    })
    await db.stockHistory.create({
      data: {
        shopId,
        stockId,
        action: 'sale',
        quantity: -quantity,
        details: `Restored from recovery bin (sale restored): ${itemName} x${quantity}`,
        editedBy: 'system',
        editedByName: 'Recovery Bin',
      },
    })
  }
}

function parseDateField(val: unknown): Date | undefined {
  if (!val) return undefined
  try {
    return new Date(val as string)
  } catch {
    return undefined
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// GET — List deleted items with computed fields
// ═══════════════════════════════════════════════════════════════════════════

export async function GET(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const { searchParams } = new URL(request.url)
    const shopId = searchParams.get('shopId')
    const type = searchParams.get('type')

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // Pagination
    const page = parseInt(searchParams.get('page') || '1')
    const limit = Math.min(parseInt(searchParams.get('limit') || '500'), 1000)
    const skip = (page - 1) * limit

    // If type is "deleted_history", fetch permanently deleted items
    if (type === 'deleted_history') {
      const allPermDeleted = await db.deletedItem.findMany({
        where: { shopId, permanentlyDeleted: true },
        orderBy: { permanentlyDeletedAt: 'desc' },
      })

      const pagedItems = allPermDeleted.slice(skip, skip + limit)

      const result = pagedItems.map((item) => ({
        id: item.id,
        recordType: item.recordType,
        recordId: item.recordId,
        recordData: item.recordData,
        deletedBy: item.deletedBy,
        deletedByName: item.deletedByName,
        deletedAt: item.deletedAt.toISOString(),
        permanentlyDeletedAt: item.permanentlyDeletedAt?.toISOString() || null,
        permanentlyDeletedBy: item.permanentlyDeletedBy,
        permanentlyDeletedByName: item.permanentlyDeletedByName,
      }))

      const count = await db.deletedItem.count({
        where: { shopId, permanentlyDeleted: true },
      })

      return NextResponse.json({
        success: true,
        data: {
          items: result,
          counts: { deleted_history: count },
        },
      })
    }

    // Normal recovery bin: always get non-permanently-deleted items
    const allItems = await db.deletedItem.findMany({
      where: { shopId, permanentlyDeleted: false },
      orderBy: { deletedAt: 'desc' },
    })

    // Apply type filter for the actual displayed items
    const filteredItems = type && type !== 'all'
      ? allItems.filter((i) => i.recordType === type)
      : allItems

    const pagedItems = filteredItems.slice(skip, skip + limit)

    const now = new Date()
    const result = pagedItems.map((item) => {
      const deletedAt = new Date(item.deletedAt)
      const diffMs = now.getTime() - deletedAt.getTime()
      const diffDays = diffMs / (1000 * 60 * 60 * 24)
      const daysRemaining = Math.max(0, 7 - diffDays)

      let status: 'expiring' | 'warning' | 'safe' = 'safe'
      if (daysRemaining < 1) status = 'expiring'
      else if (daysRemaining < 3) status = 'warning'

      return {
        id: item.id,
        recordType: item.recordType,
        recordId: item.recordId,
        recordData: item.recordData,
        deletedBy: item.deletedBy,
        deletedByName: item.deletedByName,
        deletedAt: item.deletedAt.toISOString(),
        daysRemaining: Math.round(daysRemaining * 10) / 10,
        status,
      }
    })

    // Compute tab counts from ALL items (not filtered)
    const counts = {
      all: allItems.length,
      sale: allItems.filter((i) => i.recordType === 'sale').length,
      stock: allItems.filter((i) => i.recordType === 'stock').length,
      expense: allItems.filter((i) => i.recordType === 'expense').length,
      stock_purchase: allItems.filter((i) => i.recordType === 'stock_purchase').length,
      credit_sale: allItems.filter((i) => i.recordType === 'credit_sale').length,
      cash_credit: allItems.filter((i) => i.recordType === 'cash_credit').length,
    }

    return NextResponse.json({
      success: true,
      data: {
        items: result,
        counts,
      },
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    console.error('Recovery bin GET error:', error)
    return NextResponse.json({ success: false, error: `Failed to load recovery bin: ${msg}` }, { status: 500 })
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// POST — Restore a deleted item
// ═══════════════════════════════════════════════════════════════════════════

export async function POST(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await request.json()
    const { id, shopId } = body as { id: string; shopId: string }

    if (!id || !shopId) {
      return NextResponse.json({ success: false, error: 'id and shopId are required' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    const deletedItem = await db.deletedItem.findUnique({ where: { id } })
    if (!deletedItem || deletedItem.shopId !== shopId) {
      return NextResponse.json({ success: false, error: 'Deleted item not found' }, { status: 404 })
    }

    const recordData = JSON.parse(deletedItem.recordData) as Record<string, unknown>
    const userName = user.fullName || user.username

    // ─── Restore based on record type ───
    switch (deletedItem.recordType) {
      case 'sale': {
        // Restore the Sale record
        const saleData = recordData
        await db.sale.create({
          data: {
            id: saleData.id as string,
            shopId,
            stockId: (saleData.stockId as string) || null,
            itemName: saleData.itemName as string,
            quantity: Number(saleData.quantity) || 1,
            unitPrice: Number(saleData.unitPrice) || 0,
            totalPrice: Number(saleData.totalPrice) || 0,
            paymentMode: saleData.paymentMode as string || 'cash',
            soldBy: saleData.soldBy as string,
            soldByName: saleData.soldByName as string || '',
            date: parseDateField(saleData.date) || new Date(),
            receiptNo: saleData.receiptNo as string || '',
          },
        })

        // Restore edit history if present
        const editHistory = (saleData.editHistory || []) as Record<string, unknown>[]
        for (const eh of editHistory) {
          await db.saleEditHistory.create({
            data: {
              id: eh.id as string,
              saleId: saleData.id as string,
              editedBy: eh.editedBy as string,
              editedByName: eh.editedByName as string || '',
              previousQty: eh.previousQty as number | null,
              previousTotalPrice: eh.previousTotalPrice as number | null,
              previousPaymentMode: eh.previousPaymentMode as string | null,
              newQty: eh.newQty as number | null,
              newTotalPrice: eh.newTotalPrice as number | null,
              newPaymentMode: eh.newPaymentMode as string | null,
              date: parseDateField(eh.date) || new Date(),
            },
          })
        }

        // Re-apply stock deduction
        if (saleData.stockId) {
          const stockItem = await db.stock.findFirst({ where: { id: saleData.stockId as string, shopId } })
          if (stockItem) {
            await db.stock.update({
              where: { id: saleData.stockId as string },
              data: { quantity: Math.max(0, stockItem.quantity - (Number(saleData.quantity) || 0)) },
            })
            await db.stockHistory.create({
              data: {
                shopId,
                stockId: saleData.stockId as string,
                action: 'sale',
                quantity: -(Number(saleData.quantity) || 0),
                details: `Restored from recovery bin: ${saleData.itemName} x${saleData.quantity}`,
                editedBy: 'system',
                editedByName: 'Recovery Bin',
              },
            })
          }
        }

        // Re-apply account balance addition
        if (saleData.paymentMode && saleData.totalPrice) {
          const pm = saleData.paymentMode as string
          const tp = Number(saleData.totalPrice)
          let accountBalance = await db.accountBalance.findUnique({ where: { shopId } })
          if (!accountBalance) {
            accountBalance = await db.accountBalance.create({
              data: { shopId, cashBalance: 0, mpesaBalance: 0, bankBalance: 0 },
            })
          }
          const field = getAccountField(pm)
          if (field) {
            const updateData: Record<string, number> = {}
            updateData[field] = (accountBalance[field] as number) + tp
            await db.accountBalance.update({
              where: { shopId },
              data: updateData,
            })
            await db.accountTransaction.create({
              data: {
                shopId,
                accountBalanceId: accountBalance.id,
                type: 'sale_income',
                fromAccount: 'external',
                toAccount: pm,
                amount: tp,
                description: `Restored from recovery bin - Sale: ${saleData.itemName}`,
                referenceId: saleData.id as string,
                recordedBy: user.id,
                recordedByName: userName,
              },
            })
          }
        }
        break
      }

      case 'stock': {
        // Restore the Stock record
        const stockData = recordData
        await db.stock.create({
          data: {
            id: stockData.id as string,
            shopId,
            name: stockData.name as string,
            buyingPrice: Number(stockData.buyingPrice) || 0,
            sellingPrice: Number(stockData.sellingPrice) || 0,
            quantity: Number(stockData.quantity) || 0,
            threshold: Number(stockData.threshold) || 5,
            expiryDate: parseDateField(stockData.expiryDate) || null,
            expiryReminder: stockData.expiryReminder as string || '',
            expiryReminderDate: parseDateField(stockData.expiryReminderDate) || null,
            dateAdded: parseDateField(stockData.dateAdded) || new Date(),
          },
        })

        // Set sales' stockId back to null — don't mess with existing sales
        // No action needed here since the stockId was already nullified during delete

        // Restore stock history if present
        const stockHist = (stockData.stockHistory || []) as Record<string, unknown>[]
        for (const sh of stockHist) {
          await db.stockHistory.create({
            data: {
              id: sh.id as string,
              shopId,
              stockId: stockData.id as string,
              action: sh.action as string,
              quantity: Number(sh.quantity) || 0,
              previousValues: (sh.previousValues as string) || '',
              details: (sh.details as string) || '',
              editedBy: (sh.editedBy as string) || '',
              editedByName: (sh.editedByName as string) || '',
              date: parseDateField(sh.date) || new Date(),
            },
          })
        }
        break
      }

      case 'expense': {
        // Restore the Expense record
        const expData = recordData
        await db.expense.create({
          data: {
            id: expData.id as string,
            shopId,
            expenseType: expData.expenseType as string || 'daily',
            person: expData.person as string || '',
            authorizedBy: expData.authorizedBy as string || '',
            reason: expData.reason as string,
            amount: Number(expData.amount) || 0,
            paidFrom: expData.paidFrom as string || 'cash',
            date: parseDateField(expData.date) || new Date(),
            postedBy: expData.postedBy as string,
            postedByName: expData.postedByName as string || '',
            saveAsUsual: Boolean(expData.saveAsUsual),
          },
        })

        // Re-deduct from account balance
        if (expData.paidFrom && expData.amount) {
          await deductFromAccount(
            shopId,
            expData.paidFrom as string,
            Number(expData.amount),
            'expense_payment',
            `Restored from recovery bin - Expense: ${expData.reason}`,
            expData.id as string,
            user.id,
            userName,
          )
        }
        break
      }

      case 'stock_purchase': {
        // Restore the StockPurchase record
        const spData = recordData
        await db.stockPurchase.create({
          data: {
            id: spData.id as string,
            shopId,
            purchaseDate: parseDateField(spData.purchaseDate) || new Date(),
            deadline: parseDateField(spData.deadline) || null,
            supplierName: spData.supplierName as string || '',
            items: (spData.items as string) || '[]',
            itemsTotalAmount: Number(spData.itemsTotalAmount) || 0,
            itemsPayments: (spData.itemsPayments as string) || '[]',
            itemsAmountPaid: Number(spData.itemsAmountPaid) || 0,
            itemsBalance: Number(spData.itemsBalance) || 0,
            itemsPaymentStatus: spData.itemsPaymentStatus as string || 'unpaid',
            invoiceReceipt: spData.invoiceReceipt as string || '',
            shippingCostName: spData.shippingCostName as string || '',
            shippingCostAmount: Number(spData.shippingCostAmount) || 0,
            shippingCostPaidFrom: spData.shippingCostPaidFrom as string || '',
            shippingCostAmountPaid: Number(spData.shippingCostAmountPaid) || 0,
            shippingCostBalance: Number(spData.shippingCostBalance) || 0,
            shippingPaymentStatus: spData.shippingPaymentStatus as string || 'unpaid',
            recordedBy: spData.recordedBy as string || '',
            recordedByName: spData.recordedByName as string || '',
          },
        })

        // Restore edit history
        const spEditHistory = (spData.editHistory || []) as Record<string, unknown>[]
        for (const eh of spEditHistory) {
          await db.stockPurchaseEditHistory.create({
            data: {
              id: eh.id as string,
              shopId,
              stockPurchaseId: spData.id as string,
              editedBy: eh.editedBy as string,
              editedByName: eh.editedByName as string || '',
              previousValues: (eh.previousValues as string) || '{}',
              newValues: (eh.newValues as string) || '{}',
              changes: (eh.changes as string) || '[]',
              date: parseDateField(eh.date) || new Date(),
            },
          })
        }

        // Restore payments
        const spPayments = (spData.payments || []) as Record<string, unknown>[]
        for (const p of spPayments) {
          await db.stockPurchasePayment.create({
            data: {
              id: p.id as string,
              shopId,
              stockPurchaseId: spData.id as string,
              paymentType: p.paymentType as string || 'items',
              amount: Number(p.amount) || 0,
              paymentMode: p.paymentMode as string || 'cash',
              recordedBy: p.recordedBy as string || '',
              recordedByName: p.recordedByName as string || '',
              date: parseDateField(p.date) || new Date(),
            },
          })
        }

        // Re-deduct account balances based on itemsPayments and shippingCostPaidFrom
        // Items payments
        const itemsPaymentsParsed: Array<{ paidFrom: string; amount: number }> =
          JSON.parse((spData.itemsPayments as string) || '[]')
        for (const ip of itemsPaymentsParsed) {
          if (ip.paidFrom && ip.amount > 0) {
            await deductFromAccount(
              shopId,
              ip.paidFrom,
              ip.amount,
              'stock_purchase',
              `Restored from recovery bin - Stock purchase items payment`,
              spData.id as string,
              user.id,
              userName,
            )
          }
        }

        // Shipping cost payment
        if (spData.shippingCostPaidFrom && spData.shippingCostAmountPaid) {
          await deductFromAccount(
            shopId,
            spData.shippingCostPaidFrom as string,
            Number(spData.shippingCostAmountPaid),
            'stock_purchase',
            `Restored from recovery bin - Stock purchase shipping payment`,
            spData.id as string,
            user.id,
            userName,
          )
        }
        break
      }

      case 'credit_sale': {
        // Restore the CreditSale record
        const csData = recordData
        await db.creditSale.create({
          data: {
            id: csData.id as string,
            shopId,
            creditorName: csData.creditorName as string,
            creditorPhone: csData.creditorPhone as string || '',
            itemSource: csData.itemSource as string || 'stock',
            stockId: csData.stockId as string || '',
            itemName: csData.itemName as string,
            quantity: Number(csData.quantity) || 1,
            total: Number(csData.total) || 0,
            eachUnit: Number(csData.eachUnit) || 0,
            extraCharges: (csData.extraCharges as string) || '[]',
            deadline: parseDateField(csData.deadline) || null,
            receiptNo: csData.receiptNo as string || '',
            status: csData.status as string || 'unpaid',
            balance: Number(csData.balance) || 0,
            deposit: Number(csData.deposit) || 0,
            recordedBy: csData.recordedBy as string || '',
            recordedByName: csData.recordedByName as string || '',
            date: parseDateField(csData.date) || new Date(),
          },
        })

        // Restore edit history
        const csEditHistory = (csData.editHistory || []) as Record<string, unknown>[]
        for (const eh of csEditHistory) {
          await db.creditSaleEditHistory.create({
            data: {
              id: eh.id as string,
              creditSaleId: csData.id as string,
              editedBy: eh.editedBy as string,
              editedByName: eh.editedByName as string || '',
              previousValues: (eh.previousValues as string) || '{}',
              newValues: (eh.newValues as string) || '{}',
              changes: (eh.changes as string) || '[]',
              date: parseDateField(eh.date) || new Date(),
            },
          })
        }

        // Restore payments
        const csPayments = (csData.payments || []) as Record<string, unknown>[]
        for (const p of csPayments) {
          await db.creditPayment.create({
            data: {
              id: p.id as string,
              shopId,
              creditSaleId: csData.id as string,
              amount: Number(p.amount) || 0,
              paymentMode: p.paymentMode as string || 'cash',
              recordedBy: p.recordedBy as string || '',
              recordedByName: p.recordedByName as string || '',
              date: parseDateField(p.date) || new Date(),
            },
          })
        }

        // Re-deduct stock if stockId exists
        if (csData.stockId) {
          await restoreStock(
            shopId,
            csData.stockId as string,
            Number(csData.quantity) || 0,
            csData.itemName as string,
          )
        }

        // Re-deduct balances for cash-type extra charges
        const extraCharges: Array<{ description: string; amount: number; chargeType: string; deductFrom: string }> =
          JSON.parse((csData.extraCharges as string) || '[]')
        for (const ec of extraCharges) {
          if (ec.chargeType === 'cash' && ec.deductFrom && ec.deductFrom !== 'daily_sales') {
            await deductFromAccount(
              shopId,
              ec.deductFrom,
              ec.amount,
              'manual_adjustment',
              `Restored from recovery bin - Credit sale extra charge: ${ec.description}`,
              csData.id as string,
              user.id,
              userName,
            )
          }
        }
        break
      }

      case 'cash_credit': {
        // Restore the CashCredit record
        const ccData = recordData
        await db.cashCredit.create({
          data: {
            id: ccData.id as string,
            shopId,
            creditorName: ccData.creditorName as string,
            creditorPhone: ccData.creditorPhone as string || '',
            amount: Number(ccData.amount) || 0,
            cashDisbursements: (ccData.cashDisbursements as string) || '[]',
            authorizedBy: ccData.authorizedBy as string || '',
            authorizedByName: ccData.authorizedByName as string || '',
            reason: ccData.reason as string || '',
            deadline: parseDateField(ccData.deadline) || null,
            deductFromSales: Boolean(ccData.deductFromSales),
            receiptNo: ccData.receiptNo as string || '',
            status: ccData.status as string || 'unpaid',
            balance: Number(ccData.balance) || 0,
            recordedBy: ccData.recordedBy as string || '',
            recordedByName: ccData.recordedByName as string || '',
            date: parseDateField(ccData.date) || new Date(),
          },
        })

        // Restore edit history
        const ccEditHistory = (ccData.editHistory || []) as Record<string, unknown>[]
        for (const eh of ccEditHistory) {
          await db.cashCreditEditHistory.create({
            data: {
              id: eh.id as string,
              cashCreditId: ccData.id as string,
              editedBy: eh.editedBy as string,
              editedByName: eh.editedByName as string || '',
              previousValues: (eh.previousValues as string) || '{}',
              newValues: (eh.newValues as string) || '{}',
              changes: (eh.changes as string) || '[]',
              date: parseDateField(eh.date) || new Date(),
            },
          })
        }

        // Restore payments
        const ccPayments = (ccData.payments || []) as Record<string, unknown>[]
        for (const p of ccPayments) {
          await db.cashPayment.create({
            data: {
              id: p.id as string,
              shopId,
              cashCreditId: ccData.id as string,
              amount: Number(p.amount) || 0,
              paymentMode: p.paymentMode as string || 'cash',
              recordedBy: p.recordedBy as string || '',
              recordedByName: p.recordedByName as string || '',
              date: parseDateField(p.date) || new Date(),
            },
          })
        }

        // Re-deduct balances for cash disbursements
        const disbursements: Array<{ amount: number; paidFrom: string }> =
          JSON.parse((ccData.cashDisbursements as string) || '[]')
        for (const d of disbursements) {
          if (d.paidFrom && d.paidFrom !== 'daily_sales' && d.amount > 0) {
            await deductFromAccount(
              shopId,
              d.paidFrom,
              d.amount,
              'manual_adjustment',
              `Restored from recovery bin - Cash credit disbursement: ${ccData.creditorName}`,
              ccData.id as string,
              user.id,
              userName,
            )
          }
        }
        break
      }

      default:
        return NextResponse.json({ success: false, error: `Unknown record type: ${deletedItem.recordType}` }, { status: 400 })
    }

    // Delete the DeletedItem record
    await db.deletedItem.delete({ where: { id } })

    // Log activity
    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'restore_from_recovery_bin',
        details: `Restored ${deletedItem.recordType} from recovery bin (original ID: ${deletedItem.recordId})`,
      },
    })

    invalidateShopData(shopId)

    return NextResponse.json({
      success: true,
      data: {
        message: `${deletedItem.recordType.replace('_', ' ')} restored successfully`,
        recordType: deletedItem.recordType,
      },
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    console.error('Recovery bin POST (restore) error:', error)
    return NextResponse.json({ success: false, error: `Restore failed: ${msg}` }, { status: 500 })
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// DELETE — Permanently delete a deleted item
// ═══════════════════════════════════════════════════════════════════════════

export async function DELETE(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await request.json()
    const { id, shopId } = body as { id: string; shopId: string }

    if (!id || !shopId) {
      return NextResponse.json({ success: false, error: 'id and shopId are required' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    const deletedItem = await db.deletedItem.findUnique({ where: { id } })
    if (!deletedItem || deletedItem.shopId !== shopId) {
      return NextResponse.json({ success: false, error: 'Deleted item not found' }, { status: 404 })
    }

    // Mark as permanently deleted instead of actually deleting
    await db.deletedItem.update({
      where: { id },
      data: {
        permanentlyDeleted: true,
        permanentlyDeletedAt: new Date(),
        permanentlyDeletedBy: user.id,
        permanentlyDeletedByName: user.fullName || user.username,
      },
    })

    // Log activity
    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'permanent_delete_recovery_bin',
        details: `Permanently deleted ${deletedItem.recordType} from recovery bin (original ID: ${deletedItem.recordId})`,
      },
    })

    invalidateShopData(shopId)

    return NextResponse.json({
      success: true,
      data: {
        message: `${deletedItem.recordType.replace('_', ' ')} permanently deleted`,
        recordType: deletedItem.recordType,
      },
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    console.error('Recovery bin DELETE (permanent) error:', error)
    return NextResponse.json({ success: false, error: `Delete failed: ${msg}` }, { status: 500 })
  }
}
