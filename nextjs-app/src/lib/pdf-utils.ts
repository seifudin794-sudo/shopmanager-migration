/**
 * Centralized PDF utilities for all report exports and receipt generation.
 * Reports use jsPDF + autoTable with professional styling (big fonts, colored rows, styled headers).
 * Receipts/invoices use pure jsPDF + autoTable for programmatic generation.
 */

import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'

/* ═══════════════════════════════════════════════════════════════════════════
   CORE DOWNLOAD + FOOTER
   ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Triggers a file download by creating a temporary <a> element with a Blob URL.
 * More reliable than doc.save() in sandboxed iframe environments.
 */
export function downloadPdfBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  // Cleanup after a short delay to ensure the download starts
  setTimeout(() => {
    URL.revokeObjectURL(url)
    document.body.removeChild(link)
  }, 1000)
}

/**
 * Adds "Thank you for choosing our system" as a bold black footer on the LAST page only.
 */
export function addThankYouFooter(doc: jsPDF, options?: { isAutoTable?: boolean; lastAutoTableFinalY?: number }) {
  const { isAutoTable = false, lastAutoTableFinalY } = options || {}
  const footerText = 'Thank you for choosing our system'
  const totalPages = doc.getNumberOfPages()

  if (isAutoTable && lastAutoTableFinalY !== undefined) {
    doc.setPage(totalPages)
    if (lastAutoTableFinalY + 80 > 265) {
      doc.addPage()
    }
  } else {
    doc.addPage()
  }

  const currentPage = doc.getNumberOfPages()
  doc.setPage(currentPage)

  // ─── Separator line ───
  doc.setDrawColor(200, 200, 200)
  doc.setLineWidth(0.3)
  doc.line(14, 260, 196, 260)

  // ─── Footer text ───
  doc.setFontSize(12)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(100, 116, 139)
  doc.text(footerText, 105, 268, { align: 'center' })
}

/* ═══════════════════════════════════════════════════════════════════════════
   REPORT PDF HELPERS — reusable building blocks for programmatic PDFs
   ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Creates a new jsPDF document with a professional report header.
 * Features a dark banner, large title, and clean separator.
 */
export function createReportDoc(title: string, subtitle: string, encryption?: { userPassword: string; ownerPassword: string }) {
  const doc = new jsPDF({
    orientation: 'p',
    unit: 'mm',
    format: 'a4',
    encryption,
  })

  // ─── Dark Banner ───
  doc.setFillColor(30, 41, 59) // slate-800
  doc.rect(0, 0, 210, 30, 'F')

  // ─── Accent stripe at bottom of banner ───
  doc.setFillColor(225, 29, 72) // rose-600
  doc.rect(0, 30, 210, 1.5, 'F')

  // ─── Title ───
  doc.setFontSize(22)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(255, 255, 255)
  doc.text(title, 14, 17)

  // ─── Subtitle ───
  doc.setFontSize(10)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(203, 213, 225) // slate-300
  doc.text(subtitle, 14, 25)

  // ─── Separator below banner ───
  doc.setDrawColor(226, 232, 240) // slate-200
  doc.setLineWidth(0.3)
  doc.line(14, 38, 196, 38)

  return doc
}

/**
 * Adds KPI metric cards — big colored boxes with values.
 * Each card has a dark header bar with the label, and a large bold value below.
 * This makes the PDF look like the on-screen dashboard cards.
 */
