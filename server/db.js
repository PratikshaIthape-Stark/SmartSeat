import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function normalizeMobile(mobile = '') {
  return String(mobile).replace(/\D/g, '');
}

export function createDatabase(
  dbPath = path.resolve(process.cwd(), 'server/data/smartseat.db')
) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS restaurant_tables (
      id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL DEFAULT 'rest-default',
      table_number TEXT NOT NULL,
      capacity INTEGER NOT NULL,
      zone TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'AVAILABLE',
      shape TEXT NOT NULL DEFAULT 'rect',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (restaurant_id, id)
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL DEFAULT 'rest-default',
      customer_name TEXT NOT NULL,
      mobile_number TEXT NOT NULL,
      normalized_mobile TEXT NOT NULL,
      email TEXT DEFAULT '',
      guests INTEGER NOT NULL,
      date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      table_id TEXT,
      table_label TEXT DEFAULT '',
      special_requests TEXT DEFAULT '',
      status TEXT NOT NULL,
      booking_source TEXT NOT NULL DEFAULT 'STAFF',
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      cancellation_reason TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL DEFAULT 'rest-default',
      reservation_id TEXT,
      amount_cents INTEGER NOT NULL,
      refunded_amount_cents INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      payment_method TEXT NOT NULL,
      status TEXT NOT NULL,
      paid_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_preferences (
      normalized_mobile TEXT PRIMARY KEY,
      mobile_number TEXT NOT NULL,
      customer_name TEXT DEFAULT '',
      email TEXT DEFAULT '',
      email_verified INTEGER NOT NULL DEFAULT 0,
      phone_verified INTEGER NOT NULL DEFAULT 0,
      whatsapp_verified INTEGER NOT NULL DEFAULT 0,
      email_enabled INTEGER NOT NULL DEFAULT 0,
      sms_enabled INTEGER NOT NULL DEFAULT 1,
      whatsapp_enabled INTEGER NOT NULL DEFAULT 0,
      reminders_24h_enabled INTEGER NOT NULL DEFAULT 1,
      reminders_2h_enabled INTEGER NOT NULL DEFAULT 1,
      transactional_consent INTEGER NOT NULL DEFAULT 1,
      marketing_opt_in INTEGER NOT NULL DEFAULT 0,
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_logs (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT NOT NULL UNIQUE,
      reservation_id TEXT NOT NULL,
      normalized_mobile TEXT NOT NULL,
      event_type TEXT NOT NULL,
      channel TEXT NOT NULL,
      recipient TEXT NOT NULL,
      subject TEXT DEFAULT '',
      message_body TEXT NOT NULL,
      status TEXT NOT NULL,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      next_retry_at TEXT,
      provider_name TEXT DEFAULT '',
      provider_message_id TEXT DEFAULT '',
      failure_reason TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sent_at TEXT,
      delivered_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_logs_reservation
      ON notification_logs(reservation_id);
    CREATE INDEX IF NOT EXISTS idx_logs_mobile
      ON notification_logs(normalized_mobile);
    CREATE INDEX IF NOT EXISTS idx_logs_status_retry
      ON notification_logs(status, next_retry_at);

    CREATE TABLE IF NOT EXISTS contact_verifications (
      id TEXT PRIMARY KEY,
      normalized_mobile TEXT NOT NULL,
      channel TEXT NOT NULL,
      target TEXT NOT NULL,
      code TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      verified_at TEXT,
      created_at TEXT NOT NULL
    );
  `);

  function ensureColumn(tableName, columnName, definition) {
    const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
    if (!cols.some((c) => c.name === columnName)) {
      db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
    }
  }

  ensureColumn('reservations', 'restaurant_id', "TEXT NOT NULL DEFAULT 'rest-default'");
  ensureColumn('reservations', 'booking_source', "TEXT NOT NULL DEFAULT 'STAFF'");

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_res_rest_date_status
      ON reservations(restaurant_id, date, status);
    CREATE INDEX IF NOT EXISTS idx_res_rest_table_date
      ON reservations(restaurant_id, table_id, date);
    CREATE INDEX IF NOT EXISTS idx_tables_rest_status
      ON restaurant_tables(restaurant_id, status);
    CREATE INDEX IF NOT EXISTS idx_pay_rest_paid_status
      ON payments(restaurant_id, paid_at, status);
  `);

  function mapPreferenceRow(row) {
    if (!row) return null;
    return {
      normalizedMobile: row.normalized_mobile,
      mobileNumber: row.mobile_number,
      customerName: row.customer_name,
      email: row.email,
      emailVerified: Boolean(row.email_verified),
      phoneVerified: Boolean(row.phone_verified),
      whatsappVerified: Boolean(row.whatsapp_verified),
      emailEnabled: Boolean(row.email_enabled),
      smsEnabled: Boolean(row.sms_enabled),
      whatsappEnabled: Boolean(row.whatsapp_enabled),
      reminders24hEnabled: Boolean(row.reminders_24h_enabled),
      reminders2hEnabled: Boolean(row.reminders_2h_enabled),
      transactionalConsent: Boolean(row.transactional_consent),
      marketingOptIn: Boolean(row.marketing_opt_in),
      timezone: row.timezone,
      updatedAt: row.updated_at,
    };
  }

  function mapLogRow(row) {
    if (!row) return null;
    return {
      id: row.id,
      idempotencyKey: row.idempotency_key,
      reservationId: row.reservation_id,
      normalizedMobile: row.normalized_mobile,
      eventType: row.event_type,
      channel: row.channel,
      recipient: row.recipient,
      subject: row.subject,
      messageBody: row.message_body,
      status: row.status,
      attemptCount: row.attempt_count,
      maxAttempts: row.max_attempts,
      nextRetryAt: row.next_retry_at,
      providerName: row.provider_name,
      providerMessageId: row.provider_message_id,
      failureReason: row.failure_reason,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      sentAt: row.sent_at,
      deliveredAt: row.delivered_at,
    };
  }

  function upsertTable(table, restaurantId = 'rest-default') {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO restaurant_tables (
        id, restaurant_id, table_number, capacity, zone, status, shape, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(restaurant_id, id) DO UPDATE SET
        table_number = excluded.table_number,
        capacity = excluded.capacity,
        zone = excluded.zone,
        status = excluded.status,
        shape = excluded.shape,
        updated_at = excluded.updated_at
    `).run(
      table.id,
      restaurantId,
      table.tableNumber || '',
      Number(table.capacity || 2),
      table.zone || '',
      table.status || 'AVAILABLE',
      table.shape || 'rect',
      now
    );
  }

  function upsertPayment(payment, restaurantId = 'rest-default') {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO payments (
        id, restaurant_id, reservation_id, amount_cents, refunded_amount_cents,
        currency, payment_method, status, paid_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        status = excluded.status,
        refunded_amount_cents = excluded.refunded_amount_cents,
        paid_at = excluded.paid_at
    `).run(
      payment.id,
      payment.restaurantId || restaurantId,
      payment.reservationId || null,
      Number(payment.amountCents || 0),
      Number(payment.refundedAmountCents || 0),
      payment.currency || 'USD',
      payment.paymentMethod || 'CARD',
      payment.status || 'SUCCEEDED',
      payment.paidAt || now,
      payment.createdAt || now
    );
  }

  function upsertReservation(
    res,
    defaultTimezone = 'Asia/Kolkata',
    restaurantId = 'rest-default'
  ) {
    const now = new Date().toISOString();
    const norm = normalizeMobile(res.mobileNumber);
    const stmt = db.prepare(`
      INSERT INTO reservations (
        id, restaurant_id, customer_name, mobile_number, normalized_mobile, email, guests,
        date, start_time, end_time, table_id, table_label, special_requests,
        status, booking_source, timezone, cancellation_reason, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        restaurant_id = excluded.restaurant_id,
        customer_name = excluded.customer_name,
        mobile_number = excluded.mobile_number,
        normalized_mobile = excluded.normalized_mobile,
        email = excluded.email,
        guests = excluded.guests,
        date = excluded.date,
        start_time = excluded.start_time,
        end_time = excluded.end_time,
        table_id = excluded.table_id,
        table_label = excluded.table_label,
        special_requests = excluded.special_requests,
        status = excluded.status,
        booking_source = excluded.booking_source,
        timezone = excluded.timezone,
        cancellation_reason = excluded.cancellation_reason,
        updated_at = excluded.updated_at
    `);
    stmt.run(
      res.id,
      res.restaurantId || restaurantId,
      res.customerName || '',
      res.mobileNumber || '',
      norm,
      res.email || '',
      Number(res.guests || 1),
      res.date || '',
      res.startTime || '',
      res.endTime || '',
      res.tableId || null,
      res.tableLabel || '',
      res.specialRequests || '',
      res.status || 'CONFIRMED',
      res.bookingSource || 'STAFF',
      res.timezone || defaultTimezone,
      res.cancellationReason || '',
      res.createdAt || now,
      now
    );
  }

  function getReservationById(id) {
    const row = db.prepare('SELECT * FROM reservations WHERE id = ?').get(id);
    if (!row) return null;
    return {
      id: row.id,
      customerName: row.customer_name,
      mobileNumber: row.mobile_number,
      normalizedMobile: row.normalized_mobile,
      email: row.email,
      guests: row.guests,
      date: row.date,
      startTime: row.start_time,
      endTime: row.end_time,
      tableId: row.table_id,
      tableLabel: row.table_label,
      specialRequests: row.special_requests,
      status: row.status,
      timezone: row.timezone,
      cancellationReason: row.cancellation_reason,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  function listActiveConfirmedReservations() {
    const rows = db
      .prepare(
        `SELECT * FROM reservations WHERE status IN ('CONFIRMED', 'RESERVED')`
      )
      .all();
    return rows.map((row) => ({
      id: row.id,
      customerName: row.customer_name,
      mobileNumber: row.mobile_number,
      normalizedMobile: row.normalized_mobile,
      email: row.email,
      guests: row.guests,
      date: row.date,
      startTime: row.start_time,
      endTime: row.end_time,
      tableId: row.table_id,
      tableLabel: row.table_label,
      specialRequests: row.special_requests,
      status: row.status,
      timezone: row.timezone,
      cancellationReason: row.cancellation_reason,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  function getPreference(mobileNumber, defaultTimezone = 'Asia/Kolkata') {
    const norm = normalizeMobile(mobileNumber);
    if (!norm) return null;
    const row = db
      .prepare('SELECT * FROM notification_preferences WHERE normalized_mobile = ?')
      .get(norm);
    if (row) return mapPreferenceRow(row);
    return {
      normalizedMobile: norm,
      mobileNumber: String(mobileNumber || ''),
      customerName: '',
      email: '',
      emailVerified: false,
      phoneVerified: false,
      whatsappVerified: false,
      emailEnabled: false,
      smsEnabled: true,
      whatsappEnabled: false,
      reminders24hEnabled: true,
      reminders2hEnabled: true,
      transactionalConsent: true,
      marketingOptIn: false,
      timezone: defaultTimezone,
      updatedAt: null,
    };
  }

  function upsertPreference(pref, defaultTimezone = 'Asia/Kolkata') {
    const norm = normalizeMobile(pref.mobileNumber || pref.normalizedMobile);
    if (!norm) throw new Error('Valid mobile number is required for preferences.');
    const existing = db
      .prepare('SELECT * FROM notification_preferences WHERE normalized_mobile = ?')
      .get(norm);

    const nextEmail = String(
      pref.email !== undefined ? pref.email : existing?.email || ''
    ).trim();
    const emailChanged = existing && existing.email !== nextEmail;
    const now = new Date().toISOString();

    const emailVerified =
      pref.emailVerified !== undefined
        ? Number(Boolean(pref.emailVerified))
        : emailChanged
          ? 0
          : existing?.email_verified || 0;

    const phoneVerified =
      pref.phoneVerified !== undefined
        ? Number(Boolean(pref.phoneVerified))
        : existing?.phone_verified || 0;

    const whatsappVerified =
      pref.whatsappVerified !== undefined
        ? Number(Boolean(pref.whatsappVerified))
        : existing?.whatsapp_verified || 0;

    db.prepare(`
      INSERT INTO notification_preferences (
        normalized_mobile, mobile_number, customer_name, email,
        email_verified, phone_verified, whatsapp_verified,
        email_enabled, sms_enabled, whatsapp_enabled,
        reminders_24h_enabled, reminders_2h_enabled,
        transactional_consent, marketing_opt_in, timezone, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(normalized_mobile) DO UPDATE SET
        mobile_number = excluded.mobile_number,
        customer_name = excluded.customer_name,
        email = excluded.email,
        email_verified = excluded.email_verified,
        phone_verified = excluded.phone_verified,
        whatsapp_verified = excluded.whatsapp_verified,
        email_enabled = excluded.email_enabled,
        sms_enabled = excluded.sms_enabled,
        whatsapp_enabled = excluded.whatsapp_enabled,
        reminders_24h_enabled = excluded.reminders_24h_enabled,
        reminders_2h_enabled = excluded.reminders_2h_enabled,
        transactional_consent = excluded.transactional_consent,
        marketing_opt_in = excluded.marketing_opt_in,
        timezone = excluded.timezone,
        updated_at = excluded.updated_at
    `).run(
      norm,
      String(pref.mobileNumber || existing?.mobile_number || norm),
      String(
        pref.customerName !== undefined
          ? pref.customerName
          : existing?.customer_name || ''
      ),
      nextEmail,
      emailVerified,
      phoneVerified,
      whatsappVerified,
      Number(
        pref.emailEnabled !== undefined
          ? Boolean(pref.emailEnabled)
          : Boolean(existing?.email_enabled)
      ),
      Number(
        pref.smsEnabled !== undefined
          ? Boolean(pref.smsEnabled)
          : existing
            ? Boolean(existing.sms_enabled)
            : true
      ),
      Number(
        pref.whatsappEnabled !== undefined
          ? Boolean(pref.whatsappEnabled)
          : Boolean(existing?.whatsapp_enabled)
      ),
      Number(
        pref.reminders24hEnabled !== undefined
          ? Boolean(pref.reminders24hEnabled)
          : existing
            ? Boolean(existing.reminders_24h_enabled)
            : true
      ),
      Number(
        pref.reminders2hEnabled !== undefined
          ? Boolean(pref.reminders2hEnabled)
          : existing
            ? Boolean(existing.reminders_2h_enabled)
            : true
      ),
      Number(
        pref.transactionalConsent !== undefined
          ? Boolean(pref.transactionalConsent)
          : existing
            ? Boolean(existing.transactional_consent)
            : true
      ),
      Number(
        pref.marketingOptIn !== undefined
          ? Boolean(pref.marketingOptIn)
          : Boolean(existing?.marketing_opt_in)
      ),
      pref.timezone || existing?.timezone || defaultTimezone,
      now
    );

    return getPreference(norm, defaultTimezone);
  }

  function insertLogIfNew(log) {
    const existing = db
      .prepare('SELECT * FROM notification_logs WHERE idempotency_key = ?')
      .get(log.idempotencyKey);
    if (existing) {
      return { created: false, log: mapLogRow(existing) };
    }

    db.prepare(`
      INSERT INTO notification_logs (
        id, idempotency_key, reservation_id, normalized_mobile, event_type,
        channel, recipient, subject, message_body, status, attempt_count,
        max_attempts, next_retry_at, provider_name, provider_message_id,
        failure_reason, created_at, updated_at, sent_at, delivered_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      log.id,
      log.idempotencyKey,
      log.reservationId,
      log.normalizedMobile,
      log.eventType,
      log.channel,
      log.recipient,
      log.subject || '',
      log.messageBody,
      log.status,
      log.attemptCount || 0,
      log.maxAttempts || 3,
      log.nextRetryAt || null,
      log.providerName || '',
      log.providerMessageId || '',
      log.failureReason || '',
      log.createdAt,
      log.updatedAt,
      log.sentAt || null,
      log.deliveredAt || null
    );

    return { created: true, log: getLogById(log.id) };
  }

  function getLogById(id) {
    return mapLogRow(
      db.prepare('SELECT * FROM notification_logs WHERE id = ?').get(id)
    );
  }

  function getLogByProviderMessageId(providerMessageId) {
    if (!providerMessageId) return null;
    return mapLogRow(
      db
        .prepare('SELECT * FROM notification_logs WHERE provider_message_id = ?')
        .get(providerMessageId)
    );
  }

  function updateLog(id, patch) {
    const current = getLogById(id);
    if (!current) return null;
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE notification_logs SET
        status = ?,
        attempt_count = ?,
        next_retry_at = ?,
        provider_name = ?,
        provider_message_id = ?,
        failure_reason = ?,
        updated_at = ?,
        sent_at = ?,
        delivered_at = ?
      WHERE id = ?
    `).run(
      patch.status ?? current.status,
      patch.attemptCount ?? current.attemptCount,
      patch.nextRetryAt !== undefined ? patch.nextRetryAt : current.nextRetryAt,
      patch.providerName ?? current.providerName,
      patch.providerMessageId ?? current.providerMessageId,
      patch.failureReason !== undefined
        ? patch.failureReason
        : current.failureReason,
      now,
      patch.sentAt !== undefined ? patch.sentAt : current.sentAt,
      patch.deliveredAt !== undefined ? patch.deliveredAt : current.deliveredAt,
      id
    );
    return getLogById(id);
  }

  function listLogs({ reservationId, mobileNumber, limit = 100 } = {}) {
    if (reservationId) {
      return db
        .prepare(
          'SELECT * FROM notification_logs WHERE reservation_id = ? ORDER BY created_at DESC LIMIT ?'
        )
        .all(reservationId, limit)
        .map(mapLogRow);
    }
    if (mobileNumber) {
      const norm = normalizeMobile(mobileNumber);
      return db
        .prepare(
          'SELECT * FROM notification_logs WHERE normalized_mobile = ? ORDER BY created_at DESC LIMIT ?'
        )
        .all(norm, limit)
        .map(mapLogRow);
    }
    return db
      .prepare(
        'SELECT * FROM notification_logs ORDER BY created_at DESC LIMIT ?'
      )
      .all(limit)
      .map(mapLogRow);
  }

  function listDueRetries(nowIso = new Date().toISOString()) {
    return db
      .prepare(
        `SELECT * FROM notification_logs
         WHERE status = 'PENDING' AND next_retry_at IS NOT NULL AND next_retry_at <= ?
         ORDER BY next_retry_at ASC`
      )
      .all(nowIso)
      .map(mapLogRow);
  }

  function createVerification({ id, normalizedMobile, channel, target, code, expiresAt }) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO contact_verifications (
        id, normalized_mobile, channel, target, code, expires_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, normalizedMobile, channel, target, code, expiresAt, now);
  }

  function verifyCode({ normalizedMobile, channel, code }) {
    const row = db
      .prepare(
        `SELECT * FROM contact_verifications
         WHERE normalized_mobile = ? AND channel = ? AND verified_at IS NULL
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(normalizedMobile, channel);

    if (!row) {
      return { ok: false, error: 'No pending verification code found.' };
    }
    if (new Date(row.expires_at).getTime() < Date.now()) {
      return { ok: false, error: 'Verification code has expired. Request a new code.' };
    }
    if (row.code !== String(code).trim()) {
      return { ok: false, error: 'Invalid verification code.' };
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE contact_verifications SET verified_at = ? WHERE id = ?').run(
      now,
      row.id
    );
    return { ok: true, target: row.target };
  }

  return {
    db,
    upsertTable,
    upsertPayment,
    upsertReservation,
    getReservationById,
    listActiveConfirmedReservations,
    getPreference,
    upsertPreference,
    insertLogIfNew,
    getLogById,
    getLogByProviderMessageId,
    updateLog,
    listLogs,
    listDueRetries,
    createVerification,
    verifyCode,
  };
}
