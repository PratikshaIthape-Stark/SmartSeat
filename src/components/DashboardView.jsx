import {
  Activity,
  Armchair,
  ArrowRight,
  Bell,
  CalendarCheck,
  CheckCircle2,
  Clock,
  LogIn,
  LogOut,
  Users,
} from 'lucide-react';
import { getTableCurrentReservation } from '../utils/tableAllocation';
import { formatTime12h, getTodayIsoDate } from '../utils/timeUtils';
import { ReservationNotificationSummary } from './NotificationBadge';
import { ReservationStatusBadge, TableStatusBadge } from './StatusBadge';

export function DashboardView({
  stats,
  tables,
  tableMap,
  reservations,
  logsByReservation,
  smsFeatureEnabled = false,
  onNavigate,
  onCheckIn,
  onCheckOut,
  onEditReservation,
  onNewReservation,
  onRetryNotification,
  onOpenNotifications,
}) {
  const today = getTodayIsoDate();

  const todaysSchedule = reservations
    .filter((r) => r.date === today && r.status !== 'CANCELLED')
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const waitlistPreview = reservations.filter((r) => r.status === 'WAITLISTED');

  const kpiCards = [
    {
      label: 'Total Tables',
      value: stats.totalTables,
      sub: `${stats.totalSeats} total dining seats`,
      icon: Armchair,
      iconBg: 'bg-slate-100 text-slate-700',
      onClick: () => onNavigate('floor'),
    },
    {
      label: 'Available Tables',
      value: stats.availableTables,
      sub: `${stats.cleaningTables} currently cleaning`,
      icon: CheckCircle2,
      iconBg: 'bg-emerald-50 text-emerald-600',
      onClick: () => onNavigate('floor'),
    },
    {
      label: 'Reserved Tables',
      value: stats.reservedTables,
      sub: `${stats.todaysConfirmed} confirmed today`,
      icon: Clock,
      iconBg: 'bg-amber-50 text-amber-600',
      onClick: () => onNavigate('floor'),
    },
    {
      label: 'Occupied Tables',
      value: stats.occupiedTables,
      sub: `${stats.seatedGuests} guests seated now`,
      icon: Users,
      iconBg: 'bg-rose-50 text-rose-600',
      onClick: () => onNavigate('floor'),
    },
    {
      label: "Today's Reservations",
      value: stats.todaysReservations,
      sub: `${stats.todaysSeated} seated · ${stats.waitlistedCount} waitlisted`,
      icon: CalendarCheck,
      iconBg: 'bg-indigo-50 text-indigo-600',
      onClick: () => onNavigate('reservations'),
    },
    {
      label: 'Occupancy Rate',
      value: `${stats.occupancyRate}%`,
      sub: `${stats.utilizationRate}% incl. reserved tables`,
      icon: Activity,
      iconBg: 'bg-amber-50 text-amber-600',
      onClick: () => onNavigate('floor'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <section
        aria-label="Restaurant metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
      >
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="flex items-start justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-xs transition-all hover:border-slate-300 hover:shadow-sm"
            >
              <div>
                <p className="text-sm font-medium text-slate-500">
                  {card.label}
                </p>
                <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
                  {card.value}
                </p>
                <p className="mt-1 text-xs text-slate-500">{card.sub}</p>
              </div>
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-xl ${card.iconBg}`}
              >
                <Icon className="h-5 w-5" />
              </div>
            </button>
          );
        })}
      </section>

      {/* Occupancy Statistics Breakdown Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Occupancy Statistics
            </h2>
            <p className="text-xs text-slate-500">
              Live table status breakdown across all {stats.totalTables} tables
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
              Occupied ({stats.occupiedTables})
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              Reserved ({stats.reservedTables})
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
              Cleaning ({stats.cleaningTables})
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Available ({stats.availableTables})
            </span>
          </div>
        </div>

        <div className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
          {stats.totalTables > 0 && (
            <>
              <div
                className="bg-rose-500 transition-all duration-300"
                style={{
                  width: `${(stats.occupiedTables / stats.totalTables) * 100}%`,
                }}
              />
              <div
                className="bg-amber-400 transition-all duration-300"
                style={{
                  width: `${(stats.reservedTables / stats.totalTables) * 100}%`,
                }}
              />
              <div
                className="bg-sky-400 transition-all duration-300"
                style={{
                  width: `${(stats.cleaningTables / stats.totalTables) * 100}%`,
                }}
              />
              <div
                className="bg-emerald-500 transition-all duration-300"
                style={{
                  width: `${(stats.availableTables / stats.totalTables) * 100}%`,
                }}
              />
            </>
          )}
        </div>
      </section>

      {/* Main Two-Column Section */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Today's Service Schedule */}
        <section className="rounded-2xl border border-slate-200 bg-white shadow-xs xl:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Today&apos;s Reservations
              </h2>
              <p className="text-xs text-slate-500">
                Quick check-in and check-out for today&apos;s bookings
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reservations')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 hover:text-amber-700"
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {todaysSchedule.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm font-medium text-slate-700">
                No reservations scheduled for today.
              </p>
              <button
                type="button"
                onClick={() => onNewReservation()}
                className="mt-3 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Create Reservation
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {todaysSchedule.map((res) => {
                const table = res.tableId ? tableMap.get(res.tableId) : null;
                const resLogs = logsByReservation?.get(res.id) || [];
                return (
                  <div
                    key={res.id}
                    className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onEditReservation(res)}
                          className="text-sm font-semibold text-slate-900 hover:text-amber-600"
                        >
                          {res.customerName}
                        </button>
                        <ReservationStatusBadge status={res.status} />
                      </div>
                      <p className="text-xs text-slate-500">
                        {formatTime12h(res.startTime)} –{' '}
                        {formatTime12h(res.endTime)} · {res.guests} guests ·{' '}
                        {table ? `Table ${table.tableNumber}` : 'Waitlist'}
                      </p>
                      {resLogs.some(
                        (l) => smsFeatureEnabled || l.channel !== 'SMS'
                      ) && (
                        <div className="pt-0.5">
                          <ReservationNotificationSummary
                            logs={resLogs}
                            smsFeatureEnabled={smsFeatureEnabled}
                            onRetry={onRetryNotification}
                            onOpenHistory={() => onOpenNotifications(res)}
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenNotifications(res)}
                        title="Notifications & customer preferences"
                        aria-label={`Notifications for ${res.customerName}`}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                      >
                        <Bell className="h-3.5 w-3.5" />
                      </button>
                      {res.status === 'CONFIRMED' && (
                        <button
                          type="button"
                          onClick={() => onCheckIn(res.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <LogIn className="h-3.5 w-3.5" />
                          Check In
                        </button>
                      )}
                      {res.status === 'SEATED' && (
                        <button
                          type="button"
                          onClick={() => onCheckOut(res.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          Check Out
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Live Floor Snapshot + Waitlist */}
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Floor Snapshot
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('floor')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 hover:text-amber-700"
              >
                Open Floor Plan
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {tables.map((table) => {
                const activeRes = getTableCurrentReservation(
                  table.id,
                  reservations
                );
                return (
                  <button
                    key={table.id}
                    type="button"
                    onClick={() => onNavigate('floor')}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left transition-colors hover:border-slate-300 hover:bg-white"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-sm font-bold text-slate-900">
                        {table.tableNumber}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500">
                        {table.capacity} seats
                      </span>
                    </div>
                    <div className="mt-2">
                      <TableStatusBadge status={table.status} />
                    </div>
                    <p className="mt-1.5 truncate text-[11px] text-slate-500">
                      {activeRes ? activeRes.customerName : table.zone}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Waitlist Queue
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('waitlist')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 hover:text-amber-700"
              >
                Manage
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {waitlistPreview.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                No parties currently waiting.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {waitlistPreview.slice(0, 3).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-xl border border-violet-100 bg-violet-50/50 px-3 py-2.5"
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-900">
                        {item.customerName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {item.guests} guests · {formatTime12h(item.startTime)}
                      </p>
                    </div>
                    <ReservationStatusBadge status={item.status} />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
