import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function seed() {
  const owner = await prisma.user.findUnique({ where: { username: 'owner' } })
  const demoShop = await prisma.shop.findFirst({ where: { name: 'Demo Shop' } })
  const mombasaShop = await prisma.shop.findFirst({ where: { name: 'Mombasa Branch' } })

  if (owner && demoShop && mombasaShop) {
    // Add activity log entries
    await prisma.activityLog.createMany({
      data: [
        { shopId: demoShop.id, userId: owner.id, action: 'create', details: 'Shop "Demo Shop" created' },
        { shopId: demoShop.id, userId: owner.id, action: 'sale', details: 'New sale: Rice (2kg) x 3' },
        { shopId: demoShop.id, userId: owner.id, action: 'stock', details: 'New stock added: Cooking Oil (1L)' },
        { shopId: demoShop.id, userId: owner.id, action: 'update', details: 'Shop details updated' },
        { shopId: mombasaShop.id, userId: owner.id, action: 'create', details: 'Shop "Mombasa Branch" created' },
      ],
    })
    console.log('Activity log entries created')
  } else {
    console.log('Missing owner or shops, skipping activity log')
  }
}

seed().catch(console.error).finally(() => prisma.$disconnect())
