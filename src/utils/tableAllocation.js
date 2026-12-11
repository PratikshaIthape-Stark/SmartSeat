import {
  doTimeRangesOverlap,
  formatDateLabel,
  formatTime12h,
  getTodayIsoDate,
  minutesToTime,
  normalizeMobileNumber,
  offsetIsoDate,
  timeToMinutes,
} from './timeUtils.js';

export const ACTIVE_CONFLICT_STATUSES = new Set([
  'CONFIRMED',
  'RESERVED',
  'SEATED',
  'CHECKED_IN',
]);
export const NON_BLOCKING_STATUSES = new Set([
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
  'REJECTED',
]);
const OPENING_MINUTE = 11 * 60; // 11:00 AM
const CLOSING_MINUTE = 23 * 60; // 11:00 PM

function parseTableOrder(tableNumber = '') {
  const num = Number(String(tableNumber).replace(/\D/g, ''));
  return Number.isFinite(num) && num > 0 ? num : 999;
}

export function sortTablesByBestFit(tables) {
  return [...tables].sort((a, b) => {
    if (a.capacity !== b.capacity) return a.capacity - b.capacity;
    return parseTableOrder(a.tableNumber) - parseTableOrder(b.tableNumber);
  });
}

export function getTableConflicts({
  tableId,
  date,
  startTime,
  endTime,
  reservations,
  excludeReservationId = null,
}) {
  if (!tableId || !date || !startTime || !endTime) return [];
  return reservations.filter((res) => {
    if (res.id === excludeReservationId) return false;
    if (res.tableId !== tableId) return false;
    if (res.date !== date) return false;
    if (!ACTIVE_CONFLICT_STATUSES.has(res.status)) return false;
    return doTimeRangesOverlap(startTime, endTime, res.startTime, res.endTime);
  });
}

export function getCustomerConflicts({
  mobileNumber,
  date,
  startTime,
  endTime,
  reservations,
  excludeReservationId = null,
  includeWaitlisted = false,
}) {
  const normalizedInput = normalizeMobileNumber(mobileNumber);
  if (!normalizedInput || !date || !startTime || !endTime) return [];

  return reservations.filter((res) => {
    if (res.id === excludeReservationId) return false;
    if (res.date !== date) return false;
    const isBlocking =
      ACTIVE_CONFLICT_STATUSES.has(res.status) ||
      (includeWaitlisted && res.status === 'WAITLISTED');
    if (!isBlocking) return false;
    if (normalizeMobileNumber(res.mobileNumber) !== normalizedInput) return false;
    return doTimeRangesOverlap(startTime, endTime, res.startTime, res.endTime);
  });
}

export function validateReservationBooking({
  candidate,
  tables,
  reservations,
  excludeReservationId = null,
}) {
  if (!candidate || typeof candidate !== 'object') {
    return { valid: false, error: 'Invalid reservation payload.' };
  }

  const customerName = String(candidate.customerName || '').trim();
  if (!customerName) {
    return { valid: false, error: 'Customer name is required.' };
  }

  const normalizedMobile = normalizeMobileNumber(candidate.mobileNumber);
  if (normalizedMobile.length < 7 || normalizedMobile.length > 15) {
    return {
      valid: false,
      error: 'Enter a valid 7–15 digit mobile number.',
    };
  }

  const guests = Number(candidate.guests);
  if (!Number.isFinite(guests) || guests < 1) {
    return { valid: false, error: 'Number of guests must be at least 1.' };
  }

  if (!candidate.date) {
    return { valid: false, error: 'Reservation date is required.' };
  }

  const startMin = timeToMinutes(candidate.startTime);
  const endMin = timeToMinutes(candidate.endTime);
  if (startMin === null || endMin === null || endMin <= startMin) {
    return { valid: false, error: 'End time must be after start time.' };
  }

  const status = candidate.status || 'CONFIRMED';
  if (NON_BLOCKING_STATUSES.has(status)) {
    return { valid: true };
  }

  const isWaitlist = status === 'WAITLISTED';
  const customerConflicts = getCustomerConflicts({
    mobileNumber: candidate.mobileNumber,
    date: candidate.date,
    startTime: candidate.startTime,
    endTime: candidate.endTime,
    reservations,
    excludeReservationId,
    includeWaitlisted: isWaitlist,
  });

  if (customerConflicts.length > 0) {
    return {
      valid: false,
      error: 'This customer already has an active reservation for this time slot.',
    };
  }

  if (isWaitlist) {
    return { valid: true };
  }

  if (!candidate.tableId) {
    return {
      valid: false,
      error: 'Please select an available table or join the waitlist.',
    };
  }

  const targetTable = tables.find((t) => t.id === candidate.tableId);
  if (!targetTable) {
    return { valid: false, error: 'Selected table does not exist.' };
  }

  if (targetTable.capacity < guests) {
    return {
      valid: false,
      error: `Table ${targetTable.tableNumber} seats ${targetTable.capacity}, which is too small for ${guests} guests.`,
    };
  }

  const tableConflicts = getTableConflicts({
    tableId: targetTable.id,
    date: candidate.date,
    startTime: candidate.startTime,
    endTime: candidate.endTime,
    reservations,
    excludeReservationId,
  });

  if (tableConflicts.length > 0) {
    return {
      valid: false,
      error: `Table ${targetTable.tableNumber} is already booked (${formatTime12h(tableConflicts[0].startTime)}–${formatTime12h(tableConflicts[0].endTime)}).`,
    };
  }

  return { valid: true };
}

