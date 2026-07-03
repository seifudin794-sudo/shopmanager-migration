/**
 * Shared account balance utilities.
 *
 * These functions were previously duplicated across 4+ shop components.
 * Making getBal a PURE function (takes balances as parameter) ensures
 * zero shared state risk — each component passes its own accountBalances.
 */

import type { AccountBalances } from './types'

/**
 * Get the balance for a specific account type.
 * Returns 0 if balances is null or account is unrecognized.
 *
 * @param account - 'cash' | 'mpesa' | 'bank'
 * @param balances - The account balances object, or null
 */
export function getBal(account: string, balances: AccountBalances | null): number {
  if (!balances) return 0
  if (account === 'cash') return balances.cashBalance
  if (account === 'mpesa') return balances.mpesaBalance
  if (account === 'bank') return balances.bankBalance
  return 0
}