import { db } from '@/lib/db'
import { hash } from 'bcryptjs'
import { NextResponse } from 'next/server'

// This endpoint initializes the database with owner account and seed data
// It's protected by a secret to prevent unauthorized access

// GET handler - allows browser access via URL
export async function GET(request: Request) {
  return handleSeed(new URL(request.url))
}

// POST handler
export async function POST(request: Request) {
  try {
    const body = await request.json()
    const url = new URL(request.url)
    return handleSeed(url, body.secret)
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
}

async function handleSeed(url: URL, bodySecret?: string) {
  try {
    const secret = bodySecret || url.searchParams.get('secret')

    // Simple protection - use AUTH_SECRET
    if (secret !== process.env.AUTH_SECRET) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Check if already seeded
    const ownerExists = await db.user.findUnique({ where: { username: 'owner' } })
    if (ownerExists) {
      return NextResponse.json({ message: 'Database already has an owner. Skipping seed.' })
    }

    // Create owner user
    const hashedPassword = await hash('owner123', 12)
    await db.user.create({
      data: {
        username: 'owner',
        passwordHash: hashedPassword,
        fullName: 'System Owner',
        role: 'owner',
        email: 'owner@shopmanager.com',
        phone: '+254 700 000000',
        permissions: JSON.stringify({}),
      },
    })

    // Create subscription plans
    const plans = [
      { name: 'One Month', durationDays: 30, price: 500 },
      { name: 'Three Months', durationDays: 90, price: 1200 },
      { name: 'Four Months', durationDays: 120, price: 1500 },
      { name: 'Six Months', durationDays: 180, price: 2000 },
      { name: 'One Year', durationDays: 365, price: 3500 },
    ]
    await db.subscriptionPlan.createMany({ data: plans })

    // Create demo shop
    const plan = await db.subscriptionPlan.findFirst({ where: { name: 'One Month' } })
    const now = new Date()
    const end = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)

    const shop = await db.shop.create({
      data: {
        name: 'Demo Shop',
        location: 'Nairobi CBD',
        phone: '+254 712 345678',
        email: 'demo@shopmanager.com',
        currency: 'KSh',
        subscriptionPlanId: plan?.id,
        subscriptionStart: now,
        subscriptionEnd: end,
        status: 'active',
      },
    })

    // Create demo admin
    const adminPassword = await hash('admin123', 12)
    await db.user.create({
      data: {
        username: 'admin',
        passwordHash: adminPassword,
        fullName: 'Demo Admin',
        role: 'superadmin',
        shopId: shop.id,
        permissions: JSON.stringify({
          create_sale: 1, edit_sale: 1, delete_sale: 1, view_all_sales: 1,
          add_product: 1, edit_product: 1, delete_product: 1, view_low_stock: 1, receive_stock: 1,
          create_credit_sale: 1, edit_credit_record: 1, delete_credit_record: 1, record_credit_payment: 1, view_credit_balances: 1,
          add_supplier: 1, edit_supplier: 1, delete_supplier: 1, record_supplier_payment: 1, view_supplier_balances: 1,
          add_expense: 1, edit_expense: 1, delete_expense: 1, view_expense_report: 1,
          view_dashboard: 1, view_daily_summary: 1, view_sales_report: 1, view_stock_report: 1, view_credit_report: 1, view_supplier_report: 1, generate_report: 1, generate_profit_loss_report: 1,
          create_sub_admin: 1, edit_sub_admin: 1, delete_sub_admin: 1, create_admin: 1, edit_admin: 1, delete_admin: 1, reset_passwords: 1, edit_permissions: 1, suspend_user: 1,
          change_shop_details: 1, change_currency: 1, customize_receipt: 1, set_low_stock_threshold: 1, backup_database: 1,
        }),
      },
    })

    // Create shop modules
    await db.shopModule.createMany({
      data: [
        { shopId: shop.id, moduleName: 'sales', enabled: true },
        { shopId: shop.id, moduleName: 'stock', enabled: true },
        { shopId: shop.id, moduleName: 'credit', enabled: true },
        { shopId: shop.id, moduleName: 'suppliers', enabled: true },
        { shopId: shop.id, moduleName: 'expenses', enabled: true },
        { shopId: shop.id, moduleName: 'reports', enabled: true },
      ],
    })

    // Add demo stock
    await db.stock.createMany({
      data: [
        { shopId: shop.id, name: 'Rice (2kg)', buyingPrice: 150, sellingPrice: 200, quantity: 50, threshold: 5 },
        { shopId: shop.id, name: 'Sugar (1kg)', buyingPrice: 120, sellingPrice: 160, quantity: 30, threshold: 5 },
        { shopId: shop.id, name: 'Cooking Oil (1L)', buyingPrice: 180, sellingPrice: 230, quantity: 25, threshold: 5 },
        { shopId: shop.id, name: 'Maize Flour (2kg)', buyingPrice: 100, sellingPrice: 140, quantity: 40, threshold: 5 },
        { shopId: shop.id, name: 'Bread', buyingPrice: 45, sellingPrice: 60, quantity: 15, threshold: 5 },
      ],
    })

    // Log credentials server-side only — never return in response
    console.log('[SEED] Database seeded. Owner: owner / owner123, Admin: admin / admin123')

    return NextResponse.json({
      success: true,
      message: 'Database seeded successfully. Check server logs for credentials.',
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
