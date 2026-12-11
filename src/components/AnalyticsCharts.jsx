import { useState } from 'react';

export function TrendBarChart({
  data = [],
  series = [],
  xKey = 'date',
  valueFormatter = (v) => String(v),
  emptyText = 'No data available for this date range.',
  height = 200,
}) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (!data || data.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-xs text-slate-500">
        {emptyText}
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...data.map((row) =>
      series.reduce((sum, s) => sum + Number(row[s.key] || 0), 0)
    )
  );

  const visibleData = data.length > 24 ? data.slice(-24) : data;
  const chartWidth = 640;
  const padLeft = 36;
  const padRight = 12;
  const padTop = 14;
  const padBottom = 28;
  const innerWidth = chartWidth - padLeft - padRight;
  const innerHeight = height - padTop - padBottom;
  const step = innerWidth / visibleData.length;
  const barWidth = Math.max(8, Math.min(28, step * 0.62));

  return (
    <div className="space-y-3">
      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-xs"
              style={{ backgroundColor: s.color }}
            />
            {s.label}
          </span>
        ))}
      </div>

      {/* Interactive SVG */}
      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${chartWidth} ${height}`}
          className="w-full overflow-visible"
          role="img"
          aria-label="Analytics trend chart"
        >
          {/* Horizontal gridlines */}
          {[0, 0.5, 1].map((ratio) => {
            const y = padTop + innerHeight * (1 - ratio);
            const labelVal = Math.round(maxVal * ratio);
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={chartWidth - padRight}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray={ratio === 0 ? undefined : '3 3'}
                />
                <text
                  x={padLeft - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px]"
                >
                  {valueFormatter(labelVal)}
                </text>
              </g>
            );
          })}

          {/* Stacked bars */}
          {visibleData.map((row, idx) => {
            const xCenter = padLeft + step * idx + step / 2;
            const x = xCenter - barWidth / 2;
            let runningY = padTop + innerHeight;
            const showLabel =
              visibleData.length <= 10 ||
              idx % Math.ceil(visibleData.length / 8) === 0 ||
              idx === visibleData.length - 1;

            return (
              <g
                key={String(row[xKey]) + idx}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={padLeft + step * idx}
                  y={padTop}
                  width={step}
                  height={innerHeight}
                  fill={hoveredIdx === idx ? '#f8fafc' : 'transparent'}
                />

                {series.map((s) => {
                  const val = Number(row[s.key] || 0);
                  const segH = (val / maxVal) * innerHeight;
                  runningY -= segH;
                  return (
                    <rect
                      key={s.key}
                      x={x}
                      y={runningY}
                      width={barWidth}
                      height={Math.max(0, segH)}
                      rx={2}
                      fill={s.color}
                      opacity={hoveredIdx === null || hoveredIdx === idx ? 1 : 0.65}
                    />
                  );
                })}

                {showLabel && (
                  <text
                    x={xCenter}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-slate-500 text-[9px]"
                  >
                    {String(row[xKey]).slice(-5)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {hoveredIdx !== null && visibleData[hoveredIdx] && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-900 px-3 py-2 text-xs text-white shadow-sm">
            <span className="font-semibold">
              {visibleData[hoveredIdx][xKey]}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              {series.map((s) => (
                <span key={s.key} className="inline-flex items-center gap-1">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: s.color }}
                  />
                  {s.label}:{' '}
                  <strong>
                    {valueFormatter(visibleData[hoveredIdx][s.key] || 0)}
                  </strong>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const DONUT_COLORS = ['#0f172a', '#f59e0b', '#10b981', '#6366f1', '#f43f5e'];

export function DonutBreakdownChart({
  items = [],
  labelKey = 'label',
  valueKey = 'value',
  valueFormatter = (v) => String(v),
  emptyText = 'No breakdown data available.',
}) {
  const [hovered, setHovered] = useState(null);
  const total = items.reduce((s, it) => s + Number(it[valueKey] || 0), 0);

  if (!items || items.length === 0 || total <= 0) {
    return (
      <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-xs text-slate-500">
        {emptyText}
      </div>
    );
  }

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const segments = items.reduce((acc, item, idx) => {
    const val = Number(item[valueKey] || 0);
    const fraction = val / total;
    const prevCumulative = acc.length > 0 ? acc[acc.length - 1].nextCumulative : 0;
    acc.push({
      label: item[labelKey],
      dash: fraction * circumference,
      offset: -prevCumulative * circumference,
      nextCumulative: prevCumulative + fraction,
      color: DONUT_COLORS[idx % DONUT_COLORS.length],
    });
    return acc;
  }, []);

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative h-32 w-32 shrink-0">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          {segments.map((seg, idx) => (
            <circle
              key={String(seg.label)}
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth="16"
              strokeDasharray={`${seg.dash} ${circumference - seg.dash}`}
              strokeDashoffset={seg.offset}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              className="cursor-pointer transition-opacity"
              opacity={hovered === null || hovered === idx ? 1 : 0.45}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[10px] font-medium text-slate-500">
            {hovered !== null ? items[hovered][labelKey] : 'Total'}
          </span>
          <span className="text-xs font-bold text-slate-900">
            {hovered !== null
              ? valueFormatter(items[hovered][valueKey])
              : valueFormatter(total)}
          </span>
        </div>
      </div>

      <div className="w-full space-y-2">
        {items.map((item, idx) => {
          const val = Number(item[valueKey] || 0);
          const pct = Math.round((val / total) * 100);
          const color = DONUT_COLORS[idx % DONUT_COLORS.length];
          return (
            <div
              key={String(item[labelKey])}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              className="flex items-center justify-between rounded-lg px-2 py-1 text-xs hover:bg-slate-50"
            >
              <span className="flex items-center gap-2 font-medium text-slate-700">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: color }}
                />
                {item[labelKey]}
              </span>
              <span className="font-semibold text-slate-900">
                {valueFormatter(val)} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PeakHoursHeatmap({ heatmap }) {
  const [hoveredCell, setHoveredCell] = useState(null);

  if (!heatmap || !heatmap.rows || heatmap.rows.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-xs text-slate-500">
        No booking records in this date range to build a heatmap.
      </div>
    );
  }

  const maxCount = Math.max(1, heatmap.maxCount || 0);

  function cellColor(count) {
    if (count === 0) return 'bg-slate-100 text-slate-400';
    const ratio = count / maxCount;
    if (ratio >= 0.75) return 'bg-slate-900 text-amber-300 font-bold';
    if (ratio >= 0.5) return 'bg-amber-500 text-slate-950 font-semibold';
    if (ratio >= 0.25) return 'bg-amber-200 text-amber-950 font-medium';
    return 'bg-amber-50 text-amber-800';
  }

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-center text-[11px]">
          <thead>
            <tr>
              <th className="py-1.5 pr-2 text-left font-semibold text-slate-500">
                Day
              </th>
              {heatmap.hours.map((h) => (
                <th
                  key={h.hour}
                  className="px-1 py-1.5 font-medium text-slate-500"
                >
                  {h.hour > 12 ? `${h.hour - 12}p` : h.hour === 12 ? '12p' : `${h.hour}a`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white">
            {heatmap.rows.map((row) => (
              <tr key={row.weekdayIndex}>
                <td className="py-1 pr-2 text-left font-semibold text-slate-700">
                  {row.weekday}
                </td>
                {row.cells.map((cell) => (
                  <td key={cell.hour} className="p-0.5">
                    <button
                      type="button"
                      onMouseEnter={() =>
                        setHoveredCell({
                          weekday: row.weekday,
                          hour: cell.hour,
                          count: cell.count,
                        })
                      }
                      onMouseLeave={() => setHoveredCell(null)}
                      className={`flex h-7 w-full min-w-[26px] items-center justify-center rounded-md text-[11px] transition-transform hover:scale-105 ${cellColor(
                        cell.count
                      )}`}
                    >
                      {cell.count > 0 ? cell.count : '·'}
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <div className="flex items-center gap-1.5">
          <span>Low</span>
          <span className="h-3 w-4 rounded bg-slate-100" />
          <span className="h-3 w-4 rounded bg-amber-50" />
          <span className="h-3 w-4 rounded bg-amber-200" />
          <span className="h-3 w-4 rounded bg-amber-500" />
          <span className="h-3 w-4 rounded bg-slate-900" />
          <span>Peak</span>
        </div>
        {hoveredCell && (
          <span className="font-semibold text-slate-800">
            {hoveredCell.weekday} at{' '}
            {hoveredCell.hour > 12
              ? `${hoveredCell.hour - 12}:00 PM`
              : hoveredCell.hour === 12
                ? '12:00 PM'
                : `${hoveredCell.hour}:00 AM`}
            : {hoveredCell.count} booking(s)
          </span>
        )}
      </div>
    </div>
  );
}
