import { Bell, Menu, Plus, Search, X } from 'lucide-react';

const VIEW_META = {
  dashboard: {
    title: 'Host Dashboard',
    subtitle: 'Real-time floor capacity, table status, and today’s service.',
  },
  floor: {
    title: 'Floor Plan & Seating',
    subtitle: 'Visual dining layout with live status controls and guest details.',
  },
  reservations: {
    title: 'Reservations',
    subtitle: 'Manage bookings, check-ins, check-outs, and table assignments.',
  },
  waitlist: {
    title: 'Guest Waitlist',
    subtitle: 'Promote waiting parties as soon as suitable tables open up.',
  },
  analytics: {
    title: 'Analytics',
    subtitle:
      'Reservation trends, revenue, table occupancy, peak hours, and exportable reports.',
  },
};

export function TopBar({
  activeView,
  searchQuery,
  onSearchChange,
  onNewReservation,
  onOpenPreferences,
  onOpenMobileMenu,
}) {
  const meta = VIEW_META[activeView] || VIEW_META.dashboard;

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open menu"
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
              {meta.title}
            </h1>
            <p className="text-xs text-slate-500 sm:text-sm">{meta.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="relative flex-1 sm:w-64 md:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search customer or mobile..."
              aria-label="Search customer or mobile"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-8 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenPreferences}
            title="Notification preferences & history"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
          >
            <Bell className="h-4 w-4 text-amber-600" />
            <span className="hidden md:inline">Notifications</span>
          </button>

          <button
            type="button"
            onClick={onNewReservation}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 focus:ring-2 focus:ring-amber-500 focus:ring-offset-2 focus:outline-none"
          >
            <Plus className="h-4 w-4 text-amber-400" />
            <span>New Reservation</span>
          </button>
        </div>
      </div>
    </header>
  );
}
