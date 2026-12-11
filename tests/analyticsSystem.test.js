import assert from 'node:assert/strict';
import test from 'node:test';
import { createDatabase } from '../server/db.js';
import { createApiServer } from '../server/index.js';
import { getRestaurantAnalytics } from '../server/services/analyticsService.js';
import { generateAnalyticsReport } from '../server/services/reportExportService.js';

function seedTables(db, restaurantId = 'rest-a') {
  const tables = [
    { id: 't1', tableNumber: 'T1', capacity: 2, zone: 'Window', status: 'AVAILABLE' },
    { id: 't2', tableNumber: 'T2', capacity: 4, zone: 'Main', status: 'OCCUPIED' },
    { id: 't3', tableNumber: 'T3', capacity: 6, zone: 'Patio', status: 'RESERVED' },
    { id: 't4', tableNumber: 'T4', capacity: 4, zone: 'Main', status: 'AVAILABLE' },
  ];
  for (const t of tables) {
    db.upsertTable(t, restaurantId);
  }
}

test('Reservation counts, occupancy, cancellation & no-show percentages exclude future bookings', () => {
  const db = createDatabase(':memory:');
  seedTables(db, 'rest-a');

  // Fix current moment: 2026-12-11 18:00:00 Asia/Kolkata (UTC+5:30 => 12:30:00 UTC)
  const nowMs = Date.parse('2026-12-11T12:30:00.000Z');

  // Past/eligible bookings today + yesterday
  db.upsertReservation(
    {
      id: 'r-comp',
      customerName: 'Completed Guest',
      mobileNumber: '9800000001',
      guests: 4,
      date: '2026-12-11',
      startTime: '12:00',
      endTime: '13:30',
      tableId: 't2',
      status: 'COMPLETED',
      bookingSource: 'ONLINE',
    },
    'Asia/Kolkata',
    'rest-a'
  );
  db.upsertReservation(
    {
      id: 'r-noshow',
      customerName: 'NoShow Guest',
      mobileNumber: '9800000002',
      guests: 2,
      date: '2026-12-11',
      startTime: '14:00',
      endTime: '15:00',
      tableId: 't1',
      status: 'NO_SHOW',
      bookingSource: 'STAFF',
    },
    'Asia/Kolkata',
    'rest-a'
  );
  db.upsertReservation(
    {
      id: 'r-cancel',
      customerName: 'Cancelled Guest',
      mobileNumber: '9800000003',
      guests: 2,
      date: '2026-12-10',
      startTime: '19:00',
      endTime: '20:30',
      tableId: 't1',
      status: 'CANCELLED',
      cancellationReason: 'Schedule conflict',
      bookingSource: 'ONLINE',
    },
    'Asia/Kolkata',
    'rest-a'
  );
  // Future booking later tonight (19:30 > 18:00) + tomorrow: MUST be excluded from no-show denominator
  db.upsertReservation(
    {
      id: 'r-future-today',
      customerName: 'Tonight Guest',
      mobileNumber: '9800000004',
      guests: 6,
      date: '2026-12-11',
      startTime: '19:30',
      endTime: '21:00',
      tableId: 't3',
      status: 'CONFIRMED',
      bookingSource: 'STAFF',
    },
    'Asia/Kolkata',
    'rest-a'
  );
  db.upsertReservation(
    {
      id: 'r-future-tomorrow',
      customerName: 'Tomorrow Guest',
      mobileNumber: '9800000005',
      guests: 4,
      date: '2026-12-12',
      startTime: '19:00',
      endTime: '20:30',
      tableId: 't4',
      status: 'CONFIRMED',
      bookingSource: 'ONLINE',
    },
    'Asia/Kolkata',
    'rest-a'
  );

  const analytics = getRestaurantAnalytics({
    db,
    restaurantId: 'rest-a',
    preset: 'custom',
    startDate: '2026-12-10',
    endDate: '2026-12-12',
    timeZone: 'Asia/Kolkata',
    role: 'OWNER',
    nowMs,
  });

  assert.equal(analytics.overview.totalReservations, 5);
  assert.equal(analytics.overview.todaysReservations, 3); // completed + no-show + tonight confirmed (cancelled was 12-10 anyway)
  assert.equal(analytics.overview.confirmedReservations, 2);
  assert.equal(analytics.overview.completedReservations, 1);
  assert.equal(analytics.overview.cancelledReservations, 1);
  assert.equal(analytics.overview.noShowReservations, 1);
  assert.equal(analytics.reservations.onlineCount, 3);
  assert.equal(analytics.reservations.staffCount, 2);

  // Cancellation rate: 1 / 5 = 20%
  assert.equal(analytics.cancellationsAndNoShows.cancellationRate, 20);
  // Eligible for no-show denominator: r-comp + r-noshow = 2 (future bookings excluded, cancelled excluded) => 1 / 2 = 50%
  assert.equal(analytics.cancellationsAndNoShows.eligibleForNoShowCount, 2);
  assert.equal(analytics.cancellationsAndNoShows.noShowRate, 50);
  assert.equal(analytics.cancellationsAndNoShows.reasons[0].reason, 'Schedule conflict');

  // Occupancy: 4 tables (2 available, 1 occupied, 1 reserved) => 25% live occupancy
  assert.equal(analytics.occupancy.totalTables, 4);
  assert.equal(analytics.occupancy.availableTables, 2);
  assert.equal(analytics.occupancy.occupiedTables, 1);
  assert.equal(analytics.occupancy.occupancyPercentage, 25);

  // No payments -> revenue MUST be unavailable, never invented
  assert.equal(analytics.revenue.authorized, true);
  assert.equal(analytics.revenue.revenueAvailable, false);
  assert.equal(analytics.overview.totalRevenue, null);
});

