import { jsPDF } from 'jspdf';
import { ReceiptPayload, ShopSettings } from '../types';
import { formatNPR, formatShortDate } from './storage';

export type ReceiptPaperSize = '58mm' | '80mm' | 'a4';

function safePdfText(value: string | undefined | null): string {
  if (!value) return '';
  return String(value)
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\u00b7/g, '|')
    .replace(/\u00d7/g, 'x')
    .replace(/\u203a/g, '>')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201c|\u201d/g, '"');
}

function buildLineRows(receipt: ReceiptPayload): { name: string; qty: string; amount: string }[] {
  const rows: { name: string; qty: string; amount: string }[] = receipt.items.map((item) => ({
    name: safePdfText(item.name),
    qty: String(item.qty),
    amount: formatNPR(item.qty * item.price),
  }));

  if (receipt.laborCharge && receipt.laborCharge > 0) {
    rows.push({
      name: 'Labor & Service Charge',
      qty: '1',
      amount: formatNPR(receipt.laborCharge),
    });
  }

  if (rows.length === 0) {
    rows.push({
      name: safePdfText(receipt.description) || 'General Sale / Service',
      qty: '1',
      amount: formatNPR(receipt.total + (receipt.discount || 0)),
    });
  }

  return rows;
}

function buildMetaLines(receipt: ReceiptPayload): string[] {
  const lines: string[] = [`Customer: ${safePdfText(receipt.customerName || 'Walk-in Customer')}`];
  if (receipt.customerPhone) lines.push(`Phone: ${safePdfText(receipt.customerPhone)}`);
  if (receipt.deviceLine) lines.push(`Device: ${safePdfText(receipt.deviceLine)}`);
  if (receipt.imeiLine) lines.push(`IMEI / SN: ${safePdfText(receipt.imeiLine)}`);
  if (receipt.issueLine) lines.push(`Issue: ${safePdfText(receipt.issueLine)}`);
  if (receipt.description) lines.push(`Note: ${safePdfText(receipt.description)}`);
  return lines;
}

function drawDashedLine(doc: jsPDF, x1: number, x2: number, y: number) {
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.2);
  doc.setLineDashPattern([1, 1], 0);
  doc.line(x1, y, x2, y);
  doc.setLineDashPattern([], 0);
}

