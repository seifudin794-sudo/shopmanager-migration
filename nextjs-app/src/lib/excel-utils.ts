/**
 * Shared Excel export utility.
 * Consolidated from 8+ components that had near-identical XLSX export code.
 */
import * as XLSX from 'xlsx'

export interface ExcelExportOptions {
  /** Array of objects or arrays to export */
  data: Record<string, unknown>[] | unknown[][]
  /** Name of the sheet tab */
  sheetName?: string
  /** Download filename (without .xlsx) */
  filename: string
  /** Optional column widths in character units */
  columnWidths?: { wch: number }[]
}

/**
 * Export data to an Excel file and trigger download.
 */
export function exportToExcel({
  data,
  sheetName = 'Sheet1',
  filename,
  columnWidths,
}: ExcelExportOptions): void {
  const ws = XLSX.utils.json_to_sheet(data as Record<string, unknown>[])

  // Apply column widths if provided
  if (columnWidths) {
    ws['!cols'] = columnWidths
  }

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, sheetName)
  XLSX.writeFile(wb, `${filename}.xlsx`)
}