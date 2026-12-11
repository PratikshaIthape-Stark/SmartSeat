import assert from 'node:assert/strict';
import test from 'node:test';
import { getInitialReservations, getInitialTables } from '../src/data/seedData.js';
import {
  RESERVATIONS_STORAGE_KEY,
  createValidatedReservation,
  updateValidatedReservation,
} from '../src/services/reservationService.js';
import {
  allocateBestTable,
  findSuitableTables,
  getTableConflicts,
} from '../src/utils/tableAllocation.js';
import { doTimeRangesOverlap, getTodayIsoDate } from '../src/utils/timeUtils.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    clear: () => store.clear(),
  };
}

test('back-to-back time slots do not overlap, while intersecting slots do', () => {
  assert.equal(doTimeRangesOverlap('18:00', '19:30', '19:30', '21:00'), false);
  assert.equal(doTimeRangesOverlap('19:00', '20:30', '19:30', '21:00'), true);
});

test('Scenario 1 & 2: rejects same table, same date with same or overlapping time', () => {
  const tables = getInitialTables();
  const today = getTodayIsoDate();
  const storage = createMemoryStorage();
  const existing = [
    {
      id: 'r1',
      customerName: 'Alice',
      mobileNumber: '9800000001',
      guests: 2,
      date: today,
      startTime: '19:00',
      endTime: '20:30',
      tableId: 't2',
      status: 'CONFIRMED',
    },
  ];

  // Scenario 1: Exact same time
  const sameTime = createValidatedReservation({
    input: {
      customerName: 'Bob',
      mobileNumber: '9800000002',
      guests: 2,
      date: today,
      startTime: '19:00',
      endTime: '20:30',
      tableId: 't2',
      status: 'CONFIRMED',
    },
    tables,
    reservations: existing,
    storage,
  });
  assert.equal(sameTime.ok, false);
  assert.equal(storage.getItem(RESERVATIONS_STORAGE_KEY), null);

  // Scenario 2: Overlapping time (19:45 - 21:15)
  const overlap = createValidatedReservation({
    input: {
      customerName: 'Charlie',
      mobileNumber: '9800000003',
      guests: 2,
      date: today,
      startTime: '19:45',
      endTime: '21:15',
      tableId: 't2',
      status: 'CONFIRMED',
    },
    tables,
    reservations: existing,
    storage,
  });
  assert.equal(overlap.ok, false);
  assert.equal(storage.getItem(RESERVATIONS_STORAGE_KEY), null);
});

test('Scenario 3: allows same table, same date at non-overlapping time', () => {
  const tables = getInitialTables();
  const today = getTodayIsoDate();
  const storage = createMemoryStorage();
  const existing = [
    {
      id: 'r1',
      customerName: 'Alice',
      mobileNumber: '9800000001',
      guests: 2,
      date: today,
      startTime: '18:00',
      endTime: '19:30',
      tableId: 't2',
      status: 'CONFIRMED',
    },
  ];

  const nonOverlap = createValidatedReservation({
    input: {
      customerName: 'Bob',
      mobileNumber: '9800000002',
      guests: 2,
      date: today,
      startTime: '19:30',
      endTime: '21:00',
      tableId: 't2',
      status: 'CONFIRMED',
    },
    tables,
    reservations: existing,
    storage,
  });
  assert.equal(nonOverlap.ok, true);
  assert.equal(nonOverlap.reservations.length, 2);
});

test('Scenario 4: rejects same mobile number, same date, overlapping time even on different table', () => {
  const tables = getInitialTables();
  const today = getTodayIsoDate();
  const storage = createMemoryStorage();
  const existing = [
    {
      id: 'r1',
      customerName: 'Alice',
      mobileNumber: '9876543210',
      guests: 2,
      date: today,
      startTime: '19:00',
      endTime: '20:30',
      tableId: 't2',
      status: 'CONFIRMED',
    },
  ];

  const dupCustomer = createValidatedReservation({
    input: {
      customerName: 'Alice',
      mobileNumber: '98765-43210',
      guests: 4,
      date: today,
      startTime: '19:30',
      endTime: '21:00',
      tableId: 't4',
      status: 'CONFIRMED',
    },
    tables,
    reservations: existing,
    storage,
  });

  assert.equal(dupCustomer.ok, false);
  assert.equal(
    dupCustomer.error,
    'This customer already has an active reservation for this time slot.'
  );
});

