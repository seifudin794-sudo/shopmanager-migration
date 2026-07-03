import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'
import { formatCurrency } from '@/lib/auth'



// Convert a YYYY-MM-DD date string to UTC midnight start of that day
function parseDateStart(dateStr: string): Date {
  return new Date(dateStr + 'T00:00:00.000Z')
}

// Convert a YYYY-MM-DD date string to UTC end of that day (23:59:59.999)
function parseDateEnd(dateStr: string): Date {
  return new Date(dateStr + 'T23:59:59.999Z')
}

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

    if (!shopId) {
      return NextResponse.json({ success: false, error: 'shopId is required' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    if (!dateFrom || !dateTo) {
      return NextResponse.json({ success: false, error: 'dateFrom and dateTo are required' }, { status: 400 })
    }

    // Parse date boundaries: start of dateFrom to end of dateTo
    const dayStart = parseDateStart(dateFrom)
    const dayEnd = parseDateEnd(dateTo)
    const nextDayStart = new Date(dayEnd.getTime() + 1)

    // Try to find existing correction for this date range
    const correction = await db.paymentSummaryCorrection.findFirst({
      where: {
        shopId,
        dateFrom: dayStart,
        dateTo: dayEnd,
      },
    })

    if (correction) {
      return NextResponse.json({
        success: true,
        data: {
          cashTotal: correction.cashTotal,
          mpesaTotal: correction.mpesaTotal,
          bankTotal: correction.bankTotal,
          total: correction.cashTotal + correction.mpesaTotal + correction.bankTotal,
          corrected: true,
          correctedBy: correction.correctedByName,
          correctedAt: correction.updatedAt.toISOString(),
        },
      })
    }

    // No correction found — return raw totals from sales
    const sales = await db.sale.findMany({
      where: {
        shopId,
        date: {
          gte: dayStart,
          lt: nextDayStart,
        },
      },
      take: 50000,
    })

    const cashTotal = sales.filter(s => s.paymentMode === 'cash').reduce((sum, s) => sum + s.totalPrice, 0)
    const mpesaTotal = sales.filter(s => s.paymentMode === 'mpesa').reduce((sum, s) => sum + s.totalPrice, 0)
    const bankTotal = sales.filter(s => s.paymentMode === 'bank').reduce((sum, s) => sum + s.totalPrice, 0)

    return NextResponse.json({
      success: true,
      data: {
        cashTotal,
        mpesaTotal,
        bankTotal,
        total: cashTotal + mpesaTotal + bankTotal,
        corrected: false,
      },
    })
  } catch (error) {
    console.error('Get payment summary error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const user = await authenticate(request)
  if (!user) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  }

  try {
    if (!hasPermission(user, 'edit_sale') && user.role !== 'owner') {
      return NextResponse.json({ success: false, error: 'No permission to adjust payments' }, { status: 403 })
    }

    const body = await request.json()
    const { shopId, dateFrom, dateTo, newCashTotal, newMpesaTotal, newBankTotal } = body

    if (!shopId || !dateFrom || !dateTo) {
      return NextResponse.json({ success: false, error: 'shopId, dateFrom, and dateTo are required' }, { status: 400 })
    }

    const hasAccess = await userHasShopAccess(user, shopId)
    if (!hasAccess) {
      return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 })
    }

    // Parse date boundaries consistently
    const dayStart = parseDateStart(dateFrom)
    const dayEnd = parseDateEnd(dateTo)
    const nextDayStart = new Date(dayEnd.getTime() + 1)

    const cashTotal = newCashTotal ?? 0
    const mpesaTotal = newMpesaTotal ?? 0
    const bankTotal = newBankTotal ?? 0

    // ─── Enforce "no addition/subtraction" rule on server side ───
    const sales = await db.sale.findMany({
      where: {
        shopId,
        date: {
          gte: dayStart,
          lt: nextDayStart,
        },
      },
      take: 50000,
    })

    const rawCashTotal = sales.filter(s => s.paymentMode === 'cash').reduce((sum, s) => sum + s.totalPrice, 0)
    const rawMpesaTotal = sales.filter(s => s.paymentMode === 'mpesa').reduce((sum, s) => sum + s.totalPrice, 0)
    const rawBankTotal = sales.filter(s => s.paymentMode === 'bank').reduce((sum, s) => sum + s.totalPrice, 0)
    const rawTotal = rawCashTotal + rawMpesaTotal + rawBankTotal
    const newTotal = cashTotal + mpesaTotal + bankTotal

    if (Math.abs(rawTotal - newTotal) > 0.01) {
      const discrepancy = Math.abs(rawTotal - newTotal)
      return NextResponse.json({
        success: false,
        error: `${Math.round(discrepancy).toLocaleString()} missing. You cannot add or remove total money — only redistribute between payment methods.`,
      }, { status: 400 })
    }

    // ─── Check for existing correction to calculate diffs ───
    const existingCorrection = await db.paymentSummaryCorrection.findFirst({
      where: { shopId, dateFrom: dayStart, dateTo: dayEnd },
    })

    let prevCash = existingCorrection ? existingCorrection.cashTotal : rawCashTotal
    let prevMpesa = existingCorrection ? existingCorrection.mpesaTotal : rawMpesaTotal
    let prevBank = existingCorrection ? existingCorrection.bankTotal : rawBankTotal

    // Calculate the net adjustment needed for account balances
    const cashDiff = cashTotal - prevCash
    const mpesaDiff = mpesaTotal - prevMpesa
    const bankDiff = bankTotal - prevBank

    // ─── Adjust account balances ───
    let account = await db.accountBalance.findUnique({ where: { shopId } })
    if (!account) {
      account = await db.accountBalance.create({
        data: { shopId, cashBalance: 0, mpesaBalance: 0, bankBalance: 0 }
      })
    }

    if (cashDiff !== 0 || mpesaDiff !== 0 || bankDiff !== 0) {
      const updateData: Record<string, number> = {}
      updateData.cashBalance = (account.cashBalance as number) + cashDiff
      updateData.mpesaBalance = (account.mpesaBalance as number) + mpesaDiff
      updateData.bankBalance = (account.bankBalance as number) + bankDiff

      await db.accountBalance.update({
        where: { shopId },
        data: updateData,
      })

      if (cashDiff !== 0) {
        await db.accountTransaction.create({
          data: {
            shopId,
            accountBalanceId: account.id,
            type: 'payment_correction',
            fromAccount: cashDiff > 0 ? 'external' : 'cash',
            toAccount: cashDiff > 0 ? 'cash' : 'external',
            amount: Math.abs(cashDiff),
            description: `Payment correction: Cash ${cashDiff > 0 ? '+' : ''}${formatCurrency(cashDiff)} (${dateFrom} to ${dateTo}) — by ${user.fullName || user.username}`,
            recordedBy: user.id,
            recordedByName: user.fullName || user.username,
          },
        })
      }

      if (mpesaDiff !== 0) {
        await db.accountTransaction.create({
          data: {
            shopId,
            accountBalanceId: account.id,
            type: 'payment_correction',
            fromAccount: mpesaDiff > 0 ? 'external' : 'mpesa',
            toAccount: mpesaDiff > 0 ? 'mpesa' : 'external',
            amount: Math.abs(mpesaDiff),
            description: `Payment correction: M-Pesa ${mpesaDiff > 0 ? '+' : ''}${formatCurrency(mpesaDiff)} (${dateFrom} to ${dateTo}) — by ${user.fullName || user.username}`,
            recordedBy: user.id,
            recordedByName: user.fullName || user.username,
          },
        })
      }

      if (bankDiff !== 0) {
        await db.accountTransaction.create({
          data: {
            shopId,
            accountBalanceId: account.id,
            type: 'payment_correction',
            fromAccount: bankDiff > 0 ? 'external' : 'bank',
            toAccount: bankDiff > 0 ? 'bank' : 'external',
            amount: Math.abs(bankDiff),
            description: `Payment correction: Bank ${bankDiff > 0 ? '+' : ''}${formatCurrency(bankDiff)} (${dateFrom} to ${dateTo}) — by ${user.fullName || user.username}`,
            recordedBy: user.id,
            recordedByName: user.fullName || user.username,
          },
        })
      }
    }

    // ─── Upsert the correction record ───
    if (existingCorrection) {
      await db.paymentSummaryCorrection.update({
        where: { id: existingCorrection.id },
        data: {
          cashTotal,
          mpesaTotal,
          bankTotal,
          correctedBy: user.id,
          correctedByName: user.fullName || user.username,
        },
      })
    } else {
      await db.paymentSummaryCorrection.create({
        data: {
          shopId,
          dateFrom: dayStart,
          dateTo: dayEnd,
          cashTotal,
          mpesaTotal,
          bankTotal,
          correctedBy: user.id,
          correctedByName: user.fullName || user.username,
        },
      })
    }

    // Log activity
    await db.activityLog.create({
      data: {
        shopId,
        userId: user.id,
        action: 'edit_payment_summary',
        details: `Payment summary corrected (${dateFrom} to ${dateTo}): Cash ${formatCurrency(cashTotal)}, M-Pesa ${formatCurrency(mpesaTotal)}, Bank ${formatCurrency(bankTotal)}`,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        cashTotal,
        mpesaTotal,
        bankTotal,
        total: cashTotal + mpesaTotal + bankTotal,
      },
    })
  } catch (error) {
    console.error('Payment summary correction error:', error)
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 })
  }
}
