# ShopManager Migration

Complete business management SaaS — two versions:

```
shopmanager-migration/
├── nextjs-app/      Next.js 16 + Prisma + PostgreSQL (production)
└── php-version/     PHP 8 + MySQL (local XAMPP deployment)
```

## nextjs-app/

**Live production version** — built with:
- Next.js 16 App Router + TypeScript 5 + React 19
- Prisma ORM 6 + PostgreSQL
- Tailwind CSS 4 + shadcn/ui
- Zustand state, Recharts, jsPDF, SheetJS
- Custom JWT auth (httpOnly cookies)
- 80+ API endpoints, 34 DB tables, 33 pages

## php-version/

**Local XAMPP version** — complete PHP/MySQL migration:
- 88 PHP endpoint files (all API routes)
- 27 MySQL tables (schema.sql included)
- Apache mod_rewrite + .htaccess routing
- Static Next.js frontend (pre-compiled)
- Same JWT auth, same features

### PHP Setup
1. Extract `php-version/` to XAMPP `htdocs/`
2. Import `database/schema.sql` into MySQL
3. Update `.env` with your DB credentials
4. Visit your XAMPP URL — setup page appears
5. Create owner account, then login

### Default Logins (after seed)
- Owner: `owner` / `owner123`
- Demo user: `demo` / `demo123`

## App Name: **Missanpro**
## Database: `shop_manager`

---

Both versions are feature-identical. The PHP version is designed for local testing
on XAMPP (Apache + MySQL + PHP 8+) without needing Node.js or PostgreSQL.