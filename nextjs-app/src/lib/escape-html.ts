/**
 * escapeHtml — Sanitize strings for safe insertion into HTML templates.
 * Prevents XSS attacks in document.write() and innerHTML contexts.
 */
export function escapeHtml(str: string | null | undefined): string {
  if (!str) return ''
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
}
