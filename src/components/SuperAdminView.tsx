import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  Check,
  Copy,
  Database,
  Download,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  AuthRole,
  AuthStatus,
  CurrencyCode,
  ProcessEventType,
  ProcessLog,
  SiteSettings,
  SupabaseStatus,
  Vehicle,
  VehicleStatus,
  VehicleTier,
} from '../types';
import { RoleAuthGate } from './RoleAuthGate';

interface SuperAdminOverviewResponse {
  vehicles: Vehicle[];
  settings: SiteSettings;
  processLogs: ProcessLog[];
  authStatus: AuthStatus;
  supabaseStatus: SupabaseStatus;
  supabaseSchemaSql: string;
  error?: string;
}

interface SuperAdminViewProps {
  token: string | null;
  authStatus: AuthStatus;
  onAuthenticated: (role: AuthRole, token: string, nextStatus: AuthStatus) => void;
  onSignOut: () => void;
  onPublicDataChanged: () => void;
}

type SuperTab = 'processes' | 'fleet' | 'settings' | 'developer';

export function SuperAdminView({
  token,
  authStatus,
  onAuthenticated,
  onSignOut,
  onPublicDataChanged,
}: SuperAdminViewProps) {
  const [activeTab, setActiveTab] = useState<SuperTab>('processes');
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [processLogs, setProcessLogs] = useState<ProcessLog[]>([]);
  const [logFilter, setLogFilter] = useState<'ALL' | ProcessEventType>('ALL');
  const [runningHealth, setRunningHealth] = useState(false);
  const [loading, setLoading] = useState(false);

  const [supabaseStatus, setSupabaseStatus] = useState<SupabaseStatus | null>(null);
  const [supabaseSql, setSupabaseSql] = useState('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add new car form state
  const [newName, setNewName] = useState('');
  const [newTier, setNewTier] = useState<VehicleTier>('Saloon');
  const [newCategory, setNewCategory] = useState('');
  const [newRate, setNewRate] = useState('6500');
  const [newSeats, setNewSeats] = useState('5');
  const [newFuel, setNewFuel] = useState<'Petrol' | 'Diesel' | 'Hybrid'>('Petrol');
  const [addingVehicle, setAddingVehicle] = useState(false);

  // Supabase & passcode utilities
  const [testingSupabase, setTestingSupabase] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [passTarget, setPassTarget] = useState<AuthRole>('admin');
  const [newPasscode, setNewPasscode] = useState('');

  const loadOverview = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch('/api/super-admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401 || res.status === 403) {
        onSignOut();
        return;
      }
      const data = (await res.json()) as SuperAdminOverviewResponse;
      if (!res.ok) {
        setNotice({ type: 'err', text: data.error || 'Failed to load maintenance console.' });
        return;
      }
      setVehicles(data.vehicles);
      setSettings(data.settings);
      setProcessLogs(data.processLogs || []);
      setSupabaseStatus(data.supabaseStatus);
      setSupabaseSql(data.supabaseSchemaSql);
    } catch {
      setNotice({ type: 'err', text: 'Network error loading Super Admin data.' });
    } finally {
      setLoading(false);
    }
  }, [token, onSignOut]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const filteredLogs = useMemo(
    () =>
      processLogs.filter((entry) =>
        logFilter === 'ALL' ? true : entry.eventType === logFilter
      ),
    [processLogs, logFilter]
  );

  async function handleRunHealthCheck() {
    if (!token) return;
    setRunningHealth(true);
    setNotice(null);
    try {
      const res = await fetch('/api/super-admin/health-check', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setNotice({ type: 'ok', text: 'System health check completed.' });
        await loadOverview();
      }
    } finally {
      setRunningHealth(false);
    }
  }

  async function handleClearLogs() {
    if (!token) return;
    const res = await fetch('/api/super-admin/clear-logs', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setNotice({ type: 'ok', text: 'Process log history cleared.' });
      await loadOverview();
    }
  }

  async function handleAddVehicle(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setAddingVehicle(true);
    setNotice(null);
    try {
      const res = await fetch('/api/super-admin/vehicles', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: newName,
          tier: newTier,
          categoryLabel: newCategory || `${newTier} Class`,
          dailyRate: Number(newRate),
          seats: Number(newSeats),
          fuelType: newFuel,
          transmission: 'Automatic',
          status: 'Available',
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setNotice({ type: 'err', text: data.error || 'Could not add vehicle.' });
        return;
      }
      setNewName('');
      setNewCategory('');
      setNotice({ type: 'ok', text: 'New vehicle added to live quotation catalog.' });
      await loadOverview();
      onPublicDataChanged();
    } finally {
      setAddingVehicle(false);
    }
  }

  async function handleSaveVehicle(vehicle: Vehicle) {
    if (!token) return;
    setNotice(null);
    const res = await fetch(`/api/super-admin/vehicles/${vehicle.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(vehicle),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setNotice({ type: 'err', text: data.error || 'Failed to update vehicle.' });
      return;
    }
    setNotice({ type: 'ok', text: `Saved changes for ${vehicle.name}.` });
    await loadOverview();
    onPublicDataChanged();
  }

  async function handleDeleteVehicle(vehicle: Vehicle) {
    if (!token) return;
    setNotice(null);
    const res = await fetch(`/api/super-admin/vehicles/${vehicle.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setNotice({ type: 'ok', text: `Removed ${vehicle.name} from fleet.` });
      await loadOverview();
      onPublicDataChanged();
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!token || !settings) return;
    setNotice(null);
    const res = await fetch('/api/super-admin/settings', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(settings),
    });
    const data = (await res.json()) as {
      settings?: SiteSettings;
      supabaseStatus?: SupabaseStatus;
      error?: string;
    };
    if (!res.ok || !data.settings) {
      setNotice({ type: 'err', text: data.error || 'Failed to save settings.' });
      return;
    }
    setSettings(data.settings);
    if (data.supabaseStatus) setSupabaseStatus(data.supabaseStatus);
    setNotice({ type: 'ok', text: 'Website configuration and rules saved.' });
    await loadOverview();
    onPublicDataChanged();
  }

  async function handleTestSupabase() {
    if (!token) return;
    setTestingSupabase(true);
    setNotice(null);
    try {
      const res = await fetch('/api/super-admin/test-supabase', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        ok: boolean;
        message: string;
        supabaseStatus?: SupabaseStatus;
      };
      if (data.supabaseStatus) setSupabaseStatus(data.supabaseStatus);
      setNotice({ type: data.ok ? 'ok' : 'err', text: data.message });
      await loadOverview();
    } finally {
      setTestingSupabase(false);
    }
  }

  async function handleUpdatePasscode(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setNotice(null);
    const res = await fetch('/api/super-admin/passcode', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ targetRole: passTarget, newPasscode }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setNotice({ type: 'err', text: data.error || 'Could not update passcode.' });
      return;
    }
    setNewPasscode('');
    setNotice({
      type: 'ok',
      text: `Updated ${passTarget === 'super_admin' ? 'Super Admin' : 'Admin'} passcode.`,
    });
    await loadOverview();
  }

  async function handleDownloadExport() {
    if (!token) return;
    const res = await fetch('/api/super-admin/export', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `fleet-backup-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  if (!token) {
    return (
      <RoleAuthGate
        role="super_admin"
        authStatus={authStatus}
        onAuthenticated={(newToken, nextStatus) =>
          onAuthenticated('super_admin', newToken, nextStatus)
        }
      />
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-6 py-10 space-y-8">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium text-blue-800 dark:text-blue-400">
            Super Admin · Website Maintenance Console
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Backend Processes, Fleet Maintenance &amp; System Controls
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800">
            {(
              [
                { id: 'processes', label: 'Backend Processes' },
                { id: 'fleet', label: 'Fleet & Rates' },
                { id: 'settings', label: 'Site Config' },
                { id: 'developer', label: 'Database & Security' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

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

      {notice && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs font-medium ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
              : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* TAB 1: Backend Processes & Website Health Maintenance */}
      {activeTab === 'processes' && (
        <div className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                Backend Process &amp; Diagnostic Log
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Inspect server activity, auth events, fleet edits, WhatsApp triggers, and database
                sync results.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={logFilter}
                onChange={(e) => setLogFilter(e.target.value as 'ALL' | ProcessEventType)}
                aria-label="Filter process logs"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-blue-400"
              >
                <option value="ALL">All Process Types</option>
                <option value="QUOTE_CREATED">Quote Created</option>
                <option value="WHATSAPP_DISPATCHED">WhatsApp Dispatched</option>
                <option value="QUOTE_STATUS_UPDATED">Quote Status Updated</option>
                <option value="FLEET_UPDATED">Fleet Updated</option>
                <option value="SETTINGS_UPDATED">Settings Updated</option>
                <option value="AUTH_EVENT">Auth Events</option>
                <option value="HEALTH_CHECK">Health Checks</option>
                <option value="SUPABASE_SYNC">Supabase Sync</option>
              </select>

              <button
                type="button"
                onClick={() => void handleRunHealthCheck()}
                disabled={runningHealth}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Activity className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>{runningHealth ? 'Checking...' : 'Run Health Check'}</span>
              </button>

              <button
                type="button"
                onClick={() => void loadOverview()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Process</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Result</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-slate-500 dark:text-slate-400"
                    >
                      No process logs match this filter.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((entry) => (
                    <tr
                      key={entry.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                    >
                      <td className="px-4 py-2.5 font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {new Date(entry.timestamp).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {entry.eventType}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                        {entry.actor}
                      </td>
                      <td className="px-4 py-2.5 font-semibold whitespace-nowrap">
                        {entry.status === 'OK' && (
                          <span className="text-emerald-700 dark:text-emerald-400">OK</span>
                        )}
                        {entry.status === 'WARN' && (
                          <span className="text-amber-700 dark:text-amber-400">WARN</span>
                        )}
                        {entry.status === 'ERROR' && (
                          <span className="text-red-700 dark:text-red-400">ERROR</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">
                        {entry.message}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Fleet & Daily Rates CRUD */}
      {activeTab === 'fleet' && (
        <div className="space-y-8">
          <form
            onSubmit={handleAddVehicle}
            className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Add Vehicle to Quotation Catalog
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-6">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Vehicle Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Toyota Prado TX"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Tier
                </label>
                <select
                  value={newTier}
                  onChange={(e) => setNewTier(e.target.value as VehicleTier)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-400"
                >
                  <option value="Saloon">Saloon</option>
                  <option value="SUV">SUV</option>
                  <option value="Executive">Executive</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Daily Rate ({settings?.currency || 'KES'})
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={newRate}
                  onChange={(e) => setNewRate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Seats
                </label>
                <input
                  type="number"
                  min={2}
                  max={14}
                  value={newSeats}
                  onChange={(e) => setNewSeats(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Fuel
                </label>
                <select
                  value={newFuel}
                  onChange={(e) =>
                    setNewFuel(e.target.value as 'Petrol' | 'Diesel' | 'Hybrid')
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-400"
                >
                  <option value="Petrol">Petrol</option>
                  <option value="Diesel">Diesel</option>
                  <option value="Hybrid">Hybrid</option>
                </select>
              </div>
              <div className="sm:col-span-4">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Category Subtitle
                </label>
                <input
                  type="text"
                  placeholder="e.g. Executive 4x4 SUV"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400"
                />
              </div>
              <div className="sm:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={addingVehicle}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-800 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-900 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{addingVehicle ? 'Adding...' : 'Add Vehicle'}</span>
                </button>
              </div>
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3">Vehicle Name</th>
                  <th className="px-4 py-3">Tier</th>
                  <th className="px-4 py-3">Category Label</th>
                  <th className="px-4 py-3">Daily Rate</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {vehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <input
                        type="text"
                        aria-label={`Name for ${v.id}`}
                        value={v.name}
                        onChange={(e) =>
                          setVehicles((prev) =>
                            prev.map((item) =>
                              item.id === v.id ? { ...item, name: e.target.value } : item
                            )
                          )
                        }
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Tier for ${v.name}`}
                        value={v.tier}
                        onChange={(e) =>
                          setVehicles((prev) =>
                            prev.map((item) =>
                              item.id === v.id
                                ? { ...item, tier: e.target.value as VehicleTier }
                                : item
                            )
                          )
                        }
                        className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        <option value="Saloon">Saloon</option>
                        <option value="SUV">SUV</option>
                        <option value="Executive">Executive</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="text"
                        aria-label={`Category for ${v.name}`}
                        value={v.categoryLabel}
                        onChange={(e) =>
                          setVehicles((prev) =>
                            prev.map((item) =>
                              item.id === v.id
                                ? { ...item, categoryLabel: e.target.value }
                                : item
                            )
                          )
                        }
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        min={1}
                        aria-label={`Daily rate for ${v.name}`}
                        value={v.dailyRate}
                        onChange={(e) =>
                          setVehicles((prev) =>
                            prev.map((item) =>
                              item.id === v.id
                                ? { ...item, dailyRate: Number(e.target.value) }
                                : item
                            )
                          )
                        }
                        className="w-24 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Availability for ${v.name}`}
                        value={v.status}
                        onChange={(e) =>
                          setVehicles((prev) =>
                            prev.map((item) =>
                              item.id === v.id
                                ? { ...item, status: e.target.value as VehicleStatus }
                                : item
                            )
                          )
                        }
                        className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      >
                        <option value="Available">Available</option>
                        <option value="Booked">Booked</option>
                        <option value="Maintenance">Maintenance</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveVehicle(v)}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer"
                        >
                          <Save className="h-3 w-3" />
                          <span>Save</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${v.name}`}
                          onClick={() => void handleDeleteVehicle(v)}
                          className="rounded-md border border-red-200 bg-red-50 p-1.5 text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/60 dark:text-red-400 dark:hover:bg-red-900/60 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Website Config, WhatsApp & Feature Flags */}
      {activeTab === 'settings' && settings && (
        <form
          onSubmit={handleSaveSettings}
          className="rounded-xl border border-slate-200 bg-white p-6 space-y-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Brand / Company Name
              </label>
              <input
                type="text"
                required
                value={settings.companyName}
                onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                WhatsApp Business Number (digits only)
              </label>
              <input
                type="text"
                required
                value={settings.whatsappNumber}
                onChange={(e) => setSettings({ ...settings, whatsappNumber: e.target.value })}
                placeholder="254700123456"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Currency
              </label>
              <select
                value={settings.currency}
                onChange={(e) =>
                  setSettings({ ...settings, currency: e.target.value as CurrencyCode })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="USD">USD ($)</option>
                <option value="KES">KES (KSh)</option>
                <option value="GBP">GBP (£)</option>
                <option value="EUR">EUR (€)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Chauffeur Daily Fee
              </label>
              <input
                type="number"
                min={0}
                value={settings.chauffeurDailyFee}
                onChange={(e) =>
                  setSettings({ ...settings, chauffeurDailyFee: Number(e.target.value) })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Airport Transfer Add-On Fee
              </label>
              <input
                type="number"
                min={0}
                value={settings.airportTransferFee}
                onChange={(e) =>
                  setSettings({ ...settings, airportTransferFee: Number(e.target.value) })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Upcountry Permit Fee
              </label>
              <input
                type="number"
                min={0}
                value={settings.upcountryPermitFee}
                onChange={(e) =>
                  setSettings({ ...settings, upcountryPermitFee: Number(e.target.value) })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Multi-Day Discount Threshold (Days)
              </label>
              <input
                type="number"
                min={2}
                value={settings.multiDayDiscountThreshold}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    multiDayDiscountThreshold: Number(e.target.value),
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Multi-Day Discount (%)
              </label>
              <input
                type="number"
                min={0}
                max={60}
                value={settings.multiDayDiscountPercent}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    multiDayDiscountPercent: Number(e.target.value),
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Support Email
              </label>
              <input
                type="email"
                value={settings.supportEmail}
                onChange={(e) => setSettings({ ...settings, supportEmail: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Booking Deposit (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={settings.depositPercent}
                onChange={(e) =>
                  setSettings({ ...settings, depositPercent: Number(e.target.value) })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Online Deposit Payment Link (Optional HTTPS URL)
              </label>
              <input
                type="url"
                placeholder="https://pay.yourcompany.com/deposit"
                value={settings.paymentLinkUrl}
                onChange={(e) => setSettings({ ...settings, paymentLinkUrl: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-5 dark:border-slate-800 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { key: 'enableChauffeurOption', label: 'Enable Chauffeur Option' },
              { key: 'enableMultiDayDiscount', label: 'Enable Multi-Day Discount' },
              { key: 'enableAddOns', label: 'Enable Service Add-ons' },
              { key: 'enablePromoCodes', label: 'Enable Promo Codes' },
              { key: 'maintenanceMode', label: 'Maintenance Mode (Pause Quotes)' },
            ].map((flag) => (
              <label
                key={flag.key}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200"
              >
                <input
                  type="checkbox"
                  checked={Boolean(settings[flag.key as keyof SiteSettings])}
                  onChange={(e) =>
                    setSettings({ ...settings, [flag.key]: e.target.checked })
                  }
                  className="h-4 w-4 accent-blue-800 dark:accent-blue-500"
                />
                <span>{flag.label}</span>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Deposit &amp; Payment Instructions
              </label>
              <textarea
                rows={2}
                value={settings.paymentInstructions}
                onChange={(e) =>
                  setSettings({ ...settings, paymentInstructions: e.target.value })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Quotation Terms Footnote
              </label>
              <textarea
                rows={2}
                value={settings.quoteTermsNote}
                onChange={(e) => setSettings({ ...settings, quoteTermsNote: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-900 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            <span>Save Site Configuration</span>
          </button>
        </form>
      )}

      {/* TAB 4: Database, Security & Maintenance */}
      {activeTab === 'developer' && settings && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Database className="h-4 w-4 text-blue-800 dark:text-blue-400" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Supabase Database Bridge
                </h2>
              </div>
              <span
                className={`text-xs font-semibold ${
                  supabaseStatus?.configured
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {supabaseStatus?.configured ? 'Env Configured' : 'Local Store Active'}
              </span>
            </div>

            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Set <code className="font-mono">SUPABASE_URL</code> and{' '}
              <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> in AI Studio Secrets to
              mirror vehicles, quotations, and process logs to PostgreSQL.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={settings.supabaseSyncEnabled}
                  onChange={(e) => {
                    const updated = { ...settings, supabaseSyncEnabled: e.target.checked };
                    setSettings(updated);
                    void fetch('/api/super-admin/settings', {
                      method: 'PUT',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                      },
                      body: JSON.stringify(updated),
                    });
                  }}
                  className="h-4 w-4 accent-blue-800 dark:accent-blue-500"
                />
                <span>Enable Live Supabase Sync</span>
              </label>

              <button
                type="button"
                disabled={testingSupabase}
                onClick={() => void handleTestSupabase()}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                {testingSupabase ? 'Testing...' : 'Test Connection'}
              </button>
            </div>

            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Supabase Table Schema (SQL)
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(supabaseSql);
                    setCopiedSql(true);
                    setTimeout(() => setCopiedSql(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-800 hover:underline dark:text-blue-400 cursor-pointer"
                >
                  {copiedSql ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedSql ? 'Copied SQL' : 'Copy SQL'}</span>
                </button>
              </div>
              <pre className="max-h-52 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-200 dark:border-slate-800">
                {supabaseSql}
              </pre>
            </div>
          </div>

          <div className="space-y-6">
            <form
              onSubmit={handleUpdatePasscode}
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Rotate Role Passcodes
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Role
                  </label>
                  <select
                    value={passTarget}
                    onChange={(e) => setPassTarget(e.target.value as AuthRole)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="admin">Admin</option>
                    <option value="super_admin">Super Admin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    New Passcode (6+ chars)
                  </label>
                  <input
                    type="password"
                    minLength={6}
                    required
                    value={newPasscode}
                    onChange={(e) => setNewPasscode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer"
              >
                Update Passcode
              </button>
            </form>

            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Backup &amp; Log Maintenance
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Export all fleet items, quotations, settings, and backend process logs as JSON, or
                clear historical log entries.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleDownloadExport()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export JSON Snapshot</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleClearLogs()}
                  className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/60 dark:text-red-400 dark:hover:bg-red-900/60 cursor-pointer"
                >
                  Clear Process Logs
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
