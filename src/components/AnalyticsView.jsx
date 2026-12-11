import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Armchair,
  Ban,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  FileSpreadsheet,
  FileText,
  Flame,
  Loader2,
  Lock,
  TrendingUp,
  UserX,
  Users,
} from 'lucide-react';
import {
  downloadAnalyticsReport,
  fetchAnalytics,
} from '../services/notificationApi';
import {
  DonutBreakdownChart,
  PeakHoursHeatmap,
  TrendBarChart,
} from './AnalyticsCharts';

const DATE_PRESETS = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'last_7_days', label: 'Last 7 Days' },
  { id: 'last_30_days', label: 'Last 30 Days' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'this_year', label: 'This Year' },
  { id: 'custom', label: 'Custom Range' },
];

function formatMoney(amount, currency = 'USD') {
  if (amount === null || amount === undefined) return 'Unavailable';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `$${Number(amount).toFixed(2)}`;
  }
}

export function AnalyticsView({
  restaurantTimezone = 'Asia/Kolkata',
  syncVersion = 0,
  onToast,
}) {
  const [preset, setPreset] = useState('last_30_days');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [staffRole, setStaffRole] = useState('OWNER'); // OWNER | HOST (for financial permission check)

  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState('');

  useEffect(() => {
    let active = true;
    fetchAnalytics({
      preset,
      startDate: preset === 'custom' ? customStart : '',
      endDate: preset === 'custom' ? customEnd : '',
      timeZone: restaurantTimezone,
      role: staffRole,
    }).then((res) => {
      if (!active) return;
      setLoading(false);
      if (!res?.ok || !res.analytics) {
        setError(res?.error || 'Could not load analytics from backend database.');
        return;
      }
      setError('');
      setAnalytics(res.analytics);
    });
    return () => {
      active = false;
    };
  }, [preset, customStart, customEnd, restaurantTimezone, staffRole, syncVersion]);

  async function handleExport(reportType, format) {
    const key = `${reportType}-${format}`;
    setExporting(key);
    const res = await downloadAnalyticsReport({
      reportType,
      format,
      preset,
      startDate: preset === 'custom' ? customStart : '',
      endDate: preset === 'custom' ? customEnd : '',
      timeZone: restaurantTimezone,
      role: staffRole,
    });
    setExporting('');

    if (!res?.ok) {
      onToast?.(res?.error || 'Report export failed.', 'error');
      return;
    }
    onToast?.(`Downloaded ${res.filename}`);
  }

  const ov = analytics?.overview;
  const rev = analytics?.revenue;
  const resStats = analytics?.reservations;
  const occ = analytics?.occupancy;
  const peak = analytics?.peakHours;
  const cancelStats = analytics?.cancellationsAndNoShows;

  const overviewCards = ov
    ? [
        {
          label: 'Total Reservations',
          value: ov.totalReservations,
          sub: `${analytics.range.startDate} → ${analytics.range.endDate}`,
          icon: CalendarCheck,
          tone: 'bg-slate-100 text-slate-700',
        },
        {
          label: "Today's Reservations",
          value: ov.todaysReservations,
          sub: 'Active non-cancelled today',
          icon: Calendar,
          tone: 'bg-indigo-50 text-indigo-600',
        },
        {
          label: 'Confirmed',
          value: ov.confirmedReservations,
          sub: 'Upcoming in selected range',
          icon: Clock,
          tone: 'bg-amber-50 text-amber-600',
        },
        {
          label: 'Completed',
          value: ov.completedReservations,
          sub: 'Checked out & served',
          icon: CheckCircle2,
          tone: 'bg-emerald-50 text-emerald-600',
        },
        {
          label: 'Cancelled',
          value: ov.cancelledReservations,
          sub: `${cancelStats.cancellationRate}% cancellation rate`,
          icon: Ban,
          tone: 'bg-rose-50 text-rose-600',
        },
        {
          label: 'No-Show',
          value: ov.noShowReservations,
          sub: `${cancelStats.noShowRate}% of eligible bookings`,
          icon: UserX,
          tone: 'bg-orange-50 text-orange-600',
        },
        {
          label: 'Total Revenue',
          value: !rev?.authorized
            ? 'Restricted'
            : rev?.revenueAvailable
              ? formatMoney(ov.totalRevenue, rev.currency)
              : 'Unavailable',
          sub: !rev?.authorized
            ? 'Owner/Manager access only'
            : rev?.revenueAvailable
              ? `${rev.successfulPayments} successful payment(s)`
              : 'No payment integration active',
          icon: DollarSign,
          tone: 'bg-emerald-50 text-emerald-700',
        },
        {
          label: 'Available Tables',
          value: ov.availableTables,
          sub: `Of ${occ.totalTables} total tables`,
          icon: Armchair,
          tone: 'bg-emerald-50 text-emerald-600',
        },
        {
          label: 'Occupied Tables',
          value: ov.occupiedTables,
          sub: `${occ.reservedTables} reserved · ${occ.cleaningTables} cleaning`,
          icon: Users,
          tone: 'bg-rose-50 text-rose-600',
        },
        {
          label: 'Occupancy Rate',
          value: `${ov.occupancyRate}%`,
          sub: `Avg utilization: ${occ.averageUtilization}%`,
          icon: TrendingUp,
          tone: 'bg-amber-50 text-amber-600',
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Filter, Role Permission, and Export Header */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Restaurant Analytics &amp; Reports
            </h2>
            <p className="text-xs text-slate-500">
              Live SQL database aggregations · Timezone: {restaurantTimezone}
            </p>
          </div>

          {/* Role Permission Selector (no Admin login/dashboard) */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">
              Staff View Role:
            </span>
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setStaffRole('OWNER')}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                  staffRole === 'OWNER'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Owner / Manager
              </button>
              <button
                type="button"
                onClick={() => setStaffRole('HOST')}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                  staffRole === 'HOST'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Host Staff
              </button>
            </div>
          </div>
        </div>

        {/* Date Preset Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {DATE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                preset === p.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {p.label}
            </button>
          ))}

          {preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                aria-label="Custom start date"
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                aria-label="Custom end date"
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800"
              />
            </div>
          )}
        </div>

        {/* Export Reports Bar */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <span className="mr-1 text-xs font-semibold text-slate-500">
            Export Reports:
          </span>

          <button
            type="button"
            disabled={Boolean(exporting) || loading}
            onClick={() => handleExport('full-analytics', 'pdf')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <FileText className="h-3.5 w-3.5 text-amber-400" />
            Download PDF
          </button>

          <button
            type="button"
            disabled={Boolean(exporting) || loading}
            onClick={() => handleExport('full-analytics', 'excel')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            Export Excel
          </button>

          <button
            type="button"
            disabled={Boolean(exporting) || loading}
            onClick={() => handleExport('daily-reservations', 'excel')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            Daily Reservations
          </button>

          <button
            type="button"
            disabled={Boolean(exporting) || loading}
            onClick={() => handleExport('table-occupancy', 'excel')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            Table Occupancy
          </button>

          <button
            type="button"
            disabled={Boolean(exporting) || loading}
            onClick={() => handleExport('monthly-revenue', 'pdf')}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold disabled:opacity-60 ${
              staffRole === 'HOST'
                ? 'border-amber-200 bg-amber-50 text-amber-700'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {staffRole === 'HOST' ? (
              <Lock className="h-3.5 w-3.5" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Monthly Revenue PDF
          </button>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !analytics ? (
        <div className="flex h-56 items-center justify-center rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-600">
            <Loader2 className="h-5 w-5 animate-spin text-amber-600" />
            Calculating analytics from database...
          </div>
        </div>
      ) : analytics ? (
        <>
          {/* 1. Analytics Overview KPI Grid */}
          <section
            aria-label="Analytics overview"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
          >
            {overviewCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="flex items-start justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500">
                      {card.label}
                    </p>
                    <p
                      className={`mt-1.5 truncate font-bold tracking-tight text-slate-900 ${
                        card.value === 'Unavailable' || card.value === 'Restricted'
                          ? 'text-lg leading-8'
                          : 'text-2xl'
                      }`}
                    >
                      {card.value}
                    </p>
                    <p className="mt-1 truncate text-[11px] text-slate-500">
                      {card.sub}
                    </p>
                  </div>
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${card.tone}`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
              );
            })}
          </section>

          {/* 2. Revenue Analytics */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Revenue Analytics
                </h3>
                <p className="text-xs text-slate-500">
                  Calculated strictly from successful payment transactions
                </p>
              </div>
              {rev.authorized && rev.revenueAvailable && (
                <div className="flex flex-wrap gap-3 text-xs font-semibold text-slate-600">
                  <span>Successful: {rev.successfulPayments}</span>
                  <span>Pending: {rev.pendingPayments}</span>
                  <span>
                    Refunds: {formatMoney(rev.refundsTotal, rev.currency)} ({rev.refundsCount})
                  </span>
                </div>
              )}
            </div>

            {!rev.authorized ? (
              <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-900">
                <Lock className="h-4 w-4 shrink-0 text-amber-600" />
                <span>{rev.restrictedReason}</span>
              </div>
            ) : !rev.revenueAvailable ? (
              <div className="flex items-start gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 text-xs text-slate-600">
                <DollarSign className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <div>
                  <p className="font-semibold text-slate-800">
                    Revenue Data Unavailable
                  </p>
                  <p className="mt-0.5">{rev.unavailableReason}</p>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-medium text-slate-500">
                      Daily Revenue
                    </p>
                    <p className="mt-1 text-lg font-bold text-slate-900">
                      {formatMoney(rev.dailyRevenue, rev.currency)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-medium text-slate-500">
                      Weekly Revenue
                    </p>
                    <p className="mt-1 text-lg font-bold text-slate-900">
                      {formatMoney(rev.weeklyRevenue, rev.currency)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-medium text-slate-500">
                      Monthly Revenue
                    </p>
                    <p className="mt-1 text-lg font-bold text-slate-900">
                      {formatMoney(rev.monthlyRevenue, rev.currency)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-[11px] font-medium text-slate-500">
                      Yearly Revenue
                    </p>
                    <p className="mt-1 text-lg font-bold text-slate-900">
                      {formatMoney(rev.yearlyRevenue, rev.currency)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div>
                    <p className="mb-2 text-xs font-bold text-slate-700">
                      Daily Revenue Trend
                    </p>
                    <TrendBarChart
                      data={rev.dailyTrends}
                      xKey="date"
                      series={[
                        { key: 'revenue', label: 'Revenue', color: '#10b981' },
                      ]}
                      valueFormatter={(v) => formatMoney(v, rev.currency)}
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-bold text-slate-700">
                      Monthly Revenue Comparison
                    </p>
                    <TrendBarChart
                      data={rev.monthlyComparison}
                      xKey="month"
                      series={[
                        { key: 'revenue', label: 'Monthly Revenue', color: '#0f172a' },
                      ]}
                      valueFormatter={(v) => formatMoney(v, rev.currency)}
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-bold text-slate-700">
                      Revenue by Payment Method
                    </p>
                    <DonutBreakdownChart
                      items={rev.byPaymentMethod}
                      labelKey="method"
                      valueKey="revenue"
                      valueFormatter={(v) => formatMoney(v, rev.currency)}
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-bold text-slate-700">
                      Revenue by Weekday
                    </p>
                    <TrendBarChart
                      data={rev.byWeekday}
                      xKey="weekday"
                      series={[
                        { key: 'revenue', label: 'Revenue', color: '#f59e0b' },
                      ]}
                      valueFormatter={(v) => formatMoney(v, rev.currency)}
                    />
                  </div>
                </div>
              </>
            )}
          </section>

          {/* 3. Reservation Analytics & 6. Cancellation / No-Show */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Reservation Trends
                  </h3>
                  <p className="text-xs text-slate-500">
                    Avg party size: {resStats.averageGuests} guests · Online:{' '}
                    {resStats.onlineCount} · Staff: {resStats.staffCount}
                  </p>
                </div>
              </div>

              <TrendBarChart
                data={resStats.trends}
                xKey="date"
                series={[
                  { key: 'completed', label: 'Completed', color: '#10b981' },
                  { key: 'confirmed', label: 'Confirmed', color: '#f59e0b' },
                  { key: 'cancelled', label: 'Cancelled', color: '#f43f5e' },
                  { key: 'noShow', label: 'No-Show', color: '#fb923c' },
                ]}
              />
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Cancellation &amp; No-Show Analytics
                </h3>
                <p className="text-xs text-slate-500">
                  No-show % excludes future bookings ({cancelStats.eligibleForNoShowCount}{' '}
                  eligible past/current bookings)
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-rose-100 bg-rose-50/50 p-3">
                  <p className="text-xs font-medium text-rose-700">
                    Cancellations
                  </p>
                  <p className="mt-1 text-xl font-bold text-slate-900">
                    {cancelStats.cancellationCount}{' '}
                    <span className="text-sm font-semibold text-rose-600">
                      ({cancelStats.cancellationRate}%)
                    </span>
                  </p>
                </div>
                <div className="rounded-xl border border-orange-100 bg-orange-50/50 p-3">
                  <p className="text-xs font-medium text-orange-700">
                    No-Shows
                  </p>
                  <p className="mt-1 text-xl font-bold text-slate-900">
                    {cancelStats.noShowCount}{' '}
                    <span className="text-sm font-semibold text-orange-600">
                      ({cancelStats.noShowRate}%)
                    </span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <p className="mb-2 text-xs font-bold text-slate-700">
                    Cancellation Reasons
                  </p>
                  {cancelStats.reasons.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
                      No cancellations recorded in this range.
                    </p>
                  ) : (
                    <ul className="space-y-1.5 text-xs">
                      {cancelStats.reasons.map((item) => (
                        <li
                          key={item.reason}
                          className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
                        >
                          <span className="truncate font-medium text-slate-700">
                            {item.reason}
                          </span>
                          <span className="font-bold text-slate-900">
                            {item.count}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <p className="mb-2 text-xs font-bold text-slate-700">
                    Cancellation &amp; No-Show Trend
                  </p>
                  <TrendBarChart
                    height={150}
                    data={cancelStats.trends}
                    xKey="date"
                    series={[
                      { key: 'cancelled', label: 'Cancelled', color: '#f43f5e' },
                      { key: 'noShow', label: 'No-Show', color: '#fb923c' },
                    ]}
                  />
                </div>
              </div>
            </section>
          </div>

          {/* 4. Table Occupancy & 5. Peak Hours Heatmap */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Table-Wise Usage &amp; Utilization
                  </h3>
                  <p className="text-xs text-slate-500">
                    Avg utilization across 12h daily service:{' '}
                    <strong>{occ.averageUtilization}%</strong>
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase">
                      <th className="py-2 pr-3">Table</th>
                      <th className="px-2 py-2">Zone</th>
                      <th className="px-2 py-2">Bookings</th>
                      <th className="px-2 py-2">Guests</th>
                      <th className="py-2 pl-2 text-right">Utilization</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {occ.tableUsage.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2 pr-3 font-semibold text-slate-900">
                          {t.tableNumber} ({t.capacity}p)
                        </td>
                        <td className="px-2 py-2 text-slate-500">{t.zone}</td>
                        <td className="px-2 py-2 font-medium text-slate-700">
                          {t.bookings}
                        </td>
                        <td className="px-2 py-2 text-slate-600">
                          {t.totalGuests}
                        </td>
                        <td className="py-2 pl-2 text-right">
                          <div className="inline-flex items-center gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-amber-500"
                                style={{ width: `${t.utilizationRate}%` }}
                              />
                            </div>
                            <span className="w-10 font-semibold text-slate-800">
                              {t.utilizationRate}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-amber-500" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Peak Hours &amp; Weekday Heatmap
                  </h3>
                  <p className="text-xs text-slate-500">
                    Historical booking density across dining hours
                  </p>
                </div>
              </div>

              <PeakHoursHeatmap heatmap={peak.heatmap} />

              <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 text-xs sm:grid-cols-2">
                <div>
                  <p className="font-bold text-slate-700">Top Hours &amp; Slots</p>
                  <p className="mt-1 text-slate-600">
                    Peak hours:{' '}
                    {peak.popularHours
                      .slice(0, 3)
                      .map((h) => `${h.label} (${h.bookings})`)
                      .join(', ') || 'None'}
                  </p>
                  <p className="mt-1 text-slate-600">
                    Top slots:{' '}
                    {peak.popularSlots
                      .slice(0, 2)
                      .map((s) => `${s.slot} (${s.bookings})`)
                      .join(', ') || 'None'}
                  </p>
                </div>
                <div>
                  <p className="font-bold text-slate-700">
                    Busiest Days &amp; Low Demand
                  </p>
                  <p className="mt-1 text-slate-600">
                    Busiest weekdays:{' '}
                    {peak.busiestWeekdays
                      .slice(0, 3)
                      .map((w) => `${w.weekday} (${w.bookings})`)
                      .join(', ') || 'None'}
                  </p>
                  <p className="mt-1 text-slate-600">
                    Low-demand hours:{' '}
                    {peak.lowDemandHours
                      .slice(0, 3)
                      .map((h) => h.label)
                      .join(', ')}
                  </p>
                </div>
              </div>
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
