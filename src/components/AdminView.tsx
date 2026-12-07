import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  FileDown,
  LogOut,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  AdminOverviewPayload,
  AuthRole,
  AuthStatus,
  PromoCode,
  QuotationStatus,
} from '../types';
import { buildClientFollowUpWhatsAppUrl, formatMoney } from '../utils/format';
import { downloadQuotationPdf } from '../utils/pdfQuote';
import { RoleAuthGate } from './RoleAuthGate';

interface AdminViewProps {
  token: string | null;
  authStatus: AuthStatus;
  onAuthenticated: (role: AuthRole, token: string, nextStatus: AuthStatus) => void;
  onSignOut: () => void;
  onBookingsChanged?: () => void;
}

const QUOTE_STATUSES: QuotationStatus[] = [
  'Pending',
  'WhatsApp Sent',
  'Confirmed',
  'Completed',
  'Cancelled',
];

export function AdminView({
  token,
  authStatus,
  onAuthenticated,
  onSignOut,
  onBookingsChanged,
}: AdminViewProps) {
  const [data, setData] = useState<AdminOverviewPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [quoteSearch, setQuoteSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | QuotationStatus>('All');

  // Promo campaign form state
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoPercent, setPromoPercent] = useState('10');
  const [promoLabel, setPromoLabel] = useState('');

  const loadOverview = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401 || res.status === 403) {
        onSignOut();
        return;
      }
      const payload = (await res.json()) as AdminOverviewPayload & { error?: string };
      if (!res.ok) {
        setErrorMsg(payload.error || 'Failed to load site success overview.');
        return;
      }
      setData(payload);
    } catch {
      setErrorMsg('Network error loading Admin overview.');
    } finally {
      setLoading(false);
    }
  }, [token, onSignOut]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function handleStatusChange(quoteId: string, nextStatus: QuotationStatus) {
    if (!token) return;
    setNoticeMsg(null);
    try {
      const res = await fetch(`/api/admin/quotations/${quoteId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        await loadOverview();
        onBookingsChanged?.();
      }
    } catch {
      setErrorMsg('Failed to update quotation status.');
    }
  }

  async function handleAddPromo(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    const res = await fetch('/api/admin/promos', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        code: promoCodeInput,
        discountPercent: Number(promoPercent),
        label: promoLabel,
      }),
    });
    const body = (await res.json()) as { promo?: PromoCode; error?: string };
    if (!res.ok || !body.promo) {
      setErrorMsg(body.error || 'Could not create promo code.');
      return;
    }
    setPromoCodeInput('');
    setPromoLabel('');
    setNoticeMsg(`Campaign code ${body.promo.code} created.`);
    await loadOverview();
  }

  async function handleTogglePromo(promo: PromoCode) {
    if (!token) return;
    const res = await fetch(`/api/admin/promos/${promo.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ active: !promo.active }),
    });
    if (res.ok) {
      await loadOverview();
    }
  }

  async function handleDeletePromo(promo: PromoCode) {
    if (!token) return;
    const res = await fetch(`/api/admin/promos/${promo.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setNoticeMsg(`Removed promo code ${promo.code}.`);
      await loadOverview();
    }
  }

  const filteredQuotes = useMemo(() => {
    if (!data) return [];
    const q = quoteSearch.trim().toLowerCase();
    return data.quotations
      .filter((item) => (statusFilter === 'All' ? true : item.status === statusFilter))
      .filter((item) =>
        q
          ? item.referenceCode.toLowerCase().includes(q) ||
            item.clientName.toLowerCase().includes(q) ||
            item.vehicleName.toLowerCase().includes(q) ||
            item.clientPhone.toLowerCase().includes(q)
          : true
      );
  }, [data, quoteSearch, statusFilter]);

  if (!token) {
    return (
      <RoleAuthGate
        role="admin"
        authStatus={authStatus}
        onAuthenticated={(newToken, nextStatus) =>
          onAuthenticated('admin', newToken, nextStatus)
        }
      />
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-6 py-10 space-y-10">
      {/* Header Bar */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium text-blue-800 dark:text-blue-400">
            Admin · Overall Site Success
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Commercial Performance, Bookings &amp; Campaigns
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
          {errorMsg}
        </div>
      )}
      {noticeMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
          {noticeMsg}
        </div>
      )}

      {data ? (
        <>
          {/* Site Success KPI Strip */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">Confirmed Revenue</p>
              <p className="mt-1 font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatMoney(data.stats.confirmedRevenue, data.settings.currency)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">Active Pipeline Value</p>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {formatMoney(data.stats.estimatedPipelineValue, data.settings.currency)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">Quote Conversion</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {data.stats.conversionRate}%
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {data.stats.confirmedQuotations} of {data.stats.totalQuotations} quotes
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">WhatsApp Engagement</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {data.stats.whatsappDispatchRate}%
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {data.stats.whatsappDispatchedCount} sent via WhatsApp
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 col-span-2 md:col-span-1 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">Fleet Readiness</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {data.stats.availableVehicles}/{data.stats.totalVehicles}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {data.stats.pendingQuotations} awaiting follow-up
              </p>
            </div>
          </div>

          {/* Tier & Vehicle Success Breakdown */}
          <section className="space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                Fleet Tier &amp; Vehicle Performance
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Track demand, confirmed bookings, and revenue contribution across Saloon and SUV
                tiers.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.tierSummary.map((tier) => (
                <div
                  key={tier.tier}
                  className="rounded-xl border border-slate-200 bg-white p-4 flex items-center justify-between dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                      {tier.tier} Tier
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {tier.vehicleCount} vehicles · {tier.quotesCount} quotes ·{' '}
                      {tier.confirmedCount} confirmed
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="font-mono text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatMoney(tier.revenue, data.settings.currency)}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      confirmed
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3">Vehicle</th>
                    <th className="px-4 py-3">Tier</th>
                    <th className="px-4 py-3 text-right">Daily Rate</th>
                    <th className="px-4 py-3 text-right">Quotes Requested</th>
                    <th className="px-4 py-3 text-right">Confirmed Bookings</th>
                    <th className="px-4 py-3 text-right">Confirmed Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.vehiclePerformance.map((vp) => (
                    <tr
                      key={vp.vehicleId}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                    >
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                        {vp.vehicleName}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{vp.tier}</td>
                      <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-200 tabular-nums">
                        {formatMoney(vp.dailyRate, data.settings.currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                        {vp.quotesCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                        {vp.confirmedCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatMoney(vp.revenue, data.settings.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Client Quotations Queue */}
          <section className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                Client Quotations Queue
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                  <input
                    type="search"
                    value={quoteSearch}
                    onChange={(e) => setQuoteSearch(e.target.value)}
                    placeholder="Search client or ref..."
                    className="w-48 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'All' | QuotationStatus)}
                  aria-label="Filter quotations by status"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-blue-400"
                >
                  <option value="All">All Statuses</option>
                  {QUOTE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3">Ref ID</th>
                    <th className="px-4 py-3">Client</th>
                    <th className="px-4 py-3">Vehicle &amp; Service</th>
                    <th className="px-4 py-3">Dates</th>
                    <th className="px-4 py-3 text-right">Estimate</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredQuotes.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        No quotations recorded yet. Submit a quote on the public page to track live
                        leads and revenue here.
                      </td>
                    </tr>
                  ) : (
                    filteredQuotes.map((q) => (
                      <tr
                        key={q.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                      >
                        <td className="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {q.referenceCode}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {q.clientName}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400">{q.clientPhone}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {q.vehicleName}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {q.vehicleTier} · {q.serviceMode}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                          {q.pickupDate} → {q.returnDate} ({q.days}d)
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                          <div>{formatMoney(q.totalAmount, q.currency)}</div>
                          {q.promoCode && (
                            <div className="text-[11px] font-normal text-emerald-700 dark:text-emerald-400">
                              {q.promoCode}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={q.status}
                            aria-label={`Status for ${q.referenceCode}`}
                            onChange={(e) =>
                              void handleStatusChange(q.id, e.target.value as QuotationStatus)
                            }
                            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-400"
                          >
                            {QUOTE_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => downloadQuotationPdf(q, data.settings)}
                              aria-label={`Download PDF for ${q.referenceCode}`}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                            >
                              <FileDown className="h-3 w-3 text-blue-800 dark:text-blue-400" />
                              <span>PDF</span>
                            </button>
                            <a
                              href={buildClientFollowUpWhatsAppUrl(q, data.settings.companyName)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                            >
                              <MessageCircle className="h-3 w-3" />
                              <span>Reply</span>
                            </a>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Commercial Promo Campaigns */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                Promotional &amp; Corporate Discount Campaigns
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Create or pause discount codes to drive bookings and corporate partnerships.
              </p>
            </div>

            <form onSubmit={handleAddPromo} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <input
                type="text"
                required
                placeholder="Code (e.g. VIP15)"
                value={promoCodeInput}
                onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs uppercase text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <input
                type="number"
                min={1}
                max={60}
                required
                placeholder="Discount %"
                value={promoPercent}
                onChange={(e) => setPromoPercent(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <input
                type="text"
                placeholder="Label (e.g. Corporate Partner)"
                value={promoLabel}
                onChange={(e) => setPromoLabel(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Campaign Code</span>
              </button>
            </form>

            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-2.5">Code</th>
                    <th className="px-4 py-2.5">Campaign Description</th>
                    <th className="px-4 py-2.5">Discount</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.promoCodes.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-6 text-center text-slate-500 dark:text-slate-400"
                      >
                        No promo codes created yet.
                      </td>
                    </tr>
                  ) : (
                    data.promoCodes.map((promo) => (
                      <tr key={promo.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 font-mono font-bold text-slate-900 dark:text-slate-100">
                          {promo.code}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                          {promo.label}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                          {promo.discountPercent}%
                        </td>
                        <td className="px-4 py-2.5 font-medium">
                          {promo.active ? (
                            <span className="text-emerald-700 dark:text-emerald-400">Active</span>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">Paused</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleTogglePromo(promo)}
                              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                            >
                              {promo.active ? 'Pause' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${promo.code}`}
                              onClick={() => void handleDeletePromo(promo)}
                              className="rounded-md border border-red-200 bg-red-50 p-1 text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/60 dark:text-red-400 dark:hover:bg-red-900/60 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          Loading site success metrics...
        </div>
      )}
    </main>
  );
}
