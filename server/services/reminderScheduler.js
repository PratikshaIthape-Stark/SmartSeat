const HOUR_MS = 3_600_000;

function getTimeZoneOffsetMs(utcMs, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(new Date(utcMs));
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  const hour = Number(map.hour === '24' ? '00' : map.hour);
  const zonedAsUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    hour,
    Number(map.minute),
    Number(map.second)
  );
  return zonedAsUtc - utcMs;
}

export function zonedDateTimeToUtcMs(dateStr, timeStr, timeZone = 'Asia/Kolkata') {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(String(timeStr || ''));
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  const guessUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  const offset1 = getTimeZoneOffsetMs(guessUtc, timeZone);
  const candidate = guessUtc - offset1;
  const offset2 = getTimeZoneOffsetMs(candidate, timeZone);
  return guessUtc - offset2;
}

export async function runDueRemindersCheck({
  db,
  notificationService,
  defaultTimezone = 'Asia/Kolkata',
  nowMs = Date.now(),
  asyncDispatch = true,
}) {
  const activeReservations = db.listActiveConfirmedReservations();
  const triggered = [];

  for (const res of activeReservations) {
    const tz = res.timezone || defaultTimezone;
    const startUtc = zonedDateTimeToUtcMs(res.date, res.startTime, tz);
    if (startUtc === null) continue;

    const deltaMs = startUtc - nowMs;
    if (deltaMs <= 0) continue;

    // 24-hour reminder window: between 2h (exclusive) and 24h15m before start
    if (deltaMs <= 24 * HOUR_MS + 15 * 60_000 && deltaMs > 2 * HOUR_MS) {
      const logs = await notificationService.notifyReminder(res, '24H', {
        asyncDispatch,
      });
      triggered.push(...logs);
    }

    // 2-hour reminder window: between 0 (exclusive) and 2h15m before start
    if (deltaMs <= 2 * HOUR_MS + 15 * 60_000 && deltaMs > 0) {
      const logs = await notificationService.notifyReminder(res, '2H', {
        asyncDispatch,
      });
      triggered.push(...logs);
    }
  }

  return triggered;
}

export function startReminderScheduler({
  db,
  notificationService,
  defaultTimezone = 'Asia/Kolkata',
  intervalMs = 30_000,
}) {
  const timer = setInterval(() => {
    runDueRemindersCheck({
      db,
      notificationService,
      defaultTimezone,
      asyncDispatch: true,
    }).catch(() => {});
    notificationService.processDueRetries().catch(() => {});
  }, intervalMs);

  timer.unref?.();
  return () => clearInterval(timer);
}
