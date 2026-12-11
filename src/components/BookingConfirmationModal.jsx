import { useEffect } from 'react';
import {
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  Users,
  X,
} from 'lucide-react';
import { formatDateLabel, formatTime12h } from '../utils/timeUtils';
import { NotificationStatusPill } from './NotificationBadge';

export function BookingConfirmationModal({
  reservation,
  table,
  restaurant,
  logs = [],
  smsFeatureEnabled = false,
  onRefreshLogs,
  onOpenPreferences,
  onClose,
}) {
  useEffect(() => {
    if (!reservation) return;
    const hasPending = logs.some(
      (l) =>
        (smsFeatureEnabled || l.channel !== 'SMS') && l.status === 'PENDING'
    );
    if (!hasPending) return;
    const timer = window.setTimeout(() => {
      onRefreshLogs?.();
    }, 600);
    return () => window.clearTimeout(timer);
  }, [reservation, logs, smsFeatureEnabled, onRefreshLogs]);

  useEffect(() => {
    if (!reservation) return;
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [reservation, onClose]);

  if (!reservation) return null;

  const matchingLogs = logs.filter(
    (l) =>
      l.reservationId === reservation.id &&
      (smsFeatureEnabled || l.channel !== 'SMS')
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-confirmation-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="booking-confirmation-title"
                className="text-base font-bold text-slate-900"
              >
                {reservation.status === 'WAITLISTED'
                  ? 'Added to Waitlist'
                  : 'Reservation Confirmed'}
              </h2>
              <p className="text-xs text-slate-500">
                Booking ID: <span className="font-mono font-semibold">{reservation.id}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close confirmation"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5 text-sm">
          {/* Reservation Summary */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">
                {reservation.customerName}
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
                <Users className="h-3.5 w-3.5 text-slate-500" />
                {reservation.guests} guests
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 text-xs text-slate-600 sm:grid-cols-2">
              <p className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                {formatDateLabel(reservation.date)} ({reservation.date})
              </p>
              <p className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                {formatTime12h(reservation.startTime)} –{' '}
                {formatTime12h(reservation.endTime)}
              </p>
            </div>

            <p className="text-xs font-semibold text-slate-800">
              Table:{' '}
              {table
                ? `${table.tableNumber} (${table.capacity} seats · ${table.zone})`
                : 'Waitlist — pending table assignment'}
            </p>
          </div>

          {/* Restaurant Contact Info */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs text-slate-600 space-y-1">
            <p className="font-bold text-slate-900">{restaurant.name}</p>
            <p className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-slate-400" />
              {restaurant.address}
            </p>
            <p className="flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 text-slate-400" />
              {restaurant.phone}
            </p>
          </div>

          {/* Notification Dispatch Status */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-800">
                Confirmation Notification Status
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPreferences(reservation);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-amber-800"
              >
                <Bell className="h-3.5 w-3.5" />
                Preferences & History
              </button>
            </div>

            {matchingLogs.length === 0 ? (
              <p className="text-xs text-slate-500">
                No notification channels selected for this booking. Enable Email or WhatsApp in Preferences to receive alerts.
              </p>
            ) : (
              <div className="space-y-2">
                {matchingLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-slate-200/80"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-800">
                        {log.channel} · {log.recipient}
                      </p>
                      {log.failureReason && (
                        <p className="mt-0.5 text-[11px] text-rose-600">
                          {log.failureReason}
                        </p>
                      )}
                    </div>
                    <NotificationStatusPill status={log.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
