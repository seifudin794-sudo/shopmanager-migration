# Shop Manager — PHP + MySQL Version

Complete PHP/MySQL port of the Shop Manager SaaS application.
Same business logic, same UI (React), different backend stack.

## Quick Start (Local Testing with XAMPP/WAMP)

### Step 1: Database Setup

1. Start Apache + MySQL from XAMPP/WAMP control panel
2. Open phpMyAdmin (http://localhost/phpmyadmin)
3. Import `database.sql`:
   - Click "Import" tab
   - Choose `database.sql` file
   - Click "Go"
   - This creates the `shop_manager` database with all 34 tables

### Step 2: Configure

1. Open `config.php` and update if needed:
   ```php
   define('DB_HOST', 'localhost');
   define('DB_NAME', 'shop_manager');
   define('DB_USER', 'root');       // XAMPP default
   define('DB_PASS', '');            // XAMPP default (empty)
   define('AUTH_SECRET', 'change-this-to-a-long-random-string-at-least-32-chars!');
   ```

2. Create required directories:
   ```bash
   mkdir -p uploads backups
   chmod 777 uploads backups
   ```

### Step 3: Serve the Application

#### Option A: XAMPP (Easiest)
1. Copy the entire `php-version` folder to `C:\xampp\htdocs\shop-manager\` (Windows)
   or `/opt/lampp/htdocs/shop-manager/` (Linux)
2. Access: http://localhost/shop-manager/
3. The `.htaccess` will route API calls to PHP and serve the frontend

#### Option B: PHP Built-in Server (Quick Test)
```bash
cd php-version
php -S localhost:8080
```
Note: `.htaccess` won't work with PHP built-in server. Use Apache instead.

#### Option C: Apache Virtual Host (Recommended)
Add to your Apache config (`httpd-vhosts.conf`):
```apache
<VirtualHost *:80>
    ServerName shop-manager.test
    DocumentRoot "/path/to/php-version"
    <Directory "/path/to/php-version">
        AllowOverride All
        Require all granted
    </Directory>
</VirtualHost>
```
Add to `C:\Windows\System32\drivers\etc\hosts`:
```
127.0.0.1 shop-manager.test
```

### Step 4: Build the React Frontend

The frontend is a React SPA that needs to be built from the Next.js source:

```bash
cd php-version
bash build-frontend.sh
```

Or manually:
```bash
# From the Next.js project root:
cd ..
# Temporarily switch to static export mode
cp next.config.ts next.config.ts.bak
# (edit next.config.ts: change output to 'export', remove headers)
bun run build
# Copy built files to PHP project
cp -r out/* php-version/public/
# Restore config
mv next.config.ts.bak next.config.ts
```

**For development only** (fastest): Run the Next.js dev server separately:
```bash
# Terminal 1: Next.js frontend
bun run dev

# Terminal 2: PHP backend (different port)
cd php-version
php -S localhost:8080
```
Then access the Next.js app at http://localhost:3000 — but you'll need to configure it to proxy API calls to port 8080.

## Project Structure

```
php-version/
├── config.php                 # Database + app configuration
├── bootstrap.php              # Core: PDO, JWT, auth, helpers
├── database.sql               # MySQL schema (34 tables)
├── .htaccess                  # Apache routing + security headers
├── build-frontend.sh          # Script to build React frontend
├── public/                    # Built React app (after running build-frontend.sh)
│   └── index.html             # SPA entry point
├── uploads/                   # Uploaded files (banner images, etc.)
├── backups/                   # Shop backup JSON files
└── api/
    ├── index.php              # API router
    ├── permissions.php        # Permission + account field helpers
    ├── setup.php              # First-time owner setup
    ├── health.php             # DB health check
    ├── auth/
    │   ├── login.php          # POST: Login with rate limiting
    │   ├── me.php             # GET: Current user
    │   └── logout.php         # POST: Logout + token revocation
    ├── owner/
    │   ├── dashboard.php      # Owner dashboard stats
    │   ├── users.php          # GET+POST: User management
    │   ├── user-detail.php    # PUT: Edit/suspend user
    │   ├── shops.php          # GET+POST: Shop management
    │   ├── shop-detail.php    # PUT: Edit/suspend shop
    │   ├── categories.php     # GET+POST: Shop categories
    │   ├── locations.php      # GET+POST: Locations
    │   ├── profile.php        # PUT: Owner profile
    │   ├── activity-log.php   # GET: Activity log
    │   ├── shop-users.php     # GET+POST+DELETE: User-Shop links
    │   ├── owners.php         # GET+POST: Owner management
    │   ├── superadmins.php    # GET: Superadmin list
    │   └── system-status.php  # GET: System status
    └── shop/
        ├── dashboard.php      # Shop dashboard
        ├── my-shops.php       # List accessible shops
        ├── management.php     # Shop settings
        ├── profile.php        # Update profile
        ├── profile-password.php
        ├── activity-log.php
        ├── verify-password.php
        ├── verify-superadmin.php
        ├── login-banner.php
        ├── sales.php          # Full CRUD + stock + accounts
        ├── payment-summary.php
        ├── stock.php          # Inventory management
        ├── stock-detail.php
        ├── stock-history.php
        ├── stock-purchases.php
        ├── stock-purchase-detail.php
        ├── stock-purchase-history.php
        ├── credit.php         # Item credit CRUD
        ├── credit-detail.php
        ├── credit-history.php
        ├── cash-credits.php   # Cash credit CRUD
        ├── cash-credit-detail.php
        ├── cash-credit-history.php
        ├── suppliers.php      # Supplier CRUD
        ├── supplier-detail.php
        ├── expenses.php       # Expense CRUD
        ├── expense-detail.php
        ├── usual-expenses.php
        ├── usual-expense-detail.php
        ├── payments.php       # All payments list
        ├── payments-credit.php
        ├── payments-cash.php
        ├── payments-supplier.php
        ├── payments-stock-purchase.php
        ├── accounts-balances.php
        ├── accounts.php
        ├── account-detail.php
        ├── account-transactions.php
        ├── daily-summary.php
        ├── recovery-bin.php   # Deleted items recovery
        ├── reminders.php      # Expiry, payment, stock reminders
        ├── backup.php         # JSON backup/restore
        └── reports/
            ├── sales.php
            ├── stock.php
            ├── credit.php
            ├── expenses.php
            ├── supplier.php
            ├── summary.php
            ├── net-profit.php
            ├── payments.php
            └── generate.php
```

## Database: 34 Tables

SubscriptionPlan, Shop, ShopUser, User, Stock, Sale, SaleEditHistory,
CreditSale, CreditSaleEditHistory, CashCredit, CashCreditEditHistory,
Supplier, StockPurchase, StockPurchaseEditHistory, StockPurchasePayment,
CreditPayment, CashPayment, SupplierPayment, Expense, UsualExpense,
StockHistory, ActivityLog, Backup, BackupActivity, ShopModule,
PaymentSummaryCorrection, DeletedItem, AccountBalance, AccountTransaction,
ShopCategory, Location, TokenRevocation, ReceiptCounter, LoginAttempt

## Auth System

- JWT (HS256) stored in httpOnly cookie (`sm_auth`)
- 24-hour token expiry
- Token revocation on logout and password change
- Rate limiting: 5 failed attempts per 15 minutes (10 for owners/admins)
- Role-based access: owner, superadmin, admin, subadmin
- 54 granular permissions across 9 modules
- Shop-level access control via ShopUser table

## Requirements

- **PHP 7.4+** (8.0+ recommended)
- **MySQL 5.7+** or **MariaDB 10.3+**
- **Apache** with `mod_rewrite` enabled (for .htaccess)
- **Node.js + Bun** (only for building the React frontend)

## Troubleshooting

**"Class 'PDO' not found"**: Enable PDO MySQL extension in php.ini:
```
extension=pdo_mysql
```

**"mod_rewrite not working"**: Ensure `AllowOverride All` is set in Apache config.

**"404 on API calls"**: Verify `.htaccess` is being processed. Check Apache error log.

**"500 Internal Server Error"**: Check PHP error logs. Common causes:
- Wrong database credentials in `config.php`
- Missing `uploads/` or `backups/` directories
- PHP extensions not enabled (pdo_mysql, openssl, json)