function renderThermalPdf(
  receipt: ReceiptPayload,
  settings: ShopSettings,
  widthMm: 58 | 80
): jsPDF {
  const pad = 4;
  const contentW = widthMm - pad * 2;
  const qtyW = 8;
  const amtW = widthMm === 58 ? 18 : 22;
  const itemW = contentW - qtyW - amtW - 2;

  const baseFont = widthMm === 58 ? 6.8 : 7.8;
  const titleFont = widthMm === 58 ? 9.5 : 11;
  const lineH = widthMm === 58 ? 3.2 : 3.7;

  // First pass: calculate exact vertical height so there's no clipping or wasted roll length
  const measure = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [widthMm, 200] });
  measure.setFont('courier', 'normal');
  measure.setFontSize(baseFont);

  const shopAddrLines = measure.splitTextToSize(safePdfText(settings.address), contentW) as string[];
  const shopNameLines = (() => {
    measure.setFont('courier', 'bold');
    measure.setFontSize(titleFont);
    const l = measure.splitTextToSize(safePdfText(settings.shopName), contentW) as string[];
    measure.setFont('courier', 'normal');
    measure.setFontSize(baseFont);
    return l;
  })();
  const receiptTitleLines = measure.splitTextToSize(safePdfText(receipt.title.toUpperCase()), contentW) as string[];
  const metaWrapped = buildMetaLines(receipt).flatMap(
    (m) => measure.splitTextToSize(m, contentW) as string[]
  );
  const itemRows = buildLineRows(receipt).map((r) => ({
    ...r,
    wrapped: measure.splitTextToSize(r.name, itemW) as string[],
  }));
  const warrantyLines = receipt.warrantyNotes
    ? (measure.splitTextToSize(`Warranty: ${safePdfText(receipt.warrantyNotes)}`, contentW) as string[])
    : [];
  const footerLines = measure.splitTextToSize(
    `Thank you for choosing ${safePdfText(settings.shopName)}`,
    contentW
  ) as string[];

  let totalH = pad + 2;
  totalH += shopNameLines.length * (lineH + 0.9);
  totalH += shopAddrLines.length * lineH;
  totalH += lineH; // phone
  totalH += 4; // dashed line
  totalH += receiptTitleLines.length * (lineH + 0.3);
  totalH += lineH * 2; // ref + date
  totalH += 4;
  totalH += metaWrapped.length * lineH;
  totalH += 4;
  totalH += lineH + 2; // table header
  for (const r of itemRows) {
    totalH += r.wrapped.length * lineH + 1.4;
  }
  totalH += 4;
  if (receipt.discount && receipt.discount > 0) totalH += lineH;
  totalH += lineH + 0.5; // Total Amount
  totalH += lineH; // Paid / Deposit
  if (receipt.payments && receipt.payments.length > 0) {
    totalH += receipt.payments.length * (lineH - 0.3);
  }
  totalH += 2 + lineH + 0.5; // Balance Due
  if (receipt.cashTendered !== undefined && receipt.cashTendered > 0) {
    totalH += 2 + lineH * 2;
  }
  if (warrantyLines.length > 0) {
    totalH += 3 + warrantyLines.length * lineH;
  }
  totalH += 5 + footerLines.length * lineH + pad + 2;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [widthMm, Math.max(80, Math.ceil(totalH))],
  });

  let y = pad + 3;
  const cx = widthMm / 2;

  // Header
  doc.setTextColor(15, 23, 42);
  doc.setFont('courier', 'bold');
  doc.setFontSize(titleFont);
  for (const line of shopNameLines) {
    doc.text(line, cx, y, { align: 'center' });
    y += lineH + 0.9;
  }

  doc.setFont('courier', 'normal');
  doc.setFontSize(baseFont);
  doc.setTextColor(71, 85, 105);
  for (const line of shopAddrLines) {
    doc.text(line, cx, y, { align: 'center' });
    y += lineH;
  }
  doc.text(`Tel: ${safePdfText(settings.phone)}`, cx, y, { align: 'center' });
  y += 2.2;

  drawDashedLine(doc, pad, widthMm - pad, y);
  y += lineH + 0.6;

  doc.setTextColor(15, 23, 42);
  doc.setFont('courier', 'bold');
  for (const line of receiptTitleLines) {
    doc.text(line, cx, y, { align: 'center' });
    y += lineH + 0.3;
  }
  doc.setFont('courier', 'normal');
  doc.text(`Ref: ${safePdfText(receipt.refNo)}`, cx, y, { align: 'center' });
  y += lineH;
  doc.text(`Date: ${safePdfText(formatShortDate(receipt.date))}`, cx, y, { align: 'center' });
  y += 2.2;

  drawDashedLine(doc, pad, widthMm - pad, y);
  y += lineH + 0.4;

  // Customer info
  for (const line of metaWrapped) {
    doc.text(line, pad, y);
    y += lineH;
  }
  y += 1.5;

  drawDashedLine(doc, pad, widthMm - pad, y);
  y += lineH + 0.4;

  // Table header
  doc.setFont('courier', 'bold');
  doc.text('Item', pad, y);
  doc.text('Qty', widthMm - pad - amtW - 1, y, { align: 'right' });
  doc.text('Amount', widthMm - pad, y, { align: 'right' });
  y += 1.6;
  drawDashedLine(doc, pad, widthMm - pad, y);
  y += lineH + 0.2;

  // Line items
  doc.setFont('courier', 'normal');
  for (const r of itemRows) {
    doc.text(r.wrapped, pad, y);
    doc.text(r.qty, widthMm - pad - amtW - 1, y, { align: 'right' });
    doc.text(r.amount, widthMm - pad, y, { align: 'right' });
    y += r.wrapped.length * lineH + 1.4;
  }

  drawDashedLine(doc, pad, widthMm - pad, y);
  y += lineH + 0.4;

  const drawRow = (left: string, right: string, bold = false, muted = false, indent = 0) => {
    doc.setFont('courier', bold ? 'bold' : 'normal');
    doc.setTextColor(muted ? 71 : 15, muted ? 85 : 23, muted ? 105 : 42);
    doc.text(left, pad + indent, y);
    doc.text(right, widthMm - pad, y, { align: 'right' });
    y += lineH;
  };

  if (receipt.discount && receipt.discount > 0) {
    drawRow('Discount', `-${formatNPR(receipt.discount)}`, false, true);
  }
  drawRow('Total Amount', formatNPR(receipt.total), true);
  const paidLabel =
    !receipt.payments?.length && receipt.paymentMethod
      ? `Paid (${safePdfText(receipt.paymentMethod)})`
      : 'Paid / Deposit';
  drawRow(paidLabel, formatNPR(receipt.paid), false, true);

  if (receipt.payments && receipt.payments.length > 0) {
    doc.setFontSize(baseFont - 0.5);
    for (const p of receipt.payments) {
      drawRow(safePdfText(p.method), formatNPR(p.amount), false, true, 2.5);
    }
    doc.setFontSize(baseFont);
  }

  y += 0.6;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.25);
  doc.line(pad, y - lineH + 1, widthMm - pad, y - lineH + 1);
  y += 1.2;
  drawRow('Balance Due', formatNPR(receipt.due), true);

  if (receipt.cashTendered !== undefined && receipt.cashTendered > 0) {
    y += 0.6;
    drawDashedLine(doc, pad, widthMm - pad, y - lineH + 1);
    y += 1.2;
    drawRow('Amount Given', formatNPR(receipt.cashTendered), false, true);
    drawRow('Change Returned', formatNPR(receipt.changeReturned ?? 0), true);
  }

  if (warrantyLines.length > 0) {
    y += 2;
    doc.setFont('courier', 'normal');
    doc.setTextColor(71, 85, 105);
    for (const line of warrantyLines) {
      doc.text(line, pad, y);
      y += lineH;
    }
  }

  y += 3.5;
  doc.setFont('courier', 'normal');
  doc.setFontSize(baseFont - 0.5);
  doc.setTextColor(100, 116, 139);
  for (const line of footerLines) {
    doc.text(line, cx, y, { align: 'center' });
    y += lineH;
  }

  return doc;
}

