import {
  canAccessFinancials,
  getRestaurantAnalytics,
} from './analyticsService.js';

function escapePdfText(text = '') {
  return String(text)
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function buildValidPdfBuffer(title, lines) {
  const linesPerPage = 44;
  const pages = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push([title]);

  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  const fontRegularId = addObj(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  );
  const fontBoldId = addObj(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'
  );

  const pageIds = [];
  const pagesPlaceholderId = addObj(''); // filled after creating pages

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const chunk = pages[pIdx];
    const commands = ['BT'];
    let y = 760;

    if (pIdx === 0) {
      commands.push(`/F2 14 Tf 48 ${y} Td (${escapePdfText(title)}) Tj`);
      y -= 24;
    }

    commands.push(`/F1 9.5 Tf`);
    let firstLine = pIdx > 0;
    if (pIdx === 0) {
      commands.push(`0 -24 Td`);
    }
    for (let idx = 0; idx < chunk.length; idx++) {
      const lineText = escapePdfText(chunk[idx]);
      if (firstLine) {
        commands.push(`48 ${y} Td (${lineText}) Tj`);
        firstLine = false;
      } else {
        commands.push(`0 -15 Td (${lineText}) Tj`);
      }
      y -= 15;
    }
    commands.push('ET');

    const streamContent = commands.join('\n');
    const contentId = addObj(
      `<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream`
    );

    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesPlaceholderId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[pagesPlaceholderId - 1] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  const catalogId = addObj(
    `<< /Type /Catalog /Pages ${pagesPlaceholderId} 0 R >>`
  );

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}

function escapeXml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildWorksheetXml(name, rows) {
  const safeName = escapeXml(name.slice(0, 31));
  const rowXml = rows
    .map((cells, rowIdx) => {
      const styleAttr = rowIdx === 0 ? ' ss:StyleID="Header"' : '';
      const cellXml = cells
        .map((cell) => {
          const isNum = typeof cell === 'number' && Number.isFinite(cell);
          const type = isNum ? 'Number' : 'String';
          return `<Cell${styleAttr}><Data ss:Type="${type}">${escapeXml(
            cell === null || cell === undefined ? '' : String(cell)
          )}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cellXml}</Row>`;
    })
    .join('');

  return `<Worksheet ss:Name="${safeName}"><Table>${rowXml}</Table></Worksheet>`;
}

function buildExcelWorkbookBuffer(sheets) {
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<?mso-application progid="Excel.Sheet"?>',
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">',
    '<Styles><Style ss:ID="Header"><Font ss:Bold="1"/><Interior ss:Color="#F1F5F9" ss:Pattern="Solid"/></Style></Styles>',
    ...sheets.map((s) => buildWorksheetXml(s.name, s.rows)),
    '</Workbook>',
  ].join('');
  return Buffer.from(xml, 'utf8');
}

export function generateAnalyticsReport({
  db,
  restaurantId = 'rest-default',
  restaurantName = 'SmartSeat Bistro',
  reportType = 'full-analytics',
  format = 'pdf',
  preset = 'last_30_days',
  startDate = '',
  endDate = '',
  timeZone = 'Asia/Kolkata',
  role = 'OWNER',
  nowMs = Date.now(),
}) {
  if (reportType === 'monthly-revenue' && !canAccessFinancials(role)) {
    return {
      ok: false,
      statusCode: 403,
      error:
        'Access denied: financial revenue reports require Owner or Manager permission.',
    };
  }

  const analytics = getRestaurantAnalytics({
    db,
    restaurantId,
    preset,
    startDate,
    endDate,
    timeZone,
    role,
    nowMs,
  });

  const { range, overview, revenue, reservations, occupancy, peakHours, cancellationsAndNoShows } =
    analytics;
  const dateLabel = `${range.startDate} to ${range.endDate}`;

  if (format === 'excel') {
    const sheets = [];

    if (reportType === 'daily-reservations') {
      sheets.push({
        name: 'Daily Reservations',
        rows: [
          ['Date', 'Total Bookings', 'Confirmed', 'Completed', 'Cancelled', 'No-Show', 'Total Guests'],
          ...reservations.trends.map((t) => [
            t.date,
            t.total,
            t.confirmed,
            t.completed,
            t.cancelled,
            t.noShow,
            t.guests,
          ]),
        ],
      });
    } else if (reportType === 'monthly-revenue') {
      const revRows = revenue.revenueAvailable
        ? revenue.monthlyComparison.map((m) => [m.month, m.revenue, m.transactions])
        : [['Unavailable', revenue.unavailableReason || 'No payment transactions', 0]];
      sheets.push({
        name: 'Monthly Revenue',
        rows: [['Month', `Revenue (${revenue.currency || 'USD'})`, 'Transactions'], ...revRows],
      });
    } else if (reportType === 'table-occupancy') {
      sheets.push({
        name: 'Table Occupancy',
        rows: [
          ['Table', 'Capacity', 'Zone', 'Current Status', 'Bookings', 'Guests', 'Booked Minutes', 'Utilization %'],
          ...occupancy.tableUsage.map((t) => [
            t.tableNumber,
            t.capacity,
            t.zone,
            t.status,
            t.bookings,
            t.totalGuests,
            t.bookedMinutes,
            t.utilizationRate,
          ]),
        ],
      });
    } else {
      // Full workbook
      const overviewRows = [
        ['Metric', 'Value'],
        ['Restaurant', restaurantName],
        ['Date Range', dateLabel],
        ['Total Reservations', overview.totalReservations],
        ["Today's Reservations", overview.todaysReservations],
        ['Confirmed Reservations', overview.confirmedReservations],
        ['Completed Reservations', overview.completedReservations],
        ['Cancelled Reservations', overview.cancelledReservations],
        ['No-Show Reservations', overview.noShowReservations],
        ['Cancellation Rate %', cancellationsAndNoShows.cancellationRate],
        ['No-Show Rate %', cancellationsAndNoShows.noShowRate],
        ['Average Guests / Booking', reservations.averageGuests],
        ['Total Tables', occupancy.totalTables],
        ['Available Tables', occupancy.availableTables],
        ['Occupied Tables', occupancy.occupiedTables],
        ['Live Occupancy %', occupancy.occupancyPercentage],
        ['Avg Table Utilization %', occupancy.averageUtilization],
      ];
      if (canAccessFinancials(role)) {
        overviewRows.push([
          'Total Revenue',
          revenue.revenueAvailable
            ? `${revenue.currency} ${revenue.totalRevenue}`
            : 'Unavailable (no payment integration)',
        ]);
      }

      sheets.push({ name: 'Overview', rows: overviewRows });
      sheets.push({
        name: 'Daily Reservations',
        rows: [
          ['Date', 'Total', 'Confirmed', 'Completed', 'Cancelled', 'No-Show', 'Guests'],
          ...reservations.trends.map((t) => [
            t.date,
            t.total,
            t.confirmed,
            t.completed,
            t.cancelled,
            t.noShow,
            t.guests,
          ]),
        ],
      });
      sheets.push({
        name: 'Table Occupancy',
        rows: [
          ['Table', 'Capacity', 'Zone', 'Status', 'Bookings', 'Guests', 'Booked Mins', 'Utilization %'],
          ...occupancy.tableUsage.map((t) => [
            t.tableNumber,
            t.capacity,
            t.zone,
            t.status,
            t.bookings,
            t.totalGuests,
            t.bookedMinutes,
            t.utilizationRate,
          ]),
        ],
      });
      if (canAccessFinancials(role)) {
        sheets.push({
          name: 'Monthly Revenue',
          rows: [
            ['Month', 'Revenue', 'Transactions'],
            ...(revenue.revenueAvailable
              ? revenue.monthlyComparison.map((m) => [m.month, m.revenue, m.transactions])
              : [['Unavailable', 0, 0]]),
          ],
        });
      }
    }

    return {
      ok: true,
      contentType: 'application/vnd.ms-excel; charset=utf-8',
      filename: `smartseat-${reportType}-${range.startDate}-to-${range.endDate}.xls`,
      buffer: buildExcelWorkbookBuffer(sheets),
    };
  }

  // PDF generation
  const title = `${restaurantName} — ${reportType.replaceAll('-', ' ').toUpperCase()}`;
  const lines = [
    `Restaurant ID: ${restaurantId}   |   Period: ${dateLabel}   |   Timezone: ${timeZone}`,
    `Generated: ${new Date(nowMs).toISOString()}`,
    '------------------------------------------------------------------------',
  ];

  if (reportType === 'daily-reservations') {
    lines.push('DAILY RESERVATION REPORT');
    lines.push('Date         Total   Confirmed  Completed  Cancelled  NoShow  Guests');
    for (const t of reservations.trends) {
      lines.push(
        `${t.date}   ${String(t.total).padEnd(7)} ${String(t.confirmed).padEnd(10)} ${String(t.completed).padEnd(10)} ${String(t.cancelled).padEnd(10)} ${String(t.noShow).padEnd(7)} ${t.guests}`
      );
    }
    if (reservations.trends.length === 0) {
      lines.push('No reservation records found in the selected date range.');
    }
  } else if (reportType === 'monthly-revenue') {
    lines.push('MONTHLY REVENUE REPORT');
    if (!revenue.revenueAvailable) {
      lines.push(revenue.unavailableReason || 'Revenue data unavailable.');
    } else {
      lines.push(`Currency: ${revenue.currency}   |   Total Period Revenue: ${revenue.totalRevenue}`);
      lines.push(`Daily: ${revenue.dailyRevenue}  |  Weekly: ${revenue.weeklyRevenue}  |  Monthly: ${revenue.monthlyRevenue}  |  Yearly: ${revenue.yearlyRevenue}`);
      lines.push(`Successful Payments: ${revenue.successfulPayments}  |  Pending: ${revenue.pendingPayments}  |  Refunds: ${revenue.refundsTotal}`);
      lines.push('');
      lines.push('Month      Revenue       Transactions');
      for (const m of revenue.monthlyComparison) {
        lines.push(`${m.month}    ${String(m.revenue).padEnd(13)} ${m.transactions}`);
      }
    }
  } else if (reportType === 'table-occupancy') {
    lines.push('TABLE OCCUPANCY REPORT');
    lines.push(
      `Tables: ${occupancy.totalTables} | Available: ${occupancy.availableTables} | Reserved: ${occupancy.reservedTables} | Occupied: ${occupancy.occupiedTables} | Avg Utilization: ${occupancy.averageUtilization}%`
    );
    lines.push('');
    lines.push('Table   Cap  Zone             Status      Bookings  Guests  Util%');
    for (const t of occupancy.tableUsage) {
      lines.push(
        `${String(t.tableNumber).padEnd(7)} ${String(t.capacity).padEnd(4)} ${String(t.zone).padEnd(16)} ${String(t.status).padEnd(11)} ${String(t.bookings).padEnd(9)} ${String(t.totalGuests).padEnd(7)} ${t.utilizationRate}%`
      );
    }
  } else {
    lines.push('ANALYTICS OVERVIEW');
    lines.push(
      `Total Reservations: ${overview.totalReservations}  |  Today: ${overview.todaysReservations}  |  Confirmed: ${overview.confirmedReservations}`
    );
    lines.push(
      `Completed: ${overview.completedReservations}  |  Cancelled: ${overview.cancelledReservations} (${cancellationsAndNoShows.cancellationRate}%)  |  No-Show: ${overview.noShowReservations} (${cancellationsAndNoShows.noShowRate}%)`
    );
    lines.push(
      `Tables: ${occupancy.totalTables}  |  Available: ${overview.availableTables}  |  Occupied: ${overview.occupiedTables}  |  Occupancy Rate: ${overview.occupancyRate}%`
    );
    lines.push(
      `Avg Guests/Booking: ${reservations.averageGuests}  |  Online: ${reservations.onlineCount}  |  Staff: ${reservations.staffCount}`
    );
    if (canAccessFinancials(role)) {
      lines.push(
        revenue.revenueAvailable
          ? `Revenue (${revenue.currency}): Total ${revenue.totalRevenue} | Daily ${revenue.dailyRevenue} | Monthly ${revenue.monthlyRevenue} | Yearly ${revenue.yearlyRevenue}`
          : `Revenue: Unavailable (${revenue.unavailableReason || 'No payment integration'})`
      );
    }
    lines.push('');
    lines.push('PEAK HOURS & BUSIEST WEEKDAYS');
    lines.push(
      `Top Hours: ${peakHours.popularHours.map((h) => `${h.label} (${h.bookings})`).join(', ') || 'None'}`
    );
    lines.push(
      `Busiest Weekdays: ${peakHours.busiestWeekdays.slice(0, 4).map((w) => `${w.weekday} (${w.bookings})`).join(', ') || 'None'}`
    );
    lines.push('');
    lines.push('TABLE-WISE USAGE');
    lines.push('Table   Cap  Zone             Bookings  Guests  Utilization');
    for (const t of occupancy.tableUsage) {
      lines.push(
        `${String(t.tableNumber).padEnd(7)} ${String(t.capacity).padEnd(4)} ${String(t.zone).padEnd(16)} ${String(t.bookings).padEnd(9)} ${String(t.totalGuests).padEnd(7)} ${t.utilizationRate}%`
      );
    }
  }

  return {
    ok: true,
    contentType: 'application/pdf',
    filename: `smartseat-${reportType}-${range.startDate}-to-${range.endDate}.pdf`,
    buffer: buildValidPdfBuffer(title, lines),
  };
}
