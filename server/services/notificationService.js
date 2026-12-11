import crypto from 'node:crypto';
import { normalizeMobile } from '../db.js';

const ACTIVE_REMINDER_STATUSES = new Set(['CONFIRMED', 'RESERVED']);
const RETRY_DELAYS_MS = [5_000, 15_000, 45_000];

export function hasModificationChanges(prev, next) {
  if (!prev || !next) return false;
  return (
    prev.date !== next.date ||
    prev.startTime !== next.startTime ||
    prev.endTime !== next.endTime ||
    Number(prev.guests) !== Number(next.guests) ||
    (prev.tableId || null) !== (next.tableId || null)
  );
}

export function buildModificationSignature(res) {
  return `${res.date}|${res.startTime}|${res.endTime}|${Number(res.guests)}|${res.tableId || 'none'}`;
}

export function createNotificationService({
  db,
  providers,
  config,
  retryDelaysMs = RETRY_DELAYS_MS,
}) {
  const { restaurant } = config;
  const isSmsFeatureEnabled = () => Boolean(config.features?.smsEnabled);

  function resolveChannels(reservation, pref) {
    const channels = [];
    if (isSmsFeatureEnabled() && pref.smsEnabled && reservation.mobileNumber) {
      channels.push({ channel: 'SMS', recipient: reservation.mobileNumber });
    }
    if (pref.emailEnabled && (reservation.email || pref.email)) {
      channels.push({
        channel: 'EMAIL',
        recipient: reservation.email || pref.email,
      });
    }
    if (pref.whatsappEnabled && reservation.mobileNumber) {
      channels.push({
        channel: 'WHATSAPP',
        recipient: reservation.mobileNumber,
      });
    }
    return channels;
  }

  function formatTableText(reservation) {
    if (reservation.tableLabel) return reservation.tableLabel;
    if (reservation.tableId) return `Table ${reservation.tableId}`;
    return 'Waitlist (table assignment pending)';
  }

  function buildFooter(timezone) {
    return [
      `Restaurant: ${restaurant.name}`,
      `Address: ${restaurant.address}`,
      `Contact: ${restaurant.phone}`,
      `Timezone: ${timezone || restaurant.timezone}`,
    ].join('\n');
  }

  function renderMessage({ eventType, reservation, cancellationReason }) {
    const tz = reservation.timezone || restaurant.timezone;
    const tableInfo = formatTableText(reservation);
    const footer = buildFooter(tz);

    if (eventType === 'BOOKING_CONFIRMATION') {
      const subject = `Reservation Confirmed (#${reservation.id}) — ${restaurant.name}`;
      const body = [
        `Hello ${reservation.customerName},`,
        `Your reservation at ${restaurant.name} is ${reservation.status === 'WAITLISTED' ? 'on the waitlist' : 'confirmed'}.`,
        ``,
        `Reservation ID: ${reservation.id}`,
        `Date: ${reservation.date}`,
        `Time: ${reservation.startTime} – ${reservation.endTime}`,
        `Guests: ${reservation.guests}`,
        `Table: ${tableInfo}`,
        ``,
        footer,
      ].join('\n');
      return { subject, body };
    }

    if (eventType === 'REMINDER_24H' || eventType === 'REMINDER_2H') {
      const windowLabel =
        eventType === 'REMINDER_24H' ? 'in 24 hours' : 'in 2 hours';
      const subject = `Upcoming Reservation Reminder (${windowLabel}) — ${restaurant.name}`;
      const body = [
        `Hello ${reservation.customerName},`,
        `Friendly reminder: your table reservation at ${restaurant.name} is ${windowLabel}.`,
        ``,
        `Reservation ID: ${reservation.id}`,
        `Date: ${reservation.date}`,
        `Time: ${reservation.startTime} – ${reservation.endTime}`,
        `Guests: ${reservation.guests}`,
        `Table: ${tableInfo}`,
        ``,
        footer,
      ].join('\n');
      return { subject, body };
    }

    if (eventType === 'CANCELLATION') {
      const reason =
        String(cancellationReason || reservation.cancellationReason || '').trim() ||
        'Cancelled per request';
      const subject = `Reservation Cancelled (#${reservation.id}) — ${restaurant.name}`;
      const body = [
        `Hello ${reservation.customerName},`,
        `Your reservation at ${restaurant.name} has been cancelled.`,
        ``,
        `Reservation ID: ${reservation.id}`,
        `Original Date: ${reservation.date}`,
        `Original Time: ${reservation.startTime} – ${reservation.endTime}`,
        `Guests: ${reservation.guests}`,
        `Cancellation Reason: ${reason}`,
        ``,
        footer,
      ].join('\n');
      return { subject, body };
    }

    if (eventType === 'MODIFICATION') {
      const subject = `Reservation Updated (#${reservation.id}) — ${restaurant.name}`;
      const body = [
        `Hello ${reservation.customerName},`,
        `Your reservation details at ${restaurant.name} have been updated.`,
        ``,
        `Reservation ID: ${reservation.id}`,
        `Updated Date: ${reservation.date}`,
        `Updated Time: ${reservation.startTime} – ${reservation.endTime}`,
        `Updated Guests: ${reservation.guests}`,
        `Assigned Table: ${tableInfo}`,
        ``,
        footer,
      ].join('\n');
      return { subject, body };
    }

    throw new Error(`Unsupported notification event type: ${eventType}`);
  }

  async function dispatchLog(logId) {
    const log = db.getLogById(logId);
    if (!log) return null;
    if (log.status === 'SENT' || log.status === 'DELIVERED') return log;

    const nextAttempt = log.attemptCount + 1;
    let outcome;
    if (log.channel === 'EMAIL') {
      outcome = await providers.sendEmail({
        to: log.recipient,
        subject: log.subject,
        text: log.messageBody,
      });
    } else if (log.channel === 'SMS') {
      if (!isSmsFeatureEnabled()) {
        return log;
      }
      outcome = await providers.sendSms({
        to: log.recipient,
        text: log.messageBody,
      });
    } else if (log.channel === 'WHATSAPP') {
      outcome = await providers.sendWhatsapp({
        to: log.recipient,
        text: log.messageBody,
      });
    } else {
      outcome = {
        ok: false,
        transient: false,
        providerName: 'Unknown',
        failureReason: `Unsupported channel: ${log.channel}`,
      };
    }

    const now = new Date().toISOString();
    if (outcome.ok) {
      // Never mark SENT/DELIVERED without actual provider message confirmation
      if (!outcome.providerMessageId) {
        return db.updateLog(logId, {
          status: 'FAILED',
          attemptCount: nextAttempt,
          nextRetryAt: null,
          providerName: outcome.providerName || '',
          failureReason: 'Missing provider confirmation ID.',
        });
      }

      return db.updateLog(logId, {
        status: outcome.status === 'DELIVERED' ? 'DELIVERED' : 'SENT',
        attemptCount: nextAttempt,
        nextRetryAt: null,
        providerName: outcome.providerName || '',
        providerMessageId: outcome.providerMessageId,
        failureReason: '',
        sentAt: log.sentAt || now,
        deliveredAt: outcome.status === 'DELIVERED' ? now : log.deliveredAt,
      });
    }

    const canRetry = outcome.transient && nextAttempt < log.maxAttempts;
    if (canRetry) {
      const delay =
        retryDelaysMs[Math.min(nextAttempt - 1, retryDelaysMs.length - 1)] ||
        5_000;
      return db.updateLog(logId, {
        status: 'PENDING',
        attemptCount: nextAttempt,
        nextRetryAt: new Date(Date.now() + delay).toISOString(),
        providerName: outcome.providerName || '',
        failureReason: outcome.failureReason || 'Temporary delivery error',
      });
    }

    return db.updateLog(logId, {
      status: 'FAILED',
      attemptCount: nextAttempt,
      nextRetryAt: null,
      providerName: outcome.providerName || '',
      failureReason: outcome.failureReason || 'Delivery failed',
    });
  }

  async function queueEvent({
    reservation,
    eventType,
    idempotencyScope,
    cancellationReason = '',
    asyncDispatch = true,
  }) {
    const norm = normalizeMobile(reservation.mobileNumber);
    const pref = db.getPreference(norm, restaurant.timezone);

    // Essential transactional alerts respect transactionalConsent flag
    if (
      (eventType === 'REMINDER_24H' || eventType === 'REMINDER_2H') &&
      ((eventType === 'REMINDER_24H' && !pref.reminders24hEnabled) ||
        (eventType === 'REMINDER_2H' && !pref.reminders2hEnabled))
    ) {
      return [];
    }

    if (!pref.transactionalConsent && eventType !== 'BOOKING_CONFIRMATION') {
      return [];
    }

    const channels = resolveChannels(reservation, pref);
    if (channels.length === 0) return [];

    const { subject, body } = renderMessage({
      eventType,
      reservation,
      cancellationReason,
    });

    const createdLogs = [];
    const now = new Date().toISOString();

    for (const target of channels) {
      const idempotencyKey = `${idempotencyScope}:${target.channel}`;
      const inserted = db.insertLogIfNew({
        id: crypto.randomUUID(),
        idempotencyKey,
        reservationId: reservation.id,
        normalizedMobile: norm,
        eventType,
        channel: target.channel,
        recipient: target.recipient,
        subject,
        messageBody: body,
        status: 'PENDING',
        attemptCount: 0,
        maxAttempts: 3,
        nextRetryAt: null,
        createdAt: now,
        updatedAt: now,
      });

      if (!inserted.created) {
        continue;
      }

      if (asyncDispatch) {
        createdLogs.push(inserted.log);
        setImmediate(() => {
          dispatchLog(inserted.log.id).catch(() => {});
        });
      } else {
        const updated = await dispatchLog(inserted.log.id);
        createdLogs.push(updated);
      }
    }

    return createdLogs;
  }

  async function notifyBookingCreated(reservation, options = {}) {
    return queueEvent({
      reservation,
      eventType: 'BOOKING_CONFIRMATION',
      idempotencyScope: `confirm:${reservation.id}`,
      asyncDispatch: options.asyncDispatch ?? true,
    });
  }

  async function notifyCancellation(
    reservation,
    cancellationReason = '',
    options = {}
  ) {
    return queueEvent({
      reservation,
      eventType: 'CANCELLATION',
      idempotencyScope: `cancel:${reservation.id}`,
      cancellationReason,
      asyncDispatch: options.asyncDispatch ?? true,
    });
  }

  async function notifyModification(previous, updated, options = {}) {
    if (!hasModificationChanges(previous, updated)) {
      return [];
    }
    const sig = buildModificationSignature(updated);
    return queueEvent({
      reservation: updated,
      eventType: 'MODIFICATION',
      idempotencyScope: `modify:${updated.id}:${sig}`,
      asyncDispatch: options.asyncDispatch ?? true,
    });
  }

  async function notifyReminder(reservation, windowType, options = {}) {
    if (!ACTIVE_REMINDER_STATUSES.has(reservation.status)) {
      return [];
    }
    const eventType =
      windowType === '24H' ? 'REMINDER_24H' : 'REMINDER_2H';
    const scope = `${windowType === '24H' ? 'reminder24h' : 'reminder2h'}:${reservation.id}:${reservation.date}:${reservation.startTime}`;
    return queueEvent({
      reservation,
      eventType,
      idempotencyScope: scope,
      asyncDispatch: options.asyncDispatch ?? true,
    });
  }

  async function retryNotification(logId) {
    const existing = db.getLogById(logId);
    if (!existing) return { ok: false, error: 'Notification log not found.' };
    if (existing.channel === 'SMS' && !isSmsFeatureEnabled()) {
      return { ok: false, error: 'SMS notifications are currently disabled.' };
    }
    if (existing.status === 'SENT' || existing.status === 'DELIVERED') {
      return { ok: true, log: existing };
    }
    db.updateLog(logId, {
      status: 'PENDING',
      attemptCount: 0,
      nextRetryAt: null,
      failureReason: '',
    });
    const updated = await dispatchLog(logId);
    return { ok: true, log: updated };
  }

  async function processDueRetries(nowIso = new Date().toISOString()) {
    const due = db.listDueRetries(nowIso);
    const results = [];
    for (const log of due) {
      const res = await dispatchLog(log.id);
      results.push(res);
    }
    return results;
  }

  function handleProviderWebhook({
    providerMessageId,
    deliveryStatus,
    failureReason = '',
  }) {
    const log = db.getLogByProviderMessageId(providerMessageId);
    if (!log) return { ok: false, error: 'Log not found for provider ID.' };
    const normalized = String(deliveryStatus || '').toUpperCase();
    const now = new Date().toISOString();

    if (normalized === 'DELIVERED') {
      return {
        ok: true,
        log: db.updateLog(log.id, {
          status: 'DELIVERED',
          deliveredAt: now,
          failureReason: '',
        }),
      };
    }

    if (normalized === 'FAILED' || normalized === 'UNDELIVERED') {
      return {
        ok: true,
        log: db.updateLog(log.id, {
          status: 'FAILED',
          nextRetryAt: null,
          failureReason: failureReason || 'Provider reported delivery failure.',
        }),
      };
    }

    return { ok: true, log };
  }

  return {
    notifyBookingCreated,
    notifyCancellation,
    notifyModification,
    notifyReminder,
    retryNotification,
    processDueRetries,
    handleProviderWebhook,
    dispatchLog,
  };
}
