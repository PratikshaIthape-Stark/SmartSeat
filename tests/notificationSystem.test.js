import assert from 'node:assert/strict';
import test from 'node:test';
import { createDatabase } from '../server/db.js';
import { createApiServer } from '../server/index.js';
import { createNotificationService } from '../server/services/notificationService.js';
import { createProviderAdapters } from '../server/services/providers.js';
import {
  runDueRemindersCheck,
  zonedDateTimeToUtcMs,
} from '../server/services/reminderScheduler.js';

function createTestConfig(overrides = {}) {
  return {
    port: 0,
    features: {
      smsEnabled: true,
      ...(overrides.features || {}),
    },
    restaurant: {
      name: 'SmartSeat Bistro',
      address: '42 Harborview Avenue, Suite 100',
      phone: '+1-555-019-2834',
      timezone: 'Asia/Kolkata',
    },
    providers: {
      resendApiKey: 'test-resend-key',
      sendgridApiKey: '',
      emailFrom: 'reservations@smartseat-bistro.example',
      twilioAccountSid: 'AC_TEST',
      twilioAuthToken: 'TOKEN_TEST',
      twilioSmsFrom: '+15550001111',
      twilioWhatsappFrom: 'whatsapp:+14155238886',
      twilioStatusCallbackUrl: '',
      metaWhatsappToken: '',
      metaWhatsappPhoneId: '',
      ...(overrides.providers || {}),
    },
  };
}

function createStubFetch({ mode = 'success' } = {}) {
  const calls = [];
  let seq = 0;

  async function fetchStub(url, options = {}) {
    calls.push({ url, options });
    seq += 1;

    if (mode === 'transient-then-success' && seq === 1) {
      return {
        ok: false,
        status: 503,
        async json() {
          return { message: 'Temporary provider outage' };
        },
        async text() {
          return 'Temporary provider outage';
        },
      };
    }

    if (mode === 'permanent-fail') {
      return {
        ok: false,
        status: 400,
        async json() {
          return { message: 'Invalid recipient format' };
        },
        async text() {
          return 'Invalid recipient format';
        },
      };
    }

    if (url.includes('resend.com')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return { id: `re_msg_${seq}` };
        },
      };
    }

    if (url.includes('twilio.com')) {
      return {
        ok: true,
        status: 201,
        async json() {
          return { sid: `SM_msg_${seq}`, status: 'queued' };
        },
      };
    }

    return {
      ok: true,
      status: 200,
      async json() {
        return { id: `gen_${seq}` };
      },
    };
  }

  return { fetchStub, calls };
}

test('Booking confirmation sends Email, SMS, and WhatsApp with full details and prevents duplicates', async () => {
  const db = createDatabase(':memory:');
  const config = createTestConfig();
  const { fetchStub, calls } = createStubFetch();
  const providers = createProviderAdapters(config, fetchStub);
  const service = createNotificationService({ db, providers, config });

  db.upsertPreference({
    mobileNumber: '9811223344',
    email: 'priya@example.com',
    emailEnabled: true,
    smsEnabled: true,
    whatsappEnabled: true,
    transactionalConsent: true,
  });

  const reservation = {
    id: 'res-101',
    customerName: 'Priya Nair',
    mobileNumber: '9811223344',
    email: 'priya@example.com',
    guests: 4,
    date: '2026-12-12',
    startTime: '19:30',
    endTime: '21:00',
    tableId: 't3',
    tableLabel: 'Table T3 (4 seats, Window View)',
    status: 'CONFIRMED',
    timezone: 'Asia/Kolkata',
  };

  const firstRun = await service.notifyBookingCreated(reservation, {
    asyncDispatch: false,
  });
  assert.equal(firstRun.length, 3);
  assert.equal(calls.length, 3);

  for (const log of firstRun) {
    assert.equal(log.status, 'SENT');
    assert.ok(log.providerMessageId);
    assert.match(log.messageBody, /Priya Nair/);
    assert.match(log.messageBody, /res-101/);
    assert.match(log.messageBody, /SmartSeat Bistro/);
    assert.match(log.messageBody, /42 Harborview Avenue/);
    assert.match(log.messageBody, /\+1-555-019-2834/);
    assert.match(log.messageBody, /Table T3/);
  }

  // Idempotency: re-running confirmation does NOT duplicate
  const secondRun = await service.notifyBookingCreated(reservation, {
    asyncDispatch: false,
  });
  assert.equal(secondRun.length, 0);
  assert.equal(calls.length, 3);
});

