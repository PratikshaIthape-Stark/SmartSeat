async function requestJson(url, options = {}) {
  try {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, ...data };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || 'Notification service is unreachable.',
    };
  }
}

export function fetchServerHealth() {
  return requestJson('/api/health', { method: 'GET' });
}

export function syncReservationsToServer(reservations, tables = []) {
  return requestJson('/api/reservations/sync', {
    method: 'POST',
    body: JSON.stringify({ reservations, tables }),
  });
}

export function syncTablesToServer(tables) {
  return requestJson('/api/tables/sync', {
    method: 'POST',
    body: JSON.stringify({ tables }),
  });
}

export function fetchAnalytics({
  preset = 'last_30_days',
  startDate = '',
  endDate = '',
  timeZone = '',
  role = 'OWNER',
  restaurantId = 'rest-default',
} = {}) {
  const params = new URLSearchParams();
  params.set('preset', preset);
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);
  if (timeZone) params.set('timeZone', timeZone);

  return requestJson(`/api/analytics?${params.toString()}`, {
    method: 'GET',
    headers: {
      'x-staff-role': role,
      'x-restaurant-id': restaurantId,
    },
  });
}

export async function downloadAnalyticsReport({
  reportType = 'full-analytics',
  format = 'pdf',
  preset = 'last_30_days',
  startDate = '',
  endDate = '',
  timeZone = '',
  role = 'OWNER',
  restaurantId = 'rest-default',
} = {}) {
  const params = new URLSearchParams();
  params.set('type', reportType);
  params.set('format', format);
  params.set('preset', preset);
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);
  if (timeZone) params.set('timeZone', timeZone);

  const res = await fetch(`/api/analytics/export?${params.toString()}`, {
    method: 'GET',
    headers: {
      'x-staff-role': role,
      'x-restaurant-id': restaurantId,
    },
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || `Export failed (HTTP ${res.status})` };
  }

  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = /filename="?([^"]+)"?/i.exec(disposition);
  const filename =
    match?.[1] ||
    `smartseat-${reportType}.${format === 'excel' ? 'xls' : 'pdf'}`;

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);

  return { ok: true, filename };
}

export function triggerCreatedNotification({ reservation, preferences }) {
  return requestJson('/api/reservations/events/created', {
    method: 'POST',
    body: JSON.stringify({ reservation, preferences }),
  });
}

export function triggerModifiedNotification({
  previous,
  updated,
  preferences,
}) {
  return requestJson('/api/reservations/events/modified', {
    method: 'POST',
    body: JSON.stringify({ previous, updated, preferences }),
  });
}

export function triggerCancelledNotification({
  reservation,
  cancellationReason,
}) {
  return requestJson('/api/reservations/events/cancelled', {
    method: 'POST',
    body: JSON.stringify({ reservation, cancellationReason }),
  });
}

export function fetchPreferences(mobileNumber) {
  return requestJson(
    `/api/preferences?mobile=${encodeURIComponent(mobileNumber)}`,
    { method: 'GET' }
  );
}

export function savePreferences(preferences) {
  return requestJson('/api/preferences', {
    method: 'PUT',
    body: JSON.stringify(preferences),
  });
}

export function requestContactVerification({ mobileNumber, channel, target }) {
  return requestJson('/api/preferences/verify-request', {
    method: 'POST',
    body: JSON.stringify({ mobileNumber, channel, target }),
  });
}

export function confirmContactVerification({ mobileNumber, channel, code }) {
  return requestJson('/api/preferences/verify-confirm', {
    method: 'POST',
    body: JSON.stringify({ mobileNumber, channel, code }),
  });
}

export function fetchNotificationLogs({ reservationId, mobile } = {}) {
  const params = new URLSearchParams();
  if (reservationId) params.set('reservationId', reservationId);
  if (mobile) params.set('mobile', mobile);
  const query = params.toString();
  return requestJson(`/api/notifications/logs${query ? `?${query}` : ''}`, {
    method: 'GET',
  });
}

export function retryNotificationLog(logId) {
  return requestJson(`/api/notifications/${encodeURIComponent(logId)}/retry`, {
    method: 'POST',
  });
}