export function addKPICards(doc: jsPDF, startY: number, cards: { label: string; value: string; color?: [number, number, number]; sublabel?: string }[]): number {
  const pageWidth = 210
  const margin = 14
  const usableWidth = pageWidth - margin * 2
  const cols = Math.min(cards.length, 3)
  const gap = 3
  const cardWidth = (usableWidth - (cols - 1) * gap) / cols
  const headerHeight = 8
  const bodyHeight = 16
  const cardHeight = headerHeight + bodyHeight

  // Palette of professional colors for cards
  const palette: [number, number, number][] = [
    [30, 41, 59],      // slate-800
    [5, 150, 105],     // emerald-600
    [220, 38, 38],     // red-600
    [14, 165, 233],    // sky-500
    [139, 92, 246],    // violet-500
    [245, 158, 11],    // amber-500
    [168, 85, 247],    // purple-500
    [20, 184, 166],    // teal-500
    [244, 63, 94],     // rose-500
  ]

  cards.forEach((card, i) => {
    const col = i % cols
    const row = Math.floor(i / cols)
    const x = margin + col * (cardWidth + gap)
    const y = startY + row * (cardHeight + gap)

    const bgColor = card.color || palette[i % palette.length]

    // ─── Check page break ───
    if (y + cardHeight > 270) {
      doc.addPage()
    }

    // ─── Card outline ───
    doc.setDrawColor(226, 232, 240)
    doc.setLineWidth(0.3)
    doc.roundedRect(x, y, cardWidth, cardHeight, 1.5, 1.5, 'S')

    // ─── Card header (colored bar) ───
    doc.setFillColor(...bgColor)
    doc.roundedRect(x, y, cardWidth, headerHeight, 1.5, 1.5, 'F')
    // Fill the bottom corners of the header so they're square
    doc.rect(x, y + headerHeight - 1, cardWidth, 1, 'F')

    // ─── Label text in header ───
    doc.setFontSize(7)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(255, 255, 255)
    doc.text(card.label.toUpperCase(), x + 3, y + 5.5, { maxWidth: cardWidth - 6 })

    // ─── Value (big and bold) ───
    doc.setFontSize(14)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(15, 23, 42) // slate-900
    doc.text(card.value, x + 3, y + headerHeight + 11, { maxWidth: cardWidth - 6 })

    // ─── Sublabel (small, gray) ───
    if (card.sublabel) {
      doc.setFontSize(6.5)
      doc.setFont('helvetica', 'normal')
      doc.setTextColor(148, 163, 184) // slate-400
      doc.text(card.sublabel, x + 3, y + cardHeight - 1.5, { maxWidth: cardWidth - 6 })
    }
  })

  const rows = Math.ceil(cards.length / cols)
  return startY + rows * (cardHeight + gap) + 2
}

/**
 * Adds a professionally styled table section using autoTable.
 * Features: colored header, alternating row colors, grid lines, big fonts.
 */
export function addTableSection(doc: jsPDF, startY: number, headers: string[], body: (string | number)[][], title?: string): number {
  let y = startY

  if (title) {
    // ─── Section title with accent bar ───
    doc.setFontSize(13)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(15, 23, 42) // slate-900
    doc.text(title, 14, y)

    // ─── Small rose accent bar under title ───
    doc.setFillColor(225, 29, 72) // rose-600
    doc.rect(14, y + 1.5, 25, 0.8, 'F')

    y += 8
  }

  autoTable(doc, {
    startY: y,
    head: [headers],
    body,
    styles: {
      fontSize: 9,
      cellPadding: 3.5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
      fontStyle: 'normal',
    },
    headStyles: {
      fillColor: [30, 41, 59],   // slate-800
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: 4,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252], // slate-50
    },
    margin: { left: 14, right: 14 },
    theme: 'grid',
  })

  return (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 8 : y + 14
}

/**
 * Adds a dark colored section banner (mirrors in-page card header gradient bars).
 * Use this to visually separate report sections like the colored headers on screen.
 * Handles page breaks automatically.
 */
export function addSectionBanner(doc: jsPDF, y: number, title: string, color: [number, number, number] = [30, 41, 59]): number {
  // Ensure at least 20mm for the banner + some content below it
  y = ensureSpace(doc, y, 20)
  doc.setFillColor(...color)
  doc.roundedRect(14, y, 182, 8, 1.5, 1.5, 'F')
  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(255, 255, 255)
  doc.text(title.toUpperCase(), 17, y + 5.5)
  return y + 12
}

/**
 * Finalizes a report PDF: adds footer, outputs blob, downloads.
 */