test('Automated 24h & 2h reminders respect status, preferences, timezone, and idempotency', async () => {
  const db = createDatabase(':memory:');
  const config = createTestConfig();
  const { fetchStub } = createStubFetch();
  const providers = createProviderAdapters(config, fetchStub);
  const service = createNotificationService({ db, providers, config });

  // Active confirmed reservation in America/New_York (EST = UTC-5 in Dec)
  // 2026-12-12 19:00 America/New_York == 2026-12-13 00:00 UTC
  const startUtc = zonedDateTimeToUtcMs(
    '2026-12-12',
    '19:00',
    'America/New_York'
  );
  assert.equal(new Date(startUtc).toISOString(), '2026-12-13T00:00:00.000Z');

  db.upsertReservation({
    id: 'res-ny-1',
    customerName: 'Alex Mercer',
    mobileNumber: '9800001111',
    guests: 2,
    date: '2026-12-12',
    startTime: '19:00',
    endTime: '20:30',
    tableId: 't2',
    tableLabel: 'Table T2 (2 seats, Window View)',
    status: 'CONFIRMED',
    timezone: 'America/New_York',
  });

  // Cancelled and completed reservations must NEVER receive reminders
  db.upsertReservation({
    id: 'res-cancelled',
    customerName: 'Cancel User',
    mobileNumber: '9800002222',
    guests: 2,
    date: '2026-12-12',
    startTime: '19:00',
    endTime: '20:30',
    tableId: 't4',
    status: 'CANCELLED',
    timezone: 'America/New_York',
  });
  db.upsertReservation({
    id: 'res-completed',
    customerName: 'Done User',
    mobileNumber: '9800003333',
    guests: 2,
    date: '2026-12-12',
    startTime: '19:00',
    endTime: '20:30',
    tableId: 't5',
    status: 'COMPLETED',
    timezone: 'America/New_York',
  });

  // 23.5 hours before start -> triggers 24h reminder only for active confirmed
  const logs24h = await runDueRemindersCheck({
    db,
    notificationService: service,
    nowMs: startUtc - 23.5 * 3_600_000,
    asyncDispatch: false,
  });
  assert.equal(logs24h.length, 1);
  assert.equal(logs24h[0].reservationId, 'res-ny-1');
  assert.equal(logs24h[0].eventType, 'REMINDER_24H');

  // Re-running in same window prevents duplicates
  const dup24h = await runDueRemindersCheck({
    db,
    notificationService: service,
    nowMs: startUtc - 23 * 3_600_000,
    asyncDispatch: false,
  });
  assert.equal(dup24h.length, 0);

  // 1.5 hours before start -> triggers 2h reminder
  const logs2h = await runDueRemindersCheck({
    db,
    notificationService: service,
    nowMs: startUtc - 1.5 * 3_600_000,
    asyncDispatch: false,
  });
  assert.equal(logs2h.length, 1);
  assert.equal(logs2h[0].eventType, 'REMINDER_2H');

  // Disabling 2h reminder stops 2h reminder for another user
  db.upsertPreference({
    mobileNumber: '9800004444',
    smsEnabled: true,
    reminders2hEnabled: false,
  });
  db.upsertReservation({
    id: 'res-optout',
    customerName: 'Opt Out',
    mobileNumber: '9800004444',
    guests: 2,
    date: '2026-12-12',
    startTime: '19:00',
    endTime: '20:30',
    tableId: 't7',
    status: 'CONFIRMED',
    timezone: 'America/New_York',
  });
  const optOutLogs = await runDueRemindersCheck({
    db,
    notificationService: service,
    nowMs: startUtc - 1.5 * 3_600_000,
    asyncDispatch: false,
  });
  assert.equal(optOutLogs.length, 0);
});

