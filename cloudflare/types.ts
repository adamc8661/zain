import type { D1Database, Fetcher, R2Bucket } from '@cloudflare/workers-types';

export interface CloudflareEnv {
  DB: D1Database;
  UPLOADS: R2Bucket;
  ASSETS?: Fetcher;

  // Non-secret config vars (wrangler.jsonc "vars")
  APP_URL?: string;
  ZAIN_BANK_IBAN?: string;
  ZAIN_BANK_ACCOUNT_CZ?: string;
  ZAIN_COMPANY_NAME?: string;
  ZAIN_COMPANY_ICO?: string;
  NIGHT_PAUSE_START?: string;
  NIGHT_PAUSE_END?: string;
  EMAIL_FROM?: string;
  SMS_GATEWAY_URL?: string;

  // Secrets (configured via `wrangler secret put ...`)
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  RESEND_API_KEY?: string;
  SMS_GATEWAY_KEY?: string;
  FIO_API_TOKEN?: string;
  GOOGLE_PLACES_API_KEY?: string;
}

export function getPublicBankConfig(env: CloudflareEnv) {
  return {
    iban: (env.ZAIN_BANK_IBAN || 'CZ6520100000002401234567').replace(/\s+/g, ''),
    accountCz: env.ZAIN_BANK_ACCOUNT_CZ || '2401234567/2010',
    companyName: env.ZAIN_COMPANY_NAME || 'zain.cz s.r.o.',
    companyIco: env.ZAIN_COMPANY_ICO || '12345678',
    vatNote: 'Nejsme plátci DPH',
  };
}
