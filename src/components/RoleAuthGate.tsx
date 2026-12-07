import { useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';
import type { AuthRole, AuthStatus } from '../types';

interface RoleAuthGateProps {
  role: AuthRole;
  authStatus: AuthStatus;
  onAuthenticated: (token: string, nextStatus: AuthStatus) => void;
}

export function RoleAuthGate({
  role,
  authStatus,
  onAuthenticated,
}: RoleAuthGateProps) {
  const isSuper = role === 'super_admin';
  const isConfigured = isSuper
    ? authStatus.superAdminConfigured
    : authStatus.adminConfigured;
  const usesEnv = isSuper ? authStatus.superAdminUsesEnv : authStatus.adminUsesEnv;

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!isConfigured) {
      if (passcode.trim().length < 6) {
        setErrorMsg('Please choose a passcode of at least 6 characters.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setErrorMsg('Passcodes do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      const endpoint = isConfigured ? '/api/auth/login' : '/api/auth/claim';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, passcode }),
      });
      const data = (await res.json()) as {
        token?: string;
        authStatus?: AuthStatus;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setErrorMsg(data.error || 'Authentication failed.');
        return;
      }
      onAuthenticated(data.token, data.authStatus || authStatus);
    } catch {
      setErrorMsg('Network error during authentication.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-6 py-20">
      <div className="rounded-xl border border-slate-200 bg-white p-7 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
              {isSuper ? 'Super Admin Maintenance Console' : 'Admin Site Success Portal'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isConfigured
                ? 'Server-verified session required'
                : 'First-run passcode setup'}
            </p>
          </div>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {isConfigured
            ? usesEnv
              ? `Enter the ${isSuper ? 'Super Admin' : 'Admin'} passcode configured in your server environment.`
              : `Enter your ${isSuper ? 'Super Admin' : 'Admin'} passcode to access ${
                  isSuper
                    ? 'website maintenance, backend logs, fleet catalog, and system controls'
                    : 'site success metrics, conversion rates, quotations, and campaigns'
                }.`
            : `No ${
                isSuper ? 'Super Admin' : 'Admin'
              } passcode is configured yet. Claim this role once to secure it on the server with scrypt hashing.`}
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor={`passcode-${role}`}
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              {isConfigured ? 'Passcode' : 'Create Passcode (min. 6 chars)'}
            </label>
            <input
              id={`passcode-${role}`}
              type="password"
              required
              autoComplete="current-password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500"
            />
          </div>

          {!isConfigured && (
            <div>
              <label
                htmlFor={`confirm-passcode-${role}`}
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Confirm Passcode
              </label>
              <input
                id={`confirm-passcode-${role}`}
                type="password"
                required
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-800 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500"
              />
            </div>
          )}

          {errorMsg && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer"
          >
            {loading
              ? 'Verifying...'
              : isConfigured
                ? `Sign In as ${isSuper ? 'Super Admin' : 'Admin'}`
                : `Claim & Open ${isSuper ? 'Super Admin' : 'Admin'}`}
          </button>
        </form>
      </div>
    </div>
  );
}
