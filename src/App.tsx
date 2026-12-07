import { useCallback, useEffect, useState } from 'react';
import { AdminView } from './components/AdminView';
import { Navbar, type AppRoute } from './components/Navbar';
import { PublicFleetView } from './components/PublicFleetView';
import { SuperAdminView } from './components/SuperAdminView';
import type { AuthRole, AuthStatus, BookedDateRange, SiteSettings, Vehicle } from './types';

type ThemePreference = 'system' | 'light' | 'dark';

function routeFromPathname(pathname: string): AppRoute {
  if (pathname.startsWith('/super-admin')) return 'super-admin';
  if (pathname.startsWith('/admin')) return 'admin';
  return 'public';
}

function pathnameForRoute(route: AppRoute): string {
  if (route === 'super-admin') return '/super-admin';
  if (route === 'admin') return '/admin';
  return '/';
}

function getStoredThemePreference(): ThemePreference {
  try {
    const saved = window.localStorage.getItem('kestrel_theme_mode');
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      return saved;
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
  return 'system';
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() =>
    routeFromPathname(window.location.pathname)
  );
  const [themePreference, setThemePreference] = useState<ThemePreference>(() =>
    getStoredThemePreference()
  );
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [bookedRanges, setBookedRanges] = useState<Record<string, BookedDateRange[]>>({});
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    adminConfigured: false,
    superAdminConfigured: false,
    adminUsesEnv: false,
    superAdminUsesEnv: false,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // In-memory session tokens (never persisted in localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [superAdminToken, setSuperAdminToken] = useState<string | null>(null);

  // Sync theme with phone/OS prefers-color-scheme or explicit selection
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const shouldUseDark =
        themePreference === 'dark' || (themePreference === 'system' && mediaQuery.matches);
      document.documentElement.classList.toggle('dark', shouldUseDark);
    };

    applyTheme();
    try {
      window.localStorage.setItem('kestrel_theme_mode', themePreference);
    } catch {
      // Ignore storage errors
    }

    const onSystemChange = () => {
      if (themePreference === 'system') {
        applyTheme();
      }
    };

    mediaQuery.addEventListener('change', onSystemChange);
    return () => mediaQuery.removeEventListener('change', onSystemChange);
  }, [themePreference]);

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await fetch('/api/public/bootstrap');
      if (!res.ok) {
        setLoadError('Unable to load fleet catalog from server.');
        return;
      }
      const data = (await res.json()) as {
        vehicles: Vehicle[];
        settings: SiteSettings;
        bookedRanges?: Record<string, BookedDateRange[]>;
        authStatus: AuthStatus;
      };
      setVehicles(data.vehicles);
      setSettings(data.settings);
      setBookedRanges(data.bookedRanges || {});
      setAuthStatus(data.authStatus);
      setLoadError(null);
    } catch {
      setLoadError('Connection to server failed.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(routeFromPathname(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleNavigate = useCallback((nextRoute: AppRoute, sectionId?: string) => {
    const targetPath = pathnameForRoute(nextRoute);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setRoute(nextRoute);

    if (sectionId) {
      requestAnimationFrame(() => {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        }
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  // Hidden keyboard shortcut (Ctrl+Shift+S / Cmd+Shift+S) to open Super Admin maintenance route
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleNavigate('super-admin');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNavigate]);

  function handleAuthenticated(role: AuthRole, token: string, nextStatus: AuthStatus) {
    setAuthStatus(nextStatus);
    if (role === 'super_admin') {
      setSuperAdminToken(token);
      setAdminToken(token);
    } else {
      setAdminToken(token);
    }
  }

  const companyName = settings?.companyName || 'Kestrel Fleet & Hire';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col transition-colors">
      <Navbar companyName={companyName} activeRoute={route} onNavigate={handleNavigate} />

      <div className="flex-1">
        {loading ? (
          <div className="mx-auto max-w-6xl px-6 py-20 text-center text-sm text-slate-500 dark:text-slate-400">
            Loading fleet rates and quotation engine...
          </div>
        ) : loadError || !settings ? (
          <div className="mx-auto max-w-lg px-6 py-20 text-center space-y-4">
            <p className="text-sm text-red-700 dark:text-red-400">
              {loadError || 'Configuration unavailable.'}
            </p>
            <button
              type="button"
              onClick={() => void loadBootstrap()}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : route === 'admin' ? (
          <AdminView
            token={adminToken}
            authStatus={authStatus}
            onAuthenticated={handleAuthenticated}
            onSignOut={() => setAdminToken(null)}
            onBookingsChanged={() => void loadBootstrap()}
          />
        ) : route === 'super-admin' ? (
          <SuperAdminView
            token={superAdminToken}
            authStatus={authStatus}
            onAuthenticated={handleAuthenticated}
            onSignOut={() => {
              setSuperAdminToken(null);
              setAdminToken(null);
            }}
            onPublicDataChanged={() => void loadBootstrap()}
          />
        ) : (
          <PublicFleetView
            vehicles={vehicles}
            settings={settings}
            bookedRanges={bookedRanges}
          />
        )}
      </div>

      <footer className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-6 text-xs text-slate-500 dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <span>
            {companyName} · Saloon &amp; SUV Daily Hire Quotations
          </span>

          <div className="flex flex-wrap items-center gap-5">
            <span>{settings?.supportEmail}</span>

            <div
              role="group"
              aria-label="Color theme preference"
              className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800"
            >
              {(
                [
                  { id: 'system', label: 'Phone Auto' },
                  { id: 'light', label: 'Light' },
                  { id: 'dark', label: 'Dark' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setThemePreference(opt.id)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    themePreference === opt.id
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => handleNavigate('admin')}
              className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
            >
              Admin
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
