function isTransientHttpStatus(status) {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

function normalizePhoneForTwilio(phone = '') {
  const trimmed = String(phone).trim();
  if (trimmed.startsWith('+')) return trimmed;
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `+91${digits}`;
  return `+${digits}`;
}

export function createProviderAdapters(config, fetchImpl = globalThis.fetch) {
  const { providers } = config;

  async function sendViaResend({ to, subject, text }) {
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${providers.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: providers.emailFrom,
        to: [to],
        subject,
        text,
      }),
    });

    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        transient: isTransientHttpStatus(res.status),
        providerName: 'Resend',
        failureReason:
          body?.message || `Resend returned HTTP ${res.status}`,
      };
    }

    if (!body?.id) {
      return {
        ok: false,
        transient: true,
        providerName: 'Resend',
        failureReason: 'Resend did not return a confirmation message ID.',
      };
    }

    return {
      ok: true,
      status: 'SENT',
      providerName: 'Resend',
      providerMessageId: body.id,
    };
  }

  async function sendViaSendGrid({ to, subject, text }) {
    const res = await fetchImpl('https://api.sendgrid.com/v3/mail/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${providers.sendgridApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: to }] }],
        from: { email: providers.emailFrom },
        subject,
        content: [{ type: 'text/plain', value: text }],
      }),
    });

    const msgId = res.headers?.get?.('x-message-id') || '';
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        transient: isTransientHttpStatus(res.status),
        providerName: 'SendGrid',
        failureReason: errText || `SendGrid returned HTTP ${res.status}`,
      };
    }

    if (!msgId) {
      return {
        ok: false,
        transient: true,
        providerName: 'SendGrid',
        failureReason: 'SendGrid did not return x-message-id confirmation.',
      };
    }

    return {
      ok: true,
      status: 'SENT',
      providerName: 'SendGrid',
      providerMessageId: msgId,
    };
  }

  async function sendViaTwilio({ to, from, body, channelLabel }) {
    const sid = providers.twilioAccountSid;
    const token = providers.twilioAuthToken;
    const auth = Buffer.from(`${sid}:${token}`).toString('base64');

    const params = new URLSearchParams({
      To: to,
      From: from,
      Body: body,
    });
    if (providers.twilioStatusCallbackUrl) {
      params.set('StatusCallback', providers.twilioStatusCallbackUrl);
    }

    const res = await fetchImpl(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      }
    );

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        transient: isTransientHttpStatus(res.status),
        providerName: channelLabel,
        failureReason:
          data?.message || `Twilio returned HTTP ${res.status}`,
      };
    }

    if (!data?.sid) {
      return {
        ok: false,
        transient: true,
        providerName: channelLabel,
        failureReason: 'Twilio did not return a message SID.',
      };
    }

    const twilioStatus = String(data.status || '').toLowerCase();
    return {
      ok: true,
      status: twilioStatus === 'delivered' ? 'DELIVERED' : 'SENT',
      providerName: channelLabel,
      providerMessageId: data.sid,
    };
  }

  async function sendViaMetaWhatsApp({ to, text }) {
    const cleanPhone = normalizePhoneForTwilio(to).replace(/^\+/, '');
    const res = await fetchImpl(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(providers.metaWhatsappPhoneId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${providers.metaWhatsappToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: cleanPhone,
          type: 'text',
          text: { body: text },
        }),
      }
    );

    const data = await res.json().catch(() => ({}));
    const msgId = data?.messages?.[0]?.id;
    if (!res.ok || !msgId) {
      return {
        ok: false,
        transient: isTransientHttpStatus(res.status),
        providerName: 'MetaWhatsApp',
        failureReason:
          data?.error?.message || `WhatsApp Cloud API HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      status: 'SENT',
      providerName: 'MetaWhatsApp',
      providerMessageId: msgId,
    };
  }

  return {
    async sendEmail({ to, subject, text }) {
      if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
        return {
          ok: false,
          transient: false,
          providerName: 'Email',
          failureReason: 'Invalid or missing customer email address.',
        };
      }
      try {
        if (providers.resendApiKey) {
          return await sendViaResend({ to, subject, text });
        }
        if (providers.sendgridApiKey) {
          return await sendViaSendGrid({ to, subject, text });
        }
        return {
          ok: false,
          transient: false,
          providerName: 'Email',
          failureReason:
            'Email provider not configured (set RESEND_API_KEY or SENDGRID_API_KEY in server .env).',
        };
      } catch (err) {
        return {
          ok: false,
          transient: true,
          providerName: 'Email',
          failureReason: err?.message || 'Network error reaching email provider.',
        };
      }
    },

    async sendSms({ to, text }) {
      if (!config.features?.smsEnabled) {
        return {
          ok: false,
          disabled: true,
          transient: false,
          providerName: 'TwilioSMS',
          failureReason: 'SMS notifications are disabled (ENABLE_SMS=false).',
        };
      }
      const normalized = normalizePhoneForTwilio(to);
      if (!normalized) {
        return {
          ok: false,
          transient: false,
          providerName: 'TwilioSMS',
          failureReason: 'Invalid or missing customer mobile number.',
        };
      }
      if (
        !providers.twilioAccountSid ||
        !providers.twilioAuthToken ||
        !providers.twilioSmsFrom
      ) {
        return {
          ok: false,
          transient: false,
          providerName: 'TwilioSMS',
          failureReason:
            'SMS provider not configured (set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_SMS_FROM in server .env).',
        };
      }
      try {
        return await sendViaTwilio({
          to: normalized,
          from: providers.twilioSmsFrom,
          body: text,
          channelLabel: 'TwilioSMS',
        });
      } catch (err) {
        return {
          ok: false,
          transient: true,
          providerName: 'TwilioSMS',
          failureReason: err?.message || 'Network error reaching Twilio SMS.',
        };
      }
    },

    async sendWhatsapp({ to, text }) {
      const normalized = normalizePhoneForTwilio(to);
      if (!normalized) {
        return {
          ok: false,
          transient: false,
          providerName: 'WhatsApp',
          failureReason: 'Invalid or missing customer WhatsApp number.',
        };
      }
      try {
        if (providers.metaWhatsappToken && providers.metaWhatsappPhoneId) {
          return await sendViaMetaWhatsApp({ to: normalized, text });
        }
        if (
          providers.twilioAccountSid &&
          providers.twilioAuthToken &&
          providers.twilioWhatsappFrom
        ) {
          const from = providers.twilioWhatsappFrom.startsWith('whatsapp:')
            ? providers.twilioWhatsappFrom
            : `whatsapp:${providers.twilioWhatsappFrom}`;
          return await sendViaTwilio({
            to: `whatsapp:${normalized}`,
            from,
            body: text,
            channelLabel: 'TwilioWhatsApp',
          });
        }
        return {
          ok: false,
          transient: false,
          providerName: 'WhatsApp',
          failureReason:
            'WhatsApp provider not configured (set Twilio WhatsApp or Meta WhatsApp Cloud credentials in server .env).',
        };
      } catch (err) {
        return {
          ok: false,
          transient: true,
          providerName: 'WhatsApp',
          failureReason:
            err?.message || 'Network error reaching WhatsApp provider.',
        };
      }
    },

    getProviderReadiness() {
      const smsFeatureEnabled = Boolean(config.features?.smsEnabled);
      return {
        emailConfigured: Boolean(
          providers.resendApiKey || providers.sendgridApiKey
        ),
        smsEnabled: smsFeatureEnabled,
        smsConfigured: Boolean(
          smsFeatureEnabled &&
            providers.twilioAccountSid &&
            providers.twilioAuthToken &&
            providers.twilioSmsFrom
        ),
        whatsappConfigured: Boolean(
          (providers.metaWhatsappToken && providers.metaWhatsappPhoneId) ||
            (providers.twilioAccountSid &&
              providers.twilioAuthToken &&
              providers.twilioWhatsappFrom)
        ),
      };
    },
  };
}