test('Cancellation & Modification notifications: includes reason, ignores unchanged details', async () => {
  const db = createDatabase(':memory:');
  const config = createTestConfig();
  const { fetchStub } = createStubFetch();
  const providers = createProviderAdapters(config, fetchStub);
  const service = createNotificationService({ db, providers, config });

  const base = {
    id: 'res-mod-1',
    customerName: 'Marcus Vance',
    mobileNumber: '9823456711',
    guests: 4,
    date: '2026-12-12',
    startTime: '19:00',
    endTime: '20:30',
    tableId: 't5',
    tableLabel: 'Table T5 (4 seats, Main Dining)',
    specialRequests: 'Nut allergy',
    status: 'CONFIRMED',
  };

  // Editing only specialRequests must NOT send a modification notification
  const noChangeLogs = await service.notifyModification(
    base,
    { ...base, specialRequests: 'Nut allergy + window preferred' },
    { asyncDispatch: false }
  );
  assert.equal(noChangeLogs.length, 0);

  // Changing time & guests MUST send a modification notification
  const changedLogs = await service.notifyModification(
    base,
    { ...base, startTime: '20:00', endTime: '21:30', guests: 5, tableId: 't6', tableLabel: 'Table T6 (6 seats, Main Dining)' },
    { asyncDispatch: false }
  );
  assert.equal(changedLogs.length, 1);
  assert.equal(changedLogs[0].eventType, 'MODIFICATION');
  assert.match(changedLogs[0].messageBody, /20:00/);
  assert.match(changedLogs[0].messageBody, /Table T6/);

  // Cancellation notification includes reason & reservation ID
  const cancelLogs = await service.notifyCancellation(
    base,
    'Schedule conflict',
    { asyncDispatch: false }
  );
  assert.equal(cancelLogs.length, 1);
  assert.equal(cancelLogs[0].eventType, 'CANCELLATION');
  assert.match(cancelLogs[0].messageBody, /Schedule conflict/);
  assert.match(cancelLogs[0].messageBody, /res-mod-1/);
});

test('Missing credentials fail honestly; transient errors retry; manual retry & webhooks update status', async () => {
  // 1. Missing provider credentials -> NEVER fake SENT/DELIVERED
  const dbNoCreds = createDatabase(':memory:');
  const emptyConfig = createTestConfig({
    providers: {
      resendApiKey: '',
      sendgridApiKey: '',
      twilioAccountSid: '',
      twilioAuthToken: '',
      twilioSmsFrom: '',
      twilioWhatsappFrom: '',
    },
  });
  const emptyProviders = createProviderAdapters(emptyConfig);
  const serviceNoCreds = createNotificationService({
    db: dbNoCreds,
    providers: emptyProviders,
    config: emptyConfig,
  });

  const failedLogs = await serviceNoCreds.notifyBookingCreated(
    {
      id: 'res-no-creds',
      customerName: 'No Creds Guest',
      mobileNumber: '9877778888',
      guests: 2,
      date: '2026-12-12',
      startTime: '19:00',
      endTime: '20:30',
      tableId: 't2',
      status: 'CONFIRMED',
    },
    { asyncDispatch: false }
  );
  assert.equal(failedLogs.length, 1);
  assert.equal(failedLogs[0].status, 'FAILED');
  assert.match(failedLogs[0].failureReason, /not configured/i);

  // 2. Transient HTTP 503 schedules retry (PENDING -> SENT) + webhook (SENT -> DELIVERED)
  const dbRetry = createDatabase(':memory:');
  const config = createTestConfig();
  const { fetchStub } = createStubFetch({ mode: 'transient-then-success' });
  const providers = createProviderAdapters(config, fetchStub);
  const serviceRetry = createNotificationService({
    db: dbRetry,
    providers,
    config,
    retryDelaysMs: [10, 20, 30],
  });

  const firstAttempt = await serviceRetry.notifyBookingCreated(
    {
      id: 'res-retry-1',
      customerName: 'Retry Guest',
      mobileNumber: '9866667777',
      guests: 2,
      date: '2026-12-12',
      startTime: '19:00',
      endTime: '20:30',
      tableId: 't2',
      status: 'CONFIRMED',
    },
    { asyncDispatch: false }
  );
  assert.equal(firstAttempt[0].status, 'PENDING');
  assert.equal(firstAttempt[0].attemptCount, 1);
  assert.ok(firstAttempt[0].nextRetryAt);

  const retryOutcome = await serviceRetry.processDueRetries(
    new Date(Date.now() + 1000).toISOString()
  );
  assert.equal(retryOutcome[0].status, 'SENT');
  assert.ok(retryOutcome[0].providerMessageId);

  const webhookRes = serviceRetry.handleProviderWebhook({
    providerMessageId: retryOutcome[0].providerMessageId,
    deliveryStatus: 'delivered',
  });
  assert.equal(webhookRes.ok, true);
  assert.equal(webhookRes.log.status, 'DELIVERED');
  assert.ok(webhookRes.log.deliveredAt);
});

