import bcrypt from 'bcryptjs'

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12)
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash)
}

// ─── MODULE DEFINITIONS ───
export const SHOP_MODULES = [
  { id: 'sales', name: 'Sales', description: 'Cash sales, M-Pesa, bank payments', icon: 'ShoppingCart', defaultEnabled: true },
  { id: 'stock', name: 'Stock Management', description: 'Add, edit, track inventory', icon: 'Package', defaultEnabled: true },
  { id: 'item_credit', name: 'Item Credit', description: 'Sell items on credit', icon: 'FileText', defaultEnabled: false },
  { id: 'cash_credit', name: 'Cash Credit', description: 'Cash loans & advances', icon: 'Banknote', defaultEnabled: false },
  { id: 'suppliers', name: 'Suppliers', description: 'Manage suppliers & payments', icon: 'Truck', defaultEnabled: false },
  { id: 'expenses', name: 'Expenses', description: 'Track daily & monthly expenses', icon: 'Receipt', defaultEnabled: true },
  { id: 'reports', name: 'Reports', description: 'Sales, stock & financial reports', icon: 'BarChart3', defaultEnabled: true },
  { id: 'admin', name: 'User Management', description: 'Create & manage staff', icon: 'Users', defaultEnabled: true },
  { id: 'shop_settings', name: 'Shop Settings', description: 'Customize shop, receipts, backup', icon: 'Settings', defaultEnabled: true },
  { id: 'admin_settings', name: 'Administration', description: 'Recovery bin, reminders, account settings', icon: 'ShieldCheck', defaultEnabled: true },
]

// ─── SHOP CATEGORIES ───
export const SHOP_CATEGORIES = [
  { id: 'pharmacy', name: 'Pharmacy', icon: '💊' },
  { id: 'clothes', name: 'Clothes & Fashion', icon: '👗' },
  { id: 'cosmetics', name: 'Cosmetics & Beauty', icon: '💄' },
  { id: 'food_shop', name: 'Food Shop / Restaurant', icon: '🍽️' },
  { id: 'electronics', name: 'Electronics', icon: '📱' },
  { id: 'hardware', name: 'Hardware', icon: '🔧' },
  { id: 'supermarket', name: 'Supermarket', icon: '🛒' },
  { id: 'general', name: 'General Shop', icon: '🏪' },
  { id: 'other', name: 'Other', icon: '📦' },
]