test('Revenue analytics calculates strictly from SUCCEEDED payments & enforces role permissions', () => {
  const db = createDatabase(':memory:');
  seedTables(db, 'rest-pay');
  const nowMs = Date.parse('2026-12-11T12:30:00.000Z');

  db.upsertPayment(
    { id: 'p1', amountCents: 12500, paymentMethod: 'CARD', status: 'SUCCEEDED', paidAt: '2026-12-11T11:00:00Z' },
    'rest-pay'
  );
  db.upsertPayment(
    { id: 'p2', amountCents: 7500, paymentMethod: 'UPI', status: 'SUCCEEDED', paidAt: '2026-12-09T11:00:00Z' },
    'rest-pay'
  );
  db.upsertPayment(
    { id: 'p3', amountCents: 5000, paymentMethod: 'CARD', status: 'PENDING', paidAt: '2026-12-11T11:30:00Z' },
    'rest-pay'
  );
  db.upsertPayment(
    { id: 'p4', amountCents: 4000, refundedAmountCents: 4000, paymentMethod: 'CARD', status: 'REFUNDED', paidAt: '2026-12-10T11:30:00Z' },
    'rest-pay'
  );
  db.upsertPayment(
    { id: 'p5', amountCents: 9900, paymentMethod: 'CARD', status: 'FAILED', paidAt: '2026-12-11T11:45:00Z' },
    'rest-pay'
  );

  const ownerView = getRestaurantAnalytics({
    db,
    restaurantId: 'rest-pay',
    preset: 'last_30_days',
    timeZone: 'Asia/Kolkata',
    role: 'OWNER',
    nowMs,
  });

  assert.equal(ownerView.revenue.authorized, true);
  assert.equal(ownerView.revenue.revenueAvailable, true);
  // Only p1 (125) + p2 (75) = 200.00
  assert.equal(ownerView.revenue.totalRevenue, 200);
  assert.equal(ownerView.revenue.dailyRevenue, 125);
  assert.equal(ownerView.revenue.weeklyRevenue, 200);
  assert.equal(ownerView.revenue.successfulPayments, 2);
  assert.equal(ownerView.revenue.pendingPayments, 1);
  assert.equal(ownerView.revenue.refundsCount, 1);
  assert.equal(ownerView.revenue.refundsTotal, 40);
  assert.equal(ownerView.revenue.byPaymentMethod.length, 2);

  // HOST role must be restricted from financial data
  const hostView = getRestaurantAnalytics({
    db,
    restaurantId: 'rest-pay',
    preset: 'last_30_days',
    timeZone: 'Asia/Kolkata',
    role: 'HOST',
    nowMs,
  });
  assert.equal(hostView.revenue.authorized, false);
  assert.equal(hostView.overview.totalRevenue, null);
});

