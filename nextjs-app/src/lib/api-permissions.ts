/**
 * Shared permission checking utility for API routes.
 * Extracted from 17+ route files that had identical copies.
 */

/** Check if a user has a specific permission. */
export function hasPermission(user: { permissions: string }, permId: string): boolean {
  const perms = typeof user.permissions === 'string' ? JSON.parse(user.permissions) : user.permissions
  return perms?.[permId] === 1
}

/** Map account type name to database field. */
export function accountField(acc: string): string {
  switch (acc) {
    case 'cash': return 'cashBalance'
    case 'mpesa': return 'mpesaBalance'
    case 'bank': return 'bankBalance'
    default: return 'cashBalance'
  }
}
