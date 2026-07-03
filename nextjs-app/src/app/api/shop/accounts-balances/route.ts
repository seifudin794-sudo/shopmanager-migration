import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticate, userHasShopAccess } from '@/lib/api-auth'
import { hasPermission } from '@/lib/api-permissions'

// GET /api/shop/accounts-balances?shopId=xxx
export async function GET(req: NextRequest) {
  try {
    const user = await authenticate(req)
    if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    const shopId = req.nextUrl.searchParams.get('shopId')
    if (!shopId) return NextResponse.json({ success: false, error: 'shopId required' }, { status: 400 })

    if (!await userHasShopAccess(user, shopId)) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    let account = await db.accountBalance.findUnique({ where: { shopId } })
    
    if (!account) {
      account = await db.accountBalance.create({
        data: { shopId, cashBalance: 0, mpesaBalance: 0, bankBalance: 0 }
      })
    }

    return NextResponse.json({ success: true, data: account })
  } catch (error) {
    console.error('Account balance GET error:', error)
    return NextResponse.json({ success: false, error: 'Failed to fetch account balance' }, { status: 500 })
  }
}

// POST /api/shop/accounts-balances — transfer between accounts or manual adjustment
export async function POST(req: NextRequest) {
  try {
    const user = await authenticate(req)
    if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })

    // Permission check: account_settings required for balance transfers/adjustments
    if (!hasPermission(user, 'account_settings') && user.role !== 'owner' && user.role !== 'superadmin') {
      return NextResponse.json({ success: false, error: 'Permission denied: account settings required' }, { status: 403 })
    }

    const body = await req.json()
    const { shopId, type, fromAccount, toAccount, amount, description } = body

    if (!shopId || !type || !amount || amount <= 0) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 })
    }

    if (typeof amount !== 'number' || !isFinite(amount)) {
      return NextResponse.json({ success: false, error: 'Invalid amount' }, { status: 400 })
    }

    if (!await userHasShopAccess(user, shopId)) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    let account = await db.accountBalance.findUnique({ where: { shopId } })
    if (!account) {
      account = await db.accountBalance.create({
        data: { shopId, cashBalance: 0, mpesaBalance: 0, bankBalance: 0 }
      })
    }

    const accountField = (acc: string) => {
      switch (acc) {
        case 'cash': return 'cashBalance'
        case 'mpesa': return 'mpesaBalance'
        case 'bank': return 'bankBalance'
        default: return 'cashBalance'
      }
    }

    if (type === 'transfer') {
      if (!fromAccount || !toAccount || fromAccount === toAccount) {
        return NextResponse.json({ success: false, error: 'Invalid transfer accounts' }, { status: 400 })
      }
      const fromField = accountField(fromAccount)
      const fromBalance = account[fromField]
      if (fromBalance < amount) {
        return NextResponse.json({ success: false, error: `Insufficient ${fromAccount} balance` }, { status: 400 })
      }

      const toField = accountField(toAccount)
      const updateData: Record<string, number> = {}
      updateData[fromField] = fromBalance - amount
      updateData[toField] = account[toField] + amount

      account = await db.accountBalance.update({
        where: { shopId },
        data: updateData
      })

      await db.accountTransaction.create({
        data: {
          shopId,
          accountBalanceId: account.id,
          type: 'transfer',
          fromAccount,
          toAccount,
          amount,
          description: description || `Transfer KSh ${amount} from ${fromAccount} to ${toAccount}`,
          recordedBy: user.id,
          recordedByName: user.fullName || user.username,
        }
      })
    } else if (type === 'manual_adjustment' || type === 'cash_added' || type === 'cash_withdrawn') {
      const { account: targetAccount, action } = body
      if (!targetAccount || !action) {
        return NextResponse.json({ success: false, error: 'Account and action required' }, { status: 400 })
      }
      const field = accountField(targetAccount)
      const currentBalance = account[field]
      const newBalance = action === 'add' ? currentBalance + amount : currentBalance - amount

      const updateData: Record<string, number> = {}
      updateData[field] = Math.max(0, newBalance)

      account = await db.accountBalance.update({
        where: { shopId },
        data: updateData
      })

      const txType = type === 'cash_added' ? 'cash_added' : type === 'cash_withdrawn' ? 'cash_withdrawn' : 'manual_adjustment'
      const labelMap: Record<string, string> = {
        cash_added: 'Cash Added',
        cash_withdrawn: 'Cash Withdrawn',
        manual_adjustment: action === 'add' ? 'Added' : 'Deducted',
      }
      const actionLabel = labelMap[txType] || (action === 'add' ? 'Added' : 'Deducted')

      await db.accountTransaction.create({
        data: {
          shopId,
          accountBalanceId: account.id,
          type: txType,
          fromAccount: action === 'add' ? 'external' : targetAccount,
          toAccount: action === 'add' ? targetAccount : 'external',
          amount,
          description: description || `${actionLabel} ${amount} ${action === 'add' ? 'to' : 'from'} ${targetAccount}`,
          recordedBy: user.id,
          recordedByName: user.fullName || user.username,
        }
      })
    }

    return NextResponse.json({ success: true, data: account, message: 'Account updated successfully' })
  } catch (error) {
    console.error('Account balance POST error:', error)
    return NextResponse.json({ success: false, error: 'Failed to update account balance' }, { status: 500 })
  }
}