function renderA4Pdf(receipt: ReceiptPayload, settings: ShopSettings): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const margin = 16;
  const contentW = pageW - margin * 2;
  let y = 20;

  // Header
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(safePdfText(settings.shopName), margin, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(safePdfText(receipt.title.toUpperCase()), pageW - margin, y, { align: 'right' });

  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(safePdfText(settings.address), margin, y);
  doc.setTextColor(15, 23, 42);
  doc.text(`Ref: ${safePdfText(receipt.refNo)}`, pageW - margin, y, { align: 'right' });

  y += 5;
  doc.setTextColor(71, 85, 105);
  doc.text(`Tel: ${safePdfText(settings.phone)}`, margin, y);
  doc.text(`Date: ${safePdfText(formatShortDate(receipt.date))}`, pageW - margin, y, {
    align: 'right',
  });

  y += 5;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.7);
  doc.line(margin, y, pageW - margin, y);
  y += 8;

  // Customer info box
  const metaLines = buildMetaLines(receipt);
  const colGap = 8;
  const colW = (contentW - 10 - colGap) / 2;
  const leftMeta = metaLines.filter((_, i) => i % 2 === 0);
  const rightMeta = metaLines.filter((_, i) => i % 2 === 1);
  doc.setFontSize(9.5);

  const leftWrapped = leftMeta.flatMap((l) => doc.splitTextToSize(l, colW) as string[]);
  const rightWrapped = rightMeta.flatMap((l) => doc.splitTextToSize(l, colW) as string[]);
  const boxH = Math.max(leftWrapped.length, rightWrapped.length, 1) * 5.2 + 8;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentW, boxH, 2, 2, 'FD');

  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'normal');
  let my = y + 6.5;
  for (const line of leftWrapped) {
    doc.text(line, margin + 5, my);
    my += 5.2;
  }
  my = y + 6.5;
  for (const line of rightWrapped) {
    doc.text(line, margin + 5 + colW + colGap, my);
    my += 5.2;
  }

  y += boxH + 10;

  // Items table header
  const qtyColX = pageW - margin - 34;
  const amtColX = pageW - margin;
  const descColW = contentW - 50;

  const drawTableHeader = () => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text('Item / Description', margin, y);
    doc.text('Qty', qtyColX, y, { align: 'right' });
    doc.text('Amount', amtColX, y, { align: 'right' });
    y += 2.5;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.4);
    doc.line(margin, y, pageW - margin, y);
    y += 6;
  };

  drawTableHeader();

  const rows = buildLineRows(receipt);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);

  for (const r of rows) {
    const wrapped = doc.splitTextToSize(r.name, descColW) as string[];
    const rowH = wrapped.length * 5 + 3.5;

    if (y + rowH > pageH - 48) {
      doc.addPage();
      y = 20;
      drawTableHeader();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
    }

    doc.text(wrapped, margin, y);
    doc.text(r.qty, qtyColX, y, { align: 'right' });
    doc.text(r.amount, amtColX, y, { align: 'right' });
    y += rowH - 1.2;

    doc.setDrawColor(241, 245, 249);
    doc.setLineWidth(0.25);
    doc.line(margin, y, pageW - margin, y);
    y += 4.2;
  }

  // Totals block (right-aligned)
  const totalsW = 78;
  const tx = pageW - margin - totalsW;

  if (y > pageH - 65) {
    doc.addPage();
    y = 24;
  }

  y += 4;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.line(tx, y, pageW - margin, y);
  y += 6.5;

  const drawTotalRow = (label: string, value: string, bold = false, muted = false, indent = 0) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10 : 9.5);
    doc.setTextColor(muted ? 71 : 15, muted ? 85 : 23, muted ? 105 : 42);
    doc.text(label, tx + indent, y);
    doc.text(value, pageW - margin, y, { align: 'right' });
    y += 6;
  };

  if (receipt.discount && receipt.discount > 0) {
    drawTotalRow('Discount', `-${formatNPR(receipt.discount)}`, false, true);
  }
  drawTotalRow('Total Amount', formatNPR(receipt.total), true);
  const paidLabel =
    !receipt.payments?.length && receipt.paymentMethod
      ? `Paid / Deposit (${safePdfText(receipt.paymentMethod)})`
      : 'Paid / Deposit';
  drawTotalRow(paidLabel, formatNPR(receipt.paid), false, true);

  if (receipt.payments && receipt.payments.length > 0) {
    doc.setFontSize(8.5);
    for (const p of receipt.payments) {
      drawTotalRow(safePdfText(p.method), formatNPR(p.amount), false, true, 4);
    }
  }

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(tx, y - 3, pageW - margin, y - 3);
  y += 1.5;
  drawTotalRow('Balance Due', formatNPR(receipt.due), true);

  if (receipt.cashTendered !== undefined && receipt.cashTendered > 0) {
    drawDashedLine(doc, tx, pageW - margin, y - 3);
    y += 1.5;
    drawTotalRow('Amount Given', formatNPR(receipt.cashTendered), false, true);
    drawTotalRow('Change Returned', formatNPR(receipt.changeReturned ?? 0), true);
  }

  if (receipt.warrantyNotes) {
    y += 8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const wLines = doc.splitTextToSize(`Warranty: ${safePdfText(receipt.warrantyNotes)}`, contentW) as string[];
    doc.text(wLines, margin, y);
    y += wLines.length * 4.5;
  }

  // Footer
  const footerY = Math.max(y + 18, pageH - 22);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(margin, footerY - 6, pageW - margin, footerY - 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Thank you for choosing ${safePdfText(settings.shopName)}`, margin, footerY);
  doc.text('Authorized Signature: ______________________', pageW - margin, footerY, {
    align: 'right',
  });

  return doc;
}

export function downloadReceiptPdf(
  receipt: ReceiptPayload,
  settings: ShopSettings,
  paper: ReceiptPaperSize
): string {
  const doc =
    paper === 'a4'
      ? renderA4Pdf(receipt, settings)
      : renderThermalPdf(receipt, settings, paper === '58mm' ? 58 : 80);

  const safeRef = (receipt.refNo || 'receipt').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const filename = `electrofix_${safeRef}_${paper}.pdf`;
  doc.save(filename);
  return filename;
}
