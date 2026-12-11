import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Clock,
  Mail,
  MessageSquare,
  Phone,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { RESERVATION_STATUSES } from '../data/seedData';
import { fetchPreferences } from '../services/notificationApi';
import {
  allocateBestTable,
  getCustomerConflicts,
  getTableConflicts,
  NON_BLOCKING_STATUSES,
  sortTablesByBestFit,
} from '../utils/tableAllocation';
import {
  formatTime12h,
  getTodayIsoDate,
  normalizeMobileNumber,
  timeToMinutes,
} from '../utils/timeUtils';

function createInitialForm({
  initialReservation,
  preselectedTableId,
  smsFeatureEnabled,
}) {
  if (initialReservation) {
    return {
      customerName: initialReservation.customerName || '',
      mobileNumber: initialReservation.mobileNumber || '',
      email: initialReservation.email || '',
      guests: String(initialReservation.guests || 2),
      date: initialReservation.date || getTodayIsoDate(),
      startTime: initialReservation.startTime || '19:00',
      endTime: initialReservation.endTime || '20:30',
      tableId: initialReservation.tableId || '',
      specialRequests: initialReservation.specialRequests || '',
      bookingSource: initialReservation.bookingSource || 'STAFF',
      status: initialReservation.status || 'CONFIRMED',
      autoAssign: !initialReservation.tableId && initialReservation.status !== 'WAITLISTED',
      smsEnabled: Boolean(smsFeatureEnabled),
      emailEnabled: Boolean(initialReservation.email),
      whatsappEnabled: false,
      reminders24hEnabled: true,
      reminders2hEnabled: true,
      transactionalConsent: true,
      marketingOptIn: false,
    };
  }

  return {
    customerName: '',
    mobileNumber: '',
    email: '',
    guests: '2',
    date: getTodayIsoDate(),
    startTime: '19:00',
    endTime: '20:30',
    tableId: preselectedTableId || '',
    specialRequests: '',
    bookingSource: 'STAFF',
    status: 'CONFIRMED',
    autoAssign: !preselectedTableId,
    smsEnabled: Boolean(smsFeatureEnabled),
    emailEnabled: false,
    whatsappEnabled: false,
    reminders24hEnabled: true,
    reminders2hEnabled: true,
    transactionalConsent: true,
    marketingOptIn: false,
  };
}

