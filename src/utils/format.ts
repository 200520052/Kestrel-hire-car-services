import type { CurrencyCode, Quotation, SiteSettings } from '../types';

export function formatMoney(amount: number, currency: CurrencyCode | string): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const activeCurrency = currency || 'KES';
  if (activeCurrency === 'KES') {
    return `KSh ${Math.round(safeAmount).toLocaleString('en-US')}`;
  }
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: activeCurrency,
      maximumFractionDigits: 2,
      minimumFractionDigits: 0,
    }).format(safeAmount);
  } catch {
    return `${activeCurrency} ${safeAmount.toLocaleString()}`;
  }
}

export function buildWhatsAppQuoteUrl(
  businessNumber: string,
  quotation: Quotation,
  companyName: string
): string {
  const cleanPhone = businessNumber.replace(/[^\d]/g, '');
  const lines = [
    `Hello ${companyName},`,
    `I would like to confirm car hire quotation *${quotation.referenceCode}*:`,
    ``,
    `• Vehicle: ${quotation.vehicleName} (${quotation.vehicleTier})`,
    `• Dates: ${quotation.pickupDate} to ${quotation.returnDate} (${quotation.days} ${quotation.days === 1 ? 'day' : 'days'})`,
    `• Service: ${quotation.serviceMode}`,
    `• Daily Rate: ${formatMoney(quotation.dailyRate, quotation.currency)}/day`,
    ...(quotation.chauffeurFeeTotal > 0
      ? [`• Chauffeur Fee: ${formatMoney(quotation.chauffeurFeeTotal, quotation.currency)}`]
      : []),
    ...(quotation.addOns.length > 0
      ? [
          `• Add-ons: ${quotation.addOns.join(', ')} (${formatMoney(
            quotation.addOnsTotal,
            quotation.currency
          )})`,
        ]
      : []),
    ...(quotation.discountAmount > 0
      ? [`• Multi-day Discount: -${formatMoney(quotation.discountAmount, quotation.currency)}`]
      : []),
    ...(quotation.promoCode && quotation.promoDiscountAmount > 0
      ? [
          `• Promo (${quotation.promoCode}): -${formatMoney(
            quotation.promoDiscountAmount,
            quotation.currency
          )}`,
        ]
      : []),
    `• Estimated Total: *${formatMoney(quotation.totalAmount, quotation.currency)}*`,
    ...(quotation.depositAmount > 0
      ? [`• Booking Deposit: ${formatMoney(quotation.depositAmount, quotation.currency)}`]
      : []),
    ``,
    `Client: ${quotation.clientName} (${quotation.clientPhone})`,
    `Pickup: ${quotation.pickupLocation}`,
    ...(quotation.notes ? [`Notes: ${quotation.notes}`] : []),
  ];

  const encoded = encodeURIComponent(lines.join('\n'));
  return `https://wa.me/${cleanPhone}?text=${encoded}`;
}

export function buildDirectWhatsAppUrl(
  settings: SiteSettings,
  vehicleName?: string
): string {
  const cleanPhone = settings.whatsappNumber.replace(/[^\d]/g, '');
  const text = vehicleName
    ? `Hello ${settings.companyName}, I would like to inquire about hiring the ${vehicleName}.`
    : `Hello ${settings.companyName}, I would like a car hire quotation.`;
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
}

export function buildClientFollowUpWhatsAppUrl(quotation: Quotation, companyName: string): string {
  const cleanClientPhone = quotation.clientPhone.replace(/[^\d]/g, '');
  const msg = `Hello ${quotation.clientName}, thank you for requesting quotation ${quotation.referenceCode} with ${companyName} for the ${quotation.vehicleName} (${quotation.days} days, ${formatMoney(quotation.totalAmount, quotation.currency)}). How would you like to proceed?`;
  return `https://wa.me/${cleanClientPhone}?text=${encodeURIComponent(msg)}`;
}
