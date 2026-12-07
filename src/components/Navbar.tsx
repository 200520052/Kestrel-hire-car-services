export type AppRoute = 'public' | 'admin' | 'super-admin';

interface NavbarProps {
  companyName: string;
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute, sectionId?: string) => void;
}

export function Navbar({ companyName, activeRoute, onNavigate }: NavbarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/95">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
        <button
          type="button"
          onClick={() => onNavigate('public')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-800 dark:text-slate-100 dark:focus-visible:outline-blue-400"
        >
          {companyName}
        </button>

        <nav
          aria-label="Primary Navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-400"
        >
          <button
            type="button"
            onClick={() => onNavigate('public', 'fleet-rates')}
            className={`whitespace-nowrap shrink-0 cursor-pointer pb-0.5 transition-colors hover:text-slate-900 dark:hover:text-slate-100 ${
              activeRoute === 'public'
                ? 'border-b-2 border-slate-900 text-slate-900 dark:border-slate-100 dark:text-slate-100'
                : 'border-b-2 border-transparent'
            }`}
          >
            Fleet Rates
          </button>
          <button
            type="button"
            onClick={() => onNavigate('public', 'quote-builder')}
            className="whitespace-nowrap shrink-0 cursor-pointer border-b-2 border-transparent pb-0.5 transition-colors hover:text-slate-900 dark:hover:text-slate-100"
          >
            Get Quote
          </button>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className={`whitespace-nowrap shrink-0 cursor-pointer pb-0.5 transition-colors hover:text-slate-900 dark:hover:text-slate-100 ${
              activeRoute === 'admin'
                ? 'border-b-2 border-slate-900 text-slate-900 dark:border-slate-100 dark:text-slate-100'
                : 'border-b-2 border-transparent'
            }`}
          >
            Admin
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('public', 'quote-builder')}
            className="rounded-lg bg-blue-800 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            Request Quote
          </button>
        </div>
      </div>

      {/* Mobile navigation row */}
      <nav
        aria-label="Mobile Navigation"
        className="flex md:hidden items-center justify-between gap-2 border-t border-slate-100 px-6 py-2 text-xs font-medium text-slate-600 dark:border-slate-800 dark:text-slate-400"
      >
        <button
          type="button"
          onClick={() => onNavigate('public', 'fleet-rates')}
          className={`py-1 whitespace-nowrap shrink-0 ${
            activeRoute === 'public' ? 'font-semibold text-slate-900 dark:text-slate-100' : ''
          }`}
        >
          Fleet Rates
        </button>
        <button
          type="button"
          onClick={() => onNavigate('public', 'quote-builder')}
          className="py-1 whitespace-nowrap shrink-0"
        >
          Quote Builder
        </button>
        <button
          type="button"
          onClick={() => onNavigate('admin')}
          className={`py-1 whitespace-nowrap shrink-0 ${
            activeRoute === 'admin' ? 'font-semibold text-slate-900 dark:text-slate-100' : ''
          }`}
        >
          Admin
        </button>
      </nav>
    </header>
  );
}