// ─── PERMISSION STRUCTURE (Module-Based) ───
export const ALL_PERMISSIONS = [
  // SALES MODULE
  { category: 'Sales', module: 'sales', perms: [
    { id: 'create_sale', label: 'Create Sales', description: 'Can create new sales' },
    { id: 'edit_sale', label: 'Edit Sales', description: 'Can edit existing sales' },
    { id: 'delete_sale', label: 'Delete Sales', description: 'Can delete sales records' },
    { id: 'view_all_sales', label: 'View All Sales', description: 'Can view all sales (not just own)' },
    { id: 'view_others_sales', label: "View Others' Sales", description: "Can view other admins' sales" },
    { id: 'edit_others_sales', label: "Edit Others' Sales", description: "Can edit other admins' sales" },
  ]},
  // STOCK MODULE
  { category: 'Stock', module: 'stock', perms: [
    { id: 'add_product', label: 'Add Products', description: 'Can add new products' },
    { id: 'edit_product', label: 'Edit Products', description: 'Can edit product details' },
    { id: 'delete_product', label: 'Delete Products', description: 'Can delete products' },
    { id: 'receive_stock', label: 'Receive Stock', description: 'Can add stock quantity' },
    { id: 'view_low_stock', label: 'View Low Stock', description: 'Can see low stock alerts' },
  ]},
  // ITEM CREDIT MODULE
  { category: 'Item Credit', module: 'item_credit', perms: [
    { id: 'create_item_credit', label: 'Create Item Credit', description: 'Can sell items on credit' },
    { id: 'edit_item_credit', label: 'Edit Item Credit', description: 'Can edit item credit records' },
    { id: 'delete_item_credit', label: 'Delete Item Credit', description: 'Can delete item credit records' },
    { id: 'record_item_credit_payment', label: 'Record Item Credit Payment', description: 'Can record payments for item credits' },
    { id: 'view_item_credit_balances', label: 'View Item Credit Balances', description: 'Can view item credit balances' },
  ]},
  // CASH CREDIT MODULE
  { category: 'Cash Credit', module: 'cash_credit', perms: [
    { id: 'create_cash_credit', label: 'Create Cash Credit', description: 'Can create cash credit/loan' },
    { id: 'edit_cash_credit', label: 'Edit Cash Credit', description: 'Can edit cash credit records' },
    { id: 'delete_cash_credit', label: 'Delete Cash Credit', description: 'Can delete cash credit records' },
    { id: 'record_cash_credit_payment', label: 'Record Cash Credit Payment', description: 'Can record payments for cash credits' },
    { id: 'view_cash_credit_balances', label: 'View Cash Credit Balances', description: 'Can view cash credit balances' },
  ]},
  // SUPPLIERS MODULE
  { category: 'Suppliers', module: 'suppliers', perms: [
    { id: 'add_supplier', label: 'Add Suppliers', description: 'Can add new suppliers' },
    { id: 'edit_supplier', label: 'Edit Suppliers', description: 'Can edit supplier details' },
    { id: 'delete_supplier', label: 'Delete Suppliers', description: 'Can delete suppliers' },
    { id: 'record_supplier_payment', label: 'Record Supplier Payment', description: 'Can record supplier payments' },
    { id: 'view_supplier_balances', label: 'View Supplier Balances', description: 'Can view supplier balances' },
  ]},
  // EXPENSES MODULE
  { category: 'Expenses', module: 'expenses', perms: [
    { id: 'add_expense', label: 'Add Expenses', description: 'Can add new expenses' },
    { id: 'edit_expense', label: 'Edit Expenses', description: 'Can edit expenses' },
    { id: 'delete_expense', label: 'Delete Expenses', description: 'Can delete expenses' },
    { id: 'view_expense_report', label: 'View Expense Report', description: 'Can view expense reports' },
    { id: 'view_others_expenses', label: "View Others' Expenses", description: "Can view other admins' expenses" },
    { id: 'edit_others_expenses', label: "Edit Others' Expenses", description: "Can edit other admins' expenses" },
  ]},
  // REPORTS MODULE
  { category: 'Reports', module: 'reports', perms: [
    { id: 'view_daily_summary', label: 'View Daily Summary', description: 'Can see daily summary' },
    { id: 'view_sales_report', label: 'View Sales Report', description: 'Can see sales reports' },
    { id: 'view_stock_report', label: 'View Stock Report', description: 'Can see stock reports' },
    { id: 'view_credit_report', label: 'View Credit Report', description: 'Can see credit reports' },
    { id: 'view_supplier_report', label: 'View Supplier Report', description: 'Can see supplier reports' },
    { id: 'generate_report', label: 'Generate Simple Report', description: 'Can generate individual reports (sales, expenses, stock, credit, supplier)' },
    { id: 'generate_net_profit_report', label: 'Generate Net Profit Report', description: 'Can generate net profit report' },
    { id: 'generate_all_reports_net', label: 'Generate All Reports + Net', description: 'Can generate comprehensive all reports with net profit' },
  ]},
  // ADMIN MODULE
  { category: 'Admin', module: 'admin', perms: [
    { id: 'create_sub_admin', label: 'Create Sub-Admin', description: 'Can create sub-admin accounts' },
    { id: 'edit_sub_admin', label: 'Edit Sub-Admin', description: 'Can edit sub-admin accounts' },
    { id: 'delete_sub_admin', label: 'Delete Sub-Admin', description: 'Can delete sub-admin accounts' },
    { id: 'create_admin', label: 'Create Admin', description: 'Can create admin accounts' },
    { id: 'edit_admin', label: 'Edit Admin', description: 'Can edit admin accounts' },
    { id: 'delete_admin', label: 'Delete Admin', description: 'Can delete admin accounts' },
    { id: 'reset_passwords', label: 'Reset Passwords', description: 'Can reset user passwords' },
    { id: 'edit_permissions', label: 'Edit Permissions', description: 'Can change user permissions' },
    { id: 'suspend_user', label: 'Suspend Users', description: 'Can suspend users' },
    { id: 'view_others_work', label: "View Others' Work", description: "Can view other admins' postings" },
    { id: 'edit_others_work', label: "Edit Others' Work", description: "Can edit other admins' postings" },
  ]},
  // SHOP SETTINGS MODULE
  { category: 'Shop Settings', module: 'shop_settings', perms: [
    { id: 'change_shop_details', label: 'Change Shop Details', description: 'Can edit shop information' },
    { id: 'change_currency', label: 'Change Currency', description: 'Can change shop currency' },
    { id: 'customize_receipt', label: 'Customize Receipt', description: 'Can customize receipt format' },
    { id: 'set_low_stock_threshold', label: 'Set Low Stock Threshold', description: 'Can set low stock limits' },
    { id: 'backup_database', label: 'Backup Database', description: 'Can backup shop data' },
  ]},
  // ADMINISTRATION SETTINGS MODULE
  { category: 'Administration Settings', module: 'admin_settings', perms: [
    { id: 'access_recovery_bin', label: 'Access Recovery Bin', description: 'Can view and restore deleted items from recovery bin' },
    { id: 'access_reminders', label: 'Access Reminders', description: 'Can view stock expiry, payment due, and low stock reminders' },
    { id: 'account_settings', label: 'Account Settings', description: 'Can manage account balances, transfers, and account management' },
  ]},
]