test('Full HTTP API handles preferences, manual retry, and verification cleanly', async () => {
  const { fetchStub } = createStubFetch({ mode: 'permanent-fail' });
  const config = createTestConfig();
  const { server, db } = createApiServer({
    dbPath: ':memory:',
    fetchImpl: fetchStub,
    configOverride: config,
    enableScheduler: false,
  });

  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Save customer preferences
    const putPref = await fetch(`${baseUrl}/api/preferences`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mobileNumber: '9812340000',
        email: 'guest@example.com',
        smsEnabled: true,
        emailEnabled: true,
        whatsappEnabled: false,
        reminders24hEnabled: true,
        reminders2hEnabled: false,
        transactionalConsent: true,
      }),
    });
    const prefData = await putPref.json();
    assert.equal(prefData.ok, true);
    assert.equal(prefData.preferences.emailEnabled, true);
    assert.equal(prefData.preferences.reminders2hEnabled, false);

    // Create event triggers notification (fails with 400 from stub)
    const createdRes = await fetch(`${baseUrl}/api/reservations/events/created`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        asyncDispatch: false,
        reservation: {
          id: 'api-res-1',
          customerName: 'API Guest',
          mobileNumber: '9812340000',
          email: 'guest@example.com',
          guests: 2,
          date: '2026-12-12',
          startTime: '19:00',
          endTime: '20:30',
          tableId: 't2',
          tableLabel: 'Table T2 (2 seats)',
          status: 'CONFIRMED',
        },
      }),
    });
    const createdData = await createdRes.json();
    assert.equal(createdData.ok, true);
    assert.equal(createdData.logs.length, 2);
    assert.equal(createdData.logs[0].status, 'FAILED');

    // Manual retry endpoint returns structured response
    const retryRes = await fetch(
      `${baseUrl}/api/notifications/${createdData.logs[0].id}/retry`,
      { method: 'POST' }
    );
    const retryJson = await retryRes.json();
    assert.equal(retryJson.ok, true);
    assert.equal(retryJson.log.status, 'FAILED');

    // Contact verification OTP flow
    db.createVerification({
      id: 'v1',
      normalizedMobile: '9812340000',
      channel: 'EMAIL',
      target: 'guest@example.com',
      code: '654321',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    const verifyRes = await fetch(`${baseUrl}/api/preferences/verify-confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mobileNumber: '9812340000',
        channel: 'EMAIL',
        code: '654321',
      }),
    });
    const verifyJson = await verifyRes.json();
    assert.equal(verifyJson.ok, true);
    assert.equal(verifyJson.preferences.emailVerified, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('ENABLE_SMS=false disables SMS completely without calling Twilio while keeping Email/WhatsApp active', async () => {
  const db = createDatabase(':memory:');
  const { fetchStub, calls } = createStubFetch();
  const config = createTestConfig({
    features: { smsEnabled: false },
    providers: {
      twilioAccountSid: '',
      twilioAuthToken: '',
      twilioSmsFrom: '',
      twilioWhatsappFrom: '',
      metaWhatsappToken: 'meta-wa-token',
      metaWhatsappPhoneId: 'phone-id-1',
    },
  });

  const providers = createProviderAdapters(config, fetchStub);
  const service = createNotificationService({ db, providers, config });

  // Direct provider call must not call Twilio and must not mark sent
  const directSms = await providers.sendSms({
    to: '9811223344',
    text: 'Should not send',
  });
  assert.equal(directSms.ok, false);
  assert.equal(directSms.disabled, true);
  assert.equal(calls.length, 0);

  db.upsertPreference({
    mobileNumber: '9811223344',
    email: 'priya@example.com',
    smsEnabled: true, // Even if customer preference had smsEnabled=true, feature flag blocks SMS
    emailEnabled: true,
    whatsappEnabled: true,
    reminders24hEnabled: true,
    reminders2hEnabled: true,
    transactionalConsent: true,
  });

  const startUtc = zonedDateTimeToUtcMs(
    '2026-12-12',
    '19:00',
    'Asia/Kolkata'
  );
  const reservation = {
    id: 'res-no-sms-1',
    customerName: 'Priya Nair',
    mobileNumber: '9811223344',
    email: 'priya@example.com',
    guests: 4,
    date: '2026-12-12',
    startTime: '19:00',
    endTime: '20:30',
    tableId: 't3',
    tableLabel: 'Table T3 (4 seats, Window View)',
    status: 'CONFIRMED',
    timezone: 'Asia/Kolkata',
  };
  db.upsertReservation(reservation, 'Asia/Kolkata');

  // 1. Booking confirmation sends EMAIL + WHATSAPP only (0 SMS)
  const confirmLogs = await service.notifyBookingCreated(reservation, {
    asyncDispatch: false,
  });
  assert.equal(confirmLogs.length, 2);
  assert.deepEqual(
    confirmLogs.map((l) => l.channel).sort(),
    ['EMAIL', 'WHATSAPP']
  );

  // 2. Reminders (24h & 2h) send EMAIL + WHATSAPP only (0 SMS)
  const rem24 = await runDueRemindersCheck({
    db,
    notificationService: service,
    nowMs: startUtc - 23.5 * 3_600_000,
    asyncDispatch: false,
  });
  assert.equal(rem24.length, 2);
  assert.ok(rem24.every((l) => l.channel !== 'SMS'));

  const rem2 = await runDueRemindersCheck({
    db,
    notificationService: service,
    nowMs: startUtc - 1.5 * 3_600_000,
    asyncDispatch: false,
  });
  assert.equal(rem2.length, 2);
  assert.ok(rem2.every((l) => l.channel !== 'SMS'));

  // 3. Cancellation sends EMAIL + WHATSAPP only (0 SMS)
  const cancelLogs = await service.notifyCancellation(
    reservation,
    'Customer requested cancellation',
    { asyncDispatch: false }
  );
  assert.equal(cancelLogs.length, 2);
  assert.ok(cancelLogs.every((l) => l.channel !== 'SMS'));

  // Verify zero Twilio calls and zero "SMS provider not configured" errors anywhere
  assert.ok(calls.every((c) => !c.url.includes('twilio.com')));
  const allDbLogs = db.listLogs();
  assert.equal(allDbLogs.filter((l) => l.channel === 'SMS').length, 0);
  assert.ok(
    allDbLogs.every(
      (l) => !String(l.failureReason || '').includes('SMS provider not configured')
    )
  );

  // 4. HTTP API health & SMS verification guard when ENABLE_SMS=false
  const { server } = createApiServer({
    dbPath: ':memory:',
    fetchImpl: fetchStub,
    configOverride: config,
    enableScheduler: false,
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  try {
    const health = await fetch(`http://127.0.0.1:${port}/api/health`).then((r) =>
      r.json()
    );
    assert.equal(health.features.smsEnabled, false);

    const smsVerify = await fetch(
      `http://127.0.0.1:${port}/api/preferences/verify-request`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobileNumber: '9811223344',
          channel: 'SMS',
          target: '9811223344',
        }),
      }
    );
    assert.equal(smsVerify.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
