import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  FileDown,
  MessageCircle,
  Minus,
  Plus,
  Tag,
} from 'lucide-react';
import type {
  BookedDateRange,
  Quotation,
  ServiceMode,
  SiteSettings,
  Vehicle,
} from '../types';
import { buildWhatsAppQuoteUrl, formatMoney } from '../utils/format';
import { downloadQuotationPdf } from '../utils/pdfQuote';

interface QuoteBuilderProps {
  vehicles: Vehicle[];
  settings: SiteSettings;
  bookedRanges: Record<string, BookedDateRange[]>;
  selectedVehicleId: string;
  onSelectVehicleId: (id: string) => void;
}

function getTodayIso(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function computeDays(pickup: string, returnDate: string): number {
  const start = new Date(`${pickup}T00:00:00Z`).getTime();
  const end = new Date(`${returnDate}T00:00:00Z`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 1;
  return Math.max(1, Math.min(365, Math.ceil((end - start) / (1000 * 60 * 60 * 24))));
}

function addDaysToIso(startIso: string, days: number): string {
  const d = new Date(`${startIso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return getTodayIso(days);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function QuoteBuilder({
  vehicles,
  settings,
  bookedRanges,
  selectedVehicleId,
  onSelectVehicleId,
}: QuoteBuilderProps) {
  const availableVehicles = useMemo(
    () => vehicles.filter((v) => v.status !== 'Maintenance'),
    [vehicles]
  );

  const selectedVehicle = useMemo(
    () =>
      vehicles.find((v) => v.id === selectedVehicleId) ||
      availableVehicles[0] ||
      vehicles[0] ||
      null,
    [vehicles, availableVehicles, selectedVehicleId]
  );

  const [pickupDate, setPickupDate] = useState(() => getTodayIso(1));
  const [returnDate, setReturnDate] = useState(() => getTodayIso(4));
  const [serviceMode, setServiceMode] = useState<ServiceMode>('Self-Drive');
  const [addOns, setAddOns] = useState<string[]>([]);
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    discountPercent: number;
    label: string;
  } | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [checkingPromo, setCheckingPromo] = useState(false);

  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [pickupLocation, setPickupLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdQuote, setCreatedQuote] = useState<Quotation | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!settings.enableChauffeurOption && serviceMode === 'Chauffeur-Driven') {
      setServiceMode('Self-Drive');
    }
  }, [settings.enableChauffeurOption, serviceMode]);

  const days = useMemo(() => computeDays(pickupDate, returnDate), [pickupDate, returnDate]);

  const vehicleBookedRanges = useMemo(
    () => (selectedVehicle ? bookedRanges[selectedVehicle.id] || [] : []),
    [bookedRanges, selectedVehicle]
  );

  const dateConflict = useMemo(() => {
    for (const range of vehicleBookedRanges) {
      if (pickupDate < range.returnDate && returnDate > range.pickupDate) {
        return range;
      }
    }
    return null;
  }, [vehicleBookedRanges, pickupDate, returnDate]);

  const pricing = useMemo(() => {
    const rate = selectedVehicle ? selectedVehicle.dailyRate : 0;
    const baseTotal = rate * days;
    const chauffeurFeeTotal =
      serviceMode === 'Chauffeur-Driven' && settings.enableChauffeurOption
        ? settings.chauffeurDailyFee * days
        : 0;
    let addOnsTotal = 0;
    if (settings.enableAddOns) {
      if (addOns.includes('Airport Transfer')) addOnsTotal += settings.airportTransferFee;
      if (addOns.includes('Upcountry Permit')) addOnsTotal += settings.upcountryPermitFee;
      if (addOns.includes('Child Safety Seat')) addOnsTotal += settings.childSeatFee;
    }
    const qualifiesDiscount =
      settings.enableMultiDayDiscount &&
      days >= settings.multiDayDiscountThreshold &&
      settings.multiDayDiscountPercent > 0;
    const discountAmount = qualifiesDiscount
      ? Math.round((baseTotal * settings.multiDayDiscountPercent) / 100)
      : 0;
    const promoDiscountAmount =
      settings.enablePromoCodes && appliedPromo
        ? Math.round((Math.max(0, baseTotal - discountAmount) * appliedPromo.discountPercent) / 100)
        : 0;

    const totalAmount = Math.max(
      0,
      baseTotal + chauffeurFeeTotal + addOnsTotal - discountAmount - promoDiscountAmount
    );
    const depositAmount =
      settings.depositPercent > 0
        ? Math.round((totalAmount * settings.depositPercent) / 100)
        : 0;

    return {
      rate,
      baseTotal,
      chauffeurFeeTotal,
      addOnsTotal,
      discountAmount,
      promoDiscountAmount,
      qualifiesDiscount,
      totalAmount,
      depositAmount,
    };
  }, [selectedVehicle, days, serviceMode, addOns, settings, appliedPromo]);

  function handleStepDays(delta: number) {
    const nextDays = Math.max(1, Math.min(90, days + delta));
    setReturnDate(addDaysToIso(pickupDate, nextDays));
  }

  function toggleAddOn(label: string) {
    setAddOns((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    );
  }

  async function handleApplyPromo() {
    const code = promoInput.trim().toUpperCase();
    setPromoError(null);
    if (!code) {
      setAppliedPromo(null);
      return;
    }
    setCheckingPromo(true);
    try {
      const res = await fetch('/api/public/promo/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = (await res.json()) as {
        valid?: boolean;
        code?: string;
        discountPercent?: number;
        label?: string;
        error?: string;
      };
      if (!res.ok || !data.valid || !data.code || !data.discountPercent) {
        setAppliedPromo(null);
        setPromoError(data.error || 'Promo code not valid.');
        return;
      }
      setAppliedPromo({
        code: data.code,
        discountPercent: data.discountPercent,
        label: data.label || `${data.discountPercent}% off`,
      });
      setCreatedQuote(null);
    } catch {
      setPromoError('Could not validate promo code.');
    } finally {
      setCheckingPromo(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedVehicle || dateConflict) return;
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const response = await fetch('/api/public/quotations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vehicleId: selectedVehicle.id,
          pickupDate,
          returnDate,
          days,
          serviceMode,
          addOns: settings.enableAddOns ? addOns : [],
          promoCode: appliedPromo ? appliedPromo.code : '',
          clientName,
          clientPhone,
          clientEmail,
          pickupLocation,
          notes,
        }),
      });
      const data = (await response.json()) as { quotation?: Quotation; error?: string };
      if (!response.ok || !data.quotation) {
        setErrorMsg(data.error || 'Could not generate quotation. Please check your details.');
        return;
      }
      setCreatedQuote(data.quotation);
    } catch {
      setErrorMsg('Network error while saving quotation. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMarkWhatsAppDispatched(quoteId: string) {
    try {
      const res = await fetch(`/api/public/quotations/${quoteId}/whatsapp`, {
        method: 'POST',
      });
      if (res.ok) {
        const data = (await res.json()) as { quotation?: Quotation };
        if (data.quotation) {
          setCreatedQuote(data.quotation);
        }
      }
    } catch {
      // Non-blocking audit ping
    }
  }

  async function handleCopyQuoteSummary(quote: Quotation) {
    const summary = [
      `${settings.companyName} — Quotation ${quote.referenceCode}`,
      `Vehicle: ${quote.vehicleName} (${quote.vehicleTier})`,
      `Dates: ${quote.pickupDate} to ${quote.returnDate} (${quote.days} days)`,
      `Service: ${quote.serviceMode}`,
      `Total Estimate: ${formatMoney(quote.totalAmount, quote.currency)}`,
      `Client: ${quote.clientName} (${quote.clientPhone})`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  if (!selectedVehicle) {
    return null;
  }

  const whatsappUrl = createdQuote
    ? buildWhatsAppQuoteUrl(settings.whatsappNumber, createdQuote, settings.companyName)
    : '';

  return (
    <section
      id="quote-builder"
      className="border-t border-slate-200 bg-white py-16 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="mx-auto max-w-6xl px-6">
        <div className="mb-10 max-w-2xl">
          <p className="text-xs font-medium text-blue-800 dark:text-blue-400">
            Instant Quotation Builder
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Calculate your daily hire rate and send directly via WhatsApp
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Select a Saloon or SUV vehicle, confirm your rental dates, and generate a reference
            quotation ready for immediate WhatsApp confirmation.
          </p>
        </div>

        {settings.maintenanceMode && (
          <div className="mb-8 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            Quotation submissions are temporarily paused by the fleet administrator. You can still
            browse current daily rates above.
          </div>
        )}

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
          {/* Form Column */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 rounded-xl border border-slate-200 bg-slate-50/60 p-6 space-y-6 dark:border-slate-800 dark:bg-slate-950/60"
          >
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  htmlFor="quote-vehicle"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Selected Vehicle
                </label>
                <select
                  id="quote-vehicle"
                  value={selectedVehicle.id}
                  onChange={(e) => {
                    onSelectVehicleId(e.target.value);
                    setCreatedQuote(null);
                  }}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-blue-400"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id} disabled={v.status === 'Maintenance'}>
                      {v.name} ({v.tier}) — {formatMoney(v.dailyRate, settings.currency)}/day
                      {v.status !== 'Available' ? ` · ${v.status}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pickup-date"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Pickup Date
                </label>
                <input
                  id="pickup-date"
                  type="date"
                  required
                  value={pickupDate}
                  min={getTodayIso(0)}
                  onChange={(e) => {
                    const nextPickup = e.target.value;
                    setPickupDate(nextPickup);
                    if (nextPickup >= returnDate) {
                      setReturnDate(addDaysToIso(nextPickup, 1));
                    }
                    setCreatedQuote(null);
                  }}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-blue-400"
                />
              </div>

              <div>
                <label
                  htmlFor="return-date"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Return Date
                </label>
                <input
                  id="return-date"
                  type="date"
                  required
                  value={returnDate}
                  min={addDaysToIso(pickupDate, 1)}
                  onChange={(e) => {
                    setReturnDate(e.target.value);
                    setCreatedQuote(null);
                  }}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-blue-400"
                />
              </div>

              {(dateConflict || vehicleBookedRanges.length > 0) && (
                <div className="sm:col-span-2 space-y-2">
                  {dateConflict && (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                      <span>
                        <strong>Date Conflict:</strong> {selectedVehicle.name} already has a
                        confirmed booking from <strong>{dateConflict.pickupDate}</strong> to{' '}
                        <strong>{dateConflict.returnDate}</strong>. Please pick different dates or
                        another car.
                      </span>
                    </div>
                  )}
                  {!dateConflict && vehicleBookedRanges.length > 0 && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Reserved dates for {selectedVehicle.name}:{' '}
                      <span className="font-mono">
                        {vehicleBookedRanges
                          .map((r) => `${r.pickupDate}–${r.returnDate}`)
                          .join(', ')}
                      </span>
                    </p>
                  )}
                </div>
              )}

              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Rental Duration
                </span>
                <div className="mt-1.5 flex items-center justify-between rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
                  <button
                    type="button"
                    aria-label="Decrease rental days"
                    onClick={() => handleStepDays(-1)}
                    className="flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {days} {days === 1 ? 'Day' : 'Days'}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase rental days"
                    onClick={() => handleStepDays(1)}
                    className="flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {settings.enableChauffeurOption && (
                <div>
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Driving Option
                  </span>
                  <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800">
                    {(['Self-Drive', 'Chauffeur-Driven'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          setServiceMode(mode);
                          setCreatedQuote(null);
                        }}
                        className={`rounded-md px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          serviceMode === mode
                            ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                        }`}
                      >
                        {mode === 'Self-Drive' ? 'Self-Drive' : 'Chauffeur'}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {settings.enableAddOns && (
              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Optional Service Add-ons
                </span>
                <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {[
                    { label: 'Airport Transfer', fee: settings.airportTransferFee },
                    { label: 'Upcountry Permit', fee: settings.upcountryPermitFee },
                    { label: 'Child Safety Seat', fee: settings.childSeatFee },
                  ].map((item) => {
                    const checked = addOns.includes(item.label);
                    return (
                      <label
                        key={item.label}
                        className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 text-xs transition-colors ${
                          checked
                            ? 'border-blue-800 bg-blue-50/70 text-slate-900 dark:border-blue-500 dark:bg-blue-950/50 dark:text-slate-100'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <span className="flex items-center gap-2 font-medium">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              toggleAddOn(item.label);
                              setCreatedQuote(null);
                            }}
                            className="h-3.5 w-3.5 accent-blue-800 dark:accent-blue-500"
                          />
                          {item.label}
                        </span>
                        <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                          +{formatMoney(item.fee, settings.currency)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {settings.enablePromoCodes && (
              <div>
                <label
                  htmlFor="promo-code-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Promo or Corporate Code (Optional)
                </label>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="relative flex-1">
                    <Tag className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                    <input
                      id="promo-code-input"
                      type="text"
                      placeholder="e.g. CORP10"
                      value={promoInput}
                      onChange={(e) => {
                        setPromoInput(e.target.value.toUpperCase());
                        setPromoError(null);
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 font-mono text-xs uppercase text-slate-900 placeholder:normal-case placeholder:text-slate-400 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={checkingPromo}
                    onClick={() => void handleApplyPromo()}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    {checkingPromo ? 'Checking...' : 'Apply'}
                  </button>
                  {appliedPromo && (
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedPromo(null);
                        setPromoInput('');
                        setPromoError(null);
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-500 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {appliedPromo && (
                  <p className="mt-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    Applied {appliedPromo.code}: {appliedPromo.label}
                  </p>
                )}
                {promoError && (
                  <p className="mt-1 text-xs text-red-700 dark:text-red-400">{promoError}</p>
                )}
              </div>
            )}

            <div className="border-t border-slate-200 pt-5 dark:border-slate-800 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="client-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Full Name
                </label>
                <input
                  id="client-name"
                  type="text"
                  required
                  placeholder="e.g. Samuel Mwangi"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400"
                />
              </div>

              <div>
                <label
                  htmlFor="client-phone"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  WhatsApp / Phone Number
                </label>
                <input
                  id="client-phone"
                  type="tel"
                  required
                  placeholder="e.g. +254 712 345 678"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400"
                />
              </div>

              <div>
                <label
                  htmlFor="client-email"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Email Address (Optional)
                </label>
                <input
                  id="client-email"
                  type="email"
                  placeholder="client@company.com"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400"
                />
              </div>

              <div>
                <label
                  htmlFor="pickup-location"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Pickup Location
                </label>
                <input
                  id="pickup-location"
                  type="text"
                  placeholder="Airport / CBD / Hotel"
                  value={pickupLocation}
                  onChange={(e) => setPickupLocation(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="quote-notes"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Trip Notes (Optional)
                </label>
                <textarea
                  id="quote-notes"
                  rows={2}
                  placeholder="Flight arrival time, corporate PO requirement, or route details..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400"
                />
              </div>
            </div>

            {errorMsg && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || settings.maintenanceMode || Boolean(dateConflict)}
              className="w-full rounded-lg bg-blue-800 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer"
            >
              {submitting ? 'Generating Quotation...' : 'Generate Official Quote'}
            </button>
          </form>

          {/* Live Summary & WhatsApp Dispatch Column */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-6 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {selectedVehicle.tier} · {selectedVehicle.categoryLabel}
                  </p>
                  <h3 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                    {selectedVehicle.name}
                  </h3>
                </div>
                <div className="text-right">
                  <span className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatMoney(pricing.rate, settings.currency)}
                  </span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">per day</span>
                </div>
              </div>
            </div>

            <div className="border-t border-b border-slate-100 py-4 space-y-2.5 text-sm dark:border-slate-800">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                <span>
                  Base hire ({days} {days === 1 ? 'day' : 'days'} ×{' '}
                  {formatMoney(pricing.rate, settings.currency)})
                </span>
                <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatMoney(pricing.baseTotal, settings.currency)}
                </span>
              </div>

              {pricing.chauffeurFeeTotal > 0 && (
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span>
                    Chauffeur service ({days} ×{' '}
                    {formatMoney(settings.chauffeurDailyFee, settings.currency)})
                  </span>
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatMoney(pricing.chauffeurFeeTotal, settings.currency)}
                  </span>
                </div>
              )}

              {pricing.addOnsTotal > 0 && (
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span>Add-ons ({addOns.length})</span>
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                    {formatMoney(pricing.addOnsTotal, settings.currency)}
                  </span>
                </div>
              )}

              {pricing.qualifiesDiscount && (
                <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                  <span>
                    Multi-day discount ({settings.multiDayDiscountPercent}% for{' '}
                    {settings.multiDayDiscountThreshold}+ days)
                  </span>
                  <span className="font-mono font-medium tabular-nums">
                    -{formatMoney(pricing.discountAmount, settings.currency)}
                  </span>
                </div>
              )}

              {appliedPromo && pricing.promoDiscountAmount > 0 && (
                <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                  <span>
                    Promo ({appliedPromo.code} · {appliedPromo.discountPercent}%)
                  </span>
                  <span className="font-mono font-medium tabular-nums">
                    -{formatMoney(pricing.promoDiscountAmount, settings.currency)}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Estimated Quote Total
                </span>
                <span className="font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatMoney(pricing.totalAmount, settings.currency)}
                </span>
              </div>
              {pricing.depositAmount > 0 && (
                <div className="flex items-baseline justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>Booking deposit ({settings.depositPercent}% to lock vehicle)</span>
                  <span className="font-mono font-semibold text-blue-800 dark:text-blue-400 tabular-nums">
                    {formatMoney(pricing.depositAmount, settings.currency)}
                  </span>
                </div>
              )}
            </div>

            {createdQuote ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 space-y-4 dark:border-emerald-800 dark:bg-emerald-950/40">
                <div>
                  <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    Quotation Saved · Reference {createdQuote.referenceCode}
                  </p>
                  <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                    Your quote has been logged. Send it straight to our desk on WhatsApp or
                    download the official PDF quote.
                  </p>
                </div>

                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    void handleMarkWhatsAppDispatched(createdQuote.id);
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>Send Quote on WhatsApp</span>
                </a>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => downloadQuotationPdf(createdQuote, settings)}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <FileDown className="h-3.5 w-3.5 text-blue-800 dark:text-blue-400" />
                    <span>Download PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyQuoteSummary(createdQuote);
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy Summary'}</span>
                  </button>
                </div>

                {(settings.paymentInstructions || settings.paymentLinkUrl) && (
                  <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2.5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-baseline justify-between text-xs font-semibold text-slate-800 dark:text-slate-100">
                      <span>Booking Deposit Details</span>
                      {createdQuote.depositAmount > 0 && (
                        <span className="font-mono text-blue-800 dark:text-blue-400 tabular-nums">
                          {formatMoney(createdQuote.depositAmount, createdQuote.currency)}
                        </span>
                      )}
                    </div>
                    {settings.paymentInstructions && (
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {settings.paymentInstructions}
                      </p>
                    )}
                    {settings.paymentLinkUrl && (
                      <a
                        href={settings.paymentLinkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-md bg-blue-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-900 dark:bg-blue-600 dark:hover:bg-blue-500"
                      >
                        <span>Pay Deposit Online</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setCreatedQuote(null)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Create Another Quote
                </button>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 leading-relaxed dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                {settings.quoteTermsNote}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
