import {
  Bell,
  Calendar,
  Check,
  Clock,
  LogIn,
  LogOut,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Sparkles,
  UserX,
  Users,
  XCircle,
} from 'lucide-react';
import {
  RESERVATION_STATUSES,
  RESERVATION_STATUS_STYLES,
} from '../data/seedData';
import {
  formatDateLabel,
  formatTime12h,
  getTodayIsoDate,
} from '../utils/timeUtils';
import { ReservationNotificationSummary } from './NotificationBadge';
import { ReservationStatusBadge } from './StatusBadge';

export function ReservationsView({
  mode = 'all',
  reservations,
  tableMap,
  logsByReservation,
  smsFeatureEnabled = false,
  searchQuery,
  dateFilter,
  statusFilter,
  onDateFilterChange,
  onStatusFilterChange,
  onClearFilters,
  onNewReservation,
  onEditReservation,
  onCancelReservation,
  onCheckIn,
  onCheckOut,
  onMarkNoShow,
  onPromoteWaitlist,
  onRetryNotification,
  onOpenNotifications,
}) {
  const today = getTodayIsoDate();
  const effectiveStatusFilter = mode === 'waitlist' ? 'WAITLISTED' : statusFilter;

  const filtered = reservations
    .filter((res) => {
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        q === '' ||
        res.customerName.toLowerCase().includes(q) ||
        res.mobileNumber.toLowerCase().includes(q);
      const matchesDate = dateFilter === '' || res.date === dateFilter;
      const matchesStatus =
        effectiveStatusFilter === 'ALL' || res.status === effectiveStatusFilter;
      return matchesSearch && matchesDate && matchesStatus;
    })
    .sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return a.startTime.localeCompare(b.startTime);
    });

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    dateFilter !== '' ||
    (mode !== 'waitlist' && statusFilter !== 'ALL');

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Date quick buttons */}
          <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => onDateFilterChange('')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                dateFilter === ''
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Dates
            </button>
            <button
              type="button"
              onClick={() => onDateFilterChange(today)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                dateFilter === today
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Today
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <Calendar className="h-4 w-4 text-slate-400" />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => onDateFilterChange(e.target.value)}
              aria-label="Filter by reservation date"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 focus:border-amber-500 focus:bg-white focus:outline-none"
            />
          </div>

          {mode !== 'waitlist' && (
            <select
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value)}
              aria-label="Filter by reservation status"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 focus:border-amber-500 focus:bg-white focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              {RESERVATION_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {RESERVATION_STATUS_STYLES[st].label}
                </option>
              ))}
            </select>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear filters
            </button>
          )}
        </div>

        <p className="text-xs font-medium text-slate-500">
          Showing <span className="font-bold text-slate-900">{filtered.length}</span>{' '}
          {mode === 'waitlist' ? 'waitlisted parties' : 'reservations'}
        </p>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center shadow-xs">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
            <Calendar className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-bold text-slate-900">
            {mode === 'waitlist'
              ? 'No guests on the waitlist'
              : 'No reservations match your filters'}
          </h3>
          <p className="mt-1 max-w-sm text-sm text-slate-500">
            {hasActiveFilters
              ? 'Try clearing the search, date, or status filter.'
              : 'Create a new reservation to automatically assign the best available table.'}
          </p>
          <div className="mt-5 flex items-center gap-2.5">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Clear filters
              </button>
            )}
            <button
              type="button"
              onClick={onNewReservation}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4 text-amber-400" />
              New Reservation
            </button>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  <th className="px-4 py-3.5">Guest</th>
                  <th className="px-3 py-3.5">Date &amp; Time</th>
                  <th className="px-3 py-3.5">Table</th>
                  <th className="px-3 py-3.5">Status &amp; Notifications</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((res) => {
                  const table = res.tableId ? tableMap.get(res.tableId) : null;
                  return (
                    <tr
                      key={res.id}
                      className="transition-colors hover:bg-slate-50/80"
                    >
                      <td className="max-w-[210px] px-4 py-3.5">
                        <p className="font-semibold text-slate-900">
                          {res.customerName}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {res.mobileNumber}
                          </span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-0.5 font-medium text-slate-700">
                            <Users className="h-3 w-3 text-slate-400" />
                            {res.guests}
                          </span>
                        </p>
                        {res.specialRequests && (
                          <p
                            title={res.specialRequests}
                            className="mt-1 flex items-center gap-1 truncate text-[11px] text-amber-700"
                          >
                            <Sparkles className="h-3 w-3 shrink-0 text-amber-500" />
                            <span className="truncate">
                              {res.specialRequests}
                            </span>
                          </p>
                        )}
                      </td>

                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <p className="text-xs font-semibold text-slate-900">
                          {formatDateLabel(res.date)}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                          <Clock className="h-3 w-3" />
                          {formatTime12h(res.startTime)} –{' '}
                          {formatTime12h(res.endTime)}
                        </p>
                      </td>

                      <td className="px-3 py-3.5 whitespace-nowrap">
                        {table ? (
                          <div>
                            <span className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-xs font-bold text-slate-800">
                              {table.tableNumber} ({table.capacity}p)
                            </span>
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              {table.zone}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs font-medium text-violet-700">
                            Unassigned
                          </span>
                        )}
                      </td>

                      <td className="px-3 py-3.5">
                        <div className="space-y-1.5">
                          <ReservationStatusBadge status={res.status} />
                          <ReservationNotificationSummary
                            logs={logsByReservation?.get(res.id) || []}
                            smsFeatureEnabled={smsFeatureEnabled}
                            onRetry={onRetryNotification}
                            onOpenHistory={() => onOpenNotifications(res)}
                          />
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenNotifications(res)}
                            title="Notification preferences & logs"
                            aria-label={`Notifications for ${res.customerName}`}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                          >
                            <Bell className="h-4 w-4" />
                          </button>
                          {res.status === 'CONFIRMED' && (
                            <button
                              type="button"
                              onClick={() => onCheckIn(res.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              <LogIn className="h-3.5 w-3.5" />
                              Check In
                            </button>
                          )}

                          {res.status === 'SEATED' && (
                            <button
                              type="button"
                              onClick={() => onCheckOut(res.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-900"
                            >
                              <LogOut className="h-3.5 w-3.5" />
                              Check Out
                            </button>
                          )}

                          {res.status === 'WAITLISTED' && (
                            <button
                              type="button"
                              onClick={() => onPromoteWaitlist(res.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Assign Table
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onEditReservation(res)}
                            title="Edit reservation"
                            aria-label={`Edit reservation for ${res.customerName}`}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>

                          {res.status === 'CONFIRMED' && onMarkNoShow && (
                            <button
                              type="button"
                              onClick={() => onMarkNoShow(res.id)}
                              title="Mark No-Show"
                              aria-label={`Mark No-Show for ${res.customerName}`}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-orange-50 hover:text-orange-600"
                            >
                              <UserX className="h-4 w-4" />
                            </button>
                          )}

                          {(res.status === 'CONFIRMED' ||
                            res.status === 'WAITLISTED') && (
                            <button
                              type="button"
                              onClick={() => onCancelReservation(res)}
                              title="Cancel reservation"
                              aria-label={`Cancel reservation for ${res.customerName}`}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <XCircle className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="divide-y divide-slate-100 lg:hidden">
            {filtered.map((res) => {
              const table = res.tableId ? tableMap.get(res.tableId) : null;
              return (
                <div key={res.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {res.customerName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {res.mobileNumber} · {res.guests} guests
                      </p>
                    </div>
                    <ReservationStatusBadge status={res.status} />
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                    <span>
                      {formatDateLabel(res.date)} ·{' '}
                      {formatTime12h(res.startTime)}–{formatTime12h(res.endTime)}
                    </span>
                    <span className="font-semibold text-slate-900">
                      {table ? `Table ${table.tableNumber}` : 'Waitlisted'}
                    </span>
                  </div>

                  {res.specialRequests && (
                    <p className="text-xs text-amber-700">
                      Note: {res.specialRequests}
                    </p>
                  )}

                  <ReservationNotificationSummary
                    logs={logsByReservation?.get(res.id) || []}
                    smsFeatureEnabled={smsFeatureEnabled}
                    onRetry={onRetryNotification}
                    onOpenHistory={() => onOpenNotifications(res)}
                  />

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenNotifications(res)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                    >
                      <Bell className="h-3.5 w-3.5" />
                      Notify
                    </button>
                    {res.status === 'CONFIRMED' && (
                      <button
                        type="button"
                        onClick={() => onCheckIn(res.id)}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Check In
                      </button>
                    )}
                    {res.status === 'SEATED' && (
                      <button
                        type="button"
                        onClick={() => onCheckOut(res.id)}
                        className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Check Out
                      </button>
                    )}
                    {res.status === 'WAITLISTED' && (
                      <button
                        type="button"
                        onClick={() => onPromoteWaitlist(res.id)}
                        className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Assign Table
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditReservation(res)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
                    >
                      Edit
                    </button>
                    {res.status === 'CONFIRMED' && onMarkNoShow && (
                      <button
                        type="button"
                        onClick={() => onMarkNoShow(res.id)}
                        className="rounded-lg border border-orange-200 px-3 py-1.5 text-xs font-semibold text-orange-700"
                      >
                        No-Show
                      </button>
                    )}
                    {(res.status === 'CONFIRMED' ||
                      res.status === 'WAITLISTED') && (
                      <button
                        type="button"
                        onClick={() => onCancelReservation(res)}
                        className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