test('Scenario 5: allows different mobile numbers on different tables at the same time', () => {
  const tables = getInitialTables();
  const today = getTodayIsoDate();
  const storage = createMemoryStorage();
  const existing = [
    {
      id: 'r1',
      customerName: 'Alice',
      mobileNumber: '9800000001',
      guests: 2,
      date: today,
      startTime: '19:00',
      endTime: '20:30',
      tableId: 't2',
      status: 'CONFIRMED',
    },
  ];

  const diffTable = createValidatedReservation({
    input: {
      customerName: 'Diana',
      mobileNumber: '9800000004',
      guests: 4,
      date: today,
      startTime: '19:00',
      endTime: '20:30',
      tableId: 't4',
      status: 'CONFIRMED',
    },
    tables,
    reservations: existing,
    storage,
  });

  assert.equal(diffTable.ok, true);
  assert.equal(diffTable.reservation.tableId, 't4');
});

test('Scenario 6: cancelled, completed, and rejected reservations do not block new bookings; RESERVED & CHECKED_IN do', () => {
  const tables = getInitialTables();
  const today = getTodayIsoDate();
  const nonBlocking = [
    { id: 'c1', tableId: 't4', mobileNumber: '9800000011', date: today, startTime: '19:00', endTime: '20:30', status: 'CANCELLED' },
    { id: 'c2', tableId: 't4', mobileNumber: '9800000012', date: today, startTime: '19:00', endTime: '20:30', status: 'COMPLETED' },
    { id: 'c3', tableId: 't4', mobileNumber: '9800000013', date: today, startTime: '19:00', endTime: '20:30', status: 'REJECTED' },
  ];
  assert.equal(
    getTableConflicts({
      tableId: 't4',
      date: today,
      startTime: '19:00',
      endTime: '20:30',
      reservations: nonBlocking,
    }).length,
    0
  );

  const rebook = createValidatedReservation({
    input: {
      customerName: 'Evan',
      mobileNumber: '9800000011',
      guests: 4,
      date: today,
      startTime: '19:00',
      endTime: '20:30',
      tableId: 't4',
      status: 'CONFIRMED',
    },
    tables,
    reservations: nonBlocking,
  });
  assert.equal(rebook.ok, true);

  for (const activeStatus of ['RESERVED', 'CHECKED_IN']) {
    const conflicts = getTableConflicts({
      tableId: 't4',
      date: today,
      startTime: '19:00',
      endTime: '20:30',
      reservations: [
        { id: 'a1', tableId: 't4', date: today, startTime: '19:00', endTime: '20:30', status: activeStatus },
      ],
    });
    assert.equal(conflicts.length, 1, `Expected ${activeStatus} to block table`);
  }
});

test('Scenario 7: editing an existing reservation without changing its time is allowed', () => {
  const tables = getInitialTables();
  const reservations = getInitialReservations();
  const storage = createMemoryStorage();

  const updated = updateValidatedReservation({
    reservationId: 'res-3',
    updates: {
      specialRequests: 'Updated: needs two high chairs.',
    },
    tables,
    reservations,
    storage,
  });

  assert.equal(updated.ok, true);
  assert.equal(
    updated.reservation.specialRequests,
    'Updated: needs two high chairs.'
  );

  const suitable = findSuitableTables({
    tables,
    reservations,
    guests: 8,
    date: getTodayIsoDate(),
    startTime: '19:00',
    endTime: '21:00',
    excludeReservationId: 'res-5',
  });
  assert.equal(suitable.length, 1);
  assert.equal(suitable[0].id, 't9');
});

test('Scenario 8: rapid duplicate booking attempt creates only one reservation', () => {
  const tables = getInitialTables();
  const today = getTodayIsoDate();
  const storage = createMemoryStorage();
  let currentReservations = [];

  function submitSync(input) {
    const res = createValidatedReservation({
      input,
      tables,
      reservations: currentReservations,
      storage,
    });
    if (res.ok) {
      currentReservations = res.reservations;
    }
    return res;
  }

  const payload = {
    customerName: 'Rapid Guest',
    mobileNumber: '9812345670',
    guests: 2,
    date: today,
    startTime: '20:00',
    endTime: '21:30',
    autoAssign: true,
    status: 'CONFIRMED',
  };

  const first = submitSync(payload);
  const second = submitSync(payload);

  assert.equal(first.ok, true);
  assert.equal(second.ok, false);
  assert.equal(currentReservations.length, 1);
  const stored = JSON.parse(storage.getItem(RESERVATIONS_STORAGE_KEY));
  assert.equal(stored.length, 1);
});

test('auto-allocation selects smallest suitable table and suggests alternatives when full', () => {
  const tables = getInitialTables();
  const reservations = getInitialReservations();
  const today = getTodayIsoDate();

  const res2 = allocateBestTable({
    tables,
    reservations,
    guests: 2,
    date: today,
    startTime: '19:00',
    endTime: '20:30',
  });
  assert.equal(res2.bestTable?.tableNumber, 'T2');

  const full = allocateBestTable({
    tables,
    reservations,
    guests: 8,
    date: today,
    startTime: '19:30',
    endTime: '21:00',
  });
  assert.equal(full.bestTable, null);
  assert.ok(full.alternatives.length > 0);
});
