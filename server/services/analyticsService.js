const FINANCIAL_ROLES = new Set(['OWNER', 'MANAGER']);
const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const OPERATING_HOURS = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];

export function canAccessFinancials(role = 'OWNER') {
  return FINANCIAL_ROLES.has(String(role || '').toUpperCase());
}

function round1(val) {
  return Math.round(Number(val || 0) * 10) / 10;
}

function round2(val) {
  return Math.round(Number(val || 0) * 100) / 100;
}

export function getZonedNowParts(timeZone = 'Asia/Kolkata', nowMs = Date.now()) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(new Date(nowMs));
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  return {
    today: `${map.year}-${map.month}-${map.day}`,
    nowTime: `${hour}:${map.minute}`,
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
  };
}

function addDaysIso(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function diffDaysInclusive(startIso, endIso) {
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  return Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);
}

export function resolveDateRange({
  preset = 'last_30_days',
  startDate = '',
  endDate = '',
  timeZone = 'Asia/Kolkata',
  nowMs = Date.now(),
} = {}) {
  const zoned = getZonedNowParts(timeZone, nowMs);
  const { today, year, month } = zoned;

  let start = today;
  let end = today;

  if (preset === 'today') {
    start = today;
    end = today;
  } else if (preset === 'yesterday') {
    start = addDaysIso(today, -1);
    end = start;
  } else if (preset === 'last_7_days') {
    start = addDaysIso(today, -6);
    end = today;
  } else if (preset === 'last_30_days') {
    start = addDaysIso(today, -29);
    end = today;
  } else if (preset === 'this_month') {
    start = `${year}-${String(month).padStart(2, '0')}-01`;
    end = today;
  } else if (preset === 'last_month') {
    const prevMonthEnd = new Date(Date.UTC(year, month - 1, 0));
    const pmY = prevMonthEnd.getUTCFullYear();
    const pmM = String(prevMonthEnd.getUTCMonth() + 1).padStart(2, '0');
    const pmD = String(prevMonthEnd.getUTCDate()).padStart(2, '0');
    start = `${pmY}-${pmM}-01`;
    end = `${pmY}-${pmM}-${pmD}`;
  } else if (preset === 'this_year') {
    start = `${year}-01-01`;
    end = today;
  } else if (preset === 'custom') {
    const validStart = /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? startDate : today;
    const validEnd = /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? endDate : validStart;
    if (validStart <= validEnd) {
      start = validStart;
      end = validEnd;
    } else {
      start = validEnd;
      end = validStart;
    }
  }

  return {
    preset,
    startDate: start,
    endDate: end,
    today: zoned.today,
    nowTime: zoned.nowTime,
    year: zoned.year,
    month: zoned.month,
    daysInRange: diffDaysInclusive(start, end),
  };
}