// ─── DEFAULT PERMISSIONS BY ROLE ───
export const DEFAULT_PERMISSIONS: Record<string, Record<string, number>> = {
  owner: {
    // All permissions enabled for owner
    create_sale: 1, edit_sale: 1, delete_sale: 1, view_all_sales: 1, view_others_sales: 1, edit_others_sales: 1,
    add_product: 1, edit_product: 1, delete_product: 1, receive_stock: 1, view_low_stock: 1,
    create_item_credit: 1, edit_item_credit: 1, delete_item_credit: 1, record_item_credit_payment: 1, view_item_credit_balances: 1,
    create_cash_credit: 1, edit_cash_credit: 1, delete_cash_credit: 1, record_cash_credit_payment: 1, view_cash_credit_balances: 1,
    add_supplier: 1, edit_supplier: 1, delete_supplier: 1, record_supplier_payment: 1, view_supplier_balances: 1,
    add_expense: 1, edit_expense: 1, delete_expense: 1, view_expense_report: 1, view_others_expenses: 1, edit_others_expenses: 1,
    view_daily_summary: 1, view_sales_report: 1, view_stock_report: 1, view_credit_report: 1, view_supplier_report: 1, generate_report: 1, generate_net_profit_report: 1, generate_all_reports_net: 1,
    create_sub_admin: 1, edit_sub_admin: 1, delete_sub_admin: 1, create_admin: 1, edit_admin: 1, delete_admin: 1, reset_passwords: 1, edit_permissions: 1, suspend_user: 1, view_others_work: 1, edit_others_work: 1,
    change_shop_details: 1, change_currency: 1, customize_receipt: 1, set_low_stock_threshold: 1, backup_database: 1,
    access_recovery_bin: 1, access_reminders: 1, account_settings: 1,
  },
  superadmin: {
    // SuperAdmin has all permissions (same as owner but shop-scoped)
    create_sale: 1, edit_sale: 1, delete_sale: 1, view_all_sales: 1, view_others_sales: 1, edit_others_sales: 1,
    add_product: 1, edit_product: 1, delete_product: 1, receive_stock: 1, view_low_stock: 1,
    create_item_credit: 1, edit_item_credit: 1, delete_item_credit: 1, record_item_credit_payment: 1, view_item_credit_balances: 1,
    create_cash_credit: 1, edit_cash_credit: 1, delete_cash_credit: 1, record_cash_credit_payment: 1, view_cash_credit_balances: 1,
    add_supplier: 1, edit_supplier: 1, delete_supplier: 1, record_supplier_payment: 1, view_supplier_balances: 1,
    add_expense: 1, edit_expense: 1, delete_expense: 1, view_expense_report: 1, view_others_expenses: 1, edit_others_expenses: 1,
    view_daily_summary: 1, view_sales_report: 1, view_stock_report: 1, view_credit_report: 1, view_supplier_report: 1, generate_report: 1, generate_net_profit_report: 1, generate_all_reports_net: 1,
    create_sub_admin: 1, edit_sub_admin: 1, delete_sub_admin: 1, create_admin: 1, edit_admin: 1, delete_admin: 1, reset_passwords: 1, edit_permissions: 1, suspend_user: 1, view_others_work: 1, edit_others_work: 1,
    change_shop_details: 1, change_currency: 1, customize_receipt: 1, set_low_stock_threshold: 1, backup_database: 1,
    access_recovery_bin: 1, access_reminders: 1, account_settings: 1,
  },
  admin: {
    // Admin: full sales/stock/expense access, but NO view/edit others by default
    create_sale: 1, edit_sale: 1, delete_sale: 1, view_all_sales: 1, view_others_sales: 0, edit_others_sales: 0,
    add_product: 1, edit_product: 1, delete_product: 1, receive_stock: 1, view_low_stock: 1,
    create_item_credit: 1, edit_item_credit: 1, delete_item_credit: 1, record_item_credit_payment: 1, view_item_credit_balances: 1,
    create_cash_credit: 1, edit_cash_credit: 1, delete_cash_credit: 1, record_cash_credit_payment: 1, view_cash_credit_balances: 1,
    add_supplier: 1, edit_supplier: 1, delete_supplier: 1, record_supplier_payment: 1, view_supplier_balances: 1,
    add_expense: 1, edit_expense: 1, delete_expense: 1, view_expense_report: 1, view_others_expenses: 0, edit_others_expenses: 0,
    view_daily_summary: 1, view_sales_report: 1, view_stock_report: 1, view_credit_report: 1, view_supplier_report: 1, generate_report: 1, generate_net_profit_report: 0, generate_all_reports_net: 0,
    create_sub_admin: 1, edit_sub_admin: 1, delete_sub_admin: 1,
    create_admin: 0, edit_admin: 0, delete_admin: 0, reset_passwords: 0, edit_permissions: 0, suspend_user: 0,
    view_others_work: 0, edit_others_work: 0,
    change_shop_details: 0, change_currency: 0, customize_receipt: 0, set_low_stock_threshold: 0, backup_database: 0,
    access_recovery_bin: 1, access_reminders: 1, account_settings: 1,
  },
  subadmin: {
    // SubAdmin: basic sales only, cannot see others' work
    create_sale: 1, edit_sale: 0, delete_sale: 0, view_all_sales: 0, view_others_sales: 0, edit_others_sales: 0,
    add_product: 0, edit_product: 0, delete_product: 0, receive_stock: 0, view_low_stock: 0,
    create_item_credit: 1, edit_item_credit: 0, delete_item_credit: 0, record_item_credit_payment: 0, view_item_credit_balances: 0,
    create_cash_credit: 0, edit_cash_credit: 0, delete_cash_credit: 0, record_cash_credit_payment: 0, view_cash_credit_balances: 0,
    add_supplier: 0, edit_supplier: 0, delete_supplier: 0, record_supplier_payment: 0, view_supplier_balances: 0,
    add_expense: 0, edit_expense: 0, delete_expense: 0, view_expense_report: 0, view_others_expenses: 0, edit_others_expenses: 0,
    view_daily_summary: 1, view_sales_report: 0, view_stock_report: 0, view_credit_report: 0, view_supplier_report: 0, generate_report: 0, generate_net_profit_report: 0, generate_all_reports_net: 0,
    create_sub_admin: 0, edit_sub_admin: 0, delete_sub_admin: 0,
    create_admin: 0, edit_admin: 0, delete_admin: 0, reset_passwords: 0, edit_permissions: 0, suspend_user: 0,
    view_others_work: 0, edit_others_work: 0,
    change_shop_details: 0, change_currency: 0, customize_receipt: 0, set_low_stock_threshold: 0, backup_database: 0,
    access_recovery_bin: 0, access_reminders: 0, account_settings: 0,
  },
}