export function findSuitableTables({
  tables,
  reservations,
  guests,
  date,
  startTime,
  endTime,
  excludeReservationId = null,
}) {
  const guestCount = Number(guests);
  if (!Number.isFinite(guestCount) || guestCount <= 0) return [];
  if (!date || !startTime || !endTime) return [];

  const startMin = timeToMinutes(startTime);
  const endMin = timeToMinutes(endTime);
  if (startMin === null || endMin === null || endMin <= startMin) return [];

  const available = tables.filter((table) => {
    if (table.capacity < guestCount) return false;
    const conflicts = getTableConflicts({
      tableId: table.id,
      date,
      startTime,
      endTime,
      reservations,
      excludeReservationId,
    });
    return conflicts.length === 0;
  });

  return sortTablesByBestFit(available);
}

export function suggestAlternativeSlots({
  tables,
  reservations,
  guests,
  date,
  startTime,
  endTime,
  excludeReservationId = null,
  maxSuggestions = 4,
}) {
  const startMin = timeToMinutes(startTime);
  const endMin = timeToMinutes(endTime);
  if (startMin === null || endMin === null || endMin <= startMin) return [];

  const duration = endMin - startMin;
  const candidateOffsets = [-30, 30, -60, 60, -90, 90, -120, 120, 150, -150, 180];
  const suggestions = [];
  const seenKeys = new Set();

  for (const offset of candidateOffsets) {
    if (suggestions.length >= maxSuggestions) break;
    const candStart = startMin + offset;
    const candEnd = candStart + duration;
    if (candStart < OPENING_MINUTE || candEnd > CLOSING_MINUTE) continue;

    const candStartStr = minutesToTime(candStart);
    const candEndStr = minutesToTime(candEnd);
    const suitable = findSuitableTables({
      tables,
      reservations,
      guests,
      date,
      startTime: candStartStr,
      endTime: candEndStr,
      excludeReservationId,
    });

    if (suitable.length > 0) {
      const key = `${date}|${candStartStr}|${candEndStr}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        suggestions.push({
          date,
          startTime: candStartStr,
          endTime: candEndStr,
          table: suitable[0],
          label: `${formatDateLabel(date)}, ${formatTime12h(candStartStr)} – ${formatTime12h(candEndStr)}`,
        });
      }
    }
  }

  // Also check next day same time if still below maxSuggestions
  if (suggestions.length < maxSuggestions) {
    const nextDate = offsetIsoDate(1, date);
    const nextDaySuitable = findSuitableTables({
      tables,
      reservations,
      guests,
      date: nextDate,
      startTime,
      endTime,
      excludeReservationId,
    });

    if (nextDaySuitable.length > 0) {
      suggestions.push({
        date: nextDate,
        startTime,
        endTime,
        table: nextDaySuitable[0],
        label: `${formatDateLabel(nextDate)}, ${formatTime12h(startTime)} – ${formatTime12h(endTime)}`,
      });
    }
  }

  return suggestions;
}

export function suggestSplitCombination({
  tables,
  reservations,
  guests,
  date,
  startTime,
  endTime,
  excludeReservationId = null,
}) {
  const guestCount = Number(guests);
  if (!Number.isFinite(guestCount) || guestCount <= 0) return null;

  const freeTables = tables.filter((table) => {
    const conflicts = getTableConflicts({
      tableId: table.id,
      date,
      startTime,
      endTime,
      reservations,
      excludeReservationId,
    });
    return conflicts.length === 0;
  });

  if (freeTables.length < 2) return null;

  let bestPair = null;
  for (let i = 0; i < freeTables.length; i++) {
    for (let j = i + 1; j < freeTables.length; j++) {
      const a = freeTables[i];
      const b = freeTables[j];
      const combined = a.capacity + b.capacity;
      if (combined < guestCount) continue;

      const sameZoneBonus = a.zone === b.zone ? 0 : 100;
      const waste = combined - guestCount;
      const score = sameZoneBonus + waste;

      if (!bestPair || score < bestPair.score) {
        bestPair = {
          tables: [a, b],
          combinedCapacity: combined,
          sameZone: a.zone === b.zone,
          score,
        };
      }
    }
  }

  return bestPair;
}

export function allocateBestTable({
  tables,
  reservations,
  guests,
  date,
  startTime,
  endTime,
  excludeReservationId = null,
}) {
  const suitableTables = findSuitableTables({
    tables,
    reservations,
    guests,
    date,
    startTime,
    endTime,
    excludeReservationId,
  });

  if (suitableTables.length > 0) {
    return {
      bestTable: suitableTables[0],
      suitableTables,
      alternatives: [],
      splitSuggestion: null,
    };
  }

  const alternatives = suggestAlternativeSlots({
    tables,
    reservations,
    guests,
    date,
    startTime,
    endTime,
    excludeReservationId,
  });

  const splitSuggestion = suggestSplitCombination({
    tables,
    reservations,
    guests,
    date,
    startTime,
    endTime,
    excludeReservationId,
  });

  return {
    bestTable: null,
    suitableTables: [],
    alternatives,
    splitSuggestion,
  };
}

export function getTableCurrentReservation(tableId, reservations) {
  const seated = reservations.find(
    (r) => r.tableId === tableId && r.status === 'SEATED'
  );
  if (seated) return seated;

  const today = getTodayIsoDate();
  const todaysConfirmed = reservations
    .filter(
      (r) =>
        r.tableId === tableId &&
        r.date === today &&
        r.status === 'CONFIRMED'
    )
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  return todaysConfirmed[0] || null;
}

