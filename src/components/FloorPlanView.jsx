import { useState } from 'react';
import { Calendar, Clock, Plus, Sparkles, Users } from 'lucide-react';
import {
  DINING_ZONES,
  TABLE_STATUSES,
  TABLE_STATUS_STYLES,
} from '../data/seedData';
import { getTableCurrentReservation } from '../utils/tableAllocation';
import { formatTime12h } from '../utils/timeUtils';
import { TableStatusBadge } from './StatusBadge';

export function FloorPlanView({
  tables,
  reservations,
  onUpdateTableStatus,
  onBookTable,
}) {
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [zoneFilter, setZoneFilter] = useState('ALL');

  const filteredTables = tables.filter((t) => {
    const matchesStatus = statusFilter === 'ALL' || t.status === statusFilter;
    const matchesZone = zoneFilter === 'ALL' || t.zone === zoneFilter;
    return matchesStatus && matchesZone;
  });

  const zonesToRender =
    zoneFilter === 'ALL' ? DINING_ZONES : [zoneFilter];

  return (
    <div className="space-y-6">
      {/* Legend & Filter Bar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              statusFilter === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            All ({tables.length})
          </button>
          {TABLE_STATUSES.map((status) => {
            const style = TABLE_STATUS_STYLES[status];
            const count = tables.filter((t) => t.status === status).length;
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(active ? 'ALL' : status)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${style.dot}`} />
                {style.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="zone-filter"
            className="text-xs font-medium text-slate-500"
          >
            Dining Zone:
          </label>
          <select
            id="zone-filter"
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 focus:border-amber-500 focus:bg-white focus:outline-none"
          >
            <option value="ALL">All Zones</option>
            {DINING_ZONES.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Floor Plan Zones */}
      <div className="space-y-6">
        {zonesToRender.map((zone) => {
          const zoneTables = filteredTables.filter((t) => t.zone === zone);
          if (zoneTables.length === 0) return null;

          return (
            <section
              key={zone}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">{zone}</h2>
                  <p className="text-xs text-slate-500">
                    {zoneTables.length} tables ·{' '}
                    {zoneTables.reduce((s, t) => s + t.capacity, 0)} seats
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {zoneTables.map((table) => {
                  const style =
                    TABLE_STATUS_STYLES[table.status] ||
                    TABLE_STATUS_STYLES.AVAILABLE;
                  const activeRes = getTableCurrentReservation(
                    table.id,
                    reservations
                  );

                  return (
                    <div
                      key={table.id}
                      className={`flex flex-col justify-between rounded-2xl border p-4 transition-all ${style.cardBorder} ${style.cardBg}`}
                    >
                      {/* Header */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-lg font-bold text-slate-900">
                              {table.tableNumber}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                              <Users className="h-3 w-3 text-slate-500" />
                              {table.capacity}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {table.zone}
                          </p>
                        </div>

                        <TableStatusBadge status={table.status} />
                      </div>

                      {/* Visual Chair/Table Silhouette */}
                      <div className="my-4 flex items-center justify-center py-2">
                        <div className="relative flex flex-col items-center gap-1.5">
                          {/* Top chairs */}
                          <div className="flex gap-2">
                            {Array.from({
                              length: Math.ceil(table.capacity / 2),
                            }).map((_, idx) => (
                              <span
                                key={`top-${idx}`}
                                className={`h-2 w-5 rounded-full ${style.chairColor}`}
                              />
                            ))}
                          </div>
                          {/* Table surface */}
                          <div
                            className={`flex h-12 items-center justify-center border border-slate-300/80 bg-white px-5 shadow-2xs ${
                              table.shape === 'round'
                                ? 'w-20 rounded-full'
                                : table.shape === 'booth'
                                  ? 'w-28 rounded-xl border-2'
                                  : 'w-28 rounded-lg'
                            }`}
                          >
                            <span className="text-xs font-bold text-slate-700">
                              {table.tableNumber}
                            </span>
                          </div>
                          {/* Bottom chairs */}
                          <div className="flex gap-2">
                            {Array.from({
                              length: Math.floor(table.capacity / 2),
                            }).map((_, idx) => (
                              <span
                                key={`bot-${idx}`}
                                className={`h-2 w-5 rounded-full ${style.chairColor}`}
                              />
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Current Reservation Info */}
                      <div className="min-h-[64px] rounded-xl border border-slate-200/80 bg-white/90 p-2.5 text-xs">
                        {activeRes ? (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-semibold text-slate-900">
                                {activeRes.customerName}
                              </span>
                              <span className="shrink-0 font-medium text-slate-500">
                                {activeRes.guests}p
                              </span>
                            </div>
                            <div className="flex items-center gap-1 text-[11px] text-slate-500">
                              <Clock className="h-3 w-3" />
                              <span>
                                {formatTime12h(activeRes.startTime)} –{' '}
                                {formatTime12h(activeRes.endTime)}
                              </span>
                            </div>
                            {activeRes.specialRequests && (
                              <p className="flex items-center gap-1 truncate text-[11px] text-amber-700">
                                <Sparkles className="h-3 w-3 shrink-0" />
                                <span className="truncate">
                                  {activeRes.specialRequests}
                                </span>
                              </p>
                            )}
                          </div>
                        ) : table.status === 'CLEANING' ? (
                          <div className="flex h-full items-center gap-1.5 text-sky-700">
                            <Calendar className="h-3.5 w-3.5 shrink-0" />
                            <span>Bussing & sanitizing table</span>
                          </div>
                        ) : (
                          <div className="flex h-full items-center justify-between text-slate-500">
                            <span>Ready for walk-ins or booking</span>
                          </div>
                        )}
                      </div>

                      {/* Staff Controls */}
                      <div className="mt-3 flex items-center gap-2">
                        <select
                          aria-label={`Update status for table ${table.tableNumber}`}
                          value={table.status}
                          onChange={(e) =>
                            onUpdateTableStatus(table.id, e.target.value)
                          }
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 focus:border-amber-500 focus:outline-none"
                        >
                          {TABLE_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {TABLE_STATUS_STYLES[st].label}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => onBookTable(table.id)}
                          title={`Reserve Table ${table.tableNumber}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          <Plus className="h-3.5 w-3.5 text-amber-400" />
                          Book
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}

        {filteredTables.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-sm font-semibold text-slate-900">
              No tables match this filter
            </p>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setZoneFilter('ALL');
              }}
              className="mt-3 rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Reset floor filters
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