export function finalizeReport(doc: jsPDF, filename: string) {
  addThankYouFooter(doc, {
    isAutoTable: true,
    lastAutoTableFinalY: (doc as any).lastAutoTable?.finalY,
  })
  const pdfBlob = doc.output('blob')
  downloadPdfBlob(pdfBlob, filename)
}

/* ═══════════════════════════════════════════════════════════════════════════
   NEW DASHBOARD-MIRROR HELPERS — match on-page card designs exactly
   ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Helper to ensure we don't overflow the page.
 */
function ensureSpace(doc: jsPDF, y: number, needed: number): number {
  if (y + needed > 265) {
    doc.addPage()
    return 38
  }
  return y
}

/**
 * Draws a big gradient hero card with white text on colored background.
 * Mirrors the on-page gradient card (e.g. Sales: from-[#10b981] to-[#059669]).
 */
export function addHeroCard(
  doc: jsPDF,
  y: number,
  title: string,
  value: string,
  subtitle: string,
  color: [number, number, number] = [16, 185, 129],
  darkerColor: [number, number, number] = [5, 150, 105],
): number {
  y = ensureSpace(doc, y, 28)
  const margin = 14
  const width = 182
  const height = 22

  // Gradient simulation: full-width colored rect
  doc.setFillColor(...color)
  doc.roundedRect(margin, y, width, height, 2, 2, 'F')
  // Slightly darker overlay on the right half to simulate gradient
  doc.setFillColor(...darkerColor)
  doc.roundedRect(margin + width / 2, y, width / 2, height, 0, 2, 'F')

  // Title (small, white/semi-transparent)
  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(220, 240, 220)
  doc.text(title, margin + 5, y + 6)

  // Value (very large, white, bold)
  doc.setFontSize(18)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(255, 255, 255)
  doc.text(value, margin + 5, y + 14)

  // Subtitle (small, lighter)
  doc.setFontSize(7)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(200, 230, 200)
  doc.text(subtitle, margin + 5, y + 19.5)

  return y + height + 4
}

/**
 * Draws colored metric boxes with left-border style.
 * Mirrors the on-page `border-l-3` boxes (e.g. Expenses: `bg-[#ef4444]/5 border-l-3 border-[#ef4444]`).
 */
export function addMetricBoxes(
  doc: jsPDF,
  y: number,
  items: { label: string; value: string; color: [number, number, number]; valueColor?: [number, number, number] }[],
  cols: number = 2,
): number {
  const margin = 14
  const usableWidth = 182
  const gap = 3
  const boxWidth = (usableWidth - (cols - 1) * gap) / cols
  const boxHeight = 16
  const borderWidth = 1.2

  // Check if we need a new page
  const rows = Math.ceil(items.length / cols)
  y = ensureSpace(doc, y, rows * (boxHeight + gap))

  items.forEach((item, i) => {
    const col = i % cols
    const row = Math.floor(i / cols)
    const x = margin + col * (boxWidth + gap)
    const boxY = y + row * (boxHeight + gap)

    // Light background fill (5% of color)
    doc.setFillColor(
      Math.round(248 + (item.color[0] - 248) * 0.05),
      Math.round(248 + (item.color[1] - 248) * 0.05),
      Math.round(248 + (item.color[2] - 248) * 0.05),
    )
    doc.roundedRect(x, boxY, boxWidth, boxHeight, 1, 1, 'F')

    // Light border outline
    doc.setDrawColor(230, 230, 230)
    doc.setLineWidth(0.2)
    doc.roundedRect(x, boxY, boxWidth, boxHeight, 1, 1, 'S')

    // Left border bar (thick, colored)
    doc.setFillColor(...item.color)
    doc.rect(x, boxY + 1, borderWidth, boxHeight - 2, 'F')

    // Label (small, muted)
    doc.setFontSize(7)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(100, 116, 139)
    doc.text(item.label, x + 4, boxY + 5)

    // Value (large, bold, colored or default dark)
    const vc = item.valueColor || [15, 23, 42]
    doc.setFontSize(12)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...vc)
    doc.text(item.value, x + 4, boxY + 12.5, { maxWidth: boxWidth - 8 })
  })

  return y + rows * (boxHeight + gap) + 4
}

