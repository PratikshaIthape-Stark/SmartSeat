import {
  RESERVATION_STATUS_STYLES,
  TABLE_STATUS_STYLES,
} from '../data/seedData';

export function TableStatusBadge({ status }) {
  const style = TABLE_STATUS_STYLES[status] || TABLE_STATUS_STYLES.AVAILABLE;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${style.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {style.label}
    </span>
  );
}

export function ReservationStatusBadge({ status }) {
  const style =
    RESERVATION_STATUS_STYLES[status] || RESERVATION_STATUS_STYLES.CONFIRMED;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${style.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {style.label}
    </span>
  );
}
