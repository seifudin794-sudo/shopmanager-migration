import { PrismaClient } from '@prisma/client'
import { hash } from 'bcryptjs'

const prisma = new PrismaClient()

async function seed() {
  // Create owner user
  const existingOwner = await prisma.user.findUnique({ where: { username: 'owner' } })
  
  if (!existingOwner) {
    const hashedPassword = await hash('owner123', 12)
    await prisma.user.create({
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
    console.log('Owner user created: owner / owner123')
  } else {
    console.log('Owner user already exists')
  }

  // Create subscription plans
  const plans = [
    { name: 'One Month', durationDays: 30, price: 500 },
    { name: 'Three Months', durationDays: 90, price: 1200 },
    { name: 'Four Months', durationDays: 120, price: 1500 },
    { name: 'Six Months', durationDays: 180, price: 2000 },
    { name: 'One Year', durationDays: 365, price: 3500 },
  ]

  for (const plan of plans) {
    const existing = await prisma.subscriptionPlan.findFirst({ where: { name: plan.name } })
    if (!existing) {
      await prisma.subscriptionPlan.create({ data: plan })
      console.log(`Plan created: ${plan.name}`)
    }
  }

  // Create a demo shop
  const existingShop = await prisma.shop.findFirst({ where: { name: 'Demo Shop' } })
  if (!existingShop) {
    const plan = await prisma.subscriptionPlan.findFirst({ where: { name: 'One Month' } })
    const now = new Date()
    const end = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)

    const shop = await prisma.shop.create({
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

    // Create a superadmin for the demo shop
    const existingSA = await prisma.user.findUnique({ where: { username: 'admin' } })
    if (!existingSA) {
      const saPassword = await hash('admin123', 12)
      await prisma.user.create({
        data: {
          username: 'admin',
          passwordHash: saPassword,
          fullName: 'Demo Admin',
          role: 'superadmin',
          shopId: shop.id,
          permissions: JSON.stringify({
            create_sale: 1, edit_sale: 1, delete_sale: 1, view_all_sales: 1,
            add_product: 1, edit_product: 1, delete_product: 1, view_low_stock: 1, receive_stock: 1,
            create_credit_sale: 1, edit_credit_record: 1, delete_credit_record: 1, record_credit_payment: 1, view_credit_balances: 1,
            add_supplier: 1, edit_supplier: 1, delete_supplier: 1, record_supplier_payment: 1, view_supplier_balances: 1,
            add_expense: 1, edit_expense: 1, delete_expense: 1, view_expense_report: 1,
            view_dashboard: 1, view_daily_summary: 1, view_sales_report: 1, view_expense_report: 1, view_stock_report: 1, view_credit_report: 1, view_supplier_report: 1, generate_report: 1, generate_profit_loss_report: 1,
            create_sub_admin: 1, edit_sub_admin: 1, delete_sub_admin: 1, create_admin: 1, edit_admin: 1, delete_admin: 1, reset_passwords: 1, edit_permissions: 1, suspend_user: 1,
            change_shop_details: 1, change_currency: 1, customize_receipt: 1, set_low_stock_threshold: 1, backup_database: 1,
          }),
        },
      })
      console.log('Demo admin created: admin / admin123')
    }

    // Add some stock items
    await prisma.stock.createMany({
      data: [
        { shopId: shop.id, name: 'Rice (2kg)', buyingPrice: 150, sellingPrice: 200, quantity: 50, threshold: 5 },
        { shopId: shop.id, name: 'Sugar (1kg)', buyingPrice: 120, sellingPrice: 160, quantity: 30, threshold: 5 },
        { shopId: shop.id, name: 'Cooking Oil (1L)', buyingPrice: 180, sellingPrice: 230, quantity: 25, threshold: 5 },
        { shopId: shop.id, name: 'Maize Flour (2kg)', buyingPrice: 100, sellingPrice: 140, quantity: 40, threshold: 5 },
        { shopId: shop.id, name: 'Bread', buyingPrice: 45, sellingPrice: 60, quantity: 15, threshold: 5 },
      ],
    })
    console.log('Demo stock items created')

    // Create shop modules
    await prisma.shopModule.createMany({
      data: [
        { shopId: shop.id, moduleName: 'sales', enabled: true },
        { shopId: shop.id, moduleName: 'stock', enabled: true },
        { shopId: shop.id, moduleName: 'credit', enabled: true },
        { shopId: shop.id, moduleName: 'suppliers', enabled: true },
        { shopId: shop.id, moduleName: 'expenses', enabled: true },
        { shopId: shop.id, moduleName: 'reports', enabled: true },
      ],
    })
    console.log('Demo shop modules created')

    // Add another shop that's expiring
    const expiringShop = await prisma.shop.create({
      data: {
        name: 'Mombasa Branch',
        location: 'Mombasa Road',
        phone: '+254 720 123456',
        email: 'mombasa@shopmanager.com',
        currency: 'KSh',
        subscriptionPlanId: plan?.id,
        subscriptionStart: new Date(now.getTime() - 27 * 24 * 60 * 60 * 1000),
        subscriptionEnd: new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000),
        status: 'expiring',
      },
    })
    console.log('Expiring demo shop created')

    // Add a suspended shop
    await prisma.shop.create({
      data: {
        name: 'Kisumu Branch',
        location: 'Kisumu Town',
        phone: '+254 730 789012',
        email: 'kisumu@shopmanager.com',
        currency: 'KSh',
        subscriptionStart: new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000),
        subscriptionEnd: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
        status: 'suspended',
      },
    })
    console.log('Suspended demo shop created')

    // Add activity log entries
    await prisma.activityLog.createMany({
      data: [
        { shopId: shop.id, userId: existingOwner?.id || 'system', action: 'create', details: 'Shop "Demo Shop" created' },
        { shopId: shop.id, userId: existingOwner?.id || 'system', action: 'sale', details: 'New sale: Rice (2kg) x 3' },
        { shopId: shop.id, userId: existingOwner?.id || 'system', action: 'stock', details: 'New stock added: Cooking Oil (1L)' },
        { shopId: shop.id, userId: existingOwner?.id || 'system', action: 'update', details: 'Shop details updated' },
        { shopId: expiringShop.id, userId: existingOwner?.id || 'system', action: 'create', details: 'Shop "Mombasa Branch" created' },
      ],
    })
    console.log('Demo activity log entries created')
  }

  console.log('\nSeed complete!')
  console.log('Login credentials:')
  console.log('  Owner: owner / owner123')
  console.log('  Admin: admin / admin123')
}

seed()
  .catch(console.error)
  .finally(() => prisma.$disconnect())