/**
 * Draws two side-by-side cards with colored header bars and big values.
 * Mirrors the on-page Cash Sales + Credit Sales cards.
 */
export function addSubCardPair(
  doc: jsPDF,
  y: number,
  leftCard: { title: string; value: string; color: [number, number, number]; valueColor?: [number, number, number]; details?: { label: string; value: string }[] },
  rightCard: { title: string; value: string; color: [number, number, number]; valueColor?: [number, number, number]; details?: { label: string; value: string }[] },
): number {
  const margin = 14
  const usableWidth = 182
  const gap = 3
  const cardWidth = (usableWidth - gap) / 2
  const headerH = 7

  // Estimate body height based on details
  const leftDetails = leftCard.details?.length || 0
  const rightDetails = rightCard.details?.length || 0
  const bodyH = Math.max(12, Math.max(leftDetails, rightDetails) * 4.5 + 10)
  const cardH = headerH + bodyH

  y = ensureSpace(doc, y, cardH + 4)

  ;[leftCard, rightCard].forEach((card, side) => {
    const x = margin + side * (cardWidth + gap)
    const vc = card.valueColor || card.color

    // Card outline
    doc.setDrawColor(220, 220, 220)
    doc.setLineWidth(0.3)
    doc.roundedRect(x, y, cardWidth, cardH, 1.5, 1.5, 'S')

    // Header bar (light gradient of color)
    doc.setFillColor(
      Math.round(240 + (card.color[0] - 240) * 0.15),
      Math.round(240 + (card.color[1] - 240) * 0.15),
      Math.round(240 + (card.color[2] - 240) * 0.15),
    )
    doc.roundedRect(x, y, cardWidth, headerH, 1.5, 1.5, 'F')
    doc.rect(x, y + headerH - 1, cardWidth, 1, 'F')

    // Header title
    doc.setFontSize(8)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...card.color)
    doc.text(card.title, x + 4, y + 5)

    // Value (big and bold)
    doc.setFontSize(14)
    doc.setFont('helvetica', 'bold')
    const darkVC = [Math.round(vc[0] * 0.7), Math.round(vc[1] * 0.7), Math.round(vc[2] * 0.7)] as [number, number, number]
    doc.setTextColor(...darkVC)
    doc.text(card.value, x + 4, y + headerH + 8)

    // Detail rows
    if (card.details && card.details.length > 0) {
      let dy = y + headerH + 12
      card.details.forEach(detail => {
        doc.setFontSize(7.5)
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(148, 163, 184)
        doc.text(detail.label, x + 4, dy)
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(30, 41, 59)
        const valW = doc.getTextWidth(detail.value)
        doc.text(detail.value, x + cardWidth - 4 - valW, dy)
        dy += 4.5
      })
    }
  })

  return y + cardH + 4
}

/**
 * Draws a detail card with light background, bold title, and label-value pairs.
 * Mirrors the on-page Stock Items / Shipping detail cards, and Sale Value / Estimated Profit.
 */
export function addDetailCard(
  doc: jsPDF,
  y: number,
  title: string,
  bgColor: [number, number, number] = [236, 253, 245], // emerald-50
   titleColor: [number, number, number] = [5, 150, 105], // emerald-700
  items: { label: string; value: string }[],
): number {
  const margin = 14
  const width = 182
  const itemRows = items.length
  const height = 8 + itemRows * 5

  y = ensureSpace(doc, y, height + 4)

  // Background
  doc.setFillColor(...bgColor)
  doc.roundedRect(margin, y, width, height, 1.5, 1.5, 'F')

  // Outline
  doc.setDrawColor(220, 220, 220)
  doc.setLineWidth(0.2)
  doc.roundedRect(margin, y, width, height, 1.5, 1.5, 'S')

  // Title
  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...titleColor)
  doc.text(title.toUpperCase(), margin + 5, y + 5)

  // Detail rows
  let dy = y + 10
  items.forEach(item => {
    doc.setFontSize(8)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(100, 116, 139)
    doc.text(item.label, margin + 5, dy)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(15, 23, 42)
    const valW = doc.getTextWidth(item.value)
    doc.text(item.value, margin + width - 5 - valW, dy)
    dy += 5
  })

  return y + height + 4
}