test('Multi-restaurant isolation & all date presets + PDF/Excel report exports + permission checks', () => {
  const db = createDatabase(':memory:');
  seedTables(db, 'rest-1');
  seedTables(db, 'rest-2');
  const nowMs = Date.parse('2026-12-11T12:30:00.000Z');

  db.upsertReservation(
    {
      id: 'r-rest1',
      customerName: 'Rest 1 Guest',
      mobileNumber: '9800111111',
      guests: 4,
      date: '2026-12-11',
      startTime: '19:00',
      endTime: '20:30',
      tableId: 't2',
      status: 'CONFIRMED',
    },
    'Asia/Kolkata',
    'rest-1'
  );
  db.upsertReservation(
    {
      id: 'r-rest2',
      customerName: 'Rest 2 Guest',
      mobileNumber: '9800222222',
      guests: 6,
      date: '2026-12-10',
      startTime: '20:00',
      endTime: '21:30',
      tableId: 't3',
      status: 'COMPLETED',
    },
    'Asia/Kolkata',
    'rest-2'
  );
  db.upsertPayment(
    { id: 'pay-r2', amountCents: 30000, paymentMethod: 'CARD', status: 'SUCCEEDED', paidAt: '2026-12-10T15:00:00Z' },
    'rest-2'
  );

  // Rest 1 sees only its own 1 reservation and no Rest 2 revenue
  for (const preset of [
    'today',
    'yesterday',
    'last_7_days',
    'last_30_days',
    'this_month',
    'last_month',
    'this_year',
  ]) {
    const a1 = getRestaurantAnalytics({
      db,
      restaurantId: 'rest-1',
      preset,
      timeZone: 'Asia/Kolkata',
      role: 'OWNER',
      nowMs,
    });
    assert.equal(a1.revenue.revenueAvailable, false);
    if (preset === 'today') {
      assert.equal(a1.overview.totalReservations, 1);
    } else if (preset === 'yesterday' || preset === 'last_month') {
      assert.equal(a1.overview.totalReservations, 0);
    }
  }

  // Export PDF & Excel
  const pdfRes = generateAnalyticsReport({
    db,
    restaurantId: 'rest-2',
    reportType: 'full-analytics',
    format: 'pdf',
    preset: 'last_30_days',
    timeZone: 'Asia/Kolkata',
    role: 'OWNER',
    nowMs,
  });
  assert.equal(pdfRes.ok, true);
  assert.equal(pdfRes.buffer.subarray(0, 8).toString('utf8'), '%PDF-1.4');

  const xlsRes = generateAnalyticsReport({
    db,
    restaurantId: 'rest-2',
    reportType: 'table-occupancy',
    format: 'excel',
    preset: 'last_30_days',
    timeZone: 'Asia/Kolkata',
    role: 'OWNER',
    nowMs,
  });
  assert.equal(xlsRes.ok, true);
  assert.match(xlsRes.buffer.toString('utf8'), /<Workbook/);

  // HOST denied monthly-revenue report
  const denied = generateAnalyticsReport({
    db,
    restaurantId: 'rest-2',
    reportType: 'monthly-revenue',
    format: 'pdf',
    preset: 'last_30_days',
    timeZone: 'Asia/Kolkata',
    role: 'HOST',
    nowMs,
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.statusCode, 403);
});

test('HTTP Analytics API enforces restaurant isolation and role permissions & handles 5,000 rows fast', async () => {
  const { server, db } = createApiServer({
    dbPath: ':memory:',
    enableScheduler: false,
  });
  seedTables(db, 'rest-scale');

  // Insert 5,000 reservations + 2,000 payments inside a transaction
  db.db.exec('BEGIN');
  for (let i = 0; i < 5000; i++) {
    const day = String((i % 28) + 1).padStart(2, '0');
    const hour = String(11 + (i % 11)).padStart(2, '0');
    const endHour = String(12 + (i % 11)).padStart(2, '0');
    const status = i % 10 === 0 ? 'CANCELLED' : i % 15 === 0 ? 'NO_SHOW' : 'COMPLETED';
    db.upsertReservation(
      {
        id: `scale-r-${i}`,
        customerName: `Guest ${i}`,
        mobileNumber: `98${String(10000000 + i)}`,
        guests: (i % 4) + 1,
        date: `2026-12-${day}`,
        startTime: `${hour}:00`,
        endTime: `${endHour}:00`,
        tableId: `t${(i % 4) + 1}`,
        status,
        bookingSource: i % 2 === 0 ? 'ONLINE' : 'STAFF',
      },
      'Asia/Kolkata',
      'rest-scale'
    );
    if (i < 2000) {
      db.upsertPayment(
        {
          id: `scale-p-${i}`,
          amountCents: 4500,
          paymentMethod: i % 2 === 0 ? 'CARD' : 'UPI',
          status: 'SUCCEEDED',
          paidAt: `2026-12-${day}T${hour}:30:00Z`,
        },
        'rest-scale'
      );
    }
  }
  db.db.exec('COMMIT');

  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const t0 = performance.now();
    const res = await fetch(
      `${baseUrl}/api/analytics?preset=custom&startDate=2026-12-01&endDate=2026-12-31`,
      {
        headers: {
          'x-restaurant-id': 'rest-scale',
          'x-staff-role': 'OWNER',
        },
      }
    );
    const elapsedMs = performance.now() - t0;
    const json = await res.json();

    assert.equal(res.status, 200);
    assert.equal(json.ok, true);
    assert.equal(json.analytics.overview.totalReservations, 5000);
    assert.equal(json.analytics.revenue.totalRevenue, 90000);
    assert.ok(elapsedMs < 500, `Expected fast aggregation, took ${elapsedMs}ms`);

    // HOST role gets 403 on monthly-revenue export
    const exportDenied = await fetch(
      `${baseUrl}/api/analytics/export?type=monthly-revenue&format=pdf`,
      {
        headers: {
          'x-restaurant-id': 'rest-scale',
          'x-staff-role': 'HOST',
        },
      }
    );
    assert.equal(exportDenied.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