// ─── PERMISSION → REQUIRED SHOP MODULE MAPPING ───
// Most permissions map to their category module from ALL_PERMISSIONS.
// Some report permissions require additional feature modules.
const PERMISSION_MODULE_OVERRIDE: Record<string, string[]> = {
  // These report permissions need feature modules enabled
  view_credit_report: ['item_credit', 'cash_credit'],
  view_supplier_report: ['suppliers'],
}

// ─── MODULE-AWARE PERMISSION GENERATOR ───
// Returns only the permissions relevant to the enabled shop modules.
// This ensures admins of shops without credit/suppliers don't get those permissions.
export function getPermissionsForModules(
  enabledModules: string[],
  role: 'owner' | 'superadmin' | 'admin' | 'subadmin'
): Record<string, number> {
  const base = DEFAULT_PERMISSIONS[role] || DEFAULT_PERMISSIONS.admin
  const moduleSet = new Set(enabledModules)
  const filtered: Record<string, number> = {}

  for (const [permId, value] of Object.entries(base)) {
    // Check if this permission has an override (e.g. view_credit_report → needs item_credit OR cash_credit)
    const override = PERMISSION_MODULE_OVERRIDE[permId]
    if (override) {
      if (override.some(m => moduleSet.has(m))) {
        filtered[permId] = value
      }
      continue
    }

    // Find the module this permission belongs to from ALL_PERMISSIONS
    const permModule = ALL_PERMISSIONS.find(cat =>
      cat.perms.some(p => p.id === permId)
    )?.module

    if (!permModule) {
      // Unknown permission — include it (safety net)
      filtered[permId] = value
      continue
    }

    // Admin and shop_settings are always granted regardless of shop modules
    if (permModule === 'admin' || permModule === 'shop_settings') {
      filtered[permId] = value
      continue
    }

    // Only include if the module is enabled for this shop
    if (moduleSet.has(permModule)) {
      filtered[permId] = value
    }
  }

  return filtered
}

export const SUBSCRIPTION_PLANS = [
  { name: 'One Month', durationDays: 30 },
  { name: 'Three Months', durationDays: 90 },
  { name: 'Four Months', durationDays: 120 },
  { name: 'Six Months', durationDays: 180 },
  { name: 'One Year', durationDays: 365 },
]

export function formatCurrency(amount: number, currency = 'KSh'): string {
  return `${currency} ${amount.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function formatDate(date: string | Date): string {
  return new Date(date).toLocaleDateString('en-KE', { year: 'numeric', month: 'short', day: 'numeric' })
}

export function formatDateTime(date: string | Date): string {
  return new Date(date).toLocaleString('en-KE', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
