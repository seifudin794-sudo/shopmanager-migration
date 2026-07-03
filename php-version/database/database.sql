-- ============================================================
-- Shop Manager - MySQL Database Schema
-- ============================================================
-- This schema is the MySQL equivalent of the Prisma schema
-- used by the Shop Manager application.
--
-- Conventions:
--   - Primary keys use VARCHAR(30) NOT NULL (UUIDs generated in PHP)
--   - Boolean fields use TINYINT(1) DEFAULT 0
--   - Float fields use DOUBLE
--   - DateTime @default(now()) -> DATETIME DEFAULT CURRENT_TIMESTAMP
--   - DateTime @updatedAt  -> DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
--   - JSON data stored as TEXT
--   - All tables use InnoDB engine with utf8mb4 charset
--   - Foreign keys are added after all tables to avoid ordering issues
-- ============================================================

SET FOREIGN_KEY_CHECKS=0;

CREATE DATABASE IF NOT EXISTS `shop_manager` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `shop_manager`;

-- -----------------------------------------------------------
-- 1. SubscriptionPlan
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `SubscriptionPlan` (
  `id` VARCHAR(30) NOT NULL,
  `name` VARCHAR(255) DEFAULT NULL,
  `durationDays` INT DEFAULT NULL,
  `price` DOUBLE DEFAULT NULL,
  `createdAt` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 2. Shop
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `Shop` (
  `id` VARCHAR(30) NOT NULL,
  `name` VARCHAR(255) DEFAULT NULL,
  `country` VARCHAR(255) DEFAULT 'Kenya',
  `city` VARCHAR(255) DEFAULT NULL,
  `location` VARCHAR(255) DEFAULT NULL,
  `subLocation` VARCHAR(255) DEFAULT NULL,
  `category` VARCHAR(255) DEFAULT 'general',
  `phone` VARCHAR(255) DEFAULT NULL,
  `email` VARCHAR(255) DEFAULT NULL,
  `currency` VARCHAR(255) DEFAULT 'KSh',
  `receiptFooter` TEXT DEFAULT NULL,
  `receiptFormat` VARCHAR(255) DEFAULT '58mm',
  `receiptHeader` TEXT DEFAULT NULL,
  `receiptMessage` TEXT DEFAULT NULL,
  `showPhoneOnReceipt` TINYINT(1) DEFAULT 1,
  `showEmailOnReceipt` TINYINT(1) DEFAULT 0,
  `logoUrl` VARCHAR(255) DEFAULT NULL,
  `loginBannerImage` VARCHAR(255) DEFAULT NULL,
  `subscriptionPlanId` VARCHAR(30) DEFAULT NULL,
  `subscriptionStart` DATETIME DEFAULT NULL,
  `subscriptionEnd` DATETIME DEFAULT NULL,
  `subscriptionGraceEnd` DATETIME DEFAULT NULL,
  `customPrice` DOUBLE DEFAULT 0,
  `status` VARCHAR(255) DEFAULT 'active',
  `lowStockThreshold` INT DEFAULT 5,
  `createdAt` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 3. ShopUser
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `ShopUser` (
  `id` VARCHAR(30) NOT NULL,
  `userId` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `createdAt` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `ShopUser_userId_shopId_key` (`userId`, `shopId`),
  INDEX `ShopUser_userId_idx` (`userId`),
  INDEX `ShopUser_shopId_idx` (`shopId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 4. User
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `User` (
  `id` VARCHAR(30) NOT NULL,
  `username` VARCHAR(255) NOT NULL,
  `passwordHash` VARCHAR(255) DEFAULT NULL,
  `fullName` VARCHAR(255) DEFAULT NULL,
  `email` VARCHAR(255) DEFAULT NULL,
  `phone` VARCHAR(255) DEFAULT NULL,
  `role` VARCHAR(255) DEFAULT NULL,
  `ownerType` VARCHAR(255) DEFAULT 'full',
  `permissions` TEXT DEFAULT '{}',
  `shopId` VARCHAR(30) DEFAULT NULL,
  `suspended` TINYINT(1) DEFAULT 0,
  `profilePhoto` VARCHAR(255) DEFAULT NULL,
  `lastLoginAt` DATETIME DEFAULT NULL,
  `createdAt` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `User_username_key` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 5. Stock
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `Stock` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `name` VARCHAR(255) DEFAULT NULL,
  `buyingPrice` DOUBLE DEFAULT 0,
  `sellingPrice` DOUBLE DEFAULT 0,
  `quantity` INT DEFAULT 0,
  `threshold` INT DEFAULT 5,
  `expiryDate` DATETIME DEFAULT NULL,
  `expiryReminder` VARCHAR(255) DEFAULT '',
  `expiryReminderDate` DATETIME DEFAULT NULL,
  `dateAdded` DATETIME DEFAULT NULL,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `Stock_shopId_idx` (`shopId`),
  INDEX `Stock_shopId_name_idx` (`shopId`, `name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 6. Sale
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `Sale` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `stockId` VARCHAR(30) DEFAULT NULL,
  `itemName` VARCHAR(255) DEFAULT NULL,
  `quantity` INT DEFAULT 1,
  `unitPrice` DOUBLE DEFAULT 0,
  `totalPrice` DOUBLE DEFAULT 0,
  `paymentMode` VARCHAR(255) DEFAULT 'cash',
  `soldBy` VARCHAR(30) DEFAULT NULL,
  `soldByName` VARCHAR(255) DEFAULT NULL,
  `date` DATETIME DEFAULT NULL,
  `receiptNo` VARCHAR(255) DEFAULT NULL,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `Sale_shopId_idx` (`shopId`),
  INDEX `Sale_shopId_date_idx` (`shopId`, `date`),
  INDEX `Sale_receiptNo_idx` (`receiptNo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 7. SaleEditHistory
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `SaleEditHistory` (
  `id` VARCHAR(30) NOT NULL,
  `saleId` VARCHAR(30) NOT NULL,
  `editedBy` VARCHAR(30) DEFAULT NULL,
  `editedByName` VARCHAR(255) DEFAULT NULL,
  `previousQty` INT DEFAULT NULL,
  `previousTotalPrice` DOUBLE DEFAULT NULL,
  `previousPaymentMode` VARCHAR(255) DEFAULT NULL,
  `newQty` INT DEFAULT NULL,
  `newTotalPrice` DOUBLE DEFAULT NULL,
  `newPaymentMode` VARCHAR(255) DEFAULT NULL,
  `date` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 8. CreditSale
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `CreditSale` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `creditorName` VARCHAR(255) DEFAULT NULL,
  `creditorPhone` VARCHAR(255) DEFAULT '',
  `itemSource` VARCHAR(255) DEFAULT 'stock',
  `stockId` VARCHAR(255) DEFAULT '',
  `itemName` VARCHAR(255) DEFAULT NULL,
  `quantity` INT DEFAULT 1,
  `total` DOUBLE DEFAULT 0,
  `eachUnit` DOUBLE DEFAULT 0,
  `extraCharges` TEXT DEFAULT '[]',
  `deposit` DOUBLE DEFAULT 0,
  `depositPaymentMode` VARCHAR(255) DEFAULT 'cash',
  `deadline` DATETIME DEFAULT NULL,
  `receiptNo` VARCHAR(255) DEFAULT NULL,
  `status` VARCHAR(255) DEFAULT 'unpaid',
  `balance` DOUBLE DEFAULT 0,
  `recordedBy` VARCHAR(255) DEFAULT '',
  `recordedByName` VARCHAR(255) DEFAULT '',
  `date` DATETIME DEFAULT NULL,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `CreditSale_shopId_idx` (`shopId`),
  INDEX `CreditSale_shopId_status_idx` (`shopId`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 9. CreditSaleEditHistory
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `CreditSaleEditHistory` (
  `id` VARCHAR(30) NOT NULL,
  `creditSaleId` VARCHAR(30) NOT NULL,
  `editedBy` VARCHAR(30) DEFAULT NULL,
  `editedByName` VARCHAR(255) DEFAULT NULL,
  `previousValues` TEXT DEFAULT '{}',
  `newValues` TEXT DEFAULT '{}',
  `changes` TEXT DEFAULT '[]',
  `date` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 10. CashCredit
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `CashCredit` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `creditorName` VARCHAR(255) DEFAULT NULL,
  `creditorPhone` VARCHAR(255) DEFAULT '',
  `amount` DOUBLE DEFAULT 0,
  `cashDisbursements` TEXT DEFAULT '[]',
  `authorizedBy` VARCHAR(255) DEFAULT '',
  `authorizedByName` VARCHAR(255) DEFAULT '',
  `reason` VARCHAR(255) DEFAULT '',
  `deadline` DATETIME DEFAULT NULL,
  `deductFromSales` TINYINT(1) DEFAULT 0,
  `receiptNo` VARCHAR(255) DEFAULT NULL,
  `status` VARCHAR(255) DEFAULT 'unpaid',
  `balance` DOUBLE DEFAULT 0,
  `recordedBy` VARCHAR(255) DEFAULT '',
  `recordedByName` VARCHAR(255) DEFAULT '',
  `date` DATETIME DEFAULT NULL,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `CashCredit_shopId_idx` (`shopId`),
  INDEX `CashCredit_shopId_status_idx` (`shopId`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 11. CashCreditEditHistory
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `CashCreditEditHistory` (
  `id` VARCHAR(30) NOT NULL,
  `cashCreditId` VARCHAR(30) NOT NULL,
  `editedBy` VARCHAR(30) DEFAULT NULL,
  `editedByName` VARCHAR(255) DEFAULT NULL,
  `previousValues` TEXT DEFAULT '{}',
  `newValues` TEXT DEFAULT '{}',
  `changes` TEXT DEFAULT '[]',
  `date` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 12. Supplier
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `Supplier` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `supplierName` VARCHAR(255) DEFAULT NULL,
  `itemSource` VARCHAR(255) DEFAULT 'stock',
  `itemName` VARCHAR(255) DEFAULT NULL,
  `quantity` INT DEFAULT 1,
  `costPerUnit` DOUBLE DEFAULT 0,
  `totalCost` DOUBLE DEFAULT 0,
  `amountPaid` DOUBLE DEFAULT 0,
  `balance` DOUBLE DEFAULT 0,
  `date` DATETIME DEFAULT NULL,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `Supplier_shopId_idx` (`shopId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 13. StockPurchase
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `StockPurchase` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `purchaseDate` DATETIME DEFAULT NULL,
  `deadline` DATETIME DEFAULT NULL,
  `supplierName` VARCHAR(255) DEFAULT '',
  `items` TEXT DEFAULT '[]',
  `itemsTotalAmount` DOUBLE DEFAULT 0,
  `itemsPayments` TEXT DEFAULT '[]',
  `itemsAmountPaid` DOUBLE DEFAULT 0,
  `itemsBalance` DOUBLE DEFAULT 0,
  `itemsPaymentStatus` VARCHAR(255) DEFAULT 'unpaid',
  `invoiceReceipt` VARCHAR(255) DEFAULT '',
  `shippingCostName` VARCHAR(255) DEFAULT '',
  `shippingCostAmount` DOUBLE DEFAULT 0,
  `shippingCostPaidFrom` VARCHAR(255) DEFAULT '',
  `shippingCostAmountPaid` DOUBLE DEFAULT 0,
  `shippingCostBalance` DOUBLE DEFAULT 0,
  `shippingPaymentStatus` VARCHAR(255) DEFAULT 'unpaid',
  `recordedBy` VARCHAR(255) DEFAULT '',
  `recordedByName` VARCHAR(255) DEFAULT '',
  `createdAt` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 14. StockPurchaseEditHistory
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `StockPurchaseEditHistory` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `stockPurchaseId` VARCHAR(30) NOT NULL,
  `editedBy` VARCHAR(30) DEFAULT NULL,
  `editedByName` VARCHAR(255) DEFAULT NULL,
  `previousValues` TEXT DEFAULT '{}',
  `newValues` TEXT DEFAULT '{}',
  `changes` TEXT DEFAULT '[]',
  `date` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 15. StockPurchasePayment
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `StockPurchasePayment` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `stockPurchaseId` VARCHAR(30) NOT NULL,
  `paymentType` VARCHAR(255) DEFAULT 'items',
  `amount` DOUBLE DEFAULT 0,
  `paymentMode` VARCHAR(255) DEFAULT 'cash',
  `recordedBy` VARCHAR(255) DEFAULT '',
  `recordedByName` VARCHAR(255) DEFAULT '',
  `date` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 16. CreditPayment
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `CreditPayment` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `creditSaleId` VARCHAR(30) NOT NULL,
  `amount` DOUBLE DEFAULT 0,
  `paymentMode` VARCHAR(255) DEFAULT 'cash',
  `recordedBy` VARCHAR(255) DEFAULT '',
  `recordedByName` VARCHAR(255) DEFAULT '',
  `date` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 17. CashPayment
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `CashPayment` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `cashCreditId` VARCHAR(30) NOT NULL,
  `amount` DOUBLE DEFAULT 0,
  `paymentMode` VARCHAR(255) DEFAULT 'cash',
  `recordedBy` VARCHAR(255) DEFAULT '',
  `recordedByName` VARCHAR(255) DEFAULT '',
  `date` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 18. SupplierPayment
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `SupplierPayment` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `supplierId` VARCHAR(30) NOT NULL,
  `amount` DOUBLE DEFAULT 0,
  `paymentMode` VARCHAR(255) DEFAULT 'cash',
  `deductFromSales` TINYINT(1) DEFAULT 0,
  `recordedBy` VARCHAR(255) DEFAULT '',
  `recordedByName` VARCHAR(255) DEFAULT '',
  `date` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 19. Expense
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `Expense` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `expenseType` VARCHAR(255) DEFAULT 'daily',
  `person` VARCHAR(255) DEFAULT '',
  `authorizedBy` VARCHAR(255) DEFAULT '',
  `reason` VARCHAR(255) DEFAULT NULL,
  `amount` DOUBLE DEFAULT 0,
  `paidFrom` VARCHAR(255) DEFAULT 'cash',
  `date` DATETIME DEFAULT NULL,
  `postedBy` VARCHAR(30) DEFAULT NULL,
  `postedByName` VARCHAR(255) DEFAULT '',
  `saveAsUsual` TINYINT(1) DEFAULT 0,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `Expense_shopId_idx` (`shopId`),
  INDEX `Expense_shopId_date_idx` (`shopId`, `date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 20. UsualExpense
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `UsualExpense` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `name` VARCHAR(255) DEFAULT NULL,
  `expenseType` VARCHAR(255) DEFAULT 'daily',
  `person` VARCHAR(255) DEFAULT '',
  `authorizedBy` VARCHAR(255) DEFAULT '',
  `amount` DOUBLE DEFAULT 0,
  `createdAt` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `UsualExpense_shopId_idx` (`shopId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 21. StockHistory
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `StockHistory` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `stockId` VARCHAR(30) NOT NULL,
  `action` VARCHAR(255) DEFAULT NULL,
  `quantity` INT DEFAULT 0,
  `previousValues` TEXT DEFAULT '',
  `details` TEXT DEFAULT '',
  `editedBy` VARCHAR(255) DEFAULT '',
  `editedByName` VARCHAR(255) DEFAULT '',
  `date` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`),
  INDEX `StockHistory_shopId_idx` (`shopId`),
  INDEX `StockHistory_stockId_idx` (`stockId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 22. ActivityLog
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `ActivityLog` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) DEFAULT NULL,
  `userId` VARCHAR(30) DEFAULT NULL,
  `action` VARCHAR(255) DEFAULT NULL,
  `details` TEXT DEFAULT '',
  `date` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`),
  INDEX `ActivityLog_shopId_idx` (`shopId`),
  INDEX `ActivityLog_userId_idx` (`userId`),
  INDEX `ActivityLog_date_idx` (`date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 23. Backup
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `Backup` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `filename` VARCHAR(255) DEFAULT NULL,
  `fileSize` VARCHAR(255) DEFAULT '',
  `type` VARCHAR(255) DEFAULT 'manual',
  `date` DATETIME DEFAULT NULL,
  `createdBy` VARCHAR(255) DEFAULT '',
  `createdByName` VARCHAR(255) DEFAULT '',
  PRIMARY KEY (`id`),
  INDEX `Backup_shopId_date_idx` (`shopId`, `date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 24. BackupActivity
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `BackupActivity` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `backupId` VARCHAR(30) NOT NULL,
  `action` VARCHAR(255) DEFAULT NULL,
  `performedBy` VARCHAR(255) DEFAULT '',
  `performedByName` VARCHAR(255) DEFAULT '',
  `date` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 25. ShopModule
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `ShopModule` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `moduleName` VARCHAR(255) DEFAULT NULL,
  `enabled` TINYINT(1) DEFAULT 1,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 26. PaymentSummaryCorrection
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `PaymentSummaryCorrection` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `dateFrom` DATETIME DEFAULT NULL,
  `dateTo` DATETIME DEFAULT NULL,
  `cashTotal` DOUBLE DEFAULT 0,
  `mpesaTotal` DOUBLE DEFAULT 0,
  `bankTotal` DOUBLE DEFAULT 0,
  `correctedBy` VARCHAR(30) DEFAULT NULL,
  `correctedByName` VARCHAR(255) DEFAULT '',
  `createdAt` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 27. DeletedItem
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `DeletedItem` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `recordType` VARCHAR(255) DEFAULT NULL,
  `recordId` VARCHAR(255) DEFAULT NULL,
  `recordData` TEXT DEFAULT NULL,
  `deletedBy` VARCHAR(30) DEFAULT NULL,
  `deletedByName` VARCHAR(255) DEFAULT '',
  `deletedAt` DATETIME DEFAULT NULL,
  `permanentlyDeleted` TINYINT(1) DEFAULT 0,
  `permanentlyDeletedAt` DATETIME DEFAULT NULL,
  `permanentlyDeletedBy` VARCHAR(255) DEFAULT '',
  `permanentlyDeletedByName` VARCHAR(255) DEFAULT '',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 28. AccountBalance
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `AccountBalance` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `cashBalance` DOUBLE DEFAULT 0,
  `mpesaBalance` DOUBLE DEFAULT 0,
  `bankBalance` DOUBLE DEFAULT 0,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `AccountBalance_shopId_key` (`shopId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 29. AccountTransaction
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `AccountTransaction` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `accountBalanceId` VARCHAR(30) NOT NULL,
  `type` VARCHAR(255) DEFAULT NULL,
  `fromAccount` VARCHAR(255) DEFAULT '',
  `toAccount` VARCHAR(255) DEFAULT '',
  `amount` DOUBLE DEFAULT 0,
  `description` TEXT DEFAULT '',
  `referenceId` VARCHAR(255) DEFAULT '',
  `recordedBy` VARCHAR(255) DEFAULT '',
  `recordedByName` VARCHAR(255) DEFAULT '',
  `date` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 30. ShopCategory
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `ShopCategory` (
  `id` VARCHAR(30) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `icon` VARCHAR(255) DEFAULT '📦',
  `sortOrder` INT DEFAULT 0,
  `createdAt` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `ShopCategory_name_key` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 31. Location
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `Location` (
  `id` VARCHAR(30) NOT NULL,
  `country` VARCHAR(255) DEFAULT 'Kenya',
  `city` VARCHAR(255) DEFAULT NULL,
  `sortOrder` INT DEFAULT 0,
  `createdAt` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `Location_country_city_key` (`country`, `city`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 32. TokenRevocation
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `TokenRevocation` (
  `id` VARCHAR(30) NOT NULL,
  `userId` VARCHAR(30) NOT NULL,
  `tokenIat` INT DEFAULT NULL,
  `reason` VARCHAR(255) DEFAULT 'logout',
  `createdAt` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `TokenRevocation_userId_tokenIat_idx` (`userId`, `tokenIat`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 33. ReceiptCounter
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `ReceiptCounter` (
  `id` VARCHAR(30) NOT NULL,
  `shopId` VARCHAR(30) NOT NULL,
  `prefix` VARCHAR(255) DEFAULT '',
  `counter` INT DEFAULT 0,
  `lastReset` DATETIME DEFAULT NULL,
  `createdAt` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `ReceiptCounter_shopId_key` (`shopId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- -----------------------------------------------------------
-- 34. LoginAttempt
-- -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS `LoginAttempt` (
  `id` VARCHAR(30) NOT NULL,
  `username` VARCHAR(255) DEFAULT NULL,
  `shopId` VARCHAR(255) DEFAULT '',
  `ipAddress` VARCHAR(255) DEFAULT '',
  `success` TINYINT(1) DEFAULT 0,
  `createdAt` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `LoginAttempt_username_createdAt_idx` (`username`, `createdAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ===========================================================
-- FOREIGN KEYS (added after all tables to avoid ordering)
-- ===========================================================

-- Shop -> SubscriptionPlan
ALTER TABLE `Shop` ADD CONSTRAINT `Shop_subscriptionPlanId_fkey`
  FOREIGN KEY (`subscriptionPlanId`) REFERENCES `SubscriptionPlan` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- ShopUser -> User
ALTER TABLE `ShopUser` ADD CONSTRAINT `ShopUser_userId_fkey`
  FOREIGN KEY (`userId`) REFERENCES `User` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- ShopUser -> Shop
ALTER TABLE `ShopUser` ADD CONSTRAINT `ShopUser_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- User -> Shop
ALTER TABLE `User` ADD CONSTRAINT `User_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Stock -> Shop
ALTER TABLE `Stock` ADD CONSTRAINT `Stock_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Sale -> Shop
ALTER TABLE `Sale` ADD CONSTRAINT `Sale_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Sale -> Stock
ALTER TABLE `Sale` ADD CONSTRAINT `Sale_stockId_fkey`
  FOREIGN KEY (`stockId`) REFERENCES `Stock` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Sale -> User (soldBy)
ALTER TABLE `Sale` ADD CONSTRAINT `Sale_soldBy_fkey`
  FOREIGN KEY (`soldBy`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- SaleEditHistory -> Sale
ALTER TABLE `SaleEditHistory` ADD CONSTRAINT `SaleEditHistory_saleId_fkey`
  FOREIGN KEY (`saleId`) REFERENCES `Sale` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- SaleEditHistory -> User (editedBy)
ALTER TABLE `SaleEditHistory` ADD CONSTRAINT `SaleEditHistory_editedBy_fkey`
  FOREIGN KEY (`editedBy`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- CreditSale -> Shop
ALTER TABLE `CreditSale` ADD CONSTRAINT `CreditSale_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- CreditSaleEditHistory -> CreditSale
ALTER TABLE `CreditSaleEditHistory` ADD CONSTRAINT `CreditSaleEditHistory_creditSaleId_fkey`
  FOREIGN KEY (`creditSaleId`) REFERENCES `CreditSale` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- CreditSaleEditHistory -> User (editedBy)
ALTER TABLE `CreditSaleEditHistory` ADD CONSTRAINT `CreditSaleEditHistory_editedBy_fkey`
  FOREIGN KEY (`editedBy`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- CashCredit -> Shop
ALTER TABLE `CashCredit` ADD CONSTRAINT `CashCredit_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- CashCreditEditHistory -> CashCredit
ALTER TABLE `CashCreditEditHistory` ADD CONSTRAINT `CashCreditEditHistory_cashCreditId_fkey`
  FOREIGN KEY (`cashCreditId`) REFERENCES `CashCredit` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- CashCreditEditHistory -> User (editedBy)
ALTER TABLE `CashCreditEditHistory` ADD CONSTRAINT `CashCreditEditHistory_editedBy_fkey`
  FOREIGN KEY (`editedBy`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Supplier -> Shop
ALTER TABLE `Supplier` ADD CONSTRAINT `Supplier_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- StockPurchase -> Shop
ALTER TABLE `StockPurchase` ADD CONSTRAINT `StockPurchase_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- StockPurchaseEditHistory -> Shop
ALTER TABLE `StockPurchaseEditHistory` ADD CONSTRAINT `StockPurchaseEditHistory_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- StockPurchaseEditHistory -> StockPurchase
ALTER TABLE `StockPurchaseEditHistory` ADD CONSTRAINT `StockPurchaseEditHistory_stockPurchaseId_fkey`
  FOREIGN KEY (`stockPurchaseId`) REFERENCES `StockPurchase` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- StockPurchaseEditHistory -> User (editedBy)
ALTER TABLE `StockPurchaseEditHistory` ADD CONSTRAINT `StockPurchaseEditHistory_editedBy_fkey`
  FOREIGN KEY (`editedBy`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- StockPurchasePayment -> Shop
ALTER TABLE `StockPurchasePayment` ADD CONSTRAINT `StockPurchasePayment_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- StockPurchasePayment -> StockPurchase
ALTER TABLE `StockPurchasePayment` ADD CONSTRAINT `StockPurchasePayment_stockPurchaseId_fkey`
  FOREIGN KEY (`stockPurchaseId`) REFERENCES `StockPurchase` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- CreditPayment -> Shop
ALTER TABLE `CreditPayment` ADD CONSTRAINT `CreditPayment_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- CreditPayment -> CreditSale
ALTER TABLE `CreditPayment` ADD CONSTRAINT `CreditPayment_creditSaleId_fkey`
  FOREIGN KEY (`creditSaleId`) REFERENCES `CreditSale` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- CashPayment -> Shop
ALTER TABLE `CashPayment` ADD CONSTRAINT `CashPayment_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- CashPayment -> CashCredit
ALTER TABLE `CashPayment` ADD CONSTRAINT `CashPayment_cashCreditId_fkey`
  FOREIGN KEY (`cashCreditId`) REFERENCES `CashCredit` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- SupplierPayment -> Shop
ALTER TABLE `SupplierPayment` ADD CONSTRAINT `SupplierPayment_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- SupplierPayment -> Supplier
ALTER TABLE `SupplierPayment` ADD CONSTRAINT `SupplierPayment_supplierId_fkey`
  FOREIGN KEY (`supplierId`) REFERENCES `Supplier` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Expense -> Shop
ALTER TABLE `Expense` ADD CONSTRAINT `Expense_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Expense -> User (postedBy)
ALTER TABLE `Expense` ADD CONSTRAINT `Expense_postedBy_fkey`
  FOREIGN KEY (`postedBy`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- UsualExpense -> Shop
ALTER TABLE `UsualExpense` ADD CONSTRAINT `UsualExpense_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- StockHistory -> Shop
ALTER TABLE `StockHistory` ADD CONSTRAINT `StockHistory_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- StockHistory -> Stock
ALTER TABLE `StockHistory` ADD CONSTRAINT `StockHistory_stockId_fkey`
  FOREIGN KEY (`stockId`) REFERENCES `Stock` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- ActivityLog -> Shop
ALTER TABLE `ActivityLog` ADD CONSTRAINT `ActivityLog_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- ActivityLog -> User
ALTER TABLE `ActivityLog` ADD CONSTRAINT `ActivityLog_userId_fkey`
  FOREIGN KEY (`userId`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Backup -> Shop
ALTER TABLE `Backup` ADD CONSTRAINT `Backup_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- BackupActivity -> Shop
ALTER TABLE `BackupActivity` ADD CONSTRAINT `BackupActivity_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- BackupActivity -> Backup
ALTER TABLE `BackupActivity` ADD CONSTRAINT `BackupActivity_backupId_fkey`
  FOREIGN KEY (`backupId`) REFERENCES `Backup` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- ShopModule -> Shop
ALTER TABLE `ShopModule` ADD CONSTRAINT `ShopModule_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- PaymentSummaryCorrection -> Shop
ALTER TABLE `PaymentSummaryCorrection` ADD CONSTRAINT `PaymentSummaryCorrection_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- PaymentSummaryCorrection -> User (correctedBy)
ALTER TABLE `PaymentSummaryCorrection` ADD CONSTRAINT `PaymentSummaryCorrection_correctedBy_fkey`
  FOREIGN KEY (`correctedBy`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- DeletedItem -> Shop
ALTER TABLE `DeletedItem` ADD CONSTRAINT `DeletedItem_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- DeletedItem -> User (deletedBy)
ALTER TABLE `DeletedItem` ADD CONSTRAINT `DeletedItem_deletedBy_fkey`
  FOREIGN KEY (`deletedBy`) REFERENCES `User` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AccountBalance -> Shop
ALTER TABLE `AccountBalance` ADD CONSTRAINT `AccountBalance_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AccountTransaction -> Shop
ALTER TABLE `AccountTransaction` ADD CONSTRAINT `AccountTransaction_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AccountTransaction -> AccountBalance
ALTER TABLE `AccountTransaction` ADD CONSTRAINT `AccountTransaction_accountBalanceId_fkey`
  FOREIGN KEY (`accountBalanceId`) REFERENCES `AccountBalance` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- TokenRevocation -> User
ALTER TABLE `TokenRevocation` ADD CONSTRAINT `TokenRevocation_userId_fkey`
  FOREIGN KEY (`userId`) REFERENCES `User` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- ReceiptCounter -> Shop
ALTER TABLE `ReceiptCounter` ADD CONSTRAINT `ReceiptCounter_shopId_fkey`
  FOREIGN KEY (`shopId`) REFERENCES `Shop` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;

SET FOREIGN_KEY_CHECKS=1;