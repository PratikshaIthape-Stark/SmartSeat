import { AlertCircle, CheckCheck, Clock, RefreshCw, Send } from 'lucide-react';

const STATUS_MAP = {
  DELIVERED: {
    label: 'Delivered',
    badge: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20',
    icon: CheckCheck,
  },
  SENT: {
    label: 'Sent',
    badge: 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20',
    icon: Send,
  },
  PENDING: {
    label: 'Pending',
    badge: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20',
    icon: Clock,
  },
  FAILED: {
    label: 'Failed',
    badge: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-600/20',
    icon: AlertCircle,
  },
};

export function NotificationStatusPill({ status, prefix = '' }) {
  const cfg = STATUS_MAP[status] || STATUS_MAP.PENDING;
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${cfg.badge}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span>{prefix ? `${prefix}: ${cfg.label}` : cfg.label}</span>
    </span>
  );
}

export function ReservationNotificationSummary({
  logs = [],
  smsFeatureEnabled = false,
  onRetry,
  onOpenHistory,
}) {
  const visibleLogs = smsFeatureEnabled
    ? logs
    : logs.filter((l) => l.channel !== 'SMS');

  if (!visibleLogs || visibleLogs.length === 0) {
    return (
      <button
        type="button"
        onClick={onOpenHistory}
        className="text-xs font-medium text-slate-400 hover:text-slate-600"
      >
        No logs yet
      </button>
    );
  }

  const latestByChannel = new Map();
  for (const log of visibleLogs) {
    if (!latestByChannel.has(log.channel)) {
      latestByChannel.set(log.channel, log);
    }
  }
  const latestItems = Array.from(latestByChannel.values());
  const failedLog = visibleLogs.find((l) => l.status === 'FAILED');

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-1">
        {latestItems.map((log) => (
          <NotificationStatusPill
            key={log.id}
            status={log.status}
            prefix={log.channel === 'WHATSAPP' ? 'WA' : log.channel}
          />
        ))}
      </div>

      {failedLog && (
        <div className="flex items-center gap-1.5">
          <p
            title={failedLog.failureReason}
            className="max-w-[150px] truncate text-[11px] text-rose-600"
          >
            {failedLog.failureReason || 'Delivery failed'}
          </p>
          {onRetry && (
            <button
              type="button"
              onClick={() => onRetry(failedLog.id)}
              className="inline-flex shrink-0 items-center gap-0.5 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
            >
              <RefreshCw className="h-2.5 w-2.5" />
              Retry
            </button>
          )}
        </div>
      )}
    </div>
  );
}
