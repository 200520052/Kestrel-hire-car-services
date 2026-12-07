import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpDown, MessageCircle, Search } from 'lucide-react';
import type { BookedDateRange, SiteSettings, Vehicle } from '../types';
import { buildDirectWhatsAppUrl, formatMoney } from '../utils/format';
import { QuoteBuilder } from './QuoteBuilder';
import { VehicleArtwork } from './VehicleArtwork';

interface PublicFleetViewProps {
  vehicles: Vehicle[];
  settings: SiteSettings;
  bookedRanges: Record<string, BookedDateRange[]>;
}

export function PublicFleetView({
  vehicles,
  settings,
  bookedRanges,
}: PublicFleetViewProps) {
  const [tierFilter, setTierFilter] = useState<'All' | 'Saloon' | 'SUV' | 'Executive'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortAsc, setSortAsc] = useState(true);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(
    vehicles[0]?.id || 'veh-toyota-axio'
  );

  const availableTiers = useMemo(() => {
    const base: Array<'All' | 'Saloon' | 'SUV' | 'Executive'> = ['All', 'Saloon', 'SUV'];
    if (vehicles.some((v) => v.tier === 'Executive')) {
      base.push('Executive');
    }
    return base;
  }, [vehicles]);

  const filteredVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vehicles
      .filter((v) => (tierFilter === 'All' ? true : v.tier === tierFilter))
      .filter((v) =>
        q
          ? v.name.toLowerCase().includes(q) ||
            v.categoryLabel.toLowerCase().includes(q) ||
            v.tier.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => (sortAsc ? a.dailyRate - b.dailyRate : b.dailyRate - a.dailyRate));
  }, [vehicles, tierFilter, searchQuery, sortAsc]);

  const saloonRange = useMemo(() => {
    const saloons = vehicles.filter((v) => v.tier === 'Saloon');
    if (saloons.length === 0) return null;
    return Math.min(...saloons.map((v) => v.dailyRate));
  }, [vehicles]);

  const suvRange = useMemo(() => {
    const suvs = vehicles.filter((v) => v.tier === 'SUV');
    if (suvs.length === 0) return null;
    return Math.min(...suvs.map((v) => v.dailyRate));
  }, [vehicles]);

  function handleSelectForQuote(vehicleId: string) {
    setSelectedVehicleId(vehicleId);
    const el = document.getElementById('quote-builder');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  }

  return (
    <main>
      {/* Editorial Hero Split */}
      <section className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto max-w-6xl px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-blue-800 dark:text-blue-400">
                Saloon &amp; SUV Fleet Hire · Daily Rate Quotations
              </p>
              <h1 className="mt-3 max-w-xl font-display text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-50 sm:text-5xl [text-wrap:balance]">
                Clear daily car hire quotes, confirmed directly on WhatsApp.
              </h1>
              <p className="mt-4 max-w-lg text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Compare reliable Saloon cars for city business and executive SUVs for long-distance
                travel. Lock in transparent per-day rates with zero hidden fees.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <a
                  href="#quote-builder"
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-800 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-900 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap"
                >
                  <span>Build Instant Quote</span>
                  <ArrowDownRight className="h-4 w-4" />
                </a>
                <a
                  href={buildDirectWhatsAppUrl(settings)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  <MessageCircle className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  <span>Chat on WhatsApp</span>
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-72 lg:h-full min-h-[300px] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-800">
                <img
                  src="/src/assets/images/hero_luxury_fleet_1796304662110.jpg"
                  alt="Saloon and SUV executive fleet lineup"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* 4-column summary strip below hero */}
          <div className="mt-12 grid grid-cols-2 gap-6 border-t border-slate-200 pt-8 dark:border-slate-800 md:grid-cols-4">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Saloon Tier Starting Rate</p>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {saloonRange !== null
                  ? `${formatMoney(saloonRange, settings.currency)} / day`
                  : 'On Request'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">SUV Tier Starting Rate</p>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {suvRange !== null
                  ? `${formatMoney(suvRange, settings.currency)} / day`
                  : 'On Request'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Active Fleet Size</p>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {vehicles.filter((v) => v.status === 'Available').length} of {vehicles.length}{' '}
                Ready
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Direct Confirmation</p>
              <p className="mt-1 font-display text-lg font-semibold text-emerald-800 dark:text-emerald-400">
                WhatsApp Dispatch
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Fleet Tiers & Per-Day Rate Table */}
      <section id="fleet-rates" className="py-16">
        <div className="mx-auto max-w-6xl px-6">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-medium text-blue-800 dark:text-blue-400">
                Tiered Fleet Schedule
              </p>
              <h2 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Vehicles &amp; Daily Hire Rates
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800">
                {availableTiers.map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setTierFilter(tier)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      tierFilter === tier
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {tier === 'All' ? 'All Tiers' : `${tier} Tier`}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search vehicle..."
                  aria-label="Search vehicle"
                  className="w-44 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400"
                />
              </div>
            </div>
          </div>

          {/* Interactive Fleet Rate Table */}
          <div className="mt-8 overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                <tr>
                  <th className="px-5 py-3.5">Vehicle</th>
                  <th className="px-4 py-3.5">Tier</th>
                  <th className="px-4 py-3.5">Specifications</th>
                  <th className="px-4 py-3.5">Availability</th>
                  <th className="px-4 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => setSortAsc((prev) => !prev)}
                      className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-slate-900 dark:text-slate-200 dark:hover:text-white cursor-pointer"
                    >
                      <span>Rate / Day</span>
                      <ArrowUpDown className="h-3.5 w-3.5" />
                    </button>
                  </th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredVehicles.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      No vehicles match your current filter.
                    </td>
                  </tr>
                ) : (
                  filteredVehicles.map((vehicle) => {
                    const isSelected = vehicle.id === selectedVehicleId;
                    const isMaintenance = vehicle.status === 'Maintenance';
                    return (
                      <tr
                        key={vehicle.id}
                        className={`transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/50 ${
                          isSelected ? 'bg-blue-50/40 dark:bg-blue-950/30' : ''
                        }`}
                      >
                        <td className="px-5 py-4">
                          <div className="font-display font-semibold text-slate-900 dark:text-slate-100">
                            {vehicle.name}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {vehicle.categoryLabel}
                          </div>
                        </td>
                        <td className="px-4 py-4 font-medium text-slate-700 dark:text-slate-200">
                          {vehicle.tier}
                        </td>
                        <td className="px-4 py-4 text-xs text-slate-600 dark:text-slate-300">
                          <span>{vehicle.seats} Seats</span>
                          <span aria-hidden="true"> · </span>
                          <span>{vehicle.transmission}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{vehicle.fuelType}</span>
                        </td>
                        <td className="px-4 py-4 text-xs font-medium">
                          {vehicle.status === 'Available' && (
                            <span className="text-emerald-700 dark:text-emerald-400">Available</span>
                          )}
                          {vehicle.status === 'Booked' && (
                            <span className="text-amber-700 dark:text-amber-400">
                              On Hire (Pre-book)
                            </span>
                          )}
                          {vehicle.status === 'Maintenance' && (
                            <span className="text-slate-500 dark:text-slate-400">Maintenance</span>
                          )}
                        </td>
                        <td className="px-4 py-4 text-right font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatMoney(vehicle.dailyRate, settings.currency)}
                        </td>
                        <td className="px-5 py-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isMaintenance}
                              onClick={() => handleSelectForQuote(vehicle.id)}
                              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-800 hover:text-blue-800 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-400 dark:hover:text-blue-400 whitespace-nowrap cursor-pointer"
                            >
                              {isSelected ? 'Selected' : 'Quote Car'}
                            </button>
                            <a
                              href={buildDirectWhatsAppUrl(settings, vehicle.name)}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Inquire about ${vehicle.name} on WhatsApp`}
                              className="inline-flex items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-emerald-700 transition-colors hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400 dark:hover:bg-emerald-900/60"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Visual Fleet Showcase Grid */}
          <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredVehicles.map((vehicle) => (
              <article
                key={vehicle.id}
                className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
              >
                <VehicleArtwork
                  name={vehicle.name}
                  tier={vehicle.tier}
                  imagePath={vehicle.imagePath}
                  className="aspect-[4/3] w-full border-b border-slate-100 dark:border-slate-800"
                />
                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      <span>{vehicle.tier}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{vehicle.seats} Seats</span>
                      <span aria-hidden="true"> · </span>
                      <span>{vehicle.transmission}</span>
                    </p>
                    <h3 className="mt-1.5 font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                      {vehicle.name}
                    </h3>
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {vehicle.highlights.join(' · ')}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
                    <div>
                      <span className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatMoney(vehicle.dailyRate, settings.currency)}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400"> / day</span>
                    </div>
                    <button
                      type="button"
                      disabled={vehicle.status === 'Maintenance'}
                      onClick={() => handleSelectForQuote(vehicle.id)}
                      className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-40 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap cursor-pointer"
                    >
                      Select Vehicle
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Quote Calculator & WhatsApp Dispatch */}
      <QuoteBuilder
        vehicles={vehicles}
        settings={settings}
        bookedRanges={bookedRanges}
        selectedVehicleId={selectedVehicleId}
        onSelectVehicleId={setSelectedVehicleId}
      />
    </main>
  );
}
