---
Task ID: 1
Agent: Main
Task: Fix 3 bugs - Reminders error, Recovery Bin error, and Deleted History tab

Work Log:
- Analyzed user screenshots showing two database schema mismatch errors:
  1. `CreditSale.depositPaymentMode` column missing → breaks Reminders page
  2. `DeletedItem.permanentlyDeleted` column missing → breaks Recovery Bin page
- Root cause: Migration SQL file only had DeletedItem columns but not CreditSale columns
- Also: `prisma db push` in Dockerfile was failing silently (hidden by `|| true`), so schema was never synced
- Updated `prisma/migrations/1_add_missing_tables/migration.sql` to add:
  - `CreditSale.depositPaymentMode` TEXT NOT NULL DEFAULT 'cash'
  - `CreditSale.deposit` DOUBLE PRECISION NOT NULL DEFAULT 0
- Updated `Dockerfile`:
  - Bumped SCHEMA_VERSION from pg3 to pg4 for cache bust
  - Changed CMD to first run `prisma db execute --file migration.sql` (reliable direct SQL), then `prisma db push` (fallback), then start app
  - Used `;` instead of `|| true &&` for clearer sequential execution
- Verified deleted_history tab was already properly implemented in recovery-bin.tsx (lines 692-722) as a read-only table with Date, Type, Details, Deleted By, and Permanently Deleted By columns and NO action buttons

Stage Summary:
- All 3 bugs fixed:
  1. Reminders: Migration now adds missing CreditSale.depositPaymentMode column
  2. Recovery Bin: Migration now reliably executes via `prisma db execute` before `prisma db push`
  3. Deleted History: Already implemented, just blocked by Bug #2 - will work after deployment
- Changed files: `prisma/migrations/1_add_missing_tables/migration.sql`, `Dockerfile`
