import crypto from 'node:crypto';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { getServerConfig } from './config.js';
import { createDatabase, normalizeMobile } from './db.js';
import { getRestaurantAnalytics } from './services/analyticsService.js';
import { createNotificationService } from './services/notificationService.js';
import { createProviderAdapters } from './services/providers.js';
import {
  runDueRemindersCheck,
  startReminderScheduler,
} from './services/reminderScheduler.js';
import { generateAnalyticsReport } from './services/reportExportService.js';

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-restaurant-id, x-staff-role',
  });
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};

  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (contentType.includes('application/x-www-form-urlencoded')) {
    const params = new URLSearchParams(raw);
    const obj = {};
    for (const [k, v] of params.entries()) obj[k] = v;
    return obj;
  }

  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export function createApiServer({
  dbPath,
  fetchImpl,
  configOverride,
  enableScheduler = true,
} = {}) {
  const config = configOverride || getServerConfig();
  const db = createDatabase(dbPath);
  const providers = createProviderAdapters(config, fetchImpl);
  const notificationService = createNotificationService({
    db,
    providers,
    config,
  });

  const stopScheduler = enableScheduler
    ? startReminderScheduler({
        db,
        notificationService,
        defaultTimezone: config.restaurant.timezone,
      })
    : () => {};

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, x-restaurant-id, x-staff-role',
      });
      res.end();
      return;
    }

    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;
    const restaurantId = String(
      req.headers['x-restaurant-id'] ||
        url.searchParams.get('restaurantId') ||
        'rest-default'
    );
    const staffRole = String(
      req.headers['x-staff-role'] || url.searchParams.get('role') || 'OWNER'
    ).toUpperCase();

    try {
      if (req.method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          ok: true,
          restaurant: config.restaurant,
          features: { smsEnabled: Boolean(config.features?.smsEnabled) },
          providerReadiness: providers.getProviderReadiness(),
        });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/reservations/sync') {
        const body = await readBody(req);
        const list = Array.isArray(body.reservations) ? body.reservations : [];
        const tablesList = Array.isArray(body.tables) ? body.tables : [];
        for (const tbl of tablesList) {
          if (tbl?.id) {
            db.upsertTable(tbl, restaurantId);
          }
        }
        for (const item of list) {
          if (item?.id) {
            db.upsertReservation(item, config.restaurant.timezone, restaurantId);
          }
        }
        sendJson(res, 200, {
          ok: true,
          synced: list.length,
          syncedTables: tablesList.length,
        });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/tables/sync') {
        const body = await readBody(req);
        const tablesList = Array.isArray(body.tables) ? body.tables : [];
        for (const tbl of tablesList) {
          if (tbl?.id) {
            db.upsertTable(tbl, restaurantId);
          }
        }
        sendJson(res, 200, { ok: true, syncedTables: tablesList.length });
        return;
      }

      if (
        req.method === 'POST' &&
        pathname === '/api/reservations/events/created'
      ) {
        const body = await readBody(req);
        const reservation = body.reservation;
        if (!reservation?.id) {
          sendJson(res, 400, { ok: false, error: 'Reservation is required.' });
          return;
        }

        if (body.preferences && reservation.mobileNumber) {
          db.upsertPreference(
            {
              ...body.preferences,
              mobileNumber: reservation.mobileNumber,
              customerName: reservation.customerName,
              email: reservation.email ?? body.preferences.email,
            },
            config.restaurant.timezone
          );
        }

        db.upsertReservation(reservation, config.restaurant.timezone);
        const logs = await notificationService.notifyBookingCreated(
          reservation,
          { asyncDispatch: body.asyncDispatch !== false }
        );
        sendJson(res, 200, {
          ok: true,
          restaurant: config.restaurant,
          logs,
        });
        return;
      }

      if (
        req.method === 'POST' &&
        pathname === '/api/reservations/events/modified'
      ) {
        const body = await readBody(req);
        const { previous, updated, preferences } = body;
        if (!updated?.id) {
          sendJson(res, 400, {
            ok: false,
            error: 'Updated reservation is required.',
          });
          return;
        }

        if (preferences && updated.mobileNumber) {
          db.upsertPreference(
            {
              ...preferences,
              mobileNumber: updated.mobileNumber,
              customerName: updated.customerName,
              email: updated.email ?? preferences.email,
            },
            config.restaurant.timezone
          );
        }

        db.upsertReservation(updated, config.restaurant.timezone);
        const logs = await notificationService.notifyModification(
          previous,
          updated,
          { asyncDispatch: body.asyncDispatch !== false }
        );
        sendJson(res, 200, { ok: true, logs });
        return;
      }

      if (
        req.method === 'POST' &&
        pathname === '/api/reservations/events/cancelled'
      ) {
        const body = await readBody(req);
        const { reservation, cancellationReason } = body;
        if (!reservation?.id) {
          sendJson(res, 400, { ok: false, error: 'Reservation is required.' });
          return;
        }

        const cancelledRecord = {
          ...reservation,
          status: 'CANCELLED',
          cancellationReason:
            cancellationReason || reservation.cancellationReason || '',
        };
        db.upsertReservation(cancelledRecord, config.restaurant.timezone);
        const logs = await notificationService.notifyCancellation(
          cancelledRecord,
          cancelledRecord.cancellationReason,
          { asyncDispatch: body.asyncDispatch !== false }
        );
        sendJson(res, 200, { ok: true, logs });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/preferences') {
        const mobile = url.searchParams.get('mobile') || '';
        const pref = db.getPreference(mobile, config.restaurant.timezone);
        if (!pref) {
          sendJson(res, 400, {
            ok: false,
            error: 'Valid mobile number is required.',
          });
          return;
        }
        sendJson(res, 200, {
          ok: true,
          preferences: pref,
          features: { smsEnabled: Boolean(config.features?.smsEnabled) },
          providerReadiness: providers.getProviderReadiness(),
        });
        return;
      }

      if (req.method === 'PUT' && pathname === '/api/preferences') {
        const body = await readBody(req);
        if (!normalizeMobile(body.mobileNumber)) {
          sendJson(res, 400, {
            ok: false,
            error: 'Valid mobile number is required.',
          });
          return;
        }
        const saved = db.upsertPreference(body, config.restaurant.timezone);
        sendJson(res, 200, { ok: true, preferences: saved });
        return;
      }

      if (
        req.method === 'POST' &&
        pathname === '/api/preferences/verify-request'
      ) {
        const body = await readBody(req);
        const norm = normalizeMobile(body.mobileNumber);
        const channel = String(body.channel || '').toUpperCase();
        const target = String(body.target || '').trim();
        if (!norm || !['EMAIL', 'SMS', 'WHATSAPP'].includes(channel) || !target) {
          sendJson(res, 400, {
            ok: false,
            error: 'Mobile number, channel, and contact target are required.',
          });
          return;
        }
        if (channel === 'SMS' && !config.features?.smsEnabled) {
          sendJson(res, 400, {
            ok: false,
            error: 'SMS notifications are currently disabled.',
          });
          return;
        }

        const code = String(crypto.randomInt(100000, 999999));
        const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
        const text = `Your ${config.restaurant.name} verification code is: ${code}. It expires in 10 minutes.`;

        let outcome;
        if (channel === 'EMAIL') {
          outcome = await providers.sendEmail({
            to: target,
            subject: `${config.restaurant.name} — Verify your email`,
            text,
          });
        } else if (channel === 'SMS') {
          outcome = await providers.sendSms({ to: target, text });
        } else {
          outcome = await providers.sendWhatsapp({ to: target, text });
        }

        if (!outcome.ok) {
          sendJson(res, 502, {
            ok: false,
            error: outcome.failureReason || 'Verification dispatch failed.',
          });
          return;
        }

        db.createVerification({
          id: crypto.randomUUID(),
          normalizedMobile: norm,
          channel,
          target,
          code,
          expiresAt,
        });

        sendJson(res, 200, {
          ok: true,
          message: `Verification code sent via ${channel}.`,
        });
        return;
      }

      if (
        req.method === 'POST' &&
        pathname === '/api/preferences/verify-confirm'
      ) {
        const body = await readBody(req);
        const norm = normalizeMobile(body.mobileNumber);
        const channel = String(body.channel || '').toUpperCase();
        const check = db.verifyCode({
          normalizedMobile: norm,
          channel,
          code: body.code,
        });
        if (!check.ok) {
          sendJson(res, 400, check);
          return;
        }

        const patch = { mobileNumber: body.mobileNumber || norm };
        if (channel === 'EMAIL') {
          patch.email = check.target;
          patch.emailVerified = true;
        } else if (channel === 'SMS') {
          patch.phoneVerified = true;
        } else if (channel === 'WHATSAPP') {
          patch.whatsappVerified = true;
        }
        const saved = db.upsertPreference(patch, config.restaurant.timezone);
        sendJson(res, 200, { ok: true, preferences: saved });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/notifications/logs') {
        const reservationId = url.searchParams.get('reservationId') || '';
        const mobile = url.searchParams.get('mobile') || '';
        const rawLogs = db.listLogs({
          reservationId: reservationId || undefined,
          mobileNumber: mobile || undefined,
          limit: 150,
        });
        const logs = config.features?.smsEnabled
          ? rawLogs
          : rawLogs.filter((l) => l.channel !== 'SMS');
        sendJson(res, 200, { ok: true, logs });
        return;
      }

      const retryMatch = /^\/api\/notifications\/([^/]+)\/retry$/.exec(pathname);
      if (req.method === 'POST' && retryMatch) {
        const logId = decodeURIComponent(retryMatch[1]);
        const result = await notificationService.retryNotification(logId);
        if (!result.ok) {
          sendJson(res, 404, result);
          return;
        }
        sendJson(res, 200, result);
        return;
      }

      if (
        req.method === 'POST' &&
        pathname === '/api/notifications/reminders/run'
      ) {
        const body = await readBody(req);
        const logs = await runDueRemindersCheck({
          db,
          notificationService,
          defaultTimezone: config.restaurant.timezone,
          nowMs: body.nowMs ? Number(body.nowMs) : Date.now(),
          asyncDispatch: body.asyncDispatch !== false,
        });
        sendJson(res, 200, { ok: true, triggeredCount: logs.length, logs });
        return;
      }

      if (
        req.method === 'POST' &&
        pathname === '/api/notifications/webhooks/status'
      ) {
        const body = await readBody(req);
        const providerMessageId =
          body.providerMessageId || body.MessageSid || body.id || '';
        const deliveryStatus =
          body.deliveryStatus || body.MessageStatus || body.status || '';
        const failureReason =
          body.failureReason || body.ErrorMessage || body.reason || '';
        const result = notificationService.handleProviderWebhook({
          providerMessageId,
          deliveryStatus,
          failureReason,
        });
        sendJson(res, result.ok ? 200 : 404, result);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/analytics') {
        const preset = url.searchParams.get('preset') || 'last_30_days';
        const startDate = url.searchParams.get('startDate') || '';
        const endDate = url.searchParams.get('endDate') || '';
        const timeZone =
          url.searchParams.get('timeZone') || config.restaurant.timezone;

        const analytics = getRestaurantAnalytics({
          db,
          restaurantId,
          preset,
          startDate,
          endDate,
          timeZone,
          role: staffRole,
        });
        sendJson(res, 200, { ok: true, analytics });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/analytics/export') {
        const reportType = url.searchParams.get('type') || 'full-analytics';
        const format = url.searchParams.get('format') || 'pdf';
        const preset = url.searchParams.get('preset') || 'last_30_days';
        const startDate = url.searchParams.get('startDate') || '';
        const endDate = url.searchParams.get('endDate') || '';
        const timeZone =
          url.searchParams.get('timeZone') || config.restaurant.timezone;

        const report = generateAnalyticsReport({
          db,
          restaurantId,
          restaurantName: config.restaurant.name,
          reportType,
          format,
          preset,
          startDate,
          endDate,
          timeZone,
          role: staffRole,
        });

        if (!report.ok) {
          sendJson(res, report.statusCode || 403, {
            ok: false,
            error: report.error,
          });
          return;
        }

        res.writeHead(200, {
          'Content-Type': report.contentType,
          'Content-Disposition': `attachment; filename="${report.filename}"`,
          'Access-Control-Allow-Origin': '*',
        });
        res.end(report.buffer);
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Endpoint not found.' });
    } catch (err) {
      sendJson(res, 500, {
        ok: false,
        error: err?.message || 'Internal server error',
      });
    }
  });

  server.on('close', stopScheduler);

  return { server, db, providers, notificationService, config };
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const { server, config } = createApiServer();
  server.listen(config.port, () => {
    console.log(
      `SmartSeat API & Notification Server listening on http://localhost:${config.port}`
    );
  });
}
