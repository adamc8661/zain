import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

const runtimeSessionSecret =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

export const config = {
  port: Number(process.env.PORT || 3000),
  appUrl: (process.env.APP_URL || '').replace(/\/$/, ''),
  adminPasswordEnv: (process.env.ADMIN_PASSWORD || '').trim(),
  sessionSecret: runtimeSessionSecret,
  bank: {
    iban: (process.env.ZAIN_BANK_IBAN || 'CZ6520100000002401234567').replace(/\s+/g, ''),
    accountCz: process.env.ZAIN_BANK_ACCOUNT_CZ || '2401234567/2010',
    companyName: process.env.ZAIN_COMPANY_NAME || 'zain.cz s.r.o.',
    companyIco: process.env.ZAIN_COMPANY_ICO || '12345678',
    vatNote: 'Nejsme plátci DPH',
  },
  pricing: {
    minDiscountPercent: 20,
    depositRate: 0.12,
    minDepositCzk: 500,
  },
  deadlines: {
    nightPauseStartHour: Number(process.env.NIGHT_PAUSE_START || 21),
    nightPauseEndHour: Number(process.env.NIGHT_PAUSE_END || 8),
    ownerStandardHours: 6,
    ownerStandardReminderHours: 2,
    ownerUrgentHours: 3,
    ownerUrgentReminderHours: 1,
    guestPaymentHours: 3,
    guestNightConfirmHour: 10,
  },
  fioApiToken: (process.env.FIO_API_TOKEN || '').trim(),
  smsGatewayUrl: (process.env.SMS_GATEWAY_URL || '').trim(),
  smsGatewayKey: (process.env.SMS_GATEWAY_KEY || '').trim(),
};
