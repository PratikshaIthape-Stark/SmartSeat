import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Mail,
  MessageSquare,
  Phone,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  confirmContactVerification,
  fetchNotificationLogs,
  fetchPreferences,
  requestContactVerification,
  savePreferences,
} from '../services/notificationApi';
import { NotificationStatusPill } from './NotificationBadge';

export function CustomerNotificationsModal({
  initialMobile = '',
  initialEmail = '',
  initialCustomerName = '',
  reservationId = '',
  smsFeatureEnabled = false,
  onRetryNotification,
  onClose,
}) {
  const [mobileInput, setMobileInput] = useState(initialMobile);
  const [prefs, setPrefs] = useState(null);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(Boolean(initialMobile));
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);

  const [verifyTarget, setVerifyTarget] = useState({
    channel: '',
    code: '',
    pending: false,
  });

  const loadCustomerData = useCallback(
    async (mobile) => {
      const clean = String(mobile || '').trim();
      if (!clean) return;
      setLoading(true);
      setStatusMessage(null);
      try {
        const [prefRes, logsRes] = await Promise.all([
          fetchPreferences(clean),
          fetchNotificationLogs(
            reservationId ? { reservationId } : { mobile: clean }
          ),
        ]);

        if (prefRes?.ok && prefRes.preferences) {
          setPrefs({
            ...prefRes.preferences,
            customerName:
              prefRes.preferences.customerName || initialCustomerName || '',
            email: prefRes.preferences.email || initialEmail || '',
          });
        }
        if (logsRes?.ok && Array.isArray(logsRes.logs)) {
          setLogs(logsRes.logs);
        }
      } finally {
        setLoading(false);
      }
    },
    [reservationId, initialCustomerName, initialEmail]
  );

  useEffect(() => {
    if (!initialMobile) return;
    let active = true;
    Promise.all([
      fetchPreferences(initialMobile),
      fetchNotificationLogs(
        reservationId ? { reservationId } : { mobile: initialMobile }
      ),
    ]).then(([prefRes, logsRes]) => {
      if (!active) return;
      if (prefRes?.ok && prefRes.preferences) {
        setPrefs({
          ...prefRes.preferences,
          customerName:
            prefRes.preferences.customerName || initialCustomerName || '',
          email: prefRes.preferences.email || initialEmail || '',
        });
      }
      if (logsRes?.ok && Array.isArray(logsRes.logs)) {
        setLogs(logsRes.logs);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [initialMobile, reservationId, initialCustomerName, initialEmail]);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  async function handleSavePreferences(e) {
    e.preventDefault();
    if (!prefs) return;
    if (prefs.emailEnabled && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(prefs.email)) {
      setStatusMessage({
        type: 'error',
        text: 'Please enter a valid email address to enable Email notifications.',
      });
      return;
    }

    setSaving(true);
    const res = await savePreferences(prefs);
    setSaving(false);

    if (!res?.ok) {
      setStatusMessage({
        type: 'error',
        text: res?.error || 'Could not save preferences.',
      });
      return;
    }

    setPrefs(res.preferences);
    setStatusMessage({
      type: 'success',
      text: 'Notification preferences and communication consent updated.',
    });
  }

  async function handleRequestVerification(channel) {
    if (!prefs) return;
    const target = channel === 'EMAIL' ? prefs.email : prefs.mobileNumber;
    if (!target) {
      setStatusMessage({
        type: 'error',
        text: `Enter a ${channel === 'EMAIL' ? 'valid email' : 'mobile number'} first.`,
      });
      return;
    }

    const res = await requestContactVerification({
      mobileNumber: prefs.mobileNumber,
      channel,
      target,
    });

    if (!res?.ok) {
      setStatusMessage({
        type: 'error',
        text: res?.error || `Could not send ${channel} verification code.`,
      });
      return;
    }

    setVerifyTarget({ channel, code: '', pending: true });
    setStatusMessage({
      type: 'success',
      text: res.message || `Verification code sent via ${channel}.`,
    });
  }

  async function handleConfirmVerification() {
    if (!prefs || !verifyTarget.channel || !verifyTarget.code.trim()) return;
    const res = await confirmContactVerification({
      mobileNumber: prefs.mobileNumber,
      channel: verifyTarget.channel,
      code: verifyTarget.code.trim(),
    });

    if (!res?.ok) {
      setStatusMessage({
        type: 'error',
        text: res?.error || 'Verification failed.',
      });
      return;
    }

    setPrefs(res.preferences);
    setVerifyTarget({ channel: '', code: '', pending: false });
    setStatusMessage({
      type: 'success',
      text: `${verifyTarget.channel} contact verified!`,
    });
  }

  async function handleRetry(logId) {
    const res = await onRetryNotification(logId);
    if (res?.ok && res.log) {
      setLogs((prev) => prev.map((l) => (l.id === logId ? res.log : l)));
      if (res.log.status === 'FAILED') {
        setStatusMessage({
          type: 'error',
          text: res.log.failureReason || 'Retry failed.',
        });
      } else {
        setStatusMessage({
          type: 'success',
          text: `Notification ${res.log.status.toLowerCase()}.`,
        });
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-notif-title"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="customer-notif-title"
                className="text-base font-bold text-slate-900"
              >
                Notification Preferences & History
              </h2>
              <p className="text-xs text-slate-500">
                Manage {smsFeatureEnabled ? 'Email, SMS & WhatsApp' : 'Email & WhatsApp'} alerts, verification, consent, and delivery logs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notification modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-6 px-6 py-5">
          {/* Customer Lookup */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label
                htmlFor="pref-mobile-lookup"
                className="block text-xs font-semibold text-slate-700"
              >
                Customer Mobile Number
              </label>
              <input
                id="pref-mobile-lookup"
                type="tel"
                value={mobileInput}
                onChange={(e) => setMobileInput(e.target.value)}
                placeholder="Enter customer mobile (e.g., 9811223344)"
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-amber-500 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => loadCustomerData(mobileInput)}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Load Profile
            </button>
          </div>

          {statusMessage && (
            <div
              role="alert"
              className={`flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold ${
                statusMessage.type === 'error'
                  ? 'border border-rose-200 bg-rose-50 text-rose-700'
                  : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              {statusMessage.type === 'error' ? (
                <AlertCircle className="h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {loading ? (
            <p className="text-sm text-slate-500">Loading preferences and logs...</p>
          ) : prefs ? (
            <>
              <form
                onSubmit={handleSavePreferences}
                className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Customer Email
                    </label>
                    <div className="mt-1 flex items-center gap-2">
                      <input
                        type="email"
                        value={prefs.email}
                        onChange={(e) =>
                          setPrefs((p) => ({ ...p, email: e.target.value }))
                        }
                        placeholder="guest@example.com"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-amber-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleRequestVerification('EMAIL')}
                        className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {prefs.emailVerified ? 'Verified' : 'Verify'}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Mobile Verification
                    </label>
                    <div className="mt-1 flex items-center gap-2">
                      <span className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700">
                        {prefs.mobileNumber}
                      </span>
                      {smsFeatureEnabled && (
                        <button
                          type="button"
                          onClick={() => handleRequestVerification('SMS')}
                          className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          {prefs.phoneVerified ? 'Verified' : 'Verify SMS'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {verifyTarget.pending && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
                    <span className="text-xs font-semibold text-amber-900">
                      Enter 6-digit {verifyTarget.channel} code:
                    </span>
                    <input
                      type="text"
                      value={verifyTarget.code}
                      onChange={(e) =>
                        setVerifyTarget((v) => ({ ...v, code: e.target.value }))
                      }
                      placeholder="123456"
                      className="w-28 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleConfirmVerification}
                      className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      Confirm Code
                    </button>
                  </div>
                )}

                {/* Channel Checkboxes */}
                <div>
                  <p className="text-xs font-bold text-slate-700">
                    Preferred Notification Channels
                  </p>
                  <div
                    className={`mt-2 grid grid-cols-1 gap-2 ${
                      smsFeatureEnabled ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                    }`}
                  >
                    {smsFeatureEnabled && (
                      <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
                        <input
                          type="checkbox"
                          checked={prefs.smsEnabled}
                          onChange={(e) =>
                            setPrefs((p) => ({
                              ...p,
                              smsEnabled: e.target.checked,
                            }))
                          }
                          className="h-4 w-4 rounded text-amber-600"
                        />
                        <Phone className="h-3.5 w-3.5 text-slate-500" />
                        SMS
                      </label>
                    )}

                    <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={prefs.emailEnabled}
                        onChange={(e) =>
                          setPrefs((p) => ({
                            ...p,
                            emailEnabled: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 rounded text-amber-600"
                      />
                      <Mail className="h-3.5 w-3.5 text-slate-500" />
                      Email
                    </label>

                    <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={prefs.whatsappEnabled}
                        onChange={(e) =>
                          setPrefs((p) => ({
                            ...p,
                            whatsappEnabled: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 rounded text-amber-600"
                      />
                      <MessageSquare className="h-3.5 w-3.5 text-slate-500" />
                      WhatsApp
                    </label>
                  </div>
                </div>

                {/* Optional Reminders & Consent */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={prefs.reminders24hEnabled}
                      onChange={(e) =>
                        setPrefs((p) => ({
                          ...p,
                          reminders24hEnabled: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded text-amber-600"
                    />
                    24-hour booking reminder
                  </label>

                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={prefs.reminders2hEnabled}
                      onChange={(e) =>
                        setPrefs((p) => ({
                          ...p,
                          reminders2hEnabled: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded text-amber-600"
                    />
                    2-hour booking reminder
                  </label>
                </div>

                <div className="space-y-2 border-t border-slate-200 pt-3">
                  <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={prefs.transactionalConsent}
                      onChange={(e) =>
                        setPrefs((p) => ({
                          ...p,
                          transactionalConsent: e.target.checked,
                        }))
                      }
                      className="mt-0.5 h-4 w-4 rounded text-amber-600"
                    />
                    <span>
                      <strong className="inline-flex items-center gap-1">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                        Transactional booking communications:
                      </strong>{' '}
                      Consent to receive essential reservation updates,
                      modifications, cancellations, and reminders on selected channels.
                    </span>
                  </label>

                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={prefs.marketingOptIn}
                      onChange={(e) =>
                        setPrefs((p) => ({
                          ...p,
                          marketingOptIn: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 rounded text-amber-600"
                    />
                    Optional seasonal dining offers & special event updates
                  </label>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {saving ? 'Saving...' : 'Save Preferences'}
                  </button>
                </div>
              </form>

              {/* Notification History */}
              {(() => {
                const visibleLogs = smsFeatureEnabled
                  ? logs
                  : logs.filter((l) => l.channel !== 'SMS');
                return (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        Notification History ({visibleLogs.length})
                      </h3>
                      <button
                        type="button"
                        onClick={() => loadCustomerData(prefs.mobileNumber)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Refresh
                      </button>
                    </div>

                    {visibleLogs.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                        No notifications have been dispatched for this customer yet.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {visibleLogs.map((log) => (
                      <div
                        key={log.id}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-900">
                              {log.eventType.replaceAll('_', ' ')}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                              {log.channel}
                            </span>
                            <span className="text-slate-500">
                              {log.recipient}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <NotificationStatusPill status={log.status} />
                            {log.status === 'FAILED' && (
                              <button
                                type="button"
                                onClick={() => handleRetry(log.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
                              >
                                <RefreshCw className="h-3 w-3" />
                                Retry
                              </button>
                            )}
                          </div>
                        </div>

                        {log.failureReason && (
                          <p className="mt-1.5 text-[11px] font-medium text-rose-600">
                            Failure reason: {log.failureReason}
                          </p>
                        )}

                        <p className="mt-1.5 line-clamp-2 whitespace-pre-line text-[11px] text-slate-500">
                          {log.messageBody}
                        </p>
                        <p className="mt-1 text-[10px] text-slate-400">
                          Attempts: {log.attemptCount}/{log.maxAttempts} ·{' '}
                          {new Date(log.createdAt).toLocaleString()}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
                );
              })()}
            </>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
              Enter a customer mobile number above and click Load Profile to manage preferences or view notification history.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
