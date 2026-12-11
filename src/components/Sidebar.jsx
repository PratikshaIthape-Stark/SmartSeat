import {
  BarChart3,
  CalendarCheck,
  Clock,
  LayoutDashboard,
  LayoutGrid,
  RotateCcw,
  UtensilsCrossed,
  X,
} from 'lucide-react';

export function Sidebar({
  activeView,
  onSelectView,
  stats,
  isOpen,
  onClose,
  onRequestReset,
}) {
  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    {
      id: 'floor',
      label: 'Floor Plan',
      icon: LayoutGrid,
      badge: `${stats.availableTables}/${stats.totalTables}`,
      badgeStyle: 'bg-emerald-500/15 text-emerald-300',
    },
    {
      id: 'reservations',
      label: 'Reservations',
      icon: CalendarCheck,
      badge: stats.todaysReservations,
      badgeStyle: 'bg-slate-800 text-slate-300',
    },
    {
      id: 'waitlist',
      label: 'Waitlist',
      icon: Clock,
      badge: stats.waitlistedCount,
      badgeStyle:
        stats.waitlistedCount > 0
          ? 'bg-violet-500/20 text-violet-300'
          : 'bg-slate-800 text-slate-400',
    },
    {
      id: 'analytics',
      label: 'Analytics',
      icon: BarChart3,
    },
  ];

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-[1px] lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-slate-900 text-slate-100 transition-transform duration-200 ease-out lg:static lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand */}
        <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 text-slate-950 shadow-sm">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-bold tracking-tight text-white">
                SmartSeat
              </p>
              <p className="text-[11px] text-slate-400">Host & Floor Desk</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close sidebar"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 px-3 py-5" aria-label="Primary navigation">
          <p className="px-3 pb-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
            Operations
          </p>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectView(item.id);
                  onClose();
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-amber-500/15 text-amber-300'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4.5 w-4.5 ${
                      isActive ? 'text-amber-400' : 'text-slate-400'
                    }`}
                  />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${item.badgeStyle}`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Quick Occupancy Footer */}
        <div className="space-y-3 border-t border-slate-800 p-4">
          <div className="rounded-xl bg-slate-800/70 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Live Occupancy</span>
              <span className="font-semibold text-amber-300">
                {stats.occupancyRate}%
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-700">
              <div
                className="h-full rounded-full bg-amber-400 transition-all duration-300"
                style={{ width: `${stats.occupancyRate}%` }}
              />
            </div>
            <p className="mt-2 text-[11px] text-slate-400">
              {stats.seatedGuests} seated guests across {stats.occupiedTables}{' '}
              tables
            </p>
          </div>

          <button
            type="button"
            onClick={onRequestReset}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/40 px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Sample Data
          </button>
        </div>
      </aside>
    </>
  );
}
