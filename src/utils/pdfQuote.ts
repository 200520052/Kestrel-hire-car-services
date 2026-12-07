import { jsPDF } from 'jspdf';
import type { Quotation, SiteSettings } from '../types';
import { formatMoney } from './format';

export function downloadQuotationPdf(quotation: Quotation, settings: SiteSettings): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 48;
  const contentWidth = pageWidth - margin * 2;
  let y = 56;

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.companyName, margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Official Vehicle Hire Quotation`, margin, y + 18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(30, 64, 175);
  doc.text(quotation.referenceCode, pageWidth - margin, y, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Issued: ${new Date(quotation.createdAt).toLocaleDateString()}`,
    pageWidth - margin,
    y + 16,
    { align: 'right' }
  );

  y += 38;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 24;

  // Client & Trip Details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Client Details', margin, y);
  doc.text('Rental Schedule', margin + contentWidth / 2, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Name: ${quotation.clientName}`, margin, y);
  doc.text(`Vehicle: ${quotation.vehicleName} (${quotation.vehicleTier})`, margin + contentWidth / 2, y);
  y += 15;

  doc.text(`Phone: ${quotation.clientPhone}`, margin, y);
  doc.text(
    `Dates: ${quotation.pickupDate} to ${quotation.returnDate} (${quotation.days} days)`,
    margin + contentWidth / 2,
    y
  );
  y += 15;

  if (quotation.clientEmail) {
    doc.text(`Email: ${quotation.clientEmail}`, margin, y);
  } else {
    doc.text(`Pickup: ${quotation.pickupLocation}`, margin, y);
  }
  doc.text(`Service Mode: ${quotation.serviceMode}`, margin + contentWidth / 2, y);
  y += 15;

  if (quotation.clientEmail) {
    doc.text(`Pickup: ${quotation.pickupLocation}`, margin, y);
    y += 15;
  }

  y += 16;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 22;

  // Line Items Header
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y - 14, contentWidth, 24, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Description', margin + 10, y + 1);
  doc.text('Amount', pageWidth - margin - 10, y + 1, { align: 'right' });
  y += 26;

  const drawRow = (label: string, amountText: string, isDiscount = false) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(isDiscount ? 21 : 15, isDiscount ? 128 : 23, isDiscount ? 61 : 42);
    doc.text(label, margin + 10, y);
    doc.text(amountText, pageWidth - margin - 10, y, { align: 'right' });
    y += 20;
  };

  drawRow(
    `${quotation.vehicleName} (${quotation.days} ${quotation.days === 1 ? 'day' : 'days'} @ ${formatMoney(
      quotation.dailyRate,
      quotation.currency
    )}/day)`,
    formatMoney(quotation.dailyRate * quotation.days, quotation.currency)
  );

  if (quotation.chauffeurFeeTotal > 0) {
    drawRow(
      `Chauffeur Service (${quotation.days} days)`,
      formatMoney(quotation.chauffeurFeeTotal, quotation.currency)
    );
  }

  if (quotation.addOns.length > 0 && quotation.addOnsTotal > 0) {
    drawRow(
      `Add-ons: ${quotation.addOns.join(', ')}`,
      formatMoney(quotation.addOnsTotal, quotation.currency)
    );
  }

  if (quotation.discountAmount > 0) {
    drawRow(
      'Multi-day Fleet Discount',
      `-${formatMoney(quotation.discountAmount, quotation.currency)}`,
      true
    );
  }

  if (quotation.promoCode && quotation.promoDiscountAmount > 0) {
    drawRow(
      `Promo Code (${quotation.promoCode})`,
      `-${formatMoney(quotation.promoDiscountAmount, quotation.currency)}`,
      true
    );
  }

  y += 6;
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y, pageWidth - margin, y);
  y += 22;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('Total Estimated Quote', margin + 10, y);
  doc.text(formatMoney(quotation.totalAmount, quotation.currency), pageWidth - margin - 10, y, {
    align: 'right',
  });
  y += 20;

  if (quotation.depositAmount > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 64, 175);
    doc.text(
      `Required Booking Deposit (${settings.depositPercent}%)`,
      margin + 10,
      y
    );
    doc.text(formatMoney(quotation.depositAmount, quotation.currency), pageWidth - margin - 10, y, {
      align: 'right',
    });
    y += 24;
  }

  if (quotation.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text('Trip Notes:', margin, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    const noteLines = doc.splitTextToSize(quotation.notes, contentWidth) as string[];
    doc.text(noteLines, margin, y);
    y += noteLines.length * 13 + 12;
  }

  if (settings.paymentInstructions) {
    y += 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Deposit & Payment Instructions', margin, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    const payLines = doc.splitTextToSize(settings.paymentInstructions, contentWidth) as string[];
    doc.text(payLines, margin, y);
    y += payLines.length * 13 + 8;
  }

  if (settings.paymentLinkUrl) {
    doc.setFontSize(9);
    doc.setTextColor(30, 64, 175);
    doc.text(`Online Deposit Link: ${settings.paymentLinkUrl}`, margin, y);
    y += 18;
  }

  y += 10;
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  const termLines = doc.splitTextToSize(settings.quoteTermsNote, contentWidth) as string[];
  doc.text(termLines, margin, y);

  y += termLines.length * 12 + 12;
  doc.text(
    `WhatsApp Desk: +${settings.whatsappNumber}  |  Email: ${settings.supportEmail}`,
    margin,
    y
  );

  doc.save(`${quotation.referenceCode}.pdf`);
}