export function ReservationModal({
  initialReservation,
  preselectedTableId,
  tables,
  reservations,
  smsFeatureEnabled = false,
  onClose,
  onSubmit,
}) {
  const [form, setForm] = useState(() =>
    createInitialForm({
      initialReservation,
      preselectedTableId,
      smsFeatureEnabled,
    })
  );
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const loadedPrefsMobileRef = useRef('');

  useEffect(() => {
    const digits = normalizeMobileNumber(form.mobileNumber);
    if (digits.length < 7 || loadedPrefsMobileRef.current === digits) return;

    let active = true;
    const timer = window.setTimeout(async () => {
      const res = await fetchPreferences(digits);
      if (!active || !res?.ok || !res.preferences) return;
      loadedPrefsMobileRef.current = digits;
      const p = res.preferences;
      if (!p.updatedAt) return;
      setForm((prev) => ({
        ...prev,
        email: prev.email || p.email || '',
        smsEnabled: p.smsEnabled,
        emailEnabled: p.emailEnabled,
        whatsappEnabled: p.whatsappEnabled,
        reminders24hEnabled: p.reminders24hEnabled,
        reminders2hEnabled: p.reminders2hEnabled,
        transactionalConsent: p.transactionalConsent,
        marketingOptIn: p.marketingOptIn,
      }));
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [form.mobileNumber]);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const isEditing = Boolean(initialReservation);
  const guestCount = Number(form.guests);
  const hasValidWindow = useMemo(() => {
    const s = timeToMinutes(form.startTime);
    const e = timeToMinutes(form.endTime);
    return (
      Boolean(form.date) &&
      Number.isFinite(guestCount) &&
      guestCount >= 1 &&
      s !== null &&
      e !== null &&
      e > s
    );
  }, [form.date, form.startTime, form.endTime, guestCount]);

  const allocation = useMemo(() => {
    if (!hasValidWindow) {
      return {
        bestTable: null,
        suitableTables: [],
        alternatives: [],
        splitSuggestion: null,
      };
    }
    return allocateBestTable({
      tables,
      reservations,
      guests: guestCount,
      date: form.date,
      startTime: form.startTime,
      endTime: form.endTime,
      excludeReservationId: initialReservation?.id ?? null,
    });
  }, [
    hasValidWindow,
    tables,
    reservations,
    guestCount,
    form.date,
    form.startTime,
    form.endTime,
    initialReservation?.id,
  ]);

  const sortedTables = useMemo(() => sortTablesByBestFit(tables), [tables]);

  const customerConflictMessage = useMemo(() => {
    if (NON_BLOCKING_STATUSES.has(form.status)) return '';
    const digits = normalizeMobileNumber(form.mobileNumber);
    if (digits.length < 7 || !hasValidWindow) return '';
    const conflicts = getCustomerConflicts({
      mobileNumber: form.mobileNumber,
      date: form.date,
      startTime: form.startTime,
      endTime: form.endTime,
      reservations,
      excludeReservationId: initialReservation?.id ?? null,
      includeWaitlisted: form.status === 'WAITLISTED',
    });
    return conflicts.length > 0
      ? 'This customer already has an active reservation for this time slot.'
      : '';
  }, [
    form.status,
    form.mobileNumber,
    form.date,
    form.startTime,
    form.endTime,
    hasValidWindow,
    reservations,
    initialReservation?.id,
  ]);

  const manualTableIssue = useMemo(() => {
    if (form.autoAssign || form.status === 'WAITLISTED' || form.status === 'CANCELLED' || form.status === 'COMPLETED') {
      return '';
    }
    if (!form.tableId) return 'Please select a table or enable auto-assign.';
    const table = tables.find((t) => t.id === form.tableId);
    if (!table) return 'Selected table not found.';
    if (Number.isFinite(guestCount) && table.capacity < guestCount) {
      return `Table ${table.tableNumber} seats ${table.capacity}, which is smaller than party of ${guestCount}.`;
    }
    if (hasValidWindow) {
      const conflicts = getTableConflicts({
        tableId: table.id,
        date: form.date,
        startTime: form.startTime,
        endTime: form.endTime,
        reservations,
        excludeReservationId: initialReservation?.id ?? null,
      });
      if (conflicts.length > 0) {
        return `Conflict: ${table.tableNumber} is already booked by ${conflicts[0].customerName} (${formatTime12h(conflicts[0].startTime)}–${formatTime12h(conflicts[0].endTime)}).`;
      }
    }
    return '';
  }, [
    form.autoAssign,
    form.status,
    form.tableId,
    form.date,
    form.startTime,
    form.endTime,
    tables,
    guestCount,
    hasValidWindow,
    reservations,
    initialReservation?.id,
  ]);

  function handleChange(field, value) {
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'status' && value === 'CONFIRMED' && !prev.tableId) {
        next.autoAssign = true;
      }
      return next;
    });
    setSubmitError('');
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  }

  function validateBaseFields() {
    const nextErrors = {};
    if (!form.customerName.trim()) {
      nextErrors.customerName = 'Customer name is required.';
    }
    const cleanDigits = form.mobileNumber.replace(/\D/g, '');
    if (cleanDigits.length < 7 || cleanDigits.length > 15) {
      nextErrors.mobileNumber = 'Enter a valid 7–15 digit mobile number.';
    }
    const trimmedEmail = form.email.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (form.emailEnabled && !emailPattern.test(trimmedEmail)) {
      nextErrors.email = 'Valid email is required when Email alerts are enabled.';
    } else if (trimmedEmail && !emailPattern.test(trimmedEmail)) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (!Number.isFinite(guestCount) || guestCount < 1 || guestCount > 20) {
      nextErrors.guests = 'Party size must be between 1 and 20 guests.';
    }
    if (!form.date) {
      nextErrors.date = 'Reservation date is required.';
    }
    const s = timeToMinutes(form.startTime);
    const e = timeToMinutes(form.endTime);
    if (s === null) nextErrors.startTime = 'Start time is required.';
    if (e === null) nextErrors.endTime = 'End time is required.';
    if (s !== null && e !== null && e <= s) {
      nextErrors.endTime = 'End time must be after start time.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  function handleApplyAlternative(alt) {
    setForm((prev) => ({
      ...prev,
      date: alt.date,
      startTime: alt.startTime,
      endTime: alt.endTime,
      tableId: alt.table.id,
      autoAssign: true,
      status: prev.status === 'WAITLISTED' ? 'CONFIRMED' : prev.status,
    }));
    setSubmitError('');
  }

  function submitPayload(overrideStatus = null) {
    if (submittingRef.current) return;
    if (!validateBaseFields()) return;

    const targetStatus = overrideStatus || form.status;
    let resolvedTableId = null;

    if (!NON_BLOCKING_STATUSES.has(targetStatus) && customerConflictMessage) {
      setSubmitError(customerConflictMessage);
      return;
    }

    if (targetStatus === 'WAITLISTED') {
      resolvedTableId = null;
    } else if (NON_BLOCKING_STATUSES.has(targetStatus)) {
      resolvedTableId = form.tableId || null;
    } else if (form.autoAssign) {
      if (!allocation.bestTable) {
        setSubmitError(
          'No suitable table is available for this slot. Choose an alternative time or join the waitlist.'
        );
        return;
      }
      resolvedTableId = allocation.bestTable.id;
    } else {
      if (manualTableIssue) {
        setSubmitError(manualTableIssue);
        return;
      }
      resolvedTableId = form.tableId;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const result = onSubmit({
        customerName: form.customerName.trim(),
        mobileNumber: form.mobileNumber.trim(),
        email: form.email.trim(),
        guests: guestCount,
        date: form.date,
        startTime: form.startTime,
        endTime: form.endTime,
        tableId: resolvedTableId,
        autoAssign: form.autoAssign,
        specialRequests: form.specialRequests.trim(),
        bookingSource: form.bookingSource,
        status: targetStatus,
        preferences: {
          email: form.email.trim(),
          smsEnabled: form.smsEnabled,
          emailEnabled: form.emailEnabled,
          whatsappEnabled: form.whatsappEnabled,
          reminders24hEnabled: form.reminders24hEnabled,
          reminders2hEnabled: form.reminders2hEnabled,
          transactionalConsent: form.transactionalConsent,
          marketingOptIn: form.marketingOptIn,
        },
      });

      if (result && !result.ok) {
        setSubmitError(result.error || 'Could not save reservation.');
      }
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    submitPayload();
  }

  const effectivePreviewTable =
    form.status === 'WAITLISTED'
      ? null
      : form.autoAssign
        ? allocation.bestTable
        : tables.find((t) => t.id === form.tableId) || null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reservation-modal-title"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
          <div>
            <h2
              id="reservation-modal-title"
              className="text-lg font-bold text-slate-900"
            >
              {isEditing ? 'Edit Reservation' : 'New Table Reservation'}
            </h2>
            <p className="text-xs text-slate-500">
              Automatic best-fit table allocation & double-booking protection
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-6 py-5" noValidate>
          {/* Customer Info */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="res-customer-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Customer Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="res-customer-name"
                type="text"
                value={form.customerName}
                onChange={(e) => handleChange('customerName', e.target.value)}
                placeholder="e.g., Priya Nair"
                className={`mt-1.5 w-full rounded-xl border px-3.5 py-2 text-sm text-slate-900 focus:ring-2 focus:outline-none ${
                  errors.customerName
                    ? 'border-rose-400 focus:ring-rose-500/20'
                    : 'border-slate-200 focus:border-amber-500 focus:ring-amber-500/20'
                }`}
              />
              {errors.customerName && (
                <p className="mt-1 text-xs text-rose-600">
                  {errors.customerName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="res-mobile"
                className="block text-xs font-semibold text-slate-700"
              >
                Mobile Number <span className="text-rose-500">*</span>
              </label>
              <input
                id="res-mobile"
                type="tel"
                value={form.mobileNumber}
                onChange={(e) => handleChange('mobileNumber', e.target.value)}
                placeholder="e.g., 9876543210"
                className={`mt-1.5 w-full rounded-xl border px-3.5 py-2 text-sm text-slate-900 focus:ring-2 focus:outline-none ${
                  errors.mobileNumber
                    ? 'border-rose-400 focus:ring-rose-500/20'
                    : 'border-slate-200 focus:border-amber-500 focus:ring-amber-500/20'
                }`}
              />
              {errors.mobileNumber && (
                <p className="mt-1 text-xs text-rose-600">
                  {errors.mobileNumber}
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="res-email"
                className="block text-xs font-semibold text-slate-700"
              >
                Email Address{' '}
                <span className="font-normal text-slate-400">
                  (for Email confirmations &amp; reminders)
                </span>
              </label>
              <input
                id="res-email"
                type="email"
                value={form.email}
                onChange={(e) => handleChange('email', e.target.value)}
                placeholder="e.g., priya@example.com"
                className={`mt-1.5 w-full rounded-xl border px-3.5 py-2 text-sm text-slate-900 focus:ring-2 focus:outline-none ${
                  errors.email
                    ? 'border-rose-400 focus:ring-rose-500/20'
                    : 'border-slate-200 focus:border-amber-500 focus:ring-amber-500/20'
                }`}
              />
              {errors.email && (
                <p className="mt-1 text-xs text-rose-600">{errors.email}</p>
              )}
            </div>
          </div>

          {/* Party Size, Date, Time */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label
                htmlFor="res-guests"
                className="block text-xs font-semibold text-slate-700"
              >
                Guests <span className="text-rose-500">*</span>
              </label>
              <input
                id="res-guests"
                type="number"
                min={1}
                max={20}
                value={form.guests}
                onChange={(e) => handleChange('guests', e.target.value)}
                className={`mt-1.5 w-full rounded-xl border px-3 py-2 text-sm text-slate-900 focus:ring-2 focus:outline-none ${
                  errors.guests
                    ? 'border-rose-400 focus:ring-rose-500/20'
                    : 'border-slate-200 focus:border-amber-500 focus:ring-amber-500/20'
                }`}
              />
              {errors.guests && (
                <p className="mt-1 text-xs text-rose-600">{errors.guests}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="res-date"
                className="block text-xs font-semibold text-slate-700"
              >
                Date <span className="text-rose-500">*</span>
              </label>
              <input
                id="res-date"
                type="date"
                value={form.date}
                onChange={(e) => handleChange('date', e.target.value)}
                className={`mt-1.5 w-full rounded-xl border px-3 py-2 text-sm text-slate-900 focus:ring-2 focus:outline-none ${
                  errors.date
                    ? 'border-rose-400 focus:ring-rose-500/20'
                    : 'border-slate-200 focus:border-amber-500 focus:ring-amber-500/20'
                }`}
              />
              {errors.date && (
                <p className="mt-1 text-xs text-rose-600">{errors.date}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="res-start-time"
                className="block text-xs font-semibold text-slate-700"
              >
                Start Time <span className="text-rose-500">*</span>
              </label>
              <input
                id="res-start-time"
                type="time"
                value={form.startTime}
                onChange={(e) => handleChange('startTime', e.target.value)}
                className={`mt-1.5 w-full rounded-xl border px-3 py-2 text-sm text-slate-900 focus:ring-2 focus:outline-none ${
                  errors.startTime
                    ? 'border-rose-400 focus:ring-rose-500/20'
                    : 'border-slate-200 focus:border-amber-500 focus:ring-amber-500/20'
                }`}
              />
              {errors.startTime && (
                <p className="mt-1 text-xs text-rose-600">{errors.startTime}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="res-end-time"
                className="block text-xs font-semibold text-slate-700"
              >
                End Time <span className="text-rose-500">*</span>
              </label>
              <input
                id="res-end-time"
                type="time"
                value={form.endTime}
                onChange={(e) => handleChange('endTime', e.target.value)}
                className={`mt-1.5 w-full rounded-xl border px-3 py-2 text-sm text-slate-900 focus:ring-2 focus:outline-none ${
                  errors.endTime
                    ? 'border-rose-400 focus:ring-rose-500/20'
                    : 'border-slate-200 focus:border-amber-500 focus:ring-amber-500/20'
                }`}
              />
              {errors.endTime && (
                <p className="mt-1 text-xs text-rose-600">{errors.endTime}</p>
              )}
            </div>
          </div>

          {/* Intelligent Table Allocation Section */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-500" />
                <span className="text-xs font-bold tracking-wide text-slate-800 uppercase">
                  Intelligent Table Allocation
                </span>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.autoAssign}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setForm((prev) => ({
                      ...prev,
                      autoAssign: checked,
                      tableId: checked
                        ? allocation.bestTable?.id || ''
                        : prev.tableId || allocation.bestTable?.id || '',
                    }));
                    setSubmitError('');
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                Auto-assign smallest suitable table
              </label>
            </div>

            {/* Table Selector / Best-Fit Readout */}
            {!form.autoAssign ? (
              <div>
                <label
                  htmlFor="res-table-select"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Assigned Table
                </label>
                <select
                  id="res-table-select"
                  value={form.tableId}
                  onChange={(e) => handleChange('tableId', e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 focus:border-amber-500 focus:outline-none"
                >
                  <option value="">Select a table...</option>
                  {sortedTables.map((t) => {
                    const conflicts = hasValidWindow
                      ? getTableConflicts({
                          tableId: t.id,
                          date: form.date,
                          startTime: form.startTime,
                          endTime: form.endTime,
                          reservations,
                          excludeReservationId: initialReservation?.id ?? null,
                        })
                      : [];
                    const tooSmall =
                      Number.isFinite(guestCount) && t.capacity < guestCount;
                    const note = tooSmall
                      ? `Too small (${t.capacity} seats)`
                      : conflicts.length > 0
                        ? `Booked (${conflicts[0].startTime}–${conflicts[0].endTime})`
                        : 'Available';
                    return (
                      <option key={t.id} value={t.id}>
                        {t.tableNumber} · {t.capacity} seats · {t.zone} — {note}
                      </option>
                    );
                  })}
                </select>
                {manualTableIssue && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-rose-600">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    {manualTableIssue}
                  </p>
                )}
              </div>
            ) : null}

            {/* Allocation Status Banner */}
            {hasValidWindow && form.status !== 'WAITLISTED' && (
              <>
                {effectivePreviewTable && !manualTableIssue ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-xs text-emerald-900">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <div>
                      <p className="font-semibold">
                        Assigned Table {effectivePreviewTable.tableNumber} (
                        {effectivePreviewTable.capacity} seats ·{' '}
                        {effectivePreviewTable.zone})
                      </p>
                      <p className="mt-0.5 text-emerald-700">
                        {form.autoAssign
                          ? `Best-fit match for ${guestCount} guests with zero time conflicts.`
                          : 'Verified capacity and zero overlapping bookings.'}
                      </p>
                    </div>
                  </div>
                ) : allocation.bestTable === null ? (
                  <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <div>
                        <p className="font-bold">
                          No single table is free for {guestCount} guests at{' '}
                          {formatTime12h(form.startTime)}–
                          {formatTime12h(form.endTime)}.
                        </p>
                        <p className="mt-0.5 text-amber-800">
                          Choose an alternative time slot below or add this
                          party to the waitlist.
                        </p>
                      </div>
                    </div>

                    {allocation.alternatives.length > 0 && (
                      <div>
                        <p className="mb-1.5 font-semibold text-amber-900">
                          Suggested Available Slots:
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {allocation.alternatives.map((alt) => (
                            <button
                              key={`${alt.date}-${alt.startTime}-${alt.table.id}`}
                              type="button"
                              onClick={() => handleApplyAlternative(alt)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-900 shadow-2xs transition-colors hover:bg-amber-100"
                            >
                              <Clock className="h-3 w-3 text-amber-600" />
                              {alt.label} · {alt.table.tableNumber} (
                              {alt.table.capacity}p)
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {allocation.splitSuggestion && (
                      <p className="flex items-center gap-1.5 rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                        <Users className="h-3.5 w-3.5 text-amber-600" />
                        Split-table option:{' '}
                        <strong>
                          {allocation.splitSuggestion.tables[0].tableNumber} (
                          {allocation.splitSuggestion.tables[0].capacity}p) +{' '}
                          {allocation.splitSuggestion.tables[1].tableNumber} (
                          {allocation.splitSuggestion.tables[1].capacity}p)
                        </strong>{' '}
                        seat {allocation.splitSuggestion.combinedCapacity}{' '}
                        combined.
                      </p>
                    )}

                    <div className="pt-0.5">
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => submitPayload('WAITLISTED')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-violet-700 disabled:opacity-60"
                      >
                        Join Waitlist Instead
                      </button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>

          {/* Status / Source & Special Requests */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="res-booking-source"
                className="block text-xs font-semibold text-slate-700"
              >
                Booking Channel
              </label>
              <select
                id="res-booking-source"
                value={form.bookingSource}
                onChange={(e) => handleChange('bookingSource', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 focus:border-amber-500 focus:outline-none"
              >
                <option value="STAFF">Staff / Host Desk</option>
                <option value="ONLINE">Online Booking</option>
              </select>
            </div>

            {isEditing && (
              <div>
                <label
                  htmlFor="res-status"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Reservation Status
                </label>
                <select
                  id="res-status"
                  value={form.status}
                  onChange={(e) => handleChange('status', e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 focus:border-amber-500 focus:outline-none"
                >
                  {RESERVATION_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="sm:col-span-2">
              <label
                htmlFor="res-requests"
                className="block text-xs font-semibold text-slate-700"
              >
                Special Requests
              </label>
              <textarea
                id="res-requests"
                rows={2}
                value={form.specialRequests}
                onChange={(e) => handleChange('specialRequests', e.target.value)}
                placeholder="Allergies, high chair, anniversary dessert, quiet corner..."
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 focus:outline-none"
              />
            </div>
          </div>

          {/* Notification Preferences & Consent */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-amber-600" />
              <span className="text-xs font-bold tracking-wide text-slate-800 uppercase">
                Notification Preferences &amp; Consent
              </span>
            </div>

            <div
              className={`grid grid-cols-1 gap-2 ${
                smsFeatureEnabled ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
              }`}
            >
              {smsFeatureEnabled && (
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={form.smsEnabled}
                    onChange={(e) => handleChange('smsEnabled', e.target.checked)}
                    className="h-4 w-4 rounded text-amber-600"
                  />
                  <Phone className="h-3.5 w-3.5 text-slate-500" />
                  SMS Alerts
                </label>
              )}

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={form.emailEnabled}
                  onChange={(e) => handleChange('emailEnabled', e.target.checked)}
                  className="h-4 w-4 rounded text-amber-600"
                />
                <Mail className="h-3.5 w-3.5 text-slate-500" />
                Email Alerts
              </label>

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={form.whatsappEnabled}
                  onChange={(e) => handleChange('whatsappEnabled', e.target.checked)}
                  className="h-4 w-4 rounded text-amber-600"
                />
                <MessageSquare className="h-3.5 w-3.5 text-slate-500" />
                WhatsApp
              </label>
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-slate-700">
              <label className="flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={form.reminders24hEnabled}
                  onChange={(e) =>
                    handleChange('reminders24hEnabled', e.target.checked)
                  }
                  className="h-4 w-4 rounded text-amber-600"
                />
                24-hour reminder
              </label>
              <label className="flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={form.reminders2hEnabled}
                  onChange={(e) =>
                    handleChange('reminders2hEnabled', e.target.checked)
                  }
                  className="h-4 w-4 rounded text-amber-600"
                />
                2-hour reminder
              </label>
            </div>

            <label className="flex cursor-pointer items-start gap-2 border-t border-slate-200 pt-2.5 text-[11px] text-slate-600">
              <input
                type="checkbox"
                checked={form.transactionalConsent}
                onChange={(e) =>
                  handleChange('transactionalConsent', e.target.checked)
                }
                className="mt-0.5 h-4 w-4 rounded text-amber-600"
              />
              <span>
                <strong className="inline-flex items-center gap-1 text-slate-800">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Consent to booking alerts:
                </strong>{' '}
                Send essential reservation confirmations, updates, cancellations,
                and enabled reminders on my selected channels.
              </span>
            </label>
          </div>

          {(submitError || customerConflictMessage) && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{submitError || customerConflictMessage}</span>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-slate-800 focus:ring-2 focus:ring-amber-500 focus:ring-offset-2 focus:outline-none disabled:opacity-60"
            >
              {isEditing ? 'Save Changes' : 'Confirm Reservation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