function formatHourLabel(hourNum) {
  const h = Number(hourNum);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${suffix}`;
}

export function getRestaurantAnalytics({
  db: wrapperDb,
  restaurantId = 'rest-default',
  preset = 'last_30_days',
  startDate = '',
  endDate = '',
  timeZone = 'Asia/Kolkata',
  role = 'OWNER',
  nowMs = Date.now(),
}) {
  const sqlite = wrapperDb.db;
  const range = resolveDateRange({
    preset,
    startDate,
    endDate,
    timeZone,
    nowMs,
  });
  const { startDate: fromDate, endDate: toDate, today, nowTime, daysInRange } =
    range;

  // 1. Reservation KPIs (SQL aggregation filtered at DB level)
  const resSummary = sqlite
    .prepare(
      `
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status IN ('CONFIRMED', 'RESERVED') THEN 1 ELSE 0 END) AS confirmed,
        SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelled,
        SUM(CASE WHEN status = 'NO_SHOW' THEN 1 ELSE 0 END) AS no_show,
        SUM(CASE WHEN status IN ('SEATED', 'CHECKED_IN') THEN 1 ELSE 0 END) AS seated,
        SUM(CASE WHEN status = 'WAITLISTED' THEN 1 ELSE 0 END) AS waitlisted,
        AVG(guests) AS avg_guests,
        SUM(CASE WHEN booking_source = 'ONLINE' THEN 1 ELSE 0 END) AS online_count,
        SUM(CASE WHEN booking_source != 'ONLINE' THEN 1 ELSE 0 END) AS staff_count
      FROM reservations
      WHERE restaurant_id = ? AND date >= ? AND date <= ?
    `
    )
    .get(restaurantId, fromDate, toDate);

  const todaysResRow = sqlite
    .prepare(
      `
      SELECT COUNT(*) AS count
      FROM reservations
      WHERE restaurant_id = ? AND date = ? AND status != 'CANCELLED'
    `
    )
    .get(restaurantId, today);

  // 2. No-show denominator strictly excludes future bookings
  const noShowRow = sqlite
    .prepare(
      `
      SELECT
        SUM(CASE WHEN status = 'NO_SHOW' THEN 1 ELSE 0 END) AS no_show_count,
        SUM(
          CASE
            WHEN status IN ('COMPLETED', 'NO_SHOW', 'SEATED', 'CHECKED_IN')
              OR (status IN ('CONFIRMED', 'RESERVED') AND (date < ? OR (date = ? AND start_time <= ?)))
            THEN 1 ELSE 0
          END
        ) AS eligible_count
      FROM reservations
      WHERE restaurant_id = ? AND date >= ? AND date <= ? AND status != 'WAITLISTED'
    `
    )
    .get(today, today, nowTime, restaurantId, fromDate, toDate);

  const totalReservations = Number(resSummary?.total || 0);
  const confirmedReservations = Number(resSummary?.confirmed || 0);
  const completedReservations = Number(resSummary?.completed || 0);
  const cancelledReservations = Number(resSummary?.cancelled || 0);
  const noShowReservations = Number(noShowRow?.no_show_count || 0);
  const eligibleNoShowCount = Number(noShowRow?.eligible_count || 0);
  const cancellationRate =
    totalReservations > 0
      ? round1((cancelledReservations / totalReservations) * 100)
      : 0;
  const noShowRate =
    eligibleNoShowCount > 0
      ? round1((noShowReservations / eligibleNoShowCount) * 100)
      : 0;

  // 3. Reservation & Cancellation daily trends
  const dailyTrendRows = sqlite
    .prepare(
      `
      SELECT
        date,
        COUNT(*) AS total,
        SUM(CASE WHEN status IN ('CONFIRMED', 'RESERVED') THEN 1 ELSE 0 END) AS confirmed,
        SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelled,
        SUM(CASE WHEN status = 'NO_SHOW' THEN 1 ELSE 0 END) AS no_show,
        SUM(guests) AS guests
      FROM reservations
      WHERE restaurant_id = ? AND date >= ? AND date <= ?
      GROUP BY date
      ORDER BY date ASC
    `
    )
    .all(restaurantId, fromDate, toDate);

  const reservationTrends = dailyTrendRows.map((row) => ({
    date: row.date,
    total: Number(row.total || 0),
    confirmed: Number(row.confirmed || 0),
    completed: Number(row.completed || 0),
    cancelled: Number(row.cancelled || 0),
    noShow: Number(row.no_show || 0),
    guests: Number(row.guests || 0),
  }));

  const cancelReasonRows = sqlite
    .prepare(
      `
      SELECT
        COALESCE(NULLIF(TRIM(cancellation_reason), ''), 'Not specified') AS reason,
        COUNT(*) AS count
      FROM reservations
      WHERE restaurant_id = ? AND date >= ? AND date <= ? AND status = 'CANCELLED'
      GROUP BY reason
      ORDER BY count DESC
    `
    )
    .all(restaurantId, fromDate, toDate);

  // 4. Table Occupancy Analytics
  const tableStatusRow = sqlite
    .prepare(
      `
      SELECT
        COUNT(*) AS total_tables,
        SUM(CASE WHEN status = 'AVAILABLE' THEN 1 ELSE 0 END) AS available_tables,
        SUM(CASE WHEN status = 'RESERVED' THEN 1 ELSE 0 END) AS reserved_tables,
        SUM(CASE WHEN status = 'OCCUPIED' THEN 1 ELSE 0 END) AS occupied_tables,
        SUM(CASE WHEN status = 'CLEANING' THEN 1 ELSE 0 END) AS cleaning_tables
      FROM restaurant_tables
      WHERE restaurant_id = ?
    `
    )
    .get(restaurantId);

  const totalTables = Number(tableStatusRow?.total_tables || 0);
  const availableTables = Number(tableStatusRow?.available_tables || 0);
  const reservedTables = Number(tableStatusRow?.reserved_tables || 0);
  const occupiedTables = Number(tableStatusRow?.occupied_tables || 0);
  const cleaningTables = Number(tableStatusRow?.cleaning_tables || 0);
  const occupancyRate =
    totalTables > 0 ? round1((occupiedTables / totalTables) * 100) : 0;

  const tableUsageRows = sqlite
    .prepare(
      `
      SELECT
        t.id,
        t.table_number,
        t.capacity,
        t.zone,
        t.status,
        COUNT(r.id) AS bookings,
        SUM(CASE WHEN r.status IN ('COMPLETED', 'SEATED', 'CHECKED_IN') THEN 1 ELSE 0 END) AS fulfilled,
        COALESCE(SUM(r.guests), 0) AS total_guests,
        COALESCE(SUM(
          CASE
            WHEN r.id IS NOT NULL THEN
              MAX(0,
                (CAST(substr(r.end_time, 1, 2) AS INTEGER) * 60 + CAST(substr(r.end_time, 4, 2) AS INTEGER)) -
                (CAST(substr(r.start_time, 1, 2) AS INTEGER) * 60 + CAST(substr(r.start_time, 4, 2) AS INTEGER))
              )
            ELSE 0
          END
        ), 0) AS booked_minutes
      FROM restaurant_tables t
      LEFT JOIN reservations r
        ON r.table_id = t.id
        AND r.restaurant_id = t.restaurant_id
        AND r.date >= ?
        AND r.date <= ?
        AND r.status NOT IN ('CANCELLED', 'WAITLISTED', 'NO_SHOW')
      WHERE t.restaurant_id = ?
      GROUP BY t.id, t.table_number, t.capacity, t.zone, t.status
      ORDER BY t.capacity ASC, t.table_number ASC
    `
    )
    .all(fromDate, toDate, restaurantId);

  const serviceMinutesInRange = daysInRange * 12 * 60;
  const tableUsage = tableUsageRows.map((row) => {
    const bookedMinutes = Number(row.booked_minutes || 0);
    const utilizationRate =
      serviceMinutesInRange > 0
        ? Math.min(100, round1((bookedMinutes / serviceMinutesInRange) * 100))
        : 0;
    return {
      id: row.id,
      tableNumber: row.table_number,
      capacity: Number(row.capacity),
      zone: row.zone,
      status: row.status,
      bookings: Number(row.bookings || 0),
      fulfilled: Number(row.fulfilled || 0),
      totalGuests: Number(row.total_guests || 0),
      bookedMinutes,
      utilizationRate,
    };
  });

  const averageTableUtilization =
    tableUsage.length > 0
      ? round1(
          tableUsage.reduce((acc, t) => acc + t.utilizationRate, 0) /
            tableUsage.length
        )
      : 0;

  // 5. Peak Hours, Weekdays, Busiest Dates & Heatmap
  const hourRows = sqlite
    .prepare(
      `
      SELECT
        CAST(substr(start_time, 1, 2) AS INTEGER) AS hour_num,
        COUNT(*) AS bookings,
        SUM(guests) AS guests
      FROM reservations
      WHERE restaurant_id = ? AND date >= ? AND date <= ? AND status != 'CANCELLED'
      GROUP BY hour_num
      ORDER BY hour_num ASC
    `
    )
    .all(restaurantId, fromDate, toDate);

  const hourMap = new Map(
    hourRows.map((r) => [
      Number(r.hour_num),
      { bookings: Number(r.bookings), guests: Number(r.guests || 0) },
    ])
  );
  const fullHourSeries = OPERATING_HOURS.map((h) => ({
    hour: h,
    label: formatHourLabel(h),
    bookings: hourMap.get(h)?.bookings || 0,
    guests: hourMap.get(h)?.guests || 0,
  }));

  const popularHours = [...fullHourSeries]
    .filter((h) => h.bookings > 0)
    .sort((a, b) => b.bookings - a.bookings)
    .slice(0, 5);
  const lowDemandHours = [...fullHourSeries]
    .sort((a, b) => a.bookings - b.bookings)
    .slice(0, 4);

  const slotRows = sqlite
    .prepare(
      `
      SELECT
        start_time || ' - ' || end_time AS slot,
        COUNT(*) AS bookings,
        SUM(guests) AS guests
      FROM reservations
      WHERE restaurant_id = ? AND date >= ? AND date <= ? AND status != 'CANCELLED'
      GROUP BY slot
      ORDER BY bookings DESC, guests DESC
      LIMIT 5
    `
    )
    .all(restaurantId, fromDate, toDate);

  const weekdayRows = sqlite
    .prepare(
      `
      SELECT
        CAST(strftime('%w', date) AS INTEGER) AS weekday_idx,
        COUNT(*) AS bookings,
        SUM(guests) AS guests
      FROM reservations
      WHERE restaurant_id = ? AND date >= ? AND date <= ? AND status != 'CANCELLED'
      GROUP BY weekday_idx
      ORDER BY bookings DESC
    `
    )
    .all(restaurantId, fromDate, toDate);

  const busiestWeekdays = weekdayRows.map((r) => ({
    weekdayIndex: Number(r.weekday_idx),
    weekday: WEEKDAY_NAMES[Number(r.weekday_idx)] || 'Unknown',
    bookings: Number(r.bookings || 0),
    guests: Number(r.guests || 0),
  }));

  const busiestDates = sqlite
    .prepare(
      `
      SELECT
        date,
        COUNT(*) AS bookings,
        SUM(guests) AS guests
      FROM reservations
      WHERE restaurant_id = ? AND date >= ? AND date <= ? AND status != 'CANCELLED'
      GROUP BY date
      ORDER BY bookings DESC, guests DESC
      LIMIT 5
    `
    )
    .all(restaurantId, fromDate, toDate)
    .map((r) => ({
      date: r.date,
      bookings: Number(r.bookings || 0),
      guests: Number(r.guests || 0),
    }));

  const heatmapRows = sqlite
    .prepare(
      `
      SELECT
        CAST(strftime('%w', date) AS INTEGER) AS weekday_idx,
        CAST(substr(start_time, 1, 2) AS INTEGER) AS hour_num,
        COUNT(*) AS bookings
      FROM reservations
      WHERE restaurant_id = ? AND date >= ? AND date <= ? AND status != 'CANCELLED'
      GROUP BY weekday_idx, hour_num
    `
    )
    .all(restaurantId, fromDate, toDate);

  const heatmapLookup = new Map();
  let heatmapMax = 0;
  for (const r of heatmapRows) {
    const key = `${r.weekday_idx}-${r.hour_num}`;
    const val = Number(r.bookings || 0);
    heatmapLookup.set(key, val);
    if (val > heatmapMax) heatmapMax = val;
  }

  const orderedWeekdays = [1, 2, 3, 4, 5, 6, 0]; // Mon -> Sun
  const heatmap = {
    hours: OPERATING_HOURS.map((h) => ({ hour: h, label: formatHourLabel(h) })),
    maxCount: heatmapMax,
    rows: orderedWeekdays.map((wIdx) => ({
      weekdayIndex: wIdx,
      weekday: WEEKDAY_NAMES[wIdx].slice(0, 3),
      cells: OPERATING_HOURS.map((h) => ({
        hour: h,
        count: heatmapLookup.get(`${wIdx}-${h}`) || 0,
      })),
    })),
  };

  // 6. Revenue Analytics (strictly from successful payment transactions, permission-gated)
  let revenue;
  const authorizedForFinancials = canAccessFinancials(role);
  if (!authorizedForFinancials) {
    revenue = {
      authorized: false,
      revenueAvailable: false,
      restrictedReason:
        'Financial revenue data is restricted to Owner or Manager permissions.',
    };
  } else {
    const payCountRow = sqlite
      .prepare('SELECT COUNT(*) AS cnt FROM payments WHERE restaurant_id = ?')
      .get(restaurantId);

    if (Number(payCountRow?.cnt || 0) === 0) {
      revenue = {
        authorized: true,
        revenueAvailable: false,
        unavailableReason:
          'Revenue unavailable: no payment gateway integration or payment transactions recorded yet.',
      };
    } else {
      const weekStart = addDaysIso(today, -6);
      const monthStart = `${range.year}-${String(range.month).padStart(2, '0')}-01`;
      const yearStart = `${range.year}-01-01`;

      const paySummary = sqlite
        .prepare(
          `
          SELECT
            currency,
            SUM(CASE WHEN status = 'SUCCEEDED' THEN amount_cents ELSE 0 END) AS range_succeeded_cents,
            SUM(CASE WHEN status = 'SUCCEEDED' THEN 1 ELSE 0 END) AS successful_payments,
            SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pending_payments,
            SUM(CASE WHEN status = 'REFUNDED' OR refunded_amount_cents > 0 THEN 1 ELSE 0 END) AS refunds_count,
            SUM(CASE WHEN status = 'REFUNDED' THEN amount_cents ELSE refunded_amount_cents END) AS refunds_cents
          FROM payments
          WHERE restaurant_id = ? AND substr(paid_at, 1, 10) >= ? AND substr(paid_at, 1, 10) <= ?
        `
        )
        .get(restaurantId, fromDate, toDate);

      const periodTotals = sqlite
        .prepare(
          `
          SELECT
            SUM(CASE WHEN status = 'SUCCEEDED' AND substr(paid_at, 1, 10) = ? THEN amount_cents ELSE 0 END) AS daily_cents,
            SUM(CASE WHEN status = 'SUCCEEDED' AND substr(paid_at, 1, 10) >= ? AND substr(paid_at, 1, 10) <= ? THEN amount_cents ELSE 0 END) AS weekly_cents,
            SUM(CASE WHEN status = 'SUCCEEDED' AND substr(paid_at, 1, 10) >= ? AND substr(paid_at, 1, 10) <= ? THEN amount_cents ELSE 0 END) AS monthly_cents,
            SUM(CASE WHEN status = 'SUCCEEDED' AND substr(paid_at, 1, 10) >= ? AND substr(paid_at, 1, 10) <= ? THEN amount_cents ELSE 0 END) AS yearly_cents
          FROM payments
          WHERE restaurant_id = ?
        `
        )
        .get(today, weekStart, today, monthStart, today, yearStart, today, restaurantId);

      const dailyRevRows = sqlite
        .prepare(
          `
          SELECT
            substr(paid_at, 1, 10) AS date,
            SUM(amount_cents) AS cents,
            COUNT(*) AS transactions
          FROM payments
          WHERE restaurant_id = ? AND status = 'SUCCEEDED'
            AND substr(paid_at, 1, 10) >= ? AND substr(paid_at, 1, 10) <= ?
          GROUP BY date
          ORDER BY date ASC
        `
        )
        .all(restaurantId, fromDate, toDate);

      const monthlyRevRows = sqlite
        .prepare(
          `
          SELECT
            substr(paid_at, 1, 7) AS month,
            SUM(amount_cents) AS cents,
            COUNT(*) AS transactions
          FROM payments
          WHERE restaurant_id = ? AND status = 'SUCCEEDED'
            AND substr(paid_at, 1, 10) >= ? AND substr(paid_at, 1, 10) <= ?
          GROUP BY month
          ORDER BY month ASC
        `
        )
        .all(restaurantId, yearStart, today);

      const methodRows = sqlite
        .prepare(
          `
          SELECT
            payment_method,
            SUM(amount_cents) AS cents,
            COUNT(*) AS transactions
          FROM payments
          WHERE restaurant_id = ? AND status = 'SUCCEEDED'
            AND substr(paid_at, 1, 10) >= ? AND substr(paid_at, 1, 10) <= ?
          GROUP BY payment_method
          ORDER BY cents DESC
        `
        )
        .all(restaurantId, fromDate, toDate);

      const weekdayRevRows = sqlite
        .prepare(
          `
          SELECT
            CAST(strftime('%w', substr(paid_at, 1, 10)) AS INTEGER) AS weekday_idx,
            SUM(amount_cents) AS cents,
            COUNT(*) AS transactions
          FROM payments
          WHERE restaurant_id = ? AND status = 'SUCCEEDED'
            AND substr(paid_at, 1, 10) >= ? AND substr(paid_at, 1, 10) <= ?
          GROUP BY weekday_idx
          ORDER BY weekday_idx ASC
        `
        )
        .all(restaurantId, fromDate, toDate);

      revenue = {
        authorized: true,
        revenueAvailable: true,
        currency: paySummary?.currency || 'USD',
        totalRevenue: round2(Number(paySummary?.range_succeeded_cents || 0) / 100),
        dailyRevenue: round2(Number(periodTotals?.daily_cents || 0) / 100),
        weeklyRevenue: round2(Number(periodTotals?.weekly_cents || 0) / 100),
        monthlyRevenue: round2(Number(periodTotals?.monthly_cents || 0) / 100),
        yearlyRevenue: round2(Number(periodTotals?.yearly_cents || 0) / 100),
        successfulPayments: Number(paySummary?.successful_payments || 0),
        pendingPayments: Number(paySummary?.pending_payments || 0),
        refundsCount: Number(paySummary?.refunds_count || 0),
        refundsTotal: round2(Number(paySummary?.refunds_cents || 0) / 100),
        dailyTrends: dailyRevRows.map((r) => ({
          date: r.date,
          revenue: round2(Number(r.cents || 0) / 100),
          transactions: Number(r.transactions || 0),
        })),
        monthlyComparison: monthlyRevRows.map((r) => ({
          month: r.month,
          revenue: round2(Number(r.cents || 0) / 100),
          transactions: Number(r.transactions || 0),
        })),
        byPaymentMethod: methodRows.map((r) => ({
          method: r.payment_method,
          revenue: round2(Number(r.cents || 0) / 100),
          transactions: Number(r.transactions || 0),
        })),
        byWeekday: orderedWeekdays.map((wIdx) => {
          const match = weekdayRevRows.find((r) => Number(r.weekday_idx) === wIdx);
          return {
            weekdayIndex: wIdx,
            weekday: WEEKDAY_NAMES[wIdx].slice(0, 3),
            revenue: round2(Number(match?.cents || 0) / 100),
            transactions: Number(match?.transactions || 0),
          };
        }),
      };
    }
  }

  return {
    restaurantId,
    timeZone,
    range: {
      preset: range.preset,
      startDate: fromDate,
      endDate: toDate,
      daysInRange,
    },
    overview: {
      totalReservations,
      todaysReservations: Number(todaysResRow?.count || 0),
      confirmedReservations,
      completedReservations,
      cancelledReservations,
      noShowReservations,
      totalRevenue: revenue.revenueAvailable ? revenue.totalRevenue : null,
      revenueAvailable: revenue.revenueAvailable,
      availableTables,
      occupiedTables,
      occupancyRate,
    },
    revenue,
    reservations: {
      total: totalReservations,
      confirmed: confirmedReservations,
      completed: completedReservations,
      cancelled: cancelledReservations,
      noShow: noShowReservations,
      seated: Number(resSummary?.seated || 0),
      waitlisted: Number(resSummary?.waitlisted || 0),
      averageGuests: round1(resSummary?.avg_guests || 0),
      onlineCount: Number(resSummary?.online_count || 0),
      staffCount: Number(resSummary?.staff_count || 0),
      trends: reservationTrends,
    },
    occupancy: {
      totalTables,
      availableTables,
      reservedTables,
      occupiedTables,
      cleaningTables,
      occupancyPercentage: occupancyRate,
      averageUtilization: averageTableUtilization,
      tableUsage,
    },
    peakHours: {
      hourlyDistribution: fullHourSeries,
      popularHours,
      lowDemandHours,
      busiestWeekdays,
      busiestDates,
      popularSlots: slotRows.map((r) => ({
        slot: r.slot,
        bookings: Number(r.bookings || 0),
        guests: Number(r.guests || 0),
      })),
      heatmap,
    },
    cancellationsAndNoShows: {
      cancellationCount: cancelledReservations,
      cancellationRate,
      noShowCount: noShowReservations,
      noShowRate,
      eligibleForNoShowCount: eligibleNoShowCount,
      reasons: cancelReasonRows.map((r) => ({
        reason: r.reason,
        count: Number(r.count || 0),
      })),
      trends: reservationTrends.map((t) => ({
        date: t.date,
        cancelled: t.cancelled,
        noShow: t.noShow,
      })),
    },
  };
}
