import fs from 'node:fs';
import path from 'node:path';

function loadDotEnv(envPath) {
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadDotEnv(path.resolve(process.cwd(), '.env'));

export function getServerConfig() {
  return {
    port: Number(process.env.PORT || 3001),
    features: {
      smsEnabled:
        String(process.env.ENABLE_SMS || 'false')
          .trim()
          .toLowerCase() === 'true',
    },
    restaurant: {
      name: process.env.RESTAURANT_NAME || 'SmartSeat Bistro',
      address:
        process.env.RESTAURANT_ADDRESS || '42 Harborview Avenue, Suite 100',
      phone: process.env.RESTAURANT_PHONE || '+1-555-019-2834',
      timezone: process.env.RESTAURANT_TIMEZONE || 'Asia/Kolkata',
    },
    providers: {
      resendApiKey: process.env.RESEND_API_KEY || '',
      sendgridApiKey: process.env.SENDGRID_API_KEY || '',
      emailFrom:
        process.env.EMAIL_FROM || 'reservations@smartseat-bistro.example',
      twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || '',
      twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || '',
      twilioSmsFrom: process.env.TWILIO_SMS_FROM || '',
      twilioWhatsappFrom: process.env.TWILIO_WHATSAPP_FROM || '',
      twilioStatusCallbackUrl: process.env.TWILIO_STATUS_CALLBACK_URL || '',
      metaWhatsappToken: process.env.WHATSAPP_ACCESS_TOKEN || '',
      metaWhatsappPhoneId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    },
  };
}
