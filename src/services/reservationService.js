import {
  allocateBestTable,
  validateReservationBooking,
} from '../utils/tableAllocation.js';

export const TABLES_STORAGE_KEY = 'smartseat.tables.v1';
export const RESERVATIONS_STORAGE_KEY = 'smartseat.reservations.v1';

export function persistTables(tables, storage = globalThis?.localStorage) {
  if (!storage || typeof storage.setItem !== 'function') return;
  try {
    storage.setItem(TABLES_STORAGE_KEY, JSON.stringify(tables));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

export function persistReservations(
  reservations,
  storage = globalThis?.localStorage
) {
  if (!storage || typeof storage.setItem !== 'function') return;
  try {
    storage.setItem(RESERVATIONS_STORAGE_KEY, JSON.stringify(reservations));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

export function generateUniqueReservationId(existingReservations = []) {
  const existingIds = new Set(existingReservations.map((r) => r.id));
  let candidate = '';
  do {
    if (
      typeof crypto !== 'undefined' &&
      typeof crypto.randomUUID === 'function'
    ) {
      candidate = crypto.randomUUID();
    } else {
      candidate = `res-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    }
  } while (existingIds.has(candidate));
  return candidate;
}

export function createValidatedReservation({
  input,
  tables,
  reservations,
  storage = globalThis?.localStorage,
}) {
  const isWaitlist = input?.status === 'WAITLISTED';
  let resolvedTableId = isWaitlist ? null : input?.tableId || null;

  // If caller requests automatic best-fit assignment, resolve against latest reservations
  if (!isWaitlist && !resolvedTableId && input?.autoAssign) {
    const allocation = allocateBestTable({
      tables,
      reservations,
      guests: input.guests,
      date: input.date,
      startTime: input.startTime,
      endTime: input.endTime,
    });
    if (!allocation.bestTable) {
      return {
        ok: false,
        error: 'No suitable table is available for this time slot.',
        alternatives: allocation.alternatives,
      };
    }
    resolvedTableId = allocation.bestTable.id;
  }

  const candidate = {
    customerName: String(input?.customerName || '').trim(),
    mobileNumber: String(input?.mobileNumber || '').trim(),
    email: String(input?.email || '').trim(),
    guests: Number(input?.guests),
    date: input?.date || '',
    startTime: input?.startTime || '',
    endTime: input?.endTime || '',
    tableId: isWaitlist ? null : resolvedTableId,
    specialRequests: String(input?.specialRequests || '').trim(),
    status: isWaitlist ? 'WAITLISTED' : input?.status || 'CONFIRMED',
    bookingSource: input?.bookingSource || 'STAFF',
    cancellationReason: String(input?.cancellationReason || '').trim(),
  };

  const validation = validateReservationBooking({
    candidate,
    tables,
    reservations,
    excludeReservationId: null,
  });

  if (!validation.valid) {
    return { ok: false, error: validation.error };
  }

  const newReservation = {
    ...candidate,
    id: generateUniqueReservationId(reservations),
    createdAt: new Date().toISOString(),
  };

  const nextReservations = [newReservation, ...reservations];
  persistReservations(nextReservations, storage);

  return {
    ok: true,
    reservation: newReservation,
    reservations: nextReservations,
  };
}

export function updateValidatedReservation({
  reservationId,
  updates,
  tables,
  reservations,
  storage = globalThis?.localStorage,
}) {
  const existing = reservations.find((r) => r.id === reservationId);
  if (!existing) {
    return { ok: false, error: 'Reservation not found.' };
  }

  const nextStatus = updates?.status ?? existing.status;
  const isWaitlist = nextStatus === 'WAITLISTED';

  const candidate = {
    ...existing,
    ...updates,
    customerName: String(
      updates?.customerName ?? existing.customerName ?? ''
    ).trim(),
    mobileNumber: String(
      updates?.mobileNumber ?? existing.mobileNumber ?? ''
    ).trim(),
    email: String(updates?.email ?? existing.email ?? '').trim(),
    guests: Number(updates?.guests ?? existing.guests),
    tableId: isWaitlist
      ? null
      : updates?.tableId !== undefined
        ? updates.tableId
        : existing.tableId,
    specialRequests: String(
      updates?.specialRequests ?? existing.specialRequests ?? ''
    ).trim(),
    cancellationReason: String(
      updates?.cancellationReason ?? existing.cancellationReason ?? ''
    ).trim(),
    bookingSource: updates?.bookingSource ?? existing.bookingSource ?? 'STAFF',
    status: nextStatus,
  };

  const validation = validateReservationBooking({
    candidate,
    tables,
    reservations,
    excludeReservationId: reservationId,
  });

  if (!validation.valid) {
    return { ok: false, error: validation.error };
  }

  const nextReservations = reservations.map((r) =>
    r.id === reservationId ? candidate : r
  );
  persistReservations(nextReservations, storage);

  return {
    ok: true,
    reservation: candidate,
    reservations: nextReservations,
  };
}
