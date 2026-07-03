/**
 * Shared TypeScript interfaces used across multiple shop components.
 *
 * These types were previously duplicated in 2-5 component files.
 * Centralizing them here ensures consistency and reduces maintenance burden.
 */

/** Account balance snapshot returned by /api/shop/accounts-balances */
export interface AccountBalances {
  cashBalance: number
  mpesaBalance: number
  bankBalance: number
}

/** Edit history record for credit/stock-purchase entities */
export interface EditHistoryRecord {
  id: string
  editedBy: string
  editedByName: string
  previousValues: string
  newValues: string
  changes: string
  date: string
}

/** Minimal shop user info (used in filters and dropdowns) */
export interface ShopUser {
  id: string
  fullName: string
  username: string
}