/* ═══════════════════════════════════════════════════════════════════════════
   RECEIPT / INVOICE PDF GENERATION
   ═══════════════════════════════════════════════════════════════════════════ */

export interface ReceiptLineItem {
  name: string
  quantity: number
  unitPrice: number
  totalPrice: number
}

export interface ReceiptOptions {
  shopName: string
  location?: string
  phone?: string
  receiptNo: string
  date: string
  items: ReceiptLineItem[]
  total: number
  paymentMode: string
  footer?: string
  isCredit?: boolean
  creditorName?: string
  creditorPhone?: string
  deadline?: string
  extraCharges?: { description: string; amount: number; chargeType: string }[]
  shopLogoUrl?: string
}

/**
 * Generates a receipt/invoice PDF using pure jsPDF (no html2canvas).
 * Works reliably in all environments including iframes and sandboxes.
 */
export function generateReceiptPdf(options: ReceiptOptions, filename: string) {
  const doc = new jsPDF({
    orientation: 'p',
    unit: 'mm',
    format: 'a4',
  })

  const pageWidth = doc.internal.pageSize.getWidth()
  const leftMargin = 20
  const rightMargin = 20
  const contentWidth = pageWidth - leftMargin - rightMargin
  let y = 20

  // ─── Shop Logo (if provided) ───
  if (options.shopLogoUrl) {
    try {
      // Only process base64 data URLs
      if (options.shopLogoUrl.startsWith('data:')) {
        doc.addImage(options.shopLogoUrl, 'AUTO', pageWidth / 2 - 10, y - 5, 20, 20)
        y += 22
      }
    } catch {
      // Logo loading failed, skip it
    }
  }

  // ─── Shop Header ───
  doc.setFontSize(16)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(0, 0, 0)
  doc.text(options.shopName || 'Shop', pageWidth / 2, y, { align: 'center' })
  y += 6

  if (options.location) {
    doc.setFontSize(9)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(100, 100, 100)
    doc.text(options.location, pageWidth / 2, y, { align: 'center' })
    y += 5
  }
  if (options.phone) {
    doc.setFontSize(9)
    doc.text(`Tel: ${options.phone}`, pageWidth / 2, y, { align: 'center' })
    y += 5
  }

  // ─── Divider ───
  y += 2
  doc.setDrawColor(180, 180, 180)
  doc.setLineDashPattern([2, 2], 0)
  doc.line(leftMargin, y, pageWidth - rightMargin, y)
  doc.setLineDashPattern([], 0)
  y += 5

  // ─── Credit label ───
  if (options.isCredit) {
    doc.setFillColor(254, 242, 242)
    doc.setDrawColor(252, 165, 165)
    const labelWidth = 50
    doc.roundedRect(pageWidth / 2 - labelWidth / 2, y - 3, labelWidth, 8, 2, 2, 'FD')
    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(220, 38, 38)
    doc.text('CREDIT SALE INVOICE', pageWidth / 2, y + 1.5, { align: 'center' })
    y += 8
  }

  // ─── Receipt meta ───
  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(80, 80, 80)
  doc.text(`Receipt #: ${options.receiptNo}`, leftMargin, y)
  doc.text(options.date, pageWidth - rightMargin, y, { align: 'right' })
  y += 5

  if (options.creditorName) {
    doc.text(`Customer: ${options.creditorName}`, leftMargin, y)
    if (options.creditorPhone) {
      doc.text(`Phone: ${options.creditorPhone}`, pageWidth - rightMargin, y, { align: 'right' })
    }
    y += 5
  }
  if (options.deadline) {
    doc.setTextColor(220, 38, 38)
    doc.setFont('helvetica', 'bold')
    doc.text(`Deadline: ${options.deadline}`, leftMargin, y)
    y += 5
  }

  // ─── Divider ───
  y += 1
  doc.setTextColor(0, 0, 0)
  doc.setDrawColor(180, 180, 180)
  doc.setLineDashPattern([2, 2], 0)
  doc.line(leftMargin, y, pageWidth - rightMargin, y)
  doc.setLineDashPattern([], 0)
  y += 5

  // ─── Items Table ───
  const tableHeaders = [['Item', 'Qty', 'Unit Price', 'Total']]
  const tableBody = options.items.map(item => [
    item.name,
    String(item.quantity),
    typeof item.unitPrice === 'number' ? item.unitPrice.toLocaleString() : String(item.unitPrice),
    typeof item.totalPrice === 'number' ? item.totalPrice.toLocaleString() : String(item.totalPrice),
  ])

  autoTable(doc, {
    startY: y,
    head: tableHeaders,
    body: tableBody,
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [60, 60, 60], textColor: 255, fontStyle: 'bold' },
    margin: { left: leftMargin, right: rightMargin },
  })

  y = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 4 : y + 10

  // ─── Extra Charges ───
  if (options.extraCharges && options.extraCharges.length > 0) {
    doc.setDrawColor(180, 180, 180)
    doc.setLineDashPattern([2, 2], 0)
    doc.line(leftMargin, y, pageWidth - rightMargin, y)
    doc.setLineDashPattern([], 0)
    y += 5

    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(0, 0, 0)
    doc.text('Extra Charges:', leftMargin, y)
    y += 5

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    options.extraCharges.forEach(ec => {
      doc.setTextColor(80, 80, 80)
      doc.text(`${ec.description} (${ec.chargeType === 'cash' ? 'Cash' : 'Service'})`, leftMargin + 4, y)
      doc.setTextColor(0, 0, 0)
      const amountStr = typeof ec.amount === 'number' ? ec.amount.toLocaleString() : String(ec.amount)
      doc.text(amountStr, pageWidth - rightMargin, y, { align: 'right' })
      y += 4
    })
  }

  // ─── Total Divider ───
  y += 2
  doc.setDrawColor(180, 180, 180)
  doc.setLineDashPattern([2, 2], 0)
  doc.line(leftMargin, y, pageWidth - rightMargin, y)
  doc.setLineDashPattern([], 0)
  y += 6

  // ─── Total ───
  doc.setFontSize(14)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(0, 0, 0)
  doc.text('TOTAL', leftMargin, y)
  const totalStr = typeof options.total === 'number' ? options.total.toLocaleString() : String(options.total)
  doc.text(totalStr, pageWidth - rightMargin, y, { align: 'right' })
  y += 8

  // ─── Divider ───
  doc.setDrawColor(180, 180, 180)
  doc.setLineDashPattern([2, 2], 0)
  doc.line(leftMargin, y, pageWidth - rightMargin, y)
  doc.setLineDashPattern([], 0)
  y += 6

  // ─── Payment Mode ───
  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(100, 100, 100)
  doc.text(`Payment: ${options.paymentMode.toUpperCase()}`, pageWidth / 2, y, { align: 'center' })
  y += 5

  // ─── Footer ───
  if (options.footer) {
    y += 1
    doc.setDrawColor(180, 180, 180)
    doc.setLineDashPattern([2, 2], 0)
    doc.line(leftMargin, y, pageWidth - rightMargin, y)
    doc.setLineDashPattern([], 0)
    y += 5
    doc.setFontSize(8)
    doc.text(options.footer, pageWidth / 2, y, { align: 'center' })
    y += 5
  }

  // ─── Thank you ───
  y += 1
  doc.setDrawColor(180, 180, 180)
  doc.setLineDashPattern([2, 2], 0)
  doc.line(leftMargin, y, pageWidth - rightMargin, y)
  doc.setLineDashPattern([], 0)
  y += 5
  doc.setFontSize(9)
  doc.setTextColor(80, 80, 80)
  doc.text('Thank you for your purchase!', pageWidth / 2, y, { align: 'center' })

  const pdfBlob = doc.output('blob')
  downloadPdfBlob(pdfBlob, filename)
}
