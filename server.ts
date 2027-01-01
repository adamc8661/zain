import { ZipArchive } from 'archiver';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  buildSpdPayload,
  calculateDeposit,
  calculateDiscountPercent,
  computeEffectivePricing,
  DEMAND_FREE_LEADS_LIMIT,
  DEMAND_MAX_RESPONSES,
  DEMAND_TAGS,
  getRegionCountry,
  type AdminFinancialSummary,
  type AdminOffer,
  type BlockedDateRange,
  type BookingMode,
  type DemandGuestPayload,
  type DemandOfferItem,
  type DemandRespondPayload,
  type DemandStatus,
  type OfferStatus,
  type OwnerEarningsSummary,
  type PricingMode,
  type PropertyRecord,
  type PublicDemand,
  type PublicOffer,
} from './src/shared/types.ts';
import { config } from './server/config.ts';
import {
  autoPublishPropertyIcalGaps,
  markReservationPaidInternal,
  runBankSyncCron,
  runRemindersAndExpireCron,
  syncPropertyIcalInternal,
} from './server/cron.ts';
import { db, initDatabase } from './server/db.ts';
import {
  detectFreeGaps,
  diffIsoDays,
  generatePropertyIcs,
  generateSampleExternalIcs,
  getExcludedDatesInRange,
  getUpcomingHolidays,
  isoDateAddDays,
  rangesOverlap,
  validatePublicIcalUrl,
} from './server/ical.ts';
import {
  notifyGuestNewDemandOffer,
  notifyGuestOwnerRejected,
  notifyGuestPaymentReady,
  notifyOwnerNewDemand,
  notifyOwnerNewReservation,
  notifyOwnerOfferSubmitted,
  notifyOwnerPortalLink,
  notifyWaitlistAvailable,
  sendDemandVerificationCode,
} from './server/mailer.ts';
import { calculateOwnerDeadlines, calculatePaymentDeadline } from './server/timeLogic.ts';

initDatabase();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

const uploadsDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir, { maxAge: '7d', index: false }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 6,
    fileSize: 6 * 1024 * 1024,
  },
});

function detectImageExt(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function safeJsonParseArray(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function slugifyCzech(input: string): string {
  const base = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'nabidka'}-${suffix}`;
}

function sanitizeSafeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function isValidPhone(phone: string): boolean {
  return /^[+\d\s()]{7,25}$/.test(phone);
}

function isValidIsoDate(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val) && !Number.isNaN(new Date(`${val}T00:00:00Z`).getTime());
}

function generateVariableSymbol(reservationId: number): string {
  const yearPrefix = String(new Date().getFullYear()).slice(-2);
  const randTail = String(crypto.randomInt(10, 99));
  return `${yearPrefix}${String(reservationId).padStart(6, '0')}${randTail}`;
}

function sanitizeTimeHHMM(val: unknown, fallback: string): string {
  const cleaned = String(val || '').trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(cleaned) ? cleaned : fallback;
}

function serializePublicOffer(row: Record<string, unknown>, waitlistCount = 0): PublicOffer {
  const pricing = computeEffectivePricing({
    original_price: Number(row.original_price),
    discount_price: Number(row.discount_price),
    date_from: String(row.date_from),
    pricing_mode: String(row.pricing_mode || 'fixed'),
    min_price: row.min_price !== null && row.min_price !== undefined ? Number(row.min_price) : null,
    drop_step_czk: Number(row.drop_step_czk || 0),
  });

  const depositAmount = calculateDeposit(
    pricing.current_price,
    config.pricing.depositRate,
    config.pricing.minDepositCzk
  );
  const remainingAmount = Math.max(0, pricing.current_price - depositAmount);

  const bookingMode: BookingMode = String(row.booking_mode || 'request') === 'instant' ? 'instant' : 'request';
  const icalConnected =
    Boolean(row.prop_ical_url && String(row.prop_ical_url).trim().length > 0) ||
    Boolean(row.prop_ical_synced_at);

  return {
    id: Number(row.id),
    property_id: row.property_id ? Number(row.property_id) : null,
    unit_id: row.unit_id ? Number(row.unit_id) : null,
    unit_name: String(row.unit_name || ''),
    slug: String(row.slug),
    public_title: String(row.public_title),
    property_name: String(row.private_name || row.public_title),
    property_address: String(row.private_address || ''),
    property_type: String(row.property_type),
    region: String(row.region),
    city: String(row.city),
    mood_tags: safeJsonParseArray(row.mood_tags),
    amenities: safeJsonParseArray(row.amenities),
    date_from: String(row.date_from),
    date_to: String(row.date_to),
    nights: Number(row.nights),
    capacity: Number(row.capacity),
    original_price: pricing.original_price,
    discount_price: pricing.current_price,
    base_discount_price: pricing.base_discount_price,
    savings_amount: pricing.savings_amount,
    discount_percent: pricing.discount_percent,
    deposit_amount: depositAmount,
    remaining_amount: remainingAmount,
    pricing_mode: pricing.pricing_mode,
    min_price: pricing.min_price,
    drop_step_czk: pricing.drop_step_czk,
    next_drop_price: pricing.next_drop_price,
    next_drop_amount: pricing.next_drop_amount,
    days_until_start: pricing.days_until_start,
    is_at_floor: pricing.is_at_floor,
    booking_mode: bookingMode,
    ical_connected: icalConnected,
    checkin_time: String(row.prop_checkin_time || '15:00'),
    checkout_time: String(row.prop_checkout_time || '10:00'),
    owner_name: '',
    owner_phone: '',
    owner_email: '',
    owner_url: '',
    description: String(row.description),
    images: safeJsonParseArray(row.images_json),
    is_featured: Number(row.is_featured) === 1,
    rating_score: Number(row.rating_score || 0),
    reviews_count: Number(row.reviews_count || 0),
    rating_source: String(row.rating_source || (Number(row.rating_score) > 0 ? 'google' : '')),
    google_place_id: '',
    google_maps_url: '',
    status: String(row.status) as OfferStatus,
    waitlist_count: waitlistCount,
    created_at: String(row.created_at),
  };
}

function serializeAdminOffer(row: Record<string, unknown>, waitlistCount = 0): AdminOffer {
  return {
    ...serializePublicOffer(row, waitlistCount),
    property_name: String(row.private_name || row.public_title),
    property_address: String(row.private_address || ''),
    owner_name: String(row.owner_name || ''),
    owner_phone: String(row.owner_phone || ''),
    owner_email: String(row.owner_email || ''),
    owner_url: String(row.owner_url || ''),
    private_name: String(row.private_name),
    private_address: String(row.private_address),
    manage_token: String(row.manage_token),
  };
}

function serializeProperty(row: Record<string, unknown>, includeOwnerToken = false): PropertyRecord {
  const result: PropertyRecord = {
    id: Number(row.id),
    slug: String(row.slug),
    name: String(row.name),
    public_title: String(row.public_title),
    property_type: String(row.property_type),
    region: String(row.region),
    city: String(row.city),
    address: String(row.address),
    description: String(row.description),
    capacity: Number(row.capacity),
    default_night_price: Number(row.default_night_price || 5000),
    mood_tags: safeJsonParseArray(row.mood_tags),
    amenities: safeJsonParseArray(row.amenities),
    images: safeJsonParseArray(row.images_json),
    owner_name: String(row.owner_name),
    owner_email: String(row.owner_email),
    owner_phone: String(row.owner_phone),
    owner_url: String(row.owner_url || ''),
    booking_mode: String(row.booking_mode) === 'instant' ? 'instant' : 'request',
    checkin_time: String(row.checkin_time || '15:00'),
    checkout_time: String(row.checkout_time || '10:00'),
    ical_import_url: String(row.ical_import_url || ''),
    ical_export_token: String(row.ical_export_token),
    ical_last_synced_at: row.ical_last_synced_at ? String(row.ical_last_synced_at) : null,
    ical_last_error: row.ical_last_error ? String(row.ical_last_error) : null,
    ical_auto_publish: Number(row.ical_auto_publish ?? 1) === 1,
    ical_exclude_weekends: Number(row.ical_exclude_weekends ?? 0) === 1,
    ical_exclude_holidays: Number(row.ical_exclude_holidays ?? 0) === 1,
    ical_auto_discount_percent: Math.max(
      20,
      Math.min(60, Math.round(Number(row.ical_auto_discount_percent ?? 25)))
    ),
    ical_auto_horizon_days: Math.max(
      7,
      Math.min(60, Math.round(Number(row.ical_auto_horizon_days ?? 21)))
    ),
    rating_score: Number(row.rating_score || 0),
    reviews_count: Number(row.reviews_count || 0),
    rating_source: String(row.rating_source || ''),
    google_place_id: String(row.google_place_id || ''),
    google_maps_url: String(row.google_maps_url || ''),
    rating_synced_at: row.rating_synced_at ? String(row.rating_synced_at) : null,
    active_slots_count: row.active_slots_count !== undefined ? Number(row.active_slots_count) : undefined,
    blocked_ranges_count: row.blocked_ranges_count !== undefined ? Number(row.blocked_ranges_count) : undefined,
    created_at: String(row.created_at),
  };
  if (includeOwnerToken) {
    result.owner_token = String(row.owner_token);
  }
  return result;
}

// ===================================================
// Password Hashing & Signed Bearer Token Auth
// ===================================================
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function createAdminToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: username,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', config.sessionSecret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): { sub: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', config.sessionSecret)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    if (!decoded.sub || !decoded.exp || Date.now() > decoded.exp) {
      return null;
    }
    return { sub: decoded.sub };
  } catch {
    return null;
  }
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Vyžadováno přihlášení do administrace.' });
    return;
  }
  const verified = verifyAdminToken(match[1]);
  if (!verified) {
    res.status(401).json({ error: 'Relace vypršela, přihlaste se znovu.' });
    return;
  }
  next();
}

function saveUploadedImages(files: Express.Multer.File[]): { images: string[]; error?: string } {
  const savedImages: string[] = [];
  for (const file of files) {
    const ext = detectImageExt(file.buffer);
    if (!ext) {
      return {
        images: [],
        error: 'Nahrávat lze pouze platné obrázky ve formátu JPG, PNG nebo WebP.',
      };
    }
    const filename = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const targetPath = path.resolve(uploadsDir, filename);
    if (!targetPath.startsWith(uploadsDir + path.sep)) {
      return { images: [], error: 'Neplatná cesta souboru.' };
    }
    fs.writeFileSync(targetPath, file.buffer);
    savedImages.push(`/uploads/${filename}`);
  }
  if (savedImages.length === 0) {
    savedImages.push('/src/assets/images/offer_beskydy_roubenka_1797335783090.jpg');
  }
  return { images: savedImages };
}

function buildOwnerPortalPayload(propRow: Record<string, unknown>) {
  const propertyId = Number(propRow.id);
  const todayStr = new Date().toISOString().slice(0, 10);

  const offerRows = db
    .prepare(
      `
      SELECT o.*, p.ical_import_url as prop_ical_url, p.ical_last_synced_at as prop_ical_synced_at,
        (SELECT COUNT(*) FROM waitlist w WHERE w.offer_id = o.id AND w.notified = 0) as waitlist_count
      FROM offers o
      LEFT JOIN properties p ON p.id = o.property_id
      WHERE o.property_id = ?
      ORDER BY o.date_from ASC, o.id DESC
    `
    )
    .all(propertyId) as Record<string, unknown>[];

  const reservationRows = db
    .prepare(
      `
      SELECT r.*, o.public_title as offer_title, o.private_name as property_name, o.slug as offer_slug,
             o.region as offer_region, o.city as offer_city, o.date_from, o.date_to, o.nights
      FROM reservations r
      JOIN offers o ON o.id = r.offer_id
      WHERE o.property_id = ?
      ORDER BY r.created_at DESC, r.id DESC
    `
    )
    .all(propertyId) as Record<string, unknown>[];

  const blockedRows = db
    .prepare(
      `
      SELECT id, property_id, date_from, date_to, source, summary, created_at
      FROM property_blocked_dates
      WHERE property_id = ? AND date_to >= ?
      ORDER BY date_from ASC
    `
    )
    .all(propertyId, todayStr) as BlockedDateRange[];

  const offers = offerRows.map((r) => serializePublicOffer(r, Number(r.waitlist_count || 0)));

  const excludeWeekends = Number(propRow.ical_exclude_weekends ?? 0) === 1;
  const excludeHolidays = Number(propRow.ical_exclude_holidays ?? 0) === 1;
  const autoDiscountPercent = Math.max(
    20,
    Math.min(60, Math.round(Number(propRow.ical_auto_discount_percent ?? 25)))
  );
  const autoHorizonDays = Math.max(
    7,
    Math.min(60, Math.round(Number(propRow.ical_auto_horizon_days ?? 21)))
  );
  const country = getRegionCountry(String(propRow.region || ''));

  const detectedGaps = detectFreeGaps({
    blockedRanges: blockedRows,
    existingOffers: offers.map((o) => ({
      date_from: o.date_from,
      date_to: o.date_to,
      status: o.status,
    })),
    defaultNightPrice: Number(propRow.default_night_price || 5000),
    todayIso: todayStr,
    horizonDays: autoHorizonDays,
    excludeWeekends,
    excludeHolidays,
    country,
    discountPercent: autoDiscountPercent,
  });

  const upcomingHolidays = getUpcomingHolidays(todayStr, 90, country);
  const excludedDates = getExcludedDatesInRange({
    todayIso: todayStr,
    days: 21,
    excludeWeekends,
    excludeHolidays,
    country,
  });

  const earnings: OwnerEarningsSummary = {
    paid_reservations_count: 0,
    waiting_payment_count: 0,
    waiting_owner_count: 0,
    total_owner_payout_czk: 0,
    total_booking_fees_czk: 0,
    pending_payout_czk: 0,
  };

  for (const r of reservationRows) {
    const st = String(r.status);
    if (st === 'paid' || st === 'confirmed') {
      earnings.paid_reservations_count += 1;
      earnings.total_owner_payout_czk += Number(r.remaining_amount || r.total_price || 0);
      earnings.total_booking_fees_czk += Number(r.deposit_amount || 0);
    } else if (st === 'waiting_payment') {
      earnings.waiting_payment_count += 1;
      earnings.pending_payout_czk += Number(r.remaining_amount || r.total_price || 0);
    } else if (st === 'waiting_owner') {
      earnings.waiting_owner_count += 1;
      earnings.pending_payout_czk += Number(r.remaining_amount || r.total_price || 0);
    }
  }

  const units = db
    .prepare(
      `
      SELECT id, property_id, name, capacity, default_night_price, units_count, description, created_at
      FROM property_units
      WHERE property_id = ?
      ORDER BY id ASC
    `
    )
    .all(propertyId);

  const gapTemplates = db
    .prepare(
      `
      SELECT t.id, t.property_id, t.unit_id, COALESCE(u.name, '') as unit_name,
             t.name, t.nights, t.discount_percent, t.booking_mode, t.created_at
      FROM property_gap_templates t
      LEFT JOIN property_units u ON u.id = t.unit_id
      WHERE t.property_id = ?
      ORDER BY t.id ASC
    `
    )
    .all(propertyId);

  const icalSources = db
    .prepare(
      `
      SELECT id, property_id, label, url, last_synced_at, last_error, events_count, created_at
      FROM property_ical_sources
      WHERE property_id = ?
      ORDER BY id ASC
    `
    )
    .all(propertyId);

  return {
    property: serializeProperty(propRow, false),
    offers,
    units,
    gap_templates: gapTemplates,
    ical_sources: icalSources,
    reservations: reservationRows.map((r) => ({
      ...r,
      guest_email: String(r.guest_email),
      guest_phone: String(r.guest_phone),
      reminder_sent: Number(r.reminder_sent) === 1,
    })),
    blocked_dates: blockedRows,
    detected_gaps: detectedGaps,
    upcoming_holidays: upcomingHolidays,
    excluded_dates: excludedDates,
    earnings,
    ical_export_path: `/api/ical/${String(propRow.ical_export_token)}.ics`,
  };
}

// ===================================================
// Public API Routes
// ===================================================
app.get('/api/config/public', (_req, res) => {
  res.json({
    minDiscountPercent: config.pricing.minDiscountPercent,
    bookingFeePercent: Math.round(config.pricing.depositRate * 100),
    depositRate: config.pricing.depositRate,
    minDepositCzk: config.pricing.minDepositCzk,
  });
});

function splitCsvQuery(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

function offerHasAmenity(amenities: string[], target: string): boolean {
  if (amenities.includes(target)) return true;
  if (target === 'Venkovní koupací sud' && amenities.includes('Bazén nebo koupací sud')) return true;
  if (target === 'Bazén' && amenities.includes('Bazén nebo koupací sud')) return true;
  return false;
}

app.get('/api/offers', (req, res) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const singleRegion = typeof req.query.region === 'string' ? req.query.region.trim() : '';
  const regionsList = splitCsvQuery(req.query.regions);
  if (singleRegion && !regionsList.includes(singleRegion)) regionsList.push(singleRegion);

  const dateFrom = typeof req.query.date_from === 'string' ? req.query.date_from.trim() : '';
  const dateTo = typeof req.query.date_to === 'string' ? req.query.date_to.trim() : '';
  const capacity = Number(req.query.capacity || 0);

  const singleMood = typeof req.query.mood === 'string' ? req.query.mood.trim() : '';
  const moodsList = splitCsvQuery(req.query.moods);
  if (singleMood && !moodsList.includes(singleMood)) moodsList.push(singleMood);

  const singlePropertyType =
    typeof req.query.property_type === 'string' ? req.query.property_type.trim() : '';
  const propertyTypesList = splitCsvQuery(req.query.property_types);
  if (singlePropertyType && !propertyTypesList.includes(singlePropertyType)) {
    propertyTypesList.push(singlePropertyType);
  }

  const amenitiesList = splitCsvQuery(req.query.amenities);
  const queryText = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const maxPrice = Number(req.query.max_price || 0);
  const minDiscount = Number(req.query.min_discount || 0);
  const minNights = Number(req.query.min_nights || 0);
  const maxNights = Number(req.query.max_nights || 0);
  const bookingModeFilter = typeof req.query.booking_mode === 'string' ? req.query.booking_mode.trim() : '';
  const pricingModeFilter = typeof req.query.pricing_mode === 'string' ? req.query.pricing_mode.trim() : '';

  const featured = req.query.featured === '1';
  const wholeProperty = req.query.whole_property === '1';
  const wellness = req.query.wellness === '1';
  const pets = req.query.pets === '1';
  const adultsOnly = req.query.adults_only === '1';

  const rows = db
    .prepare(
      `
      SELECT o.*,
        p.ical_import_url as prop_ical_url,
        p.ical_last_synced_at as prop_ical_synced_at,
        p.checkin_time as prop_checkin_time,
        p.checkout_time as prop_checkout_time,
        (SELECT COUNT(*) FROM waitlist w WHERE w.offer_id = o.id AND w.notified = 0) as waitlist_count
      FROM offers o
      LEFT JOIN properties p ON p.id = o.property_id
      WHERE o.status IN ('active', 'checking')
        AND o.date_from >= ?
      ORDER BY o.is_featured DESC, o.date_from ASC, o.id DESC
    `
    )
    .all(todayStr) as Record<string, unknown>[];

  const allOffers = rows.map((r) => serializePublicOffer(r, Number(r.waitlist_count || 0)));

  const moodCounts: Record<string, number> = {};
  const regionCounts: Record<string, number> = {};
  const propertyTypeCounts: Record<string, number> = {};
  const amenityCounts: Record<string, number> = {};

  for (const offer of allOffers) {
    regionCounts[offer.region] = (regionCounts[offer.region] || 0) + 1;
    propertyTypeCounts[offer.property_type] = (propertyTypeCounts[offer.property_type] || 0) + 1;
    for (const tag of offer.mood_tags) {
      moodCounts[tag] = (moodCounts[tag] || 0) + 1;
    }
    for (const am of offer.amenities) {
      amenityCounts[am] = (amenityCounts[am] || 0) + 1;
      if (am === 'Bazén nebo koupací sud') {
        amenityCounts['Venkovní koupací sud'] = (amenityCounts['Venkovní koupací sud'] || 0) + 1;
      }
    }
  }

  const customRangeNights =
    isValidIsoDate(dateFrom) && isValidIsoDate(dateTo) ? diffIsoDays(dateFrom, dateTo) : 0;
  const useCustomRange = customRangeNights >= 2 && customRangeNights <= 30;

  const blockedByProperty = new Map<number, { date_from: string; date_to: string }[]>();
  if (useCustomRange) {
    const blockedRows = db
      .prepare(`SELECT property_id, date_from, date_to FROM property_blocked_dates`)
      .all() as { property_id: number; date_from: string; date_to: string }[];
    for (const b of blockedRows) {
      const arr = blockedByProperty.get(b.property_id) || [];
      arr.push({ date_from: b.date_from, date_to: b.date_to });
      blockedByProperty.set(b.property_id, arr);
    }
  }

  const candidateOffers = useCustomRange
    ? allOffers
        .filter((offer) => {
          if (offer.property_id) {
            const blocks = blockedByProperty.get(offer.property_id) || [];
            if (blocks.some((b) => rangesOverlap(dateFrom, dateTo, b.date_from, b.date_to))) {
              return false;
            }
          }
          return true;
        })
        .map((offer) => {
          const baseNights = Math.max(1, offer.nights);
          const origPerNight = offer.original_price / baseNights;
          const discPerNight = offer.discount_price / baseNights;
          const scaledOrig = Math.max(1000, Math.round((origPerNight * customRangeNights) / 100) * 100);
          const scaledDisc = Math.max(500, Math.round((discPerNight * customRangeNights) / 100) * 100);
          const deposit = calculateDeposit(
            scaledDisc,
            config.pricing.depositRate,
            config.pricing.minDepositCzk
          );
          const discountPct = calculateDiscountPercent(scaledOrig, scaledDisc);
          return {
            ...offer,
            date_from: dateFrom,
            date_to: dateTo,
            nights: customRangeNights,
            original_price: scaledOrig,
            discount_price: scaledDisc,
            current_price: scaledDisc,
            discount_percent: discountPct,
            savings_amount: Math.max(0, scaledOrig - scaledDisc),
            deposit_amount: deposit,
            remaining_amount: Math.max(0, scaledDisc - deposit),
          };
        })
    : allOffers;

  const filtered = candidateOffers.filter((offer) => {
    if (regionsList.length > 0 && !regionsList.includes(offer.region)) return false;
    if (!useCustomRange && dateFrom && offer.date_from < dateFrom) return false;
    if (!useCustomRange && dateTo && offer.date_to > dateTo) return false;
    if (capacity > 0 && offer.capacity < capacity) return false;
    if (moodsList.length > 0 && !moodsList.some((m) => offer.mood_tags.includes(m))) return false;
    if (featured && !offer.is_featured) return false;
    if (bookingModeFilter && offer.booking_mode !== bookingModeFilter) return false;
    if (pricingModeFilter && offer.pricing_mode !== pricingModeFilter) return false;
    if (propertyTypesList.length > 0) {
      const matchesType = propertyTypesList.some((pt) => {
        if (pt === 'Hotely') {
          return ['Hotel', 'Boutique hotel', 'Wellness hotel'].includes(offer.property_type);
        }
        if (pt === 'Penziony') {
          return offer.property_type === 'Penzion';
        }
        if (pt === 'Apartmány') {
          return ['Apartmán', 'Wellness apartmán'].includes(offer.property_type);
        }
        if (pt === 'Chaty a chalupy') {
          return ['Chata', 'Chalupa', 'Roubenka'].includes(offer.property_type);
        }
        if (pt === 'Glamping') {
          return ['Glamping', 'Treehouse / dům na stromě'].includes(offer.property_type);
        }
        if (pt === 'Vily a zámky') {
          return ['Vila', 'Zámek nebo mlýn'].includes(offer.property_type);
        }
        if (pt === 'Statky a sklepy') {
          return offer.property_type === 'Statek nebo vinný sklep';
        }
        if (pt === 'Hausbóty a kempy') {
          return ['Hausbót', 'Kemp nebo mobilheim'].includes(offer.property_type);
        }
        return offer.property_type === pt;
      });
      if (!matchesType) return false;
    }
    if (amenitiesList.length > 0) {
      for (const reqAm of amenitiesList) {
        if (!offerHasAmenity(offer.amenities, reqAm)) return false;
      }
    }
    if (maxPrice > 0 && offer.discount_price > maxPrice) return false;
    if (minDiscount > 0 && offer.discount_percent < minDiscount) return false;
    if (minNights > 0 && offer.nights < minNights) return false;
    if (maxNights > 0 && offer.nights > maxNights) return false;
    if (queryText) {
      const haystack = `${offer.public_title} ${offer.property_name} ${offer.region} ${offer.city} ${offer.property_type} ${offer.description}`.toLowerCase();
      if (!haystack.includes(queryText)) return false;
    }
    if (wholeProperty && !offer.amenities.includes('Celý objekt')) return false;
    if (
      wellness &&
      !offer.amenities.some((a) =>
        ['Vířivka', 'Sauna', 'Venkovní koupací sud', 'Bazén', 'Bazén nebo koupací sud'].includes(a)
      )
    ) {
      return false;
    }
    if (pets && !offer.amenities.includes('Mazlíčci povoleni')) return false;
    if (adultsOnly && !offer.amenities.includes('Jen pro dospělé')) return false;
    return true;
  });

  res.json({
    offers: filtered,
    counts: {
      total: allOffers.length,
      moods: moodCounts,
      regions: regionCounts,
      property_types: propertyTypeCounts,
      amenities: amenityCounts,
    },
  });
});

app.get('/api/offers/:slug', (req, res) => {
  const slug = String(req.params.slug || '').trim();
  const row = db
    .prepare(
      `
      SELECT o.*,
        p.ical_import_url as prop_ical_url,
        p.ical_last_synced_at as prop_ical_synced_at,
        p.checkin_time as prop_checkin_time,
        p.checkout_time as prop_checkout_time,
        (SELECT COUNT(*) FROM waitlist w WHERE w.offer_id = o.id AND w.notified = 0) as waitlist_count
      FROM offers o
      LEFT JOIN properties p ON p.id = o.property_id
      WHERE o.slug = ? AND o.status IN ('active', 'checking', 'sold')
    `
    )
    .get(slug) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Nabídka nebyla nalezena nebo již není aktivní.' });
    return;
  }

  const offer = serializePublicOffer(row, Number(row.waitlist_count || 0));

  let otherPropertySlots: PublicOffer[] = [];
  const blockedDatesSet = new Set<string>();
  const availableDatesSet = new Set<string>();

  if (offer.property_id) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const siblings = db
      .prepare(
        `
        SELECT o.*,
          p.ical_import_url as prop_ical_url,
          p.ical_last_synced_at as prop_ical_synced_at
        FROM offers o
        LEFT JOIN properties p ON p.id = o.property_id
        WHERE o.property_id = ? AND o.id != ? AND o.status = 'active' AND o.date_from >= ?
        ORDER BY o.date_from ASC
        LIMIT 5
      `
      )
      .all(offer.property_id, offer.id, todayStr) as Record<string, unknown>[];
    otherPropertySlots = siblings.map((s) => serializePublicOffer(s, 0));

    // Collect blocked dates from iCal, manual owner blocks, and Zain reservations
    const blockRows = db
      .prepare(
        `
        SELECT date_from, date_to
        FROM property_blocked_dates
        WHERE property_id = ? AND date_to >= ?
      `
      )
      .all(offer.property_id, todayStr) as { date_from: string; date_to: string }[];

    for (const b of blockRows) {
      const span = Math.min(90, Math.max(0, diffIsoDays(b.date_from, b.date_to)));
      for (let i = 0; i < span; i++) {
        const iso = isoDateAddDays(b.date_from, i);
        if (iso >= todayStr) blockedDatesSet.add(iso);
      }
    }

    // Collect available dates from active slots of this property
    const allActiveSlots = [offer, ...otherPropertySlots].filter((s) => s.status === 'active');
    for (const slot of allActiveSlots) {
      const span = Math.min(45, Math.max(0, diffIsoDays(slot.date_from, slot.date_to)));
      for (let i = 0; i < span; i++) {
        const iso = isoDateAddDays(slot.date_from, i);
        if (iso >= todayStr && !blockedDatesSet.has(iso)) {
          availableDatesSet.add(iso);
        }
      }
    }
  }

  res.json({
    offer,
    other_property_slots: otherPropertySlots,
    blocked_dates: Array.from(blockedDatesSet).sort(),
    available_dates: Array.from(availableDatesSet).sort(),
  });
});

// ===================================================
// Register Persistent Property (+ Optional First Last Minute Slot)
// ===================================================
async function handleCreatePropertyAndOptionalSlot(req: Request, res: Response) {
  const body = req.body as Record<string, string>;
  const publicTitle = (body.public_title || '').trim();
  const propertyName = (body.property_name || body.private_name || '').trim();
  const address = (body.address || body.private_address || '').trim();
  const propertyType = (body.property_type || '').trim();
  const region = (body.region || '').trim();
  const city = (body.city || '').trim();
  const capacity = Number(body.capacity || 0);
  const defaultNightPrice = Math.max(1000, Number(body.default_night_price || 5000));
  const description = (body.description || '').trim();
  const ownerName = (body.owner_name || '').trim();
  const ownerEmail = (body.owner_email || '').trim();
  const ownerPhone = (body.owner_phone || '').trim();
  const ownerUrl = sanitizeSafeHttpUrl(body.owner_url || '');
  const bookingMode: BookingMode = body.booking_mode === 'request' ? 'request' : 'instant';
  const checkinTime = sanitizeTimeHHMM(body.checkin_time, '15:00');
  const checkoutTime = sanitizeTimeHHMM(body.checkout_time, '10:00');
  const rawIcalUrl = (body.ical_import_url || '').trim();
  const icalAutoPublish =
    body.ical_auto_publish === 'false' || body.ical_auto_publish === '0' ? 0 : 1;
  const icalExcludeWeekends =
    body.ical_exclude_weekends === 'true' || body.ical_exclude_weekends === '1' ? 1 : 0;
  const icalExcludeHolidays =
    body.ical_exclude_holidays === 'true' || body.ical_exclude_holidays === '1' ? 1 : 0;
  const icalAutoDiscountPercent = Math.max(
    20,
    Math.min(60, Math.round(Number(body.ical_auto_discount_percent || 25)))
  );
  const icalAutoHorizonDays = Math.max(
    7,
    Math.min(60, Math.round(Number(body.ical_auto_horizon_days || 21)))
  );
  const googlePlaceId = (body.google_place_id || '').trim().slice(0, 120);
  const rawGoogleMapsUrl = sanitizeSafeHttpUrl(body.google_maps_url || '');
  const rawRatingScore = Number(String(body.rating_score || '').replace(',', '.'));
  const rawReviewsCount = Math.round(Number(body.reviews_count || 0));
  const ratingScore =
    Number.isFinite(rawRatingScore) && rawRatingScore >= 1 && rawRatingScore <= 5 && rawReviewsCount > 0
      ? Math.round(rawRatingScore * 100) / 100
      : 0;
  const reviewsCount = ratingScore > 0 ? Math.max(0, Math.min(100000, rawReviewsCount)) : 0;
  const ratingSource = ratingScore > 0 && reviewsCount > 0 ? 'google' : '';
  const googleMapsUrl =
    rawGoogleMapsUrl ||
    (googlePlaceId
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${propertyName} ${city}`)}&query_place_id=${encodeURIComponent(googlePlaceId)}`
      : ratingScore > 0
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${propertyName} ${city}`)}`
        : '');
  const ratingSyncedAt = ratingScore > 0 ? new Date().toISOString() : '';

  if (
    !publicTitle ||
    !propertyName ||
    !address ||
    !propertyType ||
    !region ||
    !city ||
    !description ||
    !ownerName ||
    !isValidEmail(ownerEmail) ||
    !isValidPhone(ownerPhone)
  ) {
    res.status(400).json({ error: 'Vyplňte všechna povinná pole včetně platného e-mailu a telefonu.' });
    return;
  }

  if (capacity < 1 || capacity > 40) {
    res.status(400).json({ error: 'Kapacita musí být v rozmezí 1 až 40 osob.' });
    return;
  }

  let validatedIcalUrl = '';
  if (rawIcalUrl) {
    try {
      const parsed = await validatePublicIcalUrl(rawIcalUrl);
      validatedIcalUrl = parsed.toString();
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Neplatná adresa iCal kalendáře.',
      });
      return;
    }
  }

  // Optional first last-minute slot
  const dateFrom = (body.date_from || '').trim();
  const dateTo = (body.date_to || '').trim();
  const wantsFirstSlot = Boolean(dateFrom && dateTo);
  let nights = 0;
  let originalPrice = Number(body.original_price || 0);
  let discountPrice = Number(body.discount_price || 0);
  const pricingMode: PricingMode = 'fixed';
  const minPrice: number | null = null;
  const dropStepCzk = 0;

  if (wantsFirstSlot) {
    if (!isValidIsoDate(dateFrom) || !isValidIsoDate(dateTo)) {
      res.status(400).json({ error: 'Zadejte platné datum příjezdu a odjezdu.' });
      return;
    }
    nights = diffIsoDays(dateFrom, dateTo);
    if (nights < 2 || nights > 30) {
      res.status(400).json({ error: 'Minimální délka pobytu jsou 2 noci (2 až 30 nocí).' });
      return;
    }
    if (originalPrice < 1000 || discountPrice < 500) {
      res.status(400).json({ error: 'Zadejte platnou běžnou a akční cenu.' });
      return;
    }
    const discountPct = calculateDiscountPercent(originalPrice, discountPrice);
    if (discountPct < config.pricing.minDiscountPercent) {
      res.status(400).json({
        error: `Last minute sleva musí být alespoň ${config.pricing.minDiscountPercent} % oproti běžné ceně.`,
      });
      return;
    }
  }

  let moodTags: string[] = [];
  let amenities: string[] = [];
  try {
    moodTags = body.mood_tags ? JSON.parse(body.mood_tags) : [];
    amenities = body.amenities ? JSON.parse(body.amenities) : [];
  } catch {
    moodTags = [];
    amenities = [];
  }

  const files = (req.files as Express.Multer.File[] | undefined) || [];
  const { images: savedImages, error: imgError } = saveUploadedImages(files);
  if (imgError) {
    res.status(400).json({ error: imgError });
    return;
  }

  const propSlug = slugifyCzech(propertyName);
  const ownerToken = crypto.randomBytes(24).toString('hex');
  const icalExportToken = crypto.randomBytes(20).toString('hex');

  const computedNightPrice =
    wantsFirstSlot && nights > 0
      ? Math.round(originalPrice / nights / 100) * 100
      : defaultNightPrice;

  const propResult = db
    .prepare(
      `
      INSERT INTO properties (
        slug, name, public_title, property_type, region, city, address,
        description, capacity, default_night_price, mood_tags, amenities, images_json,
        owner_name, owner_email, owner_phone, owner_url, booking_mode,
        checkin_time, checkout_time,
        rating_score, reviews_count, rating_source, google_place_id, google_maps_url, rating_synced_at,
        ical_import_url, ical_export_token,
        ical_auto_publish, ical_exclude_weekends, ical_exclude_holidays,
        ical_auto_discount_percent, ical_auto_horizon_days,
        owner_token
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    )
    .run(
      propSlug,
      propertyName,
      publicTitle,
      propertyType,
      region,
      city,
      address,
      description,
      capacity,
      Math.max(1000, computedNightPrice),
      JSON.stringify(moodTags),
      JSON.stringify(amenities),
      JSON.stringify(savedImages),
      ownerName,
      ownerEmail,
      ownerPhone,
      ownerUrl,
      bookingMode,
      checkinTime,
      checkoutTime,
      ratingScore,
      reviewsCount,
      ratingSource,
      googlePlaceId,
      googleMapsUrl,
      ratingSyncedAt,
      validatedIcalUrl,
      icalExportToken,
      icalAutoPublish,
      icalExcludeWeekends,
      icalExcludeHolidays,
      icalAutoDiscountPercent,
      icalAutoHorizonDays,
      ownerToken
    );

  const propertyId = Number(propResult.lastInsertRowid);

  // Store one or multiple iCal sources (Booking, Airbnb, Previo, Google)
  const extraSourcesRaw: { label: string; url: string }[] = [];
  if (body.ical_sources_json) {
    try {
      const parsed = JSON.parse(body.ical_sources_json) as { label?: string; url?: string }[];
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const u = String(item.url || '').trim();
          const lbl = String(item.label || 'Externí iCal').trim().slice(0, 60) || 'Externí iCal';
          if (u) extraSourcesRaw.push({ label: lbl, url: u });
        }
      }
    } catch {
      // Ignore malformed JSON
    }
  }
  if (validatedIcalUrl && !extraSourcesRaw.some((s) => s.url === validatedIcalUrl)) {
    const lower = validatedIcalUrl.toLowerCase();
    const inferredLabel = lower.includes('booking.com')
      ? 'Booking.com'
      : lower.includes('airbnb')
        ? 'Airbnb'
        : lower.includes('previo')
          ? 'Previo'
          : lower.includes('google.com')
            ? 'Google Kalendář'
            : 'Externí iCal';
    extraSourcesRaw.unshift({ label: inferredLabel, url: validatedIcalUrl });
  }

  const insertedSourceUrls: string[] = [];
  const insertSourceStmt = db.prepare(
    `INSERT INTO property_ical_sources (property_id, label, url) VALUES (?, ?, ?)`
  );
  for (const src of extraSourcesRaw.slice(0, 8)) {
    try {
      const valid = await validatePublicIcalUrl(src.url);
      const normalizedUrl = valid.toString();
      if (!insertedSourceUrls.includes(normalizedUrl)) {
        insertSourceStmt.run(propertyId, src.label, normalizedUrl);
        insertedSourceUrls.push(normalizedUrl);
      }
    } catch {
      // Skip invalid optional extra source during onboarding
    }
  }
  if (insertedSourceUrls.length > 0 && !validatedIcalUrl) {
    db.prepare(`UPDATE properties SET ical_import_url = ? WHERE id = ?`).run(
      insertedSourceUrls[0],
      propertyId
    );
  }

  let createdOfferId: number | null = null;
  let createdOfferSlug: string | null = null;
  let manageToken = '';

  if (wantsFirstSlot) {
    createdOfferSlug = slugifyCzech(publicTitle);
    manageToken = crypto.randomBytes(24).toString('hex');
    const offerRes = db
      .prepare(
        `
        INSERT INTO offers (
          property_id, slug, public_title, private_name, private_address, property_type,
          region, city, mood_tags, amenities, date_from, date_to, nights, capacity,
          original_price, discount_price, pricing_mode, min_price, drop_step_czk, booking_mode,
          description, owner_name, owner_email, owner_phone, owner_url,
          rating_score, reviews_count, rating_source, google_place_id, google_maps_url,
          manage_token, images_json, is_featured, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active')
      `
      )
      .run(
        propertyId,
        createdOfferSlug,
        publicTitle,
        propertyName,
        address,
        propertyType,
        region,
        city,
        JSON.stringify(moodTags),
        JSON.stringify(amenities),
        dateFrom,
        dateTo,
        nights,
        capacity,
        originalPrice,
        discountPrice,
        pricingMode,
        minPrice,
        dropStepCzk,
        bookingMode,
        description,
        ownerName,
        ownerEmail,
        ownerPhone,
        ownerUrl,
        ratingScore,
        reviewsCount,
        ratingSource,
        googlePlaceId,
        googleMapsUrl,
        manageToken,
        JSON.stringify(savedImages)
      );
    createdOfferId = Number(offerRes.lastInsertRowid);
  }

  let icalSyncWarning = '';
  let icalAutoPublishedCount = 0;
  if (insertedSourceUrls.length > 0) {
    try {
      const syncRes = await syncPropertyIcalInternal(propertyId);
      icalAutoPublishedCount = syncRes.autoPublishedCount;
    } catch (err) {
      icalSyncWarning =
        err instanceof Error ? err.message : 'První synchronizace iCal kalendáře se nezdařila.';
      db.prepare(`UPDATE properties SET ical_last_error = ? WHERE id = ?`).run(
        icalSyncWarning,
        propertyId
      );
    }
  }

  notifyOwnerOfferSubmitted({
    ownerEmail,
    offerTitle: propertyName,
    manageToken,
    ownerPortalToken: ownerToken,
  });

  const autoPubSuffix =
    icalAutoPublishedCount > 0
      ? ` Z iCal kalendáře jsme rovnou vložili ${icalAutoPublishedCount === 1 ? '1 volný termín' : icalAutoPublishedCount < 5 ? `${icalAutoPublishedCount} volné termíny` : `${icalAutoPublishedCount} volných termínů`}.`
      : '';

  res.status(201).json({
    property_id: propertyId,
    id: createdOfferId,
    slug: createdOfferSlug,
    owner_token: ownerToken,
    owner_portal_url: `/majitel?token=${ownerToken}`,
    ical_export_url: `/api/ical/${icalExportToken}.ics`,
    withdraw_url: manageToken ? `/stahnout-nabidku?token=${manageToken}` : `/majitel?token=${ownerToken}`,
    ical_warning: icalSyncWarning || null,
    auto_published_count: icalAutoPublishedCount,
    message: wantsFirstSlot
      ? `Profil objektu je uložen a první last minute termín je zveřejněn.${autoPubSuffix}`
      : `Profil objektu je uložen.${autoPubSuffix || ' V Portálu majitele můžete spravovat kalendář i automatické vkládání termínů z iCal.'}`,
  });
}

function decodeBasicHtmlEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaContent(html: string, attrName: 'property' | 'name', attrValue: string): string {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patternA = new RegExp(
    `<meta[^>]*\\b${attrName}=["']${escaped}["'][^>]*\\bcontent=["']([^"']+)["'][^>]*>`,
    'i'
  );
  const patternB = new RegExp(
    `<meta[^>]*\\bcontent=["']([^"']+)["'][^>]*\\b${attrName}=["']${escaped}["'][^>]*>`,
    'i'
  );
  const match = html.match(patternA) || html.match(patternB);
  return match ? decodeBasicHtmlEntities(match[1]) : '';
}

async function fetchPublicHtmlSafely(rawUrl: string): Promise<{ html: string; finalUrl: URL }> {
  let currentUrl = rawUrl.trim();
  if (!/^https?:\/\//i.test(currentUrl)) {
    currentUrl = `https://${currentUrl}`;
  }

  let validated = await validatePublicIcalUrl(currentUrl);
  let redirectsLeft = 2;

  while (true) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const response = await fetch(validated.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; ZainPrefill/1.0; +https://zain.cz)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          'Accept-Language': 'cs-CZ,cs;q=0.9,en;q=0.5',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const loc = response.headers.get('location');
        if (!loc || redirectsLeft <= 0) {
          throw new Error('Stránka přesměrovala příliš mnohokrát.');
        }
        redirectsLeft -= 1;
        const resolved = new URL(loc, validated.toString()).toString();
        validated = await validatePublicIcalUrl(resolved);
        continue;
      }

      if (!response.ok) {
        throw new Error(`Stránka vrátila stav ${response.status}.`);
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (contentType && !contentType.includes('text/html') && !contentType.includes('xhtml')) {
        throw new Error('Odkaz nevede na běžnou webovou stránku (HTML).');
      }

      const reader = response.body?.getReader();
      if (!reader) {
        const text = (await response.text()).slice(0, 262144);
        return { html: text, finalUrl: validated };
      }

      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      const maxBytes = 262144;
      while (totalBytes < maxBytes) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        const remaining = maxBytes - totalBytes;
        chunks.push(value.length > remaining ? value.subarray(0, remaining) : value);
        totalBytes += Math.min(value.length, remaining);
      }
      await reader.cancel().catch(() => {});
      const html = Buffer.concat(chunks).toString('utf8');
      return { html, finalUrl: validated };
    } finally {
      clearTimeout(timer);
    }
  }
}

app.post('/api/properties/prefill-url', async (req, res) => {
  const rawUrl = String((req.body as Record<string, unknown>)?.url || '').trim();
  if (!rawUrl || rawUrl.length > 500) {
    res.status(400).json({ error: 'Zadejte prosím platnou adresu webu vašeho ubytování.' });
    return;
  }

  try {
    const { html, finalUrl } = await fetchPublicHtmlSafely(rawUrl);

    const ogTitle = extractMetaContent(html, 'property', 'og:title');
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const pageTitle = titleMatch ? decodeBasicHtmlEntities(titleMatch[1]) : '';
    const rawTitle = (ogTitle || pageTitle)
      .split(/\s+[|\-–—]\s+/)[0]
      .trim()
      .slice(0, 90);

    const ogDesc = extractMetaContent(html, 'property', 'og:description');
    const metaDesc = extractMetaContent(html, 'name', 'description');
    const description = (ogDesc || metaDesc).slice(0, 600);

    if (!rawTitle && !description) {
      res.status(422).json({
        error:
          'Z tohoto odkazu se nepodařilo načíst popis (některé portály automatické načtení blokují). Použijte prosím rychlou šablonu níže.',
      });
      return;
    }

    const combinedLower = `${rawTitle} ${description}`.toLowerCase();
    let propertyType = '';
    if (combinedLower.includes('roubenk')) propertyType = 'Roubenka';
    else if (combinedLower.includes('glamping') || combinedLower.includes('tiny')) propertyType = 'Glamping';
    else if (combinedLower.includes('treehouse') || combinedLower.includes('na strom')) propertyType = 'Treehouse / dům na stromě';
    else if (combinedLower.includes('hausb')) propertyType = 'Hausbót';
    else if (combinedLower.includes('penzion')) propertyType = 'Penzion';
    else if (combinedLower.includes('apartm')) propertyType = 'Apartmán';
    else if (combinedLower.includes('hotel')) propertyType = 'Boutique hotel';
    else if (combinedLower.includes('chalup')) propertyType = 'Chalupa';
    else if (combinedLower.includes('chat')) propertyType = 'Chata';

    const amenitySignals: { label: string; patterns: string[] }[] = [
      { label: 'Sauna', patterns: ['saun'] },
      { label: 'Vířivka', patterns: ['vířivk', 'jacuzzi', 'whirlpool'] },
      { label: 'Venkovní koupací sud', patterns: ['koupací sud', 'horký sud', 'sudu'] },
      { label: 'Bazén', patterns: ['bazén'] },
      { label: 'Krb', patterns: ['krb', 'kachlová kamna', 'krbová kamna'] },
      { label: 'Mazlíčci povoleni', patterns: ['se psem', 'mazlíč', 'pejs'] },
      { label: 'Snídaně v ceně', patterns: ['snídan'] },
      { label: 'Celý objekt', patterns: ['celá chalupa', 'celý objekt', 'celá roubenka', 'soukromí'] },
      { label: 'Wi-Fi', patterns: ['wi-fi', 'wifi'] },
      { label: 'Parkování u objektu', patterns: ['parkování'] },
      { label: 'Gril / ohniště', patterns: ['gril', 'ohništ'] },
      { label: 'Soukromá zahrada', patterns: ['zahrad'] },
    ];

    const detectedAmenities = amenitySignals
      .filter((sig) => sig.patterns.some((pat) => combinedLower.includes(pat)))
      .map((sig) => sig.label);

    res.json({
      ok: true,
      prefill: {
        property_name: rawTitle,
        public_title: rawTitle,
        description,
        property_type: propertyType,
        amenities: detectedAmenities,
        source_host: finalUrl.hostname,
      },
    });
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Web neodpověděl včas. Zkuste prosím rychlou šablonu níže.'
        : err instanceof Error
          ? err.message
          : 'Z odkazu se nepodařilo načíst údaje. Zkuste prosím rychlou šablonu níže.';
    res.status(422).json({ error: msg });
  }
});

app.post('/api/properties', upload.array('images', 6), (req, res) => {
  void handleCreatePropertyAndOptionalSlot(req, res);
});

app.post('/api/offers', upload.array('images', 6), (req, res) => {
  void handleCreatePropertyAndOptionalSlot(req, res);
});

// ===================================================
// Bidirectional iCal Export (.ics feed)
// ===================================================
app.get('/api/ical/:exportToken.ics', (req, res) => {
  const exportToken = String(req.params.exportToken || '').trim();
  const prop = db
    .prepare(`SELECT id, name, slug FROM properties WHERE ical_export_token = ?`)
    .get(exportToken) as { id: number; name: string; slug: string } | undefined;

  if (!prop) {
    res.status(404).type('text/plain').send('Kalendar nebyl nalezen.');
    return;
  }

  const blocks = db
    .prepare(
      `
      SELECT id, date_from, date_to, summary, source
      FROM property_blocked_dates
      WHERE property_id = ?
      ORDER BY date_from ASC
    `
    )
    .all(prop.id) as { id: number; date_from: string; date_to: string; summary: string; source: string }[];

  const ics = generatePropertyIcs({
    propertyName: prop.name,
    propertySlug: prop.slug,
    blocks,
  });

  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `inline; filename="zain-${prop.slug}.ics"`);
  res.send(ics);
});

// ===================================================
// Owner Portal API (Magic-Link Protected + Sanitized Read-Only Demo)
// ===================================================
app.get('/api/owner-demo', (_req, res) => {
  const prop = db
    .prepare(
      `
      SELECT p.*
      FROM properties p
      WHERE EXISTS (SELECT 1 FROM offers o WHERE o.property_id = p.id)
      ORDER BY p.rating_score DESC, p.id ASC
      LIMIT 1
    `
    )
    .get() as Record<string, unknown> | undefined;

  if (!prop) {
    res.status(404).json({ error: 'Ukázkový objekt není momentálně dostupný.' });
    return;
  }

  const base = buildOwnerPortalPayload(prop);
  const todayStr = new Date().toISOString().slice(0, 10);
  const demoDate1From = isoDateAddDays(todayStr, -12);
  const demoDate1To = isoDateAddDays(todayStr, -10);
  const demoDate2From = isoDateAddDays(todayStr, -5);
  const demoDate2To = isoDateAddDays(todayStr, -2);
  const firstOffer = base.offers[0];
  const sampleNightPrice = Math.max(3500, Number(prop.default_night_price || 5200));
  const res1Total = Math.round((sampleNightPrice * 2 * 0.75) / 100) * 100;
  const res1Deposit = calculateDeposit(res1Total);
  const res2Total = Math.round((sampleNightPrice * 3 * 0.75) / 100) * 100;
  const res2Deposit = calculateDeposit(res2Total);

  const sanitizedSources = [
    {
      id: 9001,
      property_id: base.property.id,
      label: 'Booking.com',
      url: 'https://admin.booking.com/hotel/hoteladmin/ical.html?t=ukazka-booking',
      last_synced_at: new Date(Date.now() - 18 * 60 * 1000).toISOString(),
      last_error: '',
      events_count: Math.max(4, base.blocked_dates.length),
      created_at: new Date(Date.now() - 14 * 86400 * 1000).toISOString(),
    },
    {
      id: 9002,
      property_id: base.property.id,
      label: 'Airbnb',
      url: 'https://www.airbnb.cz/calendar/ical/ukazka-airbnb.ics',
      last_synced_at: new Date(Date.now() - 18 * 60 * 1000).toISOString(),
      last_error: '',
      events_count: 3,
      created_at: new Date(Date.now() - 14 * 86400 * 1000).toISOString(),
    },
  ];

  const demoReservations = [
    {
      id: 9101,
      offer_id: firstOffer?.id || 1,
      offer_title: firstOffer?.public_title || base.property.name,
      property_name: base.property.name,
      offer_slug: firstOffer?.slug || base.property.slug,
      offer_region: base.property.region,
      offer_city: base.property.city,
      date_from: demoDate2From,
      date_to: demoDate2To,
      nights: 3,
      guest_name: 'Petra a Martin K. (ukázka)',
      guest_email: 'host-ukazka@zain.cz',
      guest_phone: '+420 600 000 001',
      guests_count: Math.min(4, base.property.capacity),
      note: 'Příjezd kolem 16:00, děkujeme.',
      status: 'confirmed',
      total_price: res2Total,
      deposit_amount: res2Deposit,
      remaining_amount: Math.max(0, res2Total - res2Deposit),
      created_at: new Date(Date.now() - 6 * 86400 * 1000).toISOString(),
      reminder_sent: true,
    },
    {
      id: 9102,
      offer_id: firstOffer?.id || 1,
      offer_title: firstOffer?.public_title || base.property.name,
      property_name: base.property.name,
      offer_slug: firstOffer?.slug || base.property.slug,
      offer_region: base.property.region,
      offer_city: base.property.city,
      date_from: demoDate1From,
      date_to: demoDate1To,
      nights: 2,
      guest_name: 'Jakub Dvořák (ukázka)',
      guest_email: 'host-ukazka2@zain.cz',
      guest_phone: '+420 600 000 002',
      guests_count: 2,
      note: 'Děkujeme za skvělý last minute pobyt.',
      status: 'confirmed',
      total_price: res1Total,
      deposit_amount: res1Deposit,
      remaining_amount: Math.max(0, res1Total - res1Deposit),
      created_at: new Date(Date.now() - 13 * 86400 * 1000).toISOString(),
      reminder_sent: true,
    },
  ];

  res.json({
    ...base,
    is_demo: true,
    property: {
      ...base.property,
      owner_name: 'Ukázkový majitel',
      owner_email: 'ukazka@zain.cz',
      owner_phone: '+420 600 000 000',
      ical_export_token: 'ukazkovy-kalendar',
      ical_import_url: sanitizedSources[0].url,
      ical_last_synced_at: sanitizedSources[0].last_synced_at,
    },
    offers: base.offers.map((o) => ({
      ...o,
      owner_name: 'Ukázkový majitel',
      owner_email: 'ukazka@zain.cz',
      owner_phone: '+420 600 000 000',
    })),
    ical_sources: sanitizedSources,
    reservations: demoReservations,
    earnings: {
      paid_reservations_count: 2,
      waiting_payment_count: 0,
      waiting_owner_count: 0,
      total_owner_payout_czk:
        Math.max(0, res1Total - res1Deposit) + Math.max(0, res2Total - res2Deposit),
      total_booking_fees_czk: res1Deposit + res2Deposit,
      pending_payout_czk: 0,
    },
    ical_export_path: '/api/ical/ukazkovy-kalendar.ics',
  });
});

app.post('/api/owner/request-link', (req, res) => {
  const email = String((req.body as Record<string, unknown>).email || '').trim().toLowerCase();
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Zadejte platnou e-mailovou adresu.' });
    return;
  }

  const props = db
    .prepare(`SELECT id, name, owner_email, owner_token FROM properties WHERE LOWER(owner_email) = ?`)
    .all(email) as { id: number; name: string; owner_email: string; owner_token: string }[];

  for (const p of props) {
    notifyOwnerPortalLink({
      ownerEmail: p.owner_email,
      propertyName: p.name,
      ownerToken: p.owner_token,
    });
  }

  // Uniform response prevents email enumeration while still delivering the magic link
  res.json({
    ok: true,
    message:
      'Pokud na tuto adresu evidujeme objekt, poslali jsme vám soukromý odkaz do Portálu majitele.',
  });
});

app.get('/api/owner/:ownerToken', (req, res) => {
  const token = String(req.params.ownerToken || '').trim();
  const prop = db.prepare(`SELECT * FROM properties WHERE owner_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;

  if (!prop) {
    res.status(404).json({ error: 'Odkaz do Portálu majitele není platný.' });
    return;
  }

  res.json(buildOwnerPortalPayload(prop));
});

app.patch('/api/owner/:ownerToken/property', async (req, res) => {
  const token = String(req.params.ownerToken || '').trim();
  const prop = db.prepare(`SELECT * FROM properties WHERE owner_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;

  if (!prop) {
    res.status(404).json({ error: 'Objekt nebyl nalezen.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const bookingMode: BookingMode =
    body.booking_mode === 'instant'
      ? 'instant'
      : body.booking_mode === 'request'
        ? 'request'
        : (String(prop.booking_mode) as BookingMode);

  const defaultNightPrice =
    body.default_night_price !== undefined
      ? Math.max(1000, Math.min(200000, Number(body.default_night_price) || Number(prop.default_night_price)))
      : Number(prop.default_night_price);

  let icalImportUrl = String(prop.ical_import_url || '');
  if (typeof body.ical_import_url === 'string') {
    const trimmed = body.ical_import_url.trim();
    if (!trimmed) {
      icalImportUrl = '';
    } else {
      try {
        const parsed = await validatePublicIcalUrl(trimmed);
        icalImportUrl = parsed.toString();
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Neplatná adresa iCal kalendáře.',
        });
        return;
      }
    }
  }

  const publicTitle =
    typeof body.public_title === 'string' && body.public_title.trim()
      ? body.public_title.trim()
      : String(prop.public_title);
  const ownerPhone =
    typeof body.owner_phone === 'string' && isValidPhone(body.owner_phone.trim())
      ? body.owner_phone.trim()
      : String(prop.owner_phone);
  const ownerUrl =
    typeof body.owner_url === 'string'
      ? sanitizeSafeHttpUrl(body.owner_url)
      : String(prop.owner_url || '');
  const checkinTime =
    body.checkin_time !== undefined
      ? sanitizeTimeHHMM(body.checkin_time, String(prop.checkin_time || '15:00'))
      : String(prop.checkin_time || '15:00');
  const checkoutTime =
    body.checkout_time !== undefined
      ? sanitizeTimeHHMM(body.checkout_time, String(prop.checkout_time || '10:00'))
      : String(prop.checkout_time || '10:00');

  const icalAutoPublish =
    typeof body.ical_auto_publish === 'boolean'
      ? body.ical_auto_publish
        ? 1
        : 0
      : Number(prop.ical_auto_publish ?? 1);
  const icalExcludeWeekends =
    typeof body.ical_exclude_weekends === 'boolean'
      ? body.ical_exclude_weekends
        ? 1
        : 0
      : Number(prop.ical_exclude_weekends ?? 0);
  const icalExcludeHolidays =
    typeof body.ical_exclude_holidays === 'boolean'
      ? body.ical_exclude_holidays
        ? 1
        : 0
      : Number(prop.ical_exclude_holidays ?? 0);
  const icalAutoDiscountPercent =
    body.ical_auto_discount_percent !== undefined
      ? Math.max(20, Math.min(60, Math.round(Number(body.ical_auto_discount_percent) || 25)))
      : Math.max(20, Math.min(60, Math.round(Number(prop.ical_auto_discount_percent ?? 25))));
  const icalAutoHorizonDays =
    body.ical_auto_horizon_days !== undefined
      ? Math.max(7, Math.min(60, Math.round(Number(body.ical_auto_horizon_days) || 21)))
      : Math.max(7, Math.min(60, Math.round(Number(prop.ical_auto_horizon_days ?? 21))));

  db.transaction(() => {
    db.prepare(
      `
      UPDATE properties
      SET booking_mode = ?, default_night_price = ?, ical_import_url = ?,
          public_title = ?, owner_phone = ?, owner_url = ?,
          checkin_time = ?, checkout_time = ?,
          ical_auto_publish = ?, ical_exclude_weekends = ?, ical_exclude_holidays = ?,
          ical_auto_discount_percent = ?, ical_auto_horizon_days = ?
      WHERE id = ?
    `
    ).run(
      bookingMode,
      defaultNightPrice,
      icalImportUrl,
      publicTitle,
      ownerPhone,
      ownerUrl,
      checkinTime,
      checkoutTime,
      icalAutoPublish,
      icalExcludeWeekends,
      icalExcludeHolidays,
      icalAutoDiscountPercent,
      icalAutoHorizonDays,
      prop.id
    );

    // Sync active offers booking mode & public title with property setting
    db.prepare(
      `
      UPDATE offers
      SET booking_mode = ?, public_title = ?, owner_phone = ?, owner_url = ?
      WHERE property_id = ? AND status = 'active'
    `
    ).run(bookingMode, publicTitle, ownerPhone, ownerUrl, prop.id);
  })();

  let autoPublishedCount = 0;
  if (body.apply_auto_publish === true && icalAutoPublish === 1) {
    const autoRes = autoPublishPropertyIcalGaps(Number(prop.id));
    autoPublishedCount = autoRes.autoPublishedCount;
  }

  const updated = db.prepare(`SELECT * FROM properties WHERE id = ?`).get(prop.id) as Record<
    string,
    unknown
  >;
  const publishedText =
    autoPublishedCount > 0
      ? ` Automaticky jsme vložili ${autoPublishedCount === 1 ? '1 volný termín' : autoPublishedCount < 5 ? `${autoPublishedCount} volné termíny` : `${autoPublishedCount} volných termínů`}.`
      : '';

  res.json({
    ...buildOwnerPortalPayload(updated),
    auto_published_count: autoPublishedCount,
    message:
      body.apply_auto_publish === true
        ? `Pravidla automatického iCal jsme uložili.${publishedText}`
        : 'Nastavení objektu jsme uložili.',
  });
});

app.post('/api/owner/:ownerToken/ical/sync', async (req, res) => {
  const token = String(req.params.ownerToken || '').trim();
  const prop = db.prepare(`SELECT * FROM properties WHERE owner_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;

  if (!prop) {
    res.status(404).json({ error: 'Objekt nebyl nalezen.' });
    return;
  }

  const body = req.body as {
    ical_url?: string;
    use_sample?: boolean;
    ical_auto_publish?: boolean;
    ical_exclude_weekends?: boolean;
    ical_exclude_holidays?: boolean;
    ical_auto_discount_percent?: number;
    ical_auto_horizon_days?: number;
  };

  // Persist any updated iCal automation rules before running sync
  const nextAutoPublish =
    typeof body.ical_auto_publish === 'boolean'
      ? body.ical_auto_publish
        ? 1
        : 0
      : Number(prop.ical_auto_publish ?? 1);
  const nextExcludeWeekends =
    typeof body.ical_exclude_weekends === 'boolean'
      ? body.ical_exclude_weekends
        ? 1
        : 0
      : Number(prop.ical_exclude_weekends ?? 0);
  const nextExcludeHolidays =
    typeof body.ical_exclude_holidays === 'boolean'
      ? body.ical_exclude_holidays
        ? 1
        : 0
      : Number(prop.ical_exclude_holidays ?? 0);
  const nextAutoDiscount =
    body.ical_auto_discount_percent !== undefined
      ? Math.max(20, Math.min(60, Math.round(Number(body.ical_auto_discount_percent) || 25)))
      : Math.max(20, Math.min(60, Math.round(Number(prop.ical_auto_discount_percent ?? 25))));
  const nextAutoHorizon =
    body.ical_auto_horizon_days !== undefined
      ? Math.max(7, Math.min(60, Math.round(Number(body.ical_auto_horizon_days) || 21)))
      : Math.max(7, Math.min(60, Math.round(Number(prop.ical_auto_horizon_days ?? 21))));

  db.prepare(
    `
    UPDATE properties
    SET ical_auto_publish = ?, ical_exclude_weekends = ?, ical_exclude_holidays = ?,
        ical_auto_discount_percent = ?, ical_auto_horizon_days = ?
    WHERE id = ?
  `
  ).run(
    nextAutoPublish,
    nextExcludeWeekends,
    nextExcludeHolidays,
    nextAutoDiscount,
    nextAutoHorizon,
    prop.id
  );

  const formatAutoPub = (count: number) =>
    count === 1
      ? 'automaticky vložili 1 volný termín'
      : count < 5
        ? `automaticky vložili ${count} volné termíny`
        : `automaticky vložili ${count} volných termínů`;

  if (body.use_sample) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const sampleEvents = generateSampleExternalIcs(todayStr);
    const syncRes = await syncPropertyIcalInternal(Number(prop.id), sampleEvents);
    const updated = db.prepare(`SELECT * FROM properties WHERE id = ?`).get(prop.id) as Record<
      string,
      unknown
    >;
    const parts = [`Načetli jsme ukázkový kalendář (${syncRes.syncedEvents} obsazených bloků)`];
    if (syncRes.withdrawnConflicts > 0) {
      parts.push(`stáhli ${syncRes.withdrawnConflicts} kolidující termín`);
    }
    if (syncRes.autoPublishedCount > 0) {
      parts.push(formatAutoPub(syncRes.autoPublishedCount));
    }
    res.json({
      ...buildOwnerPortalPayload(updated),
      sync_result: syncRes,
      message: `${parts.join(' a ')}.`,
    });
    return;
  }

  const existingSources = db
    .prepare(`SELECT id, label, url FROM property_ical_sources WHERE property_id = ?`)
    .all(prop.id) as { id: number; label: string; url: string }[];

  const rawUrl = typeof body.ical_url === 'string' ? body.ical_url.trim() : '';

  if (!rawUrl && existingSources.length === 0 && !String(prop.ical_import_url || '').trim()) {
    res.status(400).json({
      error: 'Přidejte alespoň jeden iCal odkaz (Booking, Airbnb, Google) nebo vyzkoušejte ukázkový kalendář.',
    });
    return;
  }

  try {
    if (rawUrl) {
      const validated = await validatePublicIcalUrl(rawUrl);
      const normalizedUrl = validated.toString();
      if (!existingSources.some((s) => s.url === normalizedUrl)) {
        const lower = normalizedUrl.toLowerCase();
        const label = lower.includes('booking.com')
          ? 'Booking.com'
          : lower.includes('airbnb')
            ? 'Airbnb'
            : lower.includes('previo')
              ? 'Previo'
              : lower.includes('google.com')
                ? 'Google Kalendář'
                : 'Externí iCal';
        db.prepare(
          `INSERT INTO property_ical_sources (property_id, label, url) VALUES (?, ?, ?)`
        ).run(prop.id, label, normalizedUrl);
      }
      db.prepare(`UPDATE properties SET ical_import_url = ? WHERE id = ?`).run(
        normalizedUrl,
        prop.id
      );
    }

    const syncRes = await syncPropertyIcalInternal(Number(prop.id));
    const updated = db.prepare(`SELECT * FROM properties WHERE id = ?`).get(prop.id) as Record<
      string,
      unknown
    >;
    const parts = [
      `Synchronizováno ${syncRes.syncedSources} kalendářů (${syncRes.syncedEvents} obsazených bloků)`,
    ];
    if (syncRes.withdrawnConflicts > 0) {
      parts.push(`automaticky jsme stáhli ${syncRes.withdrawnConflicts} kolidující termín`);
    }
    if (syncRes.autoPublishedCount > 0) {
      parts.push(formatAutoPub(syncRes.autoPublishedCount));
    }
    res.json({
      ...buildOwnerPortalPayload(updated),
      sync_result: syncRes,
      message: `${parts.join(' a ')}.`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Synchronizace kalendáře se nezdařila.';
    db.prepare(`UPDATE properties SET ical_last_error = ? WHERE id = ?`).run(msg, prop.id);
    res.status(400).json({ error: msg });
  }
});

app.post('/api/owner/:ownerToken/ical/sources', async (req, res) => {
  const token = String(req.params.ownerToken || '').trim();
  const prop = db.prepare(`SELECT * FROM properties WHERE owner_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;
  if (!prop) {
    res.status(404).json({ error: 'Objekt nebyl nalezen.' });
    return;
  }

  const body = req.body as { label?: string; url?: string };
  const rawUrl = String(body.url || '').trim();
  const rawLabel = String(body.label || '').trim().slice(0, 60);
  if (!rawUrl) {
    res.status(400).json({ error: 'Vložte prosím odkaz na iCal kalendář (https://...).' });
    return;
  }

  const countRow = db
    .prepare(`SELECT COUNT(*) as cnt FROM property_ical_sources WHERE property_id = ?`)
    .get(prop.id) as { cnt: number };
  if (countRow.cnt >= 8) {
    res.status(400).json({ error: 'K jednomu objektu lze připojit nejvýše 8 iCal kalendářů.' });
    return;
  }

  try {
    const validated = await validatePublicIcalUrl(rawUrl);
    const normalizedUrl = validated.toString();

    const duplicate = db
      .prepare(`SELECT id FROM property_ical_sources WHERE property_id = ? AND url = ?`)
      .get(prop.id, normalizedUrl) as { id: number } | undefined;
    if (duplicate) {
      res.status(400).json({ error: 'Tento iCal kalendář už máte u objektu připojený.' });
      return;
    }

    const lower = normalizedUrl.toLowerCase();
    const label =
      rawLabel ||
      (lower.includes('booking.com')
        ? 'Booking.com'
        : lower.includes('airbnb')
          ? 'Airbnb'
          : lower.includes('previo')
            ? 'Previo'
            : lower.includes('google.com')
              ? 'Google Kalendář'
              : 'Externí iCal');

    db.prepare(`INSERT INTO property_ical_sources (property_id, label, url) VALUES (?, ?, ?)`).run(
      prop.id,
      label,
      normalizedUrl
    );

    if (!String(prop.ical_import_url || '').trim()) {
      db.prepare(`UPDATE properties SET ical_import_url = ? WHERE id = ?`).run(
        normalizedUrl,
        prop.id
      );
    }

    let syncMessage = `Kalendář ${label} jsme přidali.`;
    try {
      const syncRes = await syncPropertyIcalInternal(Number(prop.id));
      syncMessage = `Kalendář ${label} je připojen a synchronizován (${syncRes.syncedEvents} bloků celkem).`;
    } catch (syncErr) {
      const errText = syncErr instanceof Error ? syncErr.message : 'Synchronizace selhala';
      syncMessage = `Kalendář ${label} jsme uložili, ale stažení zatím selhalo: ${errText}`;
    }

    const updated = db.prepare(`SELECT * FROM properties WHERE id = ?`).get(prop.id) as Record<
      string,
      unknown
    >;
    res.json({
      ...buildOwnerPortalPayload(updated),
      message: syncMessage,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Adresa iCal kalendáře není platná.',
    });
  }
});

app.delete('/api/owner/:ownerToken/ical/sources/:sourceId', async (req, res) => {
  const token = String(req.params.ownerToken || '').trim();
  const prop = db.prepare(`SELECT * FROM properties WHERE owner_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;
  if (!prop) {
    res.status(404).json({ error: 'Objekt nebyl nalezen.' });
    return;
  }

  const sourceId = Number(req.params.sourceId);
  const existing = db
    .prepare(`SELECT id, label FROM property_ical_sources WHERE id = ? AND property_id = ?`)
    .get(sourceId, prop.id) as { id: number; label: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Kalendář nebyl nalezen.' });
    return;
  }

  db.prepare(`DELETE FROM property_ical_sources WHERE id = ?`).run(sourceId);
  const remaining = db
    .prepare(`SELECT url FROM property_ical_sources WHERE property_id = ? ORDER BY id ASC`)
    .all(prop.id) as { url: string }[];

  const nextPrimaryUrl = remaining[0]?.url || '';
  db.prepare(`UPDATE properties SET ical_import_url = ? WHERE id = ?`).run(nextPrimaryUrl, prop.id);

  if (remaining.length > 0) {
    try {
      await syncPropertyIcalInternal(Number(prop.id));
    } catch {
      // Keep error recorded per source
    }
  } else {
    db.prepare(`DELETE FROM property_blocked_dates WHERE property_id = ? AND source = 'ical'`).run(
      prop.id
    );
  }

  const updated = db.prepare(`SELECT * FROM properties WHERE id = ?`).get(prop.id) as Record<
    string,
    unknown
  >;
  res.json({
    ...buildOwnerPortalPayload(updated),
    message: `Kalendář ${existing.label} jsme odebrali.`,
  });
});

app.post('/api/owner/:ownerToken/blocks/toggle', (req, res) => {
  const token = String(req.params.ownerToken || '').trim();
  const prop = db.prepare(`SELECT * FROM properties WHERE owner_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;

  if (!prop) {
    res.status(404).json({ error: 'Objekt nebyl nalezen.' });
    return;
  }

  const dayIso = String((req.body as Record<string, unknown>).date || '').trim();
  if (!isValidIsoDate(dayIso)) {
    res.status(400).json({ error: 'Neplatné datum.' });
    return;
  }

  const nextDayIso = isoDateAddDays(dayIso, 1);

  const existingManual = db
    .prepare(
      `
      SELECT id FROM property_blocked_dates
      WHERE property_id = ? AND source = 'manual' AND date_from = ? AND date_to = ?
    `
    )
    .get(prop.id, dayIso, nextDayIso) as { id: number } | undefined;

  let actionMsg = '';

  if (existingManual) {
    db.prepare(`DELETE FROM property_blocked_dates WHERE id = ?`).run(existingManual.id);
    actionMsg = `Den ${dayIso} je opět uvolněný.`;
  } else {
    // Check if blocked by zain or ical already
    const nonManual = db
      .prepare(
        `
        SELECT id, source FROM property_blocked_dates
        WHERE property_id = ? AND source != 'manual' AND date_from <= ? AND date_to > ?
      `
      )
      .get(prop.id, dayIso, dayIso) as { id: number; source: string } | undefined;

    if (nonManual) {
      res.status(409).json({
        error:
          nonManual.source === 'ical'
            ? 'Tento den je obsazený z připojeného iCal kalendáře.'
            : 'Tento den patří k potvrzené rezervaci ze zain.cz.',
      });
      return;
    }

    db.transaction(() => {
      db.prepare(
        `
        INSERT INTO property_blocked_dates (property_id, date_from, date_to, source, summary)
        VALUES (?, ?, ?, 'manual', 'Vlastní blokace majitele')
      `
      ).run(prop.id, dayIso, nextDayIso);

      // Withdraw any active offers overlapping this manually blocked day
      const activeOffers = db
        .prepare(`SELECT id, date_from, date_to FROM offers WHERE property_id = ? AND status = 'active'`)
        .all(prop.id) as { id: number; date_from: string; date_to: string }[];

      for (const o of activeOffers) {
        if (rangesOverlap(o.date_from, o.date_to, dayIso, nextDayIso)) {
          db.prepare(`UPDATE offers SET status = 'withdrawn' WHERE id = ?`).run(o.id);
        }
      }
    })();

    actionMsg = `Den ${dayIso} jsme zablokovali v kalendáři i iCal exportu.`;
  }

  const updated = db.prepare(`SELECT * FROM properties WHERE id = ?`).get(prop.id) as Record<
    string,
    unknown
  >;
  res.json({
    ...buildOwnerPortalPayload(updated),
    message: actionMsg,
  });
});

app.post('/api/owner/:ownerToken/google-rating', async (req, res) => {
  const token = String(req.params.ownerToken || '').trim();
  const prop = db.prepare(`SELECT * FROM properties WHERE owner_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;

  if (!prop) {
    res.status(404).json({ error: 'Objekt nebyl nalezen.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const googlePlaceId = String(body.google_place_id || '').trim().slice(0, 140);
  const rawMapsUrl = String(body.google_maps_url || '').trim().slice(0, 400);
  let googleMapsUrl =
    rawMapsUrl && /^https?:\/\//i.test(rawMapsUrl)
      ? rawMapsUrl
      : googlePlaceId
        ? `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(googlePlaceId)}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${String(prop.name)} ${String(prop.city)}`)}`;

  const rawScore = Number(String(body.rating_score ?? '').replace(',', '.'));
  let ratingScore =
    Number.isFinite(rawScore) && rawScore >= 1 && rawScore <= 5
      ? Math.round(rawScore * 100) / 100
      : Number(prop.rating_score || 0);
  const rawCount = Math.round(Number(body.reviews_count ?? 0));
  let reviewsCount =
    Number.isFinite(rawCount) && rawCount > 0 ? rawCount : Number(prop.reviews_count || 0);

  let syncedViaApi = false;
  const placesApiKey = (
    process.env.GOOGLE_PLACES_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();

  if (googlePlaceId && placesApiKey) {
    try {
      const apiRes = await fetch(
        `https://places.googleapis.com/v1/places/${encodeURIComponent(googlePlaceId)}`,
        {
          headers: {
            'X-Goog-Api-Key': placesApiKey,
            'X-Goog-FieldMask': 'rating,userRatingCount,googleMapsUri',
          },
        }
      );
      if (apiRes.ok) {
        const placeData = (await apiRes.json()) as {
          rating?: number;
          userRatingCount?: number;
          googleMapsUri?: string;
        };
        if (typeof placeData.rating === 'number' && placeData.rating >= 1) {
          ratingScore = Math.round(placeData.rating * 100) / 100;
          syncedViaApi = true;
        }
        if (typeof placeData.userRatingCount === 'number' && placeData.userRatingCount > 0) {
          reviewsCount = Math.round(placeData.userRatingCount);
        }
        if (placeData.googleMapsUri && /^https?:\/\//i.test(placeData.googleMapsUri)) {
          googleMapsUrl = placeData.googleMapsUri;
        }
      }
    } catch {
      // Keep manual rating values if live Google Places API call fails
    }
  }

  const ratingSource = ratingScore > 0 && reviewsCount > 0 ? 'google' : '';
  const nowIso = new Date().toISOString();

  db.prepare(
    `
    UPDATE properties
    SET google_place_id = ?, google_maps_url = ?, rating_score = ?, reviews_count = ?, rating_source = ?, rating_synced_at = ?
    WHERE id = ?
  `
  ).run(googlePlaceId, googleMapsUrl, ratingScore, reviewsCount, ratingSource, nowIso, prop.id);

  db.prepare(
    `
    UPDATE offers
    SET google_place_id = ?, google_maps_url = ?, rating_score = ?, reviews_count = ?, rating_source = ?
    WHERE property_id = ?
  `
  ).run(googlePlaceId, googleMapsUrl, ratingScore, reviewsCount, ratingSource, prop.id);

  const updated = db.prepare(`SELECT * FROM properties WHERE id = ?`).get(prop.id) as Record<
    string,
    unknown
  >;

  res.json({
    ...buildOwnerPortalPayload(updated),
    message: syncedViaApi
      ? `Načetli jsme aktuální hodnocení přímo z Google (${ratingScore.toFixed(2).replace('.', ',')} • ${reviewsCount} recenzí).`
      : 'Hodnocení na Google jsme uložili a propsali do všech termínů objektu.',
  });
});

app.post('/api/owner/:ownerToken/units', (req, res) => {
  const token = String(req.params.ownerToken || '').trim();
  const prop = db.prepare(`SELECT * FROM properties WHERE owner_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;

  if (!prop) {
    res.status(404).json({ error: 'Objekt nebyl nalezen.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const name = String(body.name || '').trim();
  const capacity = Math.max(1, Math.min(30, Math.round(Number(body.capacity || 2))));
  const defaultNightPrice = Math.max(
    500,
    Math.min(200000, Math.round(Number(body.default_night_price || prop.default_night_price || 4000)))
  );
  const unitsCount = Math.max(1, Math.min(50, Math.round(Number(body.units_count || 1))));
  const description = String(body.description || '').trim().slice(0, 300);

  if (name.length < 2) {
    res.status(400).json({ error: 'Zadejte název typu pokoje nebo jednotky.' });
    return;
  }

  db.prepare(
    `
    INSERT INTO property_units (property_id, name, capacity, default_night_price, units_count, description)
    VALUES (?, ?, ?, ?, ?, ?)
  `
  ).run(prop.id, name, capacity, defaultNightPrice, unitsCount, description);

  res.status(201).json({
    ...buildOwnerPortalPayload(prop),
    message: `Typ pokoje „${name}“ jsme přidali pod váš objekt.`,
  });
});

app.delete('/api/owner/:ownerToken/units/:unitId', (req, res) => {
  const token = String(req.params.ownerToken || '').trim();
  const unitId = Number(req.params.unitId);
  const prop = db.prepare(`SELECT * FROM properties WHERE owner_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;

  if (!prop) {
    res.status(404).json({ error: 'Objekt nebyl nalezen.' });
    return;
  }

  db.prepare(`DELETE FROM property_units WHERE id = ? AND property_id = ?`).run(unitId, prop.id);
  res.json({
    ...buildOwnerPortalPayload(prop),
    message: 'Typ pokoje jsme odebrali.',
  });
});

app.post('/api/owner/:ownerToken/templates', (req, res) => {
  const token = String(req.params.ownerToken || '').trim();
  const prop = db.prepare(`SELECT * FROM properties WHERE owner_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;

  if (!prop) {
    res.status(404).json({ error: 'Objekt nebyl nalezen.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const name = String(body.name || '').trim();
  const nights = Math.max(2, Math.min(14, Math.round(Number(body.nights || 2))));
  const discountPercent = Math.max(20, Math.min(60, Math.round(Number(body.discount_percent || 25))));
  const bookingMode: BookingMode = body.booking_mode === 'instant' ? 'instant' : 'request';
  const unitIdRaw = body.unit_id ? Number(body.unit_id) : null;

  let validUnitId: number | null = null;
  if (unitIdRaw) {
    const unit = db
      .prepare(`SELECT id FROM property_units WHERE id = ? AND property_id = ?`)
      .get(unitIdRaw, prop.id) as { id: number } | undefined;
    if (unit) validUnitId = unit.id;
  }

  if (name.length < 2) {
    res.status(400).json({ error: 'Zadejte název šablony.' });
    return;
  }

  db.prepare(
    `
    INSERT INTO property_gap_templates (property_id, unit_id, name, nights, discount_percent, booking_mode)
    VALUES (?, ?, ?, ?, ?, ?)
  `
  ).run(prop.id, validUnitId, name, nights, discountPercent, bookingMode);

  res.status(201).json({
    ...buildOwnerPortalPayload(prop),
    message: `Šablonu „${name}“ jsme uložili pro rychlé vyvěšování volných děr.`,
  });
});

app.delete('/api/owner/:ownerToken/templates/:templateId', (req, res) => {
  const token = String(req.params.ownerToken || '').trim();
  const templateId = Number(req.params.templateId);
  const prop = db.prepare(`SELECT * FROM properties WHERE owner_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;

  if (!prop) {
    res.status(404).json({ error: 'Objekt nebyl nalezen.' });
    return;
  }

  db.prepare(`DELETE FROM property_gap_templates WHERE id = ? AND property_id = ?`).run(
    templateId,
    prop.id
  );
  res.json({
    ...buildOwnerPortalPayload(prop),
    message: 'Šablonu jsme odstranili.',
  });
});

app.post('/api/owner/:ownerToken/slots', (req, res) => {
  const token = String(req.params.ownerToken || '').trim();
  const prop = db.prepare(`SELECT * FROM properties WHERE owner_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;

  if (!prop) {
    res.status(404).json({ error: 'Objekt nebyl nalezen.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const dateFrom = String(body.date_from || '').trim();
  const dateTo = String(body.date_to || '').trim();
  const originalPrice = Math.round(Number(body.original_price || 0));
  const discountPrice = Math.round(Number(body.discount_price || 0));
  const pricingMode: PricingMode = 'fixed';
  const minPrice: number | null = null;
  const dropStepCzk = 0;
  const bookingMode: BookingMode =
    body.booking_mode === 'request' ? 'request' : 'instant';

  const unitIdRaw = body.unit_id ? Number(body.unit_id) : null;
  const unit = unitIdRaw
    ? (db
        .prepare(`SELECT * FROM property_units WHERE id = ? AND property_id = ?`)
        .get(unitIdRaw, prop.id) as
        | { id: number; name: string; capacity: number; units_count: number; description: string }
        | undefined)
    : undefined;

  if (!isValidIsoDate(dateFrom) || !isValidIsoDate(dateTo)) {
    res.status(400).json({ error: 'Zadejte platné datum příjezdu a odjezdu.' });
    return;
  }

  const nights = diffIsoDays(dateFrom, dateTo);
  if (nights < 2 || nights > 30) {
    res.status(400).json({ error: 'Minimální délka termínu jsou 2 noci (2 až 30 nocí).' });
    return;
  }

  if (originalPrice < 1000 || discountPrice < 500) {
    res.status(400).json({ error: 'Zadejte platnou běžnou a akční cenu.' });
    return;
  }

  const discountPct = calculateDiscountPercent(originalPrice, discountPrice);
  if (discountPct < config.pricing.minDiscountPercent) {
    res.status(400).json({
      error: `Last minute sleva musí být alespoň ${config.pricing.minDiscountPercent} % oproti běžné ceně.`,
    });
    return;
  }

  // Check collision against property blocked dates
  const blocks = db
    .prepare(`SELECT date_from, date_to, summary FROM property_blocked_dates WHERE property_id = ?`)
    .all(prop.id) as { date_from: string; date_to: string; summary: string }[];

  const conflictBlock = blocks.find((b) => rangesOverlap(dateFrom, dateTo, b.date_from, b.date_to));
  if (conflictBlock && (!unit || unit.units_count <= 1)) {
    res.status(409).json({
      error: `Zvolený termín koliduje s obsazeným blokem (${conflictBlock.summary || 'obsazeno'}) v kalendáři.`,
    });
    return;
  }

  // Check collision against existing active/checking offers (multi-room properties allow overlapping slots up to units_count per room type)
  const existingSlots = db
    .prepare(
      `SELECT id, unit_id, date_from, date_to FROM offers WHERE property_id = ? AND status IN ('active', 'checking')`
    )
    .all(prop.id) as { id: number; unit_id: number | null; date_from: string; date_to: string }[];

  if (unit) {
    const overlappingForUnit = existingSlots.filter(
      (s) => s.unit_id === unit.id && rangesOverlap(dateFrom, dateTo, s.date_from, s.date_to)
    );
    if (overlappingForUnit.length >= Math.max(1, unit.units_count)) {
      res.status(409).json({
        error: `Pro typ pokoje „${unit.name}“ už máte v těchto dnech vyvěšený plný počet pokojů (${unit.units_count}).`,
      });
      return;
    }
  } else if (existingSlots.some((s) => !s.unit_id && rangesOverlap(dateFrom, dateTo, s.date_from, s.date_to))) {
    res.status(409).json({
      error: 'Na tyto dny už máte zveřejněný jiný aktivní last minute termín.',
    });
    return;
  }

  const unitLabel = unit && unit.name !== 'Celý objekt' ? unit.name : '';
  const offerTitle = unitLabel
    ? `${String(prop.public_title)} • ${unitLabel}`
    : String(prop.public_title);
  const offerDescription =
    unit && unit.description
      ? `${unit.description}\n\n${String(prop.description)}`
      : String(prop.description);
  const offerCapacity = unit ? unit.capacity : Number(prop.capacity);

  const slug = slugifyCzech(offerTitle);
  const manageToken = crypto.randomBytes(24).toString('hex');

  db.prepare(
    `
    INSERT INTO offers (
      property_id, unit_id, unit_name, slug, public_title, private_name, private_address, property_type,
      region, city, mood_tags, amenities, date_from, date_to, nights, capacity,
      original_price, discount_price, pricing_mode, min_price, drop_step_czk, booking_mode,
      description, owner_name, owner_email, owner_phone, owner_url,
      rating_score, reviews_count, rating_source, google_place_id, google_maps_url,
      manage_token, images_json, is_featured, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active')
  `
  ).run(
    prop.id,
    unit ? unit.id : null,
    unitLabel,
    slug,
    offerTitle,
    prop.name,
    prop.address,
    prop.property_type,
    prop.region,
    prop.city,
    prop.mood_tags,
    prop.amenities,
    dateFrom,
    dateTo,
    nights,
    offerCapacity,
    originalPrice,
    discountPrice,
    pricingMode,
    minPrice,
    dropStepCzk,
    bookingMode,
    offerDescription,
    prop.owner_name,
    prop.owner_email,
    prop.owner_phone,
    prop.owner_url,
    Number(prop.rating_score || 0),
    Number(prop.reviews_count || 0),
    String(prop.rating_source || ''),
    String(prop.google_place_id || ''),
    String(prop.google_maps_url || ''),
    manageToken,
    prop.images_json
  );

  res.status(201).json({
    ...buildOwnerPortalPayload(prop),
    created_slug: slug,
    message: unitLabel
      ? `Nový termín pro „${unitLabel}“ jsme zveřejnili v katalogu.`
      : 'Nový last minute termín jsme zveřejnili v katalogu.',
  });
});

app.post('/api/owner/:ownerToken/slots/publish-gaps', (req, res) => {
  const token = String(req.params.ownerToken || '').trim();
  const prop = db.prepare(`SELECT * FROM properties WHERE owner_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;

  if (!prop) {
    res.status(404).json({ error: 'Objekt nebyl nalezen.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const templateId = body.template_id ? Number(body.template_id) : null;
  const tpl = templateId
    ? (db
        .prepare(`SELECT * FROM property_gap_templates WHERE id = ? AND property_id = ?`)
        .get(templateId, prop.id) as
        | { id: number; unit_id: number | null; nights: number; discount_percent: number; booking_mode: string; name: string }
        | undefined)
    : undefined;

  const discountPct = Math.max(
    20,
    Math.min(60, Math.round(Number(tpl ? tpl.discount_percent : body.discount_percent || 25)))
  );
  const pricingMode: PricingMode = 'fixed';
  const bookingMode: BookingMode = tpl
    ? tpl.booking_mode === 'instant'
      ? 'instant'
      : 'request'
    : body.booking_mode === 'instant'
      ? 'instant'
      : body.booking_mode === 'request'
        ? 'request'
        : (String(prop.booking_mode) as BookingMode);

  const requestedUnitId = body.unit_id ? Number(body.unit_id) : tpl?.unit_id ?? null;
  const unit = requestedUnitId
    ? (db
        .prepare(`SELECT * FROM property_units WHERE id = ? AND property_id = ?`)
        .get(requestedUnitId, prop.id) as
        | { id: number; name: string; capacity: number; default_night_price: number; description: string }
        | undefined)
    : undefined;

  const portalBefore = buildOwnerPortalPayload(prop);
  const gaps = portalBefore.detected_gaps;

  if (gaps.length === 0) {
    res.status(400).json({ error: 'V nastaveném období nejsou žádné nezveřejněné volné termíny.' });
    return;
  }

  const insertStmt = db.prepare(
    `
    INSERT INTO offers (
      property_id, unit_id, unit_name, slug, public_title, private_name, private_address, property_type,
      region, city, mood_tags, amenities, date_from, date_to, nights, capacity,
      original_price, discount_price, pricing_mode, min_price, drop_step_czk, booking_mode,
      description, owner_name, owner_email, owner_phone, owner_url,
      rating_score, reviews_count, rating_source, google_place_id, google_maps_url,
      manage_token, images_json, is_featured, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active')
  `
  );

  let publishedCount = 0;
  const unitLabel = unit && unit.name !== 'Celý objekt' ? unit.name : '';
  const offerTitle = unitLabel
    ? `${String(prop.public_title)} • ${unitLabel}`
    : String(prop.public_title);
  const offerDescription =
    unit && unit.description
      ? `${unit.description}\n\n${String(prop.description)}`
      : String(prop.description);
  const offerCapacity = unit ? unit.capacity : Number(prop.capacity);

  db.transaction(() => {
    for (const gap of gaps) {
      const baseNight = unit ? unit.default_night_price : Number(prop.default_night_price || 4500);
      const origPrice = Math.max(1000, Math.round((baseNight * gap.nights) / 100) * 100);
      const discPrice = Math.max(500, Math.round((origPrice * (100 - discountPct)) / 100 / 100) * 100);

      const slug = slugifyCzech(offerTitle);
      const manageToken = crypto.randomBytes(24).toString('hex');

      insertStmt.run(
        prop.id,
        unit ? unit.id : null,
        unitLabel,
        slug,
        offerTitle,
        prop.name,
        prop.address,
        prop.property_type,
        prop.region,
        prop.city,
        prop.mood_tags,
        prop.amenities,
        gap.date_from,
        gap.date_to,
        gap.nights,
        offerCapacity,
        origPrice,
        discPrice,
        pricingMode,
        null,
        0,
        bookingMode,
        offerDescription,
        prop.owner_name,
        prop.owner_email,
        prop.owner_phone,
        prop.owner_url,
        Number(prop.rating_score || 0),
        Number(prop.reviews_count || 0),
        String(prop.rating_source || ''),
        String(prop.google_place_id || ''),
        String(prop.google_maps_url || ''),
        manageToken,
        prop.images_json
      );
      publishedCount += 1;
    }
  })();

  res.status(201).json({
    ...buildOwnerPortalPayload(prop),
    published_count: publishedCount,
    message:
      publishedCount === 1
        ? 'Autopilot zveřejnil 1 volný last minute termín.'
        : publishedCount < 5
          ? `Autopilot zveřejnil ${publishedCount} volné last minute termíny.`
          : `Autopilot zveřejnil ${publishedCount} volných last minute termínů.`,
  });
});

app.patch('/api/owner/:ownerToken/slots/:slotId', (req, res) => {
  const token = String(req.params.ownerToken || '').trim();
  const slotId = Number(req.params.slotId);
  const prop = db.prepare(`SELECT * FROM properties WHERE owner_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;

  if (!prop) {
    res.status(404).json({ error: 'Objekt nebyl nalezen.' });
    return;
  }

  const slot = db
    .prepare(`SELECT * FROM offers WHERE id = ? AND property_id = ?`)
    .get(slotId, prop.id) as Record<string, unknown> | undefined;

  if (!slot) {
    res.status(404).json({ error: 'Termín nebyl nalezen.' });
    return;
  }

  if (slot.status === 'sold') {
    res.status(409).json({ error: 'Rezervovaný termín už nelze upravovat.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const nextStatus =
    body.status === 'withdrawn' || body.status === 'active'
      ? body.status
      : String(slot.status);
  const nextDiscountPrice =
    body.discount_price !== undefined ? Math.round(Number(body.discount_price)) : Number(slot.discount_price);
  const nextPricingMode: PricingMode = 'fixed';
  const nextMinPrice: number | null = null;
  const nextDropStep = 0;

  if (calculateDiscountPercent(Number(slot.original_price), nextDiscountPrice) < config.pricing.minDiscountPercent) {
    res.status(400).json({
      error: `Akční cena musí mít slevu alespoň ${config.pricing.minDiscountPercent} %.`,
    });
    return;
  }

  db.prepare(
    `
    UPDATE offers
    SET status = ?, discount_price = ?, pricing_mode = ?, min_price = ?, drop_step_czk = ?
    WHERE id = ? AND property_id = ?
  `
  ).run(nextStatus, nextDiscountPrice, nextPricingMode, nextMinPrice, nextDropStep, slotId, prop.id);

  res.json({
    ...buildOwnerPortalPayload(prop),
    message: nextStatus === 'withdrawn' ? 'Termín jsme stáhli z katalogu.' : 'Termín jsme aktualizovali.',
  });
});

app.post('/api/owner/:ownerToken/reservations/:reservationId/decision', (req, res) => {
  const token = String(req.params.ownerToken || '').trim();
  const reservationId = Number(req.params.reservationId);
  const action = String((req.body as Record<string, unknown>).action || '');
  if (action !== 'approve' && action !== 'reject') {
    res.status(400).json({ error: 'Neplatná akce.' });
    return;
  }

  const prop = db.prepare(`SELECT * FROM properties WHERE owner_token = ?`).get(token) as
    | Record<string, unknown>
    | undefined;
  if (!prop) {
    res.status(404).json({ error: 'Objekt nebyl nalezen.' });
    return;
  }

  const row = db
    .prepare(
      `
      SELECT r.*, o.id as oid, o.property_id, o.public_title, o.private_name, o.private_address,
             o.owner_name, o.owner_phone, o.owner_email, o.date_from, o.date_to
      FROM reservations r
      JOIN offers o ON o.id = r.offer_id
      WHERE r.id = ? AND o.property_id = ?
    `
    )
    .get(reservationId, prop.id) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Rezervace nebyla nalezena.' });
    return;
  }

  if (row.status !== 'waiting_owner') {
    res.status(409).json({ error: 'O této poptávce už bylo rozhodnuto.' });
    return;
  }

  if (action === 'approve') {
    const vs = generateVariableSymbol(reservationId);
    const paymentExpiresAt = calculatePaymentDeadline(new Date());

    db.prepare(
      `UPDATE reservations SET status = 'waiting_payment', variable_symbol = ?, payment_expires_at = ? WHERE id = ?`
    ).run(vs, paymentExpiresAt.toISOString(), reservationId);

    notifyGuestPaymentReady({
      guestEmail: String(row.guest_email),
      offerTitle: String(row.public_title),
      depositAmount: Number(row.deposit_amount),
      remainingAmount: Number(row.remaining_amount),
      variableSymbol: vs,
      guestToken: String(row.guest_token),
      isInstant: false,
    });

    res.json({
      ...buildOwnerPortalPayload(prop),
      message:
        'Termín jste potvrdili. Hostovi jsme poslali QR kód na rezervační poplatek. Jakmile zaplatí, termín automaticky zablokujeme v kalendáři i iCal.',
    });
    return;
  }

  db.transaction(() => {
    db.prepare(`UPDATE reservations SET status = 'rejected_owner' WHERE id = ?`).run(reservationId);
    db.prepare(`UPDATE offers SET status = 'withdrawn' WHERE id = ?`).run(row.oid);
  })();

  notifyGuestOwnerRejected({
    guestEmail: String(row.guest_email),
    offerTitle: String(row.public_title),
  });

  res.json({
    ...buildOwnerPortalPayload(prop),
    message: 'Poptávku jsme zamítli a termín stáhli z nabídky.',
  });
});

// ===================================================
// Guest Reservation (Instant Booking or Fast Request)
// ===================================================
app.post('/api/offers/:slug/reserve', async (req, res) => {
  const slug = String(req.params.slug || '').trim();
  const {
    guest_name,
    guest_email,
    guest_phone,
    guests_count,
    date_from: rawReqDateFrom,
    date_to: rawReqDateTo,
    note,
    consent,
  } = req.body as Record<string, unknown>;

  const guestName = String(guest_name || '').trim();
  const guestEmail = String(guest_email || '').trim();
  const guestPhone = String(guest_phone || '').trim();
  const guestNote = String(note || '').trim().slice(0, 600);
  const parsedGuests = Math.max(1, Math.round(Number(guests_count || 2)));
  const reqDateFrom = String(rawReqDateFrom || '').trim();
  const reqDateTo = String(rawReqDateTo || '').trim();
  const hasCustomDates = Boolean(reqDateFrom && reqDateTo);
  if (hasCustomDates) {
    if (!isValidIsoDate(reqDateFrom) || !isValidIsoDate(reqDateTo)) {
      res.status(400).json({ error: 'Zadejte platné datum nástupu a odjezdu.' });
      return;
    }
    const reqNights = diffIsoDays(reqDateFrom, reqDateTo);
    if (reqNights < 2 || reqNights > 30) {
      res.status(400).json({ error: 'Minimální délka pobytu jsou 2 noci (2 až 30 nocí).' });
      return;
    }
  }

  if (!guestName || !isValidEmail(guestEmail) || !isValidPhone(guestPhone) || !consent) {
    res.status(400).json({
      error: 'Vyplňte jméno, platný e-mail, telefon a potvrďte souhlas s podmínkami.',
    });
    return;
  }

  let created: {
    id: number;
    bookingMode: BookingMode;
    status: 'waiting_payment' | 'waiting_owner';
    ownerToken: string;
    guestToken: string;
    expiresAtIso: string | null;
    paymentExpiresAtIso: string | null;
    variableSymbol: string | null;
    hoursAllowed: number;
    totalPrice: number;
    depositAmount: number;
    remainingAmount: number;
    guestsCount: number;
    offer: Record<string, unknown>;
  } | null = null;

  try {
    const reserveTx = db.transaction(() => {
      const offer = db
        .prepare(
          `
          SELECT o.*
          FROM offers o
          WHERE o.slug = ?
        `
        )
        .get(slug) as Record<string, unknown> | undefined;

      if (!offer) {
        throw new Error('NOT_FOUND');
      }
      if (offer.status !== 'active') {
        throw new Error('NOT_ACTIVE');
      }

      const maxCap = Math.max(1, Number(offer.capacity || 2));
      const clampedGuests = Math.min(maxCap, parsedGuests);

      const stayDateFrom = hasCustomDates ? reqDateFrom : String(offer.date_from);
      const stayDateTo = hasCustomDates ? reqDateTo : String(offer.date_to);
      const stayNights = hasCustomDates
        ? diffIsoDays(reqDateFrom, reqDateTo)
        : Math.max(2, Number(offer.nights || 2));

      // Verify calendar has no overlapping block
      if (offer.property_id) {
        const blocks = db
          .prepare(`SELECT date_from, date_to FROM property_blocked_dates WHERE property_id = ?`)
          .all(offer.property_id) as { date_from: string; date_to: string }[];
        if (blocks.some((b) => rangesOverlap(stayDateFrom, stayDateTo, b.date_from, b.date_to))) {
          if (!hasCustomDates) {
            db.prepare(`UPDATE offers SET status = 'withdrawn' WHERE id = ?`).run(offer.id);
          }
          throw new Error('CALENDAR_CONFLICT');
        }
      }

      const effective = computeEffectivePricing({
        original_price: Number(offer.original_price),
        discount_price: Number(offer.discount_price),
        date_from: String(offer.date_from),
        pricing_mode: String(offer.pricing_mode || 'fixed'),
        min_price:
          offer.min_price !== null && offer.min_price !== undefined ? Number(offer.min_price) : null,
        drop_step_czk: Number(offer.drop_step_czk || 0),
      });

      const baseOfferNights = Math.max(1, Number(offer.nights || 2));
      const totalPrice = hasCustomDates
        ? Math.max(
            500,
            Math.round(((effective.current_price / baseOfferNights) * stayNights) / 100) * 100
          )
        : effective.current_price;
      const depositAmount = calculateDeposit(
        totalPrice,
        config.pricing.depositRate,
        config.pricing.minDepositCzk
      );
      const remainingAmount = Math.max(0, totalPrice - depositAmount);
      const bookingMode: BookingMode =
        String(offer.booking_mode || 'request') === 'instant' ? 'instant' : 'request';
      const ownerToken = crypto.randomBytes(24).toString('hex');
      const guestToken = crypto.randomBytes(24).toString('hex');

      if (bookingMode === 'instant') {
        const paymentExpiresAt = calculatePaymentDeadline(new Date());
        const ins = db
          .prepare(
            `
            INSERT INTO reservations (
              offer_id, guest_name, guest_email, guest_phone, guests_count, booking_mode, note,
              stay_date_from, stay_date_to, stay_nights,
              total_price, deposit_amount, remaining_amount,
              owner_token, guest_token, status, payment_expires_at
            ) VALUES (?, ?, ?, ?, ?, 'instant', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting_payment', ?)
          `
          )
          .run(
            offer.id,
            guestName,
            guestEmail,
            guestPhone,
            clampedGuests,
            guestNote,
            stayDateFrom,
            stayDateTo,
            stayNights,
            totalPrice,
            depositAmount,
            remainingAmount,
            ownerToken,
            guestToken,
            paymentExpiresAt.toISOString()
          );

        const resId = Number(ins.lastInsertRowid);
        const vs = generateVariableSymbol(resId);
        db.prepare(`UPDATE reservations SET variable_symbol = ? WHERE id = ?`).run(vs, resId);
        db.prepare(`UPDATE offers SET status = 'checking' WHERE id = ?`).run(offer.id);

        return {
          id: resId,
          bookingMode: 'instant' as BookingMode,
          status: 'waiting_payment' as const,
          ownerToken,
          guestToken,
          expiresAtIso: null,
          paymentExpiresAtIso: paymentExpiresAt.toISOString(),
          variableSymbol: vs,
          hoursAllowed: 0,
          totalPrice,
          depositAmount,
          remainingAmount,
          guestsCount: clampedGuests,
          offer: {
            ...offer,
            date_from: stayDateFrom,
            date_to: stayDateTo,
            nights: stayNights,
          },
        };
      }

      // Request mode: hold slot and notify owner for 1-click confirmation before QR deposit
      const { expiresAt, hoursAllowed } = calculateOwnerDeadlines(
        new Date(),
        stayDateFrom
      );

      const ins = db
        .prepare(
          `
          INSERT INTO reservations (
            offer_id, guest_name, guest_email, guest_phone, guests_count, booking_mode, note,
            stay_date_from, stay_date_to, stay_nights,
            total_price, deposit_amount, remaining_amount,
            owner_token, guest_token, status, owner_expires_at
          ) VALUES (?, ?, ?, ?, ?, 'request', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting_owner', ?)
        `
        )
        .run(
          offer.id,
          guestName,
          guestEmail,
          guestPhone,
          clampedGuests,
          guestNote,
          stayDateFrom,
          stayDateTo,
          stayNights,
          totalPrice,
          depositAmount,
          remainingAmount,
          ownerToken,
          guestToken,
          expiresAt.toISOString()
        );

      db.prepare(`UPDATE offers SET status = 'checking' WHERE id = ?`).run(offer.id);

      return {
        id: Number(ins.lastInsertRowid),
        bookingMode: 'request' as BookingMode,
        status: 'waiting_owner' as const,
        ownerToken,
        guestToken,
        expiresAtIso: expiresAt.toISOString(),
        paymentExpiresAtIso: null,
        variableSymbol: null,
        hoursAllowed,
        totalPrice,
        depositAmount,
        remainingAmount,
        guestsCount: clampedGuests,
        offer: {
          ...offer,
          date_from: stayDateFrom,
          date_to: stayDateTo,
          nights: stayNights,
        },
      };
    });

    created = reserveTx();
  } catch (err) {
    const code = err instanceof Error ? err.message : '';
    if (code === 'NOT_FOUND') {
      res.status(404).json({ error: 'Nabídka nebyla nalezena.' });
      return;
    }
    if (code === 'CALENDAR_CONFLICT') {
      res.status(409).json({
        error: 'Termín se mezitím obsadil v kalendáři objektu a byl automaticky stažen.',
      });
      return;
    }
    if (code === 'NOT_ACTIVE') {
      res.status(409).json({
        error: 'Termín je momentálně blokovaný pro jiného zájemce. Můžete se zapsat jako náhradník.',
      });
      return;
    }
    res.status(500).json({ error: 'Rezervaci se nepodařilo vytvořit.' });
    return;
  }

  if (created.bookingMode === 'instant') {
    notifyGuestPaymentReady({
      guestEmail,
      offerTitle: String(created.offer.public_title),
      depositAmount: created.depositAmount,
      remainingAmount: created.remainingAmount,
      variableSymbol: created.variableSymbol || '',
      guestToken: created.guestToken,
      isInstant: true,
    });

    res.status(201).json({
      reservation_id: created.id,
      booking_mode: 'instant',
      status: 'waiting_payment',
      guest_token: created.guestToken,
      payment_url: `/platba?token=${created.guestToken}`,
      reservation_url: `/platba?token=${created.guestToken}`,
      payment_expires_at: created.paymentExpiresAtIso,
      variable_symbol: created.variableSymbol,
      total_price: created.totalPrice,
      deposit_amount: created.depositAmount,
      remaining_amount: created.remainingAmount,
      message:
        'Termín je ověřený v kalendáři a podržený pro vás. Uhraďte rezervační poplatek QR kódem pro závazné potvrzení a zablokování termínu.',
    });
    return;
  }

  await notifyOwnerNewReservation({
    ownerEmail: String(created.offer.owner_email),
    ownerPhone: String(created.offer.owner_phone),
    offerTitle: String(created.offer.public_title),
    dateFrom: String(created.offer.date_from),
    dateTo: String(created.offer.date_to),
    guestName,
    discountPrice: created.totalPrice,
    depositAmount: created.depositAmount,
    remainingAmount: created.remainingAmount,
    ownerToken: created.ownerToken,
    hoursAllowed: created.hoursAllowed,
  });

  res.status(201).json({
    reservation_id: created.id,
    booking_mode: 'request',
    status: 'waiting_owner',
    guest_token: created.guestToken,
    payment_url: `/platba?token=${created.guestToken}`,
    reservation_url: `/platba?token=${created.guestToken}`,
    owner_expires_at: created.expiresAtIso,
    hours_allowed: created.hoursAllowed,
    total_price: created.totalPrice,
    deposit_amount: created.depositAmount,
    remaining_amount: created.remainingAmount,
    message:
      'Rezervaci jsme poslali majiteli k ověření. Jakmile potvrdí volný termín, pošleme vám QR kód na rezervační poplatek.',
  });
});

app.post('/api/offers/:slug/waitlist', (req, res) => {
  const slug = String(req.params.slug || '').trim();
  const { guest_name, guest_email, guest_phone } = req.body as Record<string, unknown>;
  const guestName = String(guest_name || '').trim();
  const guestEmail = String(guest_email || '').trim();
  const guestPhone = String(guest_phone || '').trim();

  if (!guestName || !isValidEmail(guestEmail) || !isValidPhone(guestPhone)) {
    res.status(400).json({ error: 'Vyplňte jméno, platný e-mail a telefon.' });
    return;
  }

  const offer = db
    .prepare(`SELECT id, status FROM offers WHERE slug = ?`)
    .get(slug) as { id: number; status: string } | undefined;

  if (!offer || offer.status !== 'checking') {
    res.status(400).json({ error: 'Zápis náhradníka je možný pouze u nabídek v ověřování.' });
    return;
  }

  db.prepare(
    `INSERT INTO waitlist (offer_id, guest_name, guest_email, guest_phone) VALUES (?, ?, ?, ?)`
  ).run(offer.id, guestName, guestEmail, guestPhone);

  res.status(201).json({
    message:
      'Jste zapsáni jako náhradník. Pokud se termín uvolní, ihned vám dáme vědět.',
  });
});

app.post('/api/alerts', (req, res) => {
  const { email, phone, region, mood_tag, max_price } = req.body as Record<string, unknown>;
  const cleanEmail = String(email || '').trim();
  const cleanPhone = String(phone || '').trim();
  const cleanRegion = String(region || '').trim();
  const cleanMood = String(mood_tag || '').trim();
  const maxPriceNum =
    max_price !== undefined && max_price !== '' && max_price !== null ? Number(max_price) : null;

  if (!isValidEmail(cleanEmail)) {
    res.status(400).json({ error: 'Zadejte platnou e-mailovou adresu.' });
    return;
  }
  if (cleanPhone && !isValidPhone(cleanPhone)) {
    res.status(400).json({ error: 'Zadejte platný formát telefonu.' });
    return;
  }

  db.prepare(
    `INSERT INTO alerts (email, phone, region, mood_tag, max_price) VALUES (?, ?, ?, ?, ?)`
  ).run(cleanEmail, cleanPhone, cleanRegion, cleanMood, maxPriceNum);

  res.status(201).json({
    message: 'Hlídač volných termínů je aktivní. Nové nabídky vám pošleme mezi prvními.',
  });
});

// ===================================================
// Owner Token Confirmation (confirm-owner)
// ===================================================
app.get('/api/owner-confirm/:token', (req, res) => {
  const token = String(req.params.token || '').trim();
  const row = db
    .prepare(
      `
      SELECT r.*, o.public_title, o.private_name, o.region, o.city, o.date_from, o.date_to, o.nights, o.capacity
      FROM reservations r
      JOIN offers o ON o.id = r.offer_id
      WHERE r.owner_token = ?
    `
    )
    .get(token) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Odkaz pro potvrzení není platný.' });
    return;
  }

  const isUnlocked = row.status === 'paid' || row.status === 'confirmed';

  res.json({
    reservation: {
      id: Number(row.id),
      status: String(row.status),
      offer_public_title: String(row.public_title),
      offer_private_name: String(row.private_name),
      region: String(row.region),
      city: String(row.city),
      date_from: String(row.stay_date_from || row.date_from),
      date_to: String(row.stay_date_to || row.date_to),
      nights: Number(row.stay_nights) > 0 ? Number(row.stay_nights) : Number(row.nights),
      capacity: Number(row.capacity),
      guests_count: Number(row.guests_count || 2),
      guest_name: String(row.guest_name),
      guest_email: isUnlocked ? String(row.guest_email) : '',
      guest_phone: isUnlocked ? String(row.guest_phone) : '',
      note: String(row.note || ''),
      total_price: Number(row.total_price),
      deposit_amount: Number(row.deposit_amount || 0),
      remaining_amount: Number(row.remaining_amount || row.total_price),
      owner_expires_at: row.owner_expires_at ? String(row.owner_expires_at) : null,
      payment_expires_at: row.payment_expires_at ? String(row.payment_expires_at) : null,
      variable_symbol: row.variable_symbol ? String(row.variable_symbol) : null,
    },
  });
});

app.post('/api/owner-confirm/:token', (req, res) => {
  const token = String(req.params.token || '').trim();
  const action = String((req.body as Record<string, unknown>).action || '');
  if (action !== 'approve' && action !== 'reject') {
    res.status(400).json({ error: 'Neplatná akce.' });
    return;
  }

  const row = db
    .prepare(
      `
      SELECT r.*, o.public_title, o.private_name, o.private_address, o.owner_name, o.owner_phone, o.owner_email,
             o.date_from, o.date_to, o.property_id, o.id as oid
      FROM reservations r
      JOIN offers o ON o.id = r.offer_id
      WHERE r.owner_token = ?
    `
    )
    .get(token) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Rezervace nebyla nalezena.' });
    return;
  }

  if (row.status !== 'waiting_owner') {
    res.status(409).json({
      error: 'O této poptávce už bylo rozhodnuto nebo její lhůta vypršela.',
      status: row.status,
    });
    return;
  }

  if (action === 'approve') {
    const vs = generateVariableSymbol(Number(row.id));
    const paymentExpiresAt = calculatePaymentDeadline(new Date());

    db.prepare(
      `UPDATE reservations SET status = 'waiting_payment', variable_symbol = ?, payment_expires_at = ? WHERE id = ?`
    ).run(vs, paymentExpiresAt.toISOString(), row.id);

    notifyGuestPaymentReady({
      guestEmail: String(row.guest_email),
      offerTitle: String(row.public_title),
      depositAmount: Number(row.deposit_amount),
      remainingAmount: Number(row.remaining_amount),
      variableSymbol: vs,
      guestToken: String(row.guest_token),
      isInstant: false,
    });

    res.json({
      status: 'waiting_payment',
      guest_payment_url: `/platba?token=${row.guest_token}`,
      message:
        'Termín jste potvrdili. Hostovi jsme poslali QR kód na rezervační poplatek. Po úhradě vám pošleme kontakty na hosta a termín automaticky zablokujeme v kalendáři.',
    });
    return;
  }

  db.transaction(() => {
    db.prepare(`UPDATE reservations SET status = 'rejected_owner' WHERE id = ?`).run(row.id);
    db.prepare(`UPDATE offers SET status = 'withdrawn' WHERE id = ?`).run(row.oid);
  })();

  notifyGuestOwnerRejected({
    guestEmail: String(row.guest_email),
    offerTitle: String(row.public_title),
  });

  res.json({
    status: 'rejected_owner',
    message: 'Nabídku jsme stáhli z webu a hostovi jsme poslali omluvnou zprávu.',
  });
});

// ===================================================
// Guest Reservation Status & Printable Summary (rezervace, platba, doklad)
// ===================================================
app.get('/api/payment/:guestToken', (req, res) => {
  const token = String(req.params.guestToken || '').trim();
  const row = db
    .prepare(
      `
      SELECT r.*, o.public_title, o.private_name, o.private_address, o.region, o.city,
             o.date_from, o.date_to, o.nights, o.owner_name, o.owner_email, o.owner_phone, o.owner_url, o.images_json,
             p.checkin_time, p.checkout_time
      FROM reservations r
      JOIN offers o ON o.id = r.offer_id
      LEFT JOIN properties p ON p.id = o.property_id
      WHERE r.guest_token = ?
    `
    )
    .get(token) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Odkaz na rezervaci nebyl nalezen.' });
    return;
  }

  const isUnlocked = row.status === 'paid' || row.status === 'confirmed';
  const vs = row.variable_symbol ? String(row.variable_symbol) : '';
  const spdPayload =
    vs && Number(row.deposit_amount) > 0
      ? buildSpdPayload({
          iban: config.bank.iban,
          amount: Number(row.deposit_amount),
          variableSymbol: vs,
          message: `ZAIN.CZ REZERVACE ${vs}`,
        })
      : null;

  res.json({
    reservation: {
      id: Number(row.id),
      status: String(row.status),
      booking_mode: String(row.booking_mode || 'request'),
      guests_count: Number(row.guests_count || 2),
      offer_public_title: String(row.public_title),
      property_name: String(row.private_name),
      property_address: String(row.private_address),
      region: String(row.region),
      city: String(row.city),
      date_from: String(row.stay_date_from || row.date_from),
      date_to: String(row.stay_date_to || row.date_to),
      nights: Number(row.stay_nights) > 0 ? Number(row.stay_nights) : Number(row.nights),
      image: safeJsonParseArray(row.images_json)[0] || '',
      guest_name: String(row.guest_name),
      guest_email: String(row.guest_email),
      guest_phone: String(row.guest_phone),
      note: String(row.note || ''),
      total_price: Number(row.total_price),
      deposit_amount: Number(row.deposit_amount || 0),
      remaining_amount: Number(row.remaining_amount || row.total_price),
      checkin_time: String(row.checkin_time || '15:00'),
      checkout_time: String(row.checkout_time || '10:00'),
      variable_symbol: vs || null,
      owner_expires_at: row.owner_expires_at ? String(row.owner_expires_at) : null,
      payment_expires_at: row.payment_expires_at ? String(row.payment_expires_at) : null,
      paid_at: row.paid_at ? String(row.paid_at) : null,
      bank_account_cz: config.bank.accountCz,
      bank_iban: config.bank.iban,
      spd_payload: spdPayload,
      unlocked_contacts: isUnlocked
        ? {
            private_name: String(row.private_name),
            private_address: String(row.private_address),
            owner_name: String(row.owner_name),
            owner_email: String(row.owner_email),
            owner_phone: String(row.owner_phone),
            owner_url: String(row.owner_url || ''),
          }
        : null,
    },
  });
});

app.post('/api/payment/:guestToken/cancel', async (req, res) => {
  const token = String(req.params.guestToken || '').trim();
  const row = db
    .prepare(
      `
      SELECT r.*, o.public_title, o.slug, o.property_id
      FROM reservations r
      JOIN offers o ON o.id = r.offer_id
      WHERE r.guest_token = ?
    `
    )
    .get(token) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Rezervace nebyla nalezena.' });
    return;
  }

  if (row.status === 'paid' || row.status === 'confirmed') {
    res.status(409).json({
      error:
        'Uhrazenou rezervaci nelze zrušit jedním klikem. Kontaktujte prosím přímo majitele nebo podpora@zain.cz.',
    });
    return;
  }

  if (!['waiting_owner', 'waiting_payment'].includes(String(row.status))) {
    res.status(409).json({ error: 'Tato rezervace už je ukončená.' });
    return;
  }

  db.transaction(() => {
    db.prepare(`UPDATE reservations SET status = 'cancelled' WHERE id = ?`).run(row.id);
    db.prepare(`UPDATE offers SET status = 'active' WHERE id = ? AND status = 'checking'`).run(
      row.offer_id
    );
  })();

  const waiters = db
    .prepare(`SELECT * FROM waitlist WHERE offer_id = ? AND notified = 0 ORDER BY id ASC`)
    .all(row.offer_id) as Record<string, unknown>[];

  for (const w of waiters) {
    await notifyWaitlistAvailable({
      guestName: String(w.guest_name),
      guestEmail: String(w.guest_email),
      guestPhone: String(w.guest_phone),
      offerTitle: String(row.public_title),
      offerSlug: String(row.slug),
    });
    db.prepare(`UPDATE waitlist SET notified = 1 WHERE id = ?`).run(w.id);
  }

  res.json({
    ok: true,
    status: 'cancelled',
    message: 'Rezervaci jsme zrušili a termín okamžitě uvolnili zpět do katalogu.',
  });
});

app.get('/api/receipt/:guestToken', (req, res) => {
  const token = String(req.params.guestToken || '').trim();
  const row = db
    .prepare(
      `
      SELECT r.*, o.public_title, o.private_name, o.private_address, o.region, o.city,
             o.date_from, o.date_to, o.nights, o.owner_name, o.owner_email, o.owner_phone,
             p.checkin_time, p.checkout_time
      FROM reservations r
      JOIN offers o ON o.id = r.offer_id
      LEFT JOIN properties p ON p.id = o.property_id
      WHERE r.guest_token = ? AND r.status IN ('confirmed', 'paid')
    `
    )
    .get(token) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Potvrzení je dostupné až po úhradě rezervačního poplatku.' });
    return;
  }

  res.json({
    receipt: {
      receipt_number: `ZAIN-${new Date(String(row.paid_at || row.created_at)).getFullYear()}-${String(row.id).padStart(5, '0')}`,
      issued_at: String(row.paid_at || row.created_at),
      supplier_name: config.bank.companyName,
      supplier_ico: config.bank.companyIco,
      vat_note: config.bank.vatNote,
      bank_account_cz: config.bank.accountCz,
      variable_symbol: String(row.variable_symbol || ''),
      guest_name: String(row.guest_name),
      guest_email: String(row.guest_email),
      guest_phone: String(row.guest_phone),
      guests_count: Number(row.guests_count || 2),
      private_name: String(row.private_name),
      private_address: String(row.private_address),
      date_from: String(row.stay_date_from || row.date_from),
      date_to: String(row.stay_date_to || row.date_to),
      nights: Number(row.stay_nights) > 0 ? Number(row.stay_nights) : Number(row.nights),
      checkin_time: String(row.checkin_time || '15:00'),
      checkout_time: String(row.checkout_time || '10:00'),
      total_price: Number(row.total_price),
      deposit_amount: Number(row.deposit_amount || 0),
      remaining_amount: Number(row.remaining_amount || row.total_price),
      owner_name: String(row.owner_name),
      owner_email: String(row.owner_email),
      owner_phone: String(row.owner_phone),
    },
  });
});

// ===================================================
// Owner One-Click Withdraw (stahnout-nabidku)
// ===================================================
app.get('/api/withdraw/:manageToken', (req, res) => {
  const token = String(req.params.manageToken || '').trim();
  const row = db
    .prepare(
      `SELECT id, public_title, private_name, region, city, date_from, date_to, status FROM offers WHERE manage_token = ?`
    )
    .get(token) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Odkaz pro správu nabídky není platný.' });
    return;
  }

  res.json({ offer: row });
});

app.post('/api/withdraw/:manageToken', (req, res) => {
  const token = String(req.params.manageToken || '').trim();
  const row = db
    .prepare(`SELECT id, status FROM offers WHERE manage_token = ?`)
    .get(token) as { id: number; status: string } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Nabídka nebyla nalezena.' });
    return;
  }
  if (row.status === 'sold') {
    res.status(409).json({ error: 'Tento termín už byl na zain.cz závazně rezervován.' });
    return;
  }

  db.prepare(`UPDATE offers SET status = 'withdrawn' WHERE id = ?`).run(row.id);
  res.json({ status: 'withdrawn', message: 'Nabídku jsme okamžitě stáhli z webu zain.cz.' });
});

// ===================================================
// Admin Auth & Protected Management API
// ===================================================
app.get('/api/admin/auth-status', (_req, res) => {
  const countRow = db.prepare(`SELECT COUNT(*) as cnt FROM admins`).get() as { cnt: number };
  const hasEnvPassword = config.adminPasswordEnv.length > 0;
  res.json({
    needsSetup: !hasEnvPassword && countRow.cnt === 0,
    envOverride: hasEnvPassword,
  });
});

app.post('/api/admin/bootstrap', (req, res) => {
  if (config.adminPasswordEnv.length > 0) {
    res.status(403).json({ error: 'Heslo administrace je řízeno konfigurací serveru.' });
    return;
  }
  const { username, password } = req.body as { username?: string; password?: string };
  const cleanUser = String(username || 'admin').trim();
  const cleanPass = String(password || '');
  if (cleanUser.length < 3 || cleanPass.length < 8) {
    res.status(400).json({ error: 'Uživatelské jméno musí mít min. 3 znaky a heslo alespoň 8 znaků.' });
    return;
  }

  const countRow = db.prepare(`SELECT COUNT(*) as cnt FROM admins`).get() as { cnt: number };
  if (countRow.cnt > 0) {
    res.status(409).json({ error: 'Administrátorský účet je již vytvořen.' });
    return;
  }

  db.prepare(`INSERT INTO admins (username, password_hash) VALUES (?, ?)`).run(
    cleanUser,
    hashPassword(cleanPass)
  );
  const token = createAdminToken(cleanUser);
  res.status(201).json({ token, username: cleanUser });
});

app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body as { username?: string; password?: string };
  const cleanUser = String(username || 'admin').trim();
  const cleanPass = String(password || '');

  if (config.adminPasswordEnv.length > 0) {
    const a = Buffer.from(cleanPass);
    const b = Buffer.from(config.adminPasswordEnv);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      res.json({ token: createAdminToken(cleanUser || 'admin'), username: cleanUser || 'admin' });
      return;
    }
    res.status(401).json({ error: 'Neplatné přihlašovací údaje.' });
    return;
  }

  const admin = db
    .prepare(`SELECT username, password_hash FROM admins WHERE username = ?`)
    .get(cleanUser) as { username: string; password_hash: string } | undefined;

  if (!admin || !verifyPassword(cleanPass, admin.password_hash)) {
    res.status(401).json({ error: 'Neplatné uživatelské jméno nebo heslo.' });
    return;
  }

  res.json({ token: createAdminToken(admin.username), username: admin.username });
});

app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
  const todayStr = new Date().toISOString().slice(0, 10);

  const propertyRows = db
    .prepare(
      `
      SELECT p.*,
        (SELECT COUNT(*) FROM offers o WHERE o.property_id = p.id AND o.status = 'active' AND o.date_from >= ?) as active_slots_count,
        (SELECT COUNT(*) FROM property_blocked_dates b WHERE b.property_id = p.id AND b.date_to >= ?) as blocked_ranges_count
      FROM properties p
      ORDER BY p.created_at DESC, p.id DESC
    `
    )
    .all(todayStr, todayStr) as Record<string, unknown>[];

  const offerRows = db
    .prepare(
      `
      SELECT o.*,
        p.ical_import_url as prop_ical_url,
        p.ical_last_synced_at as prop_ical_synced_at,
        (SELECT COUNT(*) FROM waitlist w WHERE w.offer_id = o.id AND w.notified = 0) as waitlist_count
      FROM offers o
      LEFT JOIN properties p ON p.id = o.property_id
      ORDER BY o.created_at DESC, o.id DESC
    `
    )
    .all() as Record<string, unknown>[];

  const reservationRows = db
    .prepare(
      `
      SELECT r.*, o.public_title as offer_title, o.private_name as property_name, o.slug as offer_slug, o.region as offer_region,
             o.city as offer_city, o.date_from, o.date_to, o.nights,
             (SELECT COUNT(*) FROM waitlist w WHERE w.offer_id = r.offer_id AND w.notified = 0) as waitlist_count
      FROM reservations r
      JOIN offers o ON o.id = r.offer_id
      ORDER BY r.created_at DESC, r.id DESC
    `
    )
    .all() as Record<string, unknown>[];

  const waitlistRows = db
    .prepare(
      `
      SELECT w.*, o.public_title as offer_title
      FROM waitlist w
      JOIN offers o ON o.id = w.offer_id
      ORDER BY w.created_at DESC
    `
    )
    .all();

  const alertRows = db.prepare(`SELECT * FROM alerts ORDER BY created_at DESC`).all();
  const notificationRows = db
    .prepare(`SELECT * FROM notification_log ORDER BY id DESC LIMIT 40`)
    .all();

  const financials: AdminFinancialSummary = {
    collected_fees_czk: 0,
    pending_fees_czk: 0,
    owner_payout_czk: 0,
    gross_bookings_czk: 0,
    paid_count: 0,
    waiting_payment_count: 0,
    waiting_owner_count: 0,
    conversion_rate_percent: 0,
  };

  for (const r of reservationRows) {
    const st = String(r.status);
    if (st === 'paid' || st === 'confirmed') {
      financials.paid_count += 1;
      financials.collected_fees_czk += Number(r.deposit_amount || 0);
      financials.owner_payout_czk += Number(r.remaining_amount || r.total_price || 0);
      financials.gross_bookings_czk += Number(r.total_price || 0);
    } else if (st === 'waiting_payment') {
      financials.waiting_payment_count += 1;
      financials.pending_fees_czk += Number(r.deposit_amount || 0);
    } else if (st === 'waiting_owner') {
      financials.waiting_owner_count += 1;
      financials.pending_fees_czk += Number(r.deposit_amount || 0);
    }
  }
  if (reservationRows.length > 0) {
    financials.conversion_rate_percent = Math.round(
      (financials.paid_count / reservationRows.length) * 100
    );
  }

  res.json({
    financials,
    properties: propertyRows.map((p) => serializeProperty(p, true)),
    offers: offerRows.map((r) => serializeAdminOffer(r, Number(r.waitlist_count || 0))),
    reservations: reservationRows.map((r) => ({
      ...r,
      reminder_sent: Number(r.reminder_sent) === 1,
      waitlist_count: Number(r.waitlist_count || 0),
    })),
    waitlist: waitlistRows,
    alerts: alertRows,
    notifications: notificationRows,
  });
});

app.post('/api/admin/properties/:id/sync-ical', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const prop = db.prepare(`SELECT * FROM properties WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!prop) {
    res.status(404).json({ error: 'Objekt nebyl nalezen.' });
    return;
  }

  try {
    if (!String(prop.ical_import_url || '').trim()) {
      const sample = generateSampleExternalIcs(new Date().toISOString().slice(0, 10));
      const report = await syncPropertyIcalInternal(id, sample);
      res.json({
        ok: true,
        report,
        message: `Ukázková synchronizace dokončena (${report.syncedEvents} bloků, stažených kolizí: ${report.withdrawnConflicts}).`,
      });
      return;
    }
    const report = await syncPropertyIcalInternal(id);
    res.json({
      ok: true,
      report,
      message: `iCal synchronizován (${report.syncedEvents} bloků, stažených kolizí: ${report.withdrawnConflicts}).`,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Synchronizace iCal selhala.',
    });
  }
});

app.patch('/api/admin/offers/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM offers WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Nabídka nebyla nalezena.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const allowedStatuses: OfferStatus[] = [
    'pending',
    'active',
    'checking',
    'sold',
    'expired',
    'rejected',
    'withdrawn',
  ];

  const status =
    typeof body.status === 'string' && allowedStatuses.includes(body.status as OfferStatus)
      ? body.status
      : String(existing.status);
  const isFeatured =
    typeof body.is_featured === 'boolean'
      ? body.is_featured
        ? 1
        : 0
      : Number(existing.is_featured);
  const publicTitle =
    typeof body.public_title === 'string' && body.public_title.trim()
      ? body.public_title.trim()
      : String(existing.public_title);
  const privateName =
    typeof body.private_name === 'string' && body.private_name.trim()
      ? body.private_name.trim()
      : String(existing.private_name);
  const originalPrice =
    body.original_price !== undefined ? Number(body.original_price) : Number(existing.original_price);
  const discountPrice =
    body.discount_price !== undefined ? Number(body.discount_price) : Number(existing.discount_price);
  const description =
    typeof body.description === 'string' && body.description.trim()
      ? body.description.trim()
      : String(existing.description);

  db.prepare(
    `
    UPDATE offers
    SET status = ?, is_featured = ?, public_title = ?, private_name = ?,
        original_price = ?, discount_price = ?, description = ?
    WHERE id = ?
  `
  ).run(status, isFeatured, publicTitle, privateName, originalPrice, discountPrice, description, id);

  const updated = db.prepare(`SELECT * FROM offers WHERE id = ?`).get(id) as Record<string, unknown>;
  res.json({ offer: serializeAdminOffer(updated) });
});

app.delete('/api/admin/offers/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const del = db.prepare(`DELETE FROM offers WHERE id = ?`).run(id);
  if (del.changes === 0) {
    res.status(404).json({ error: 'Nabídka nebyla nalezena.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/admin/reservations/:id/mark-paid', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM reservations WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Rezervace nebyla nalezena.' });
    return;
  }
  const ok = markReservationPaidInternal(id);
  if (!ok) {
    res.status(409).json({ error: 'Rezervace už je potvrzená.' });
    return;
  }
  res.json({ ok: true, message: 'Rezervace potvrzena, termín zablokován v kalendáři.' });
});

app.post('/api/admin/reservations/:id/cancel', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const row = db
    .prepare(
      `
      SELECT r.*, o.public_title, o.slug, o.property_id
      FROM reservations r
      JOIN offers o ON o.id = r.offer_id
      WHERE r.id = ?
    `
    )
    .get(id) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Rezervace nebyla nalezena.' });
    return;
  }

  db.transaction(() => {
    db.prepare(`UPDATE reservations SET status = 'cancelled' WHERE id = ?`).run(id);
    db.prepare(`UPDATE offers SET status = 'active' WHERE id = ?`).run(row.offer_id);
    if (row.property_id) {
      db.prepare(`DELETE FROM property_blocked_dates WHERE property_id = ? AND external_uid = ?`).run(
        row.property_id,
        `zain-res-${id}`
      );
    }
  })();

  const waiters = db
    .prepare(`SELECT * FROM waitlist WHERE offer_id = ? AND notified = 0 ORDER BY id ASC`)
    .all(row.offer_id) as Record<string, unknown>[];

  for (const w of waiters) {
    await notifyWaitlistAvailable({
      guestName: String(w.guest_name),
      guestEmail: String(w.guest_email),
      guestPhone: String(w.guest_phone),
      offerTitle: String(row.public_title),
      offerSlug: String(row.slug),
    });
    db.prepare(`UPDATE waitlist SET notified = 1 WHERE id = ?`).run(w.id);
  }

  res.json({
    ok: true,
    waitlistNotified: waiters.length,
    message: `Rezervace zrušena a termín uvolněn zpět do nabídky. Informováno náhradníků: ${waiters.length}.`,
  });
});

app.post('/api/admin/cron/reminders', requireAdmin, async (_req, res) => {
  const report = await runRemindersAndExpireCron();
  res.json({ report });
});

app.post('/api/admin/cron/bank-sync', requireAdmin, async (_req, res) => {
  const report = await runBankSyncCron();
  res.json({ report });
});

app.get('/api/admin/alerts/export.csv', requireAdmin, (_req, res) => {
  const rows = db.prepare(`SELECT * FROM alerts ORDER BY created_at DESC`).all() as Record<
    string,
    unknown
  >[];
  const escapeCsv = (val: unknown) => {
    const str = String(val ?? '');
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const header = ['ID', 'Email', 'Telefon', 'Region', 'Kategorie', 'Max_cena_Kc', 'Vytvoreno'];
  const lines = [
    header.join(';'),
    ...rows.map((r) =>
      [r.id, r.email, r.phone, r.region, r.mood_tag, r.max_price ?? '', r.created_at]
        .map(escapeCsv)
        .join(';')
    ),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="zain-hlidac-zajemci.csv"');
  res.send('\uFEFF' + lines.join('\r\n'));
});

app.get('/api/admin/reservations/export.csv', requireAdmin, (_req, res) => {
  const rows = db
    .prepare(
      `
      SELECT r.*, o.private_name, o.region, o.city, o.date_from, o.date_to, o.nights, o.owner_name, o.owner_email
      FROM reservations r
      JOIN offers o ON o.id = r.offer_id
      ORDER BY r.created_at DESC, r.id DESC
    `
    )
    .all() as Record<string, unknown>[];

  const escapeCsv = (val: unknown) => {
    const str = String(val ?? '');
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const header = [
    'ID',
    'Stav',
    'Rezim',
    'VS',
    'Vytvoreno',
    'Zaplaceno',
    'Objekt',
    'Kraj',
    'Obec',
    'Prijezd',
    'Odjezd',
    'Noci',
    'Host',
    'Email_hosta',
    'Telefon_hosta',
    'Celkem_Kc',
    'Poplatek_12pct_Kc',
    'Doplatek_majiteli_Kc',
    'Majitel',
    'Email_majitele',
  ];

  const lines = [
    header.join(';'),
    ...rows.map((r) =>
      [
        r.id,
        r.status,
        r.booking_mode,
        r.variable_symbol ?? '',
        r.created_at,
        r.paid_at ?? '',
        r.private_name,
        r.region,
        r.city,
        r.date_from,
        r.date_to,
        r.nights,
        r.guest_name,
        r.guest_email,
        r.guest_phone,
        r.total_price,
        r.deposit_amount,
        r.remaining_amount,
        r.owner_name,
        r.owner_email,
      ]
        .map(escapeCsv)
        .join(';')
    ),
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="zain-provize-rezervace.csv"');
  res.send('\uFEFF' + lines.join('\r\n'));
});

app.get('/api/admin/export-php-zip', requireAdmin, (_req, res) => {
  const phpDir = path.resolve(process.cwd(), 'php-hosting');
  if (!fs.existsSync(phpDir)) {
    res.status(404).json({ error: 'Balíček PHP souborů nebyl nalezen.' });
    return;
  }
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="zain-cz-php-mysql-hosting.zip"');
  const archive = new ZipArchive({ zlib: { level: 9 } });
  archive.on('error', (err: Error) => {
    res.status(500).end(err.message);
  });
  archive.pipe(res);
  archive.directory(phpDir, 'zain-cz');
  void archive.finalize();
});

// ===================================================
// Reverse Demand Marketplace ("Poptávkáč") API
// ===================================================
const DEMAND_TAG_SET = new Set<string>(DEMAND_TAGS);

function hashVerificationCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim()).digest('hex');
}

function verifyCodeConstantTime(inputCode: string, expectedHash: string): boolean {
  const actualBuf = Buffer.from(hashVerificationCode(inputCode), 'utf8');
  const expectedBuf = Buffer.from(expectedHash, 'utf8');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function normalizeDemandHttpUrl(raw: unknown): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^https?:/i.test(trimmed)) {
    return '';
  }
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return sanitizeSafeHttpUrl(withProto).slice(0, 300);
}

function maskEmailOrPhone(email: string, phone: string): string {
  const cleanPhone = phone.trim();
  const maskedPhone =
    cleanPhone.length >= 4 ? `*** *** ${cleanPhone.slice(-3)}` : '***';
  const [local, domain] = email.split('@');
  const maskedEmail =
    local && domain ? `${local.slice(0, 2)}***@${domain}` : '***';
  return `${maskedPhone} a ${maskedEmail}`;
}

function isPropertyAnnualPassActive(propRow: Record<string, unknown>): boolean {
  if (String(propRow.demand_plan || 'free') !== 'annual') return false;
  const until = propRow.annual_pass_until ? String(propRow.annual_pass_until) : '';
  if (!until) return true;
  return new Date(until).getTime() > Date.now();
}

function serializePublicDemand(
  row: Record<string, unknown>,
  includeDemoDispatch = false
): PublicDemand {
  const demandId = Number(row.id);
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(String(row.tags_json || '[]'));
    if (Array.isArray(parsed)) tags = parsed.map(String);
  } catch {
    tags = [];
  }

  const counts = db
    .prepare(
      `
      SELECT
        (SELECT COUNT(*) FROM demand_offers WHERE demand_id = ?) as responses_count,
        (SELECT COUNT(*) FROM demand_dispatches WHERE demand_id = ?) as matched_owners_count
    `
    )
    .get(demandId, demandId) as { responses_count: number; matched_owners_count: number };

  let demoDispatchToken: string | null = null;
  if (includeDemoDispatch && !config.smsGatewayUrl && String(row.status) === 'open') {
    const openDispatch = db
      .prepare(
        `
        SELECT dispatch_token
        FROM demand_dispatches
        WHERE demand_id = ? AND responded_at IS NULL
        ORDER BY id ASC
        LIMIT 1
      `
      )
      .get(demandId) as { dispatch_token: string } | undefined;
    demoDispatchToken = openDispatch?.dispatch_token ?? null;
  }

  return {
    id: demandId,
    region: String(row.region),
    date_from: String(row.date_from),
    date_to: String(row.date_to),
    nights: Number(row.nights),
    guests_count: Number(row.guests_count),
    pets_count: Number(row.pets_count || 0),
    budget_czk: Number(row.budget_czk),
    tags,
    note: String(row.note || ''),
    status: String(row.status) as DemandStatus,
    responses_count: Number(counts.responses_count || 0),
    max_responses: Number(row.max_responses || DEMAND_MAX_RESPONSES),
    matched_owners_count: Number(counts.matched_owners_count || 0),
    created_at: String(row.created_at),
    ...(includeDemoDispatch ? { demo_dispatch_token: demoDispatchToken } : {}),
  };
}

function computePropertyMatchScore(
  prop: Record<string, unknown>,
  demand: { region: string; guests_count: number; pets_count: number; tags: string[] }
): number {
  let score = 0;
  const propRegion = String(prop.region || '');
  if (demand.region === 'Kdekoliv v ČR' || propRegion === demand.region) {
    score += 50;
  }
  const cap = Number(prop.capacity || 0);
  if (cap >= demand.guests_count) score += 30;
  else if (cap >= Math.max(2, demand.guests_count - 2)) score += 12;

  let amenities: string[] = [];
  try {
    const parsed = JSON.parse(String(prop.amenities || '[]'));
    if (Array.isArray(parsed)) amenities = parsed.map((a) => String(a).toLowerCase());
  } catch {
    amenities = [];
  }
  const haystack = `${String(prop.description || '')} ${String(prop.public_title || '')} ${amenities.join(' ')}`.toLowerCase();

  if (demand.pets_count > 0 || demand.tags.includes('Pes povolen')) {
    if (haystack.includes('mazlíč') || haystack.includes('pes') || haystack.includes('pejs')) {
      score += 18;
    }
  }
  for (const tag of demand.tags) {
    if (tag === 'Vířivka / sauna' && (haystack.includes('saun') || haystack.includes('vířivk') || haystack.includes('sud'))) {
      score += 12;
    } else if (tag === 'Krb / kamna' && (haystack.includes('krb') || haystack.includes('kamna'))) {
      score += 10;
    } else if (tag === 'Bazén' && haystack.includes('bazén')) {
      score += 10;
    } else if (tag === 'Pro rodiny s dětmi' && (haystack.includes('děti') || haystack.includes('rodin'))) {
      score += 10;
    } else if (tag === 'Oplocený pozemek' && (haystack.includes('oplocen') || haystack.includes('zahrad'))) {
      score += 10;
    } else if (tag === 'Výčep / pípa' && (haystack.includes('výčep') || haystack.includes('píp'))) {
      score += 12;
    } else if (tag === 'Samota u lesa' && (haystack.includes('les') || haystack.includes('samot'))) {
      score += 10;
    }
  }

  return score;
}

async function matchAndDispatchDemand(demandRow: Record<string, unknown>): Promise<
  { property_id: number; property_name: string; region: string; dispatch_token: string }[]
> {
  const demandId = Number(demandRow.id);
  const region = String(demandRow.region);
  const dateFrom = String(demandRow.date_from);
  const dateTo = String(demandRow.date_to);
  const guestsCount = Number(demandRow.guests_count);
  const petsCount = Number(demandRow.pets_count || 0);
  const budgetCzk = Number(demandRow.budget_czk);
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(String(demandRow.tags_json || '[]'));
    if (Array.isArray(parsed)) tags = parsed.map(String);
  } catch {
    tags = [];
  }

  const allProps = db.prepare(`SELECT * FROM properties ORDER BY id ASC`).all() as Record<
    string,
    unknown
  >[];

  // Exclude properties whose calendar is already blocked in the requested dates
  const blockedPropRows = db
    .prepare(
      `
      SELECT DISTINCT property_id
      FROM property_blocked_dates
      WHERE date_from < ? AND date_to > ?
    `
    )
    .all(dateTo, dateFrom) as { property_id: number }[];
  const blockedIds = new Set(blockedPropRows.map((b) => Number(b.property_id)));

  const scored = allProps
    .filter((p) => !blockedIds.has(Number(p.id)))
    .map((p) => ({
      prop: p,
      score: computePropertyMatchScore(p, {
        region,
        guests_count: guestsCount,
        pets_count: petsCount,
        tags,
      }),
    }))
    .sort((a, b) => b.score - a.score);

  const regionalMatches = scored.filter(
    (s) => region === 'Kdekoliv v ČR' || String(s.prop.region) === region
  );
  const selected = (regionalMatches.length >= 3 ? regionalMatches : scored).slice(0, 10);

  const insertDispatch = db.prepare(`
    INSERT OR IGNORE INTO demand_dispatches (demand_id, property_id, dispatch_token)
    VALUES (?, ?, ?)
  `);
  const getDispatch = db.prepare(
    `SELECT dispatch_token FROM demand_dispatches WHERE demand_id = ? AND property_id = ?`
  );

  const dispatched: {
    property_id: number;
    property_name: string;
    region: string;
    dispatch_token: string;
  }[] = [];

  for (const { prop } of selected) {
    const propId = Number(prop.id);
    const freshToken = crypto.randomBytes(24).toString('hex');
    insertDispatch.run(demandId, propId, freshToken);
    const saved = getDispatch.get(demandId, propId) as { dispatch_token: string } | undefined;
    const token = saved?.dispatch_token || freshToken;

    dispatched.push({
      property_id: propId,
      property_name: String(prop.name),
      region: String(prop.region),
      dispatch_token: token,
    });

    await notifyOwnerNewDemand({
      ownerEmail: String(prop.owner_email),
      ownerPhone: String(prop.owner_phone),
      propertyName: String(prop.name),
      region,
      dateFrom,
      dateTo,
      guestsCount,
      petsCount,
      budgetCzk,
      tags,
      dispatchToken: token,
    });
  }

  return dispatched;
}

function buildDemandRespondPayload(dispatchToken: string): DemandRespondPayload | null {
  const row = db
    .prepare(
      `
      SELECT
        dd.id as dispatch_id,
        dd.dispatch_token,
        dd.responded_at,
        dd.demand_id,
        dd.property_id
      FROM demand_dispatches dd
      WHERE dd.dispatch_token = ?
    `
    )
    .get(dispatchToken) as
    | {
        dispatch_id: number;
        dispatch_token: string;
        responded_at: string | null;
        demand_id: number;
        property_id: number;
      }
    | undefined;

  if (!row) return null;

  const demandRow = db
    .prepare(`SELECT * FROM demands WHERE id = ?`)
    .get(row.demand_id) as Record<string, unknown> | undefined;
  const propRow = db
    .prepare(`SELECT * FROM properties WHERE id = ?`)
    .get(row.property_id) as Record<string, unknown> | undefined;

  if (!demandRow || !propRow) return null;

  const demand = serializePublicDemand(demandRow, false);
  const existingOffer = db
    .prepare(
      `SELECT price_czk, property_url, message, created_at FROM demand_offers WHERE demand_id = ? AND property_id = ?`
    )
    .get(row.demand_id, row.property_id) as
    | { price_czk: number; property_url: string; message: string; created_at: string }
    | undefined;

  const freeLeadsUsed = Number(propRow.free_leads_used || 0);
  const leadCredits = Number(propRow.lead_credits || 0);
  const annualActive = isPropertyAnnualPassActive(propRow);
  const hasQuota = annualActive || freeLeadsUsed < DEMAND_FREE_LEADS_LIMIT || leadCredits > 0;
  const isOpen = demand.status === 'open' && demand.responses_count < demand.max_responses;

  return {
    dispatch_token: row.dispatch_token,
    demand,
    owner: {
      property_id: Number(propRow.id),
      property_name: String(propRow.name),
      owner_name: String(propRow.owner_name),
      owner_email: String(propRow.owner_email),
      owner_phone: String(propRow.owner_phone),
      owner_url: String(propRow.owner_url || ''),
      region: String(propRow.region),
      city: String(propRow.city),
      default_night_price: Number(propRow.default_night_price || 4500),
      demand_plan: annualActive ? 'annual' : 'free',
      free_leads_used: freeLeadsUsed,
      free_leads_limit: DEMAND_FREE_LEADS_LIMIT,
      lead_credits: leadCredits,
      annual_pass_until: propRow.annual_pass_until ? String(propRow.annual_pass_until) : null,
    },
    already_responded: Boolean(existingOffer),
    existing_offer: existingOffer || null,
    can_respond: isOpen && !existingOffer && hasQuota,
    needs_upgrade: isOpen && !existingOffer && !hasQuota,
  };
}

function buildDemandGuestPayload(guestToken: string): DemandGuestPayload | null {
  const demandRow = db
    .prepare(`SELECT * FROM demands WHERE guest_token = ?`)
    .get(guestToken) as Record<string, unknown> | undefined;
  if (!demandRow) return null;

  const demandId = Number(demandRow.id);
  const baseDemand = serializePublicDemand(demandRow, false);

  const offerRows = db
    .prepare(
      `
      SELECT
        doff.*,
        COALESCE(p.region, '') as property_region,
        COALESCE(p.city, '') as property_city
      FROM demand_offers doff
      LEFT JOIN properties p ON p.id = doff.property_id
      WHERE doff.demand_id = ?
      ORDER BY doff.is_selected DESC, doff.price_czk ASC, doff.created_at ASC
    `
    )
    .all(demandId) as Record<string, unknown>[];

  const offers: DemandOfferItem[] = offerRows.map((o) => ({
    id: Number(o.id),
    demand_id: Number(o.demand_id),
    property_id: Number(o.property_id),
    property_name: String(o.property_name),
    property_region: String(o.property_region || baseDemand.region),
    property_city: String(o.property_city || ''),
    property_url: normalizeDemandHttpUrl(o.property_url),
    owner_name: String(o.owner_name),
    owner_phone: String(o.owner_phone),
    owner_email: String(o.owner_email),
    price_czk: Number(o.price_czk),
    message: String(o.message || ''),
    is_selected: Number(o.is_selected) === 1,
    created_at: String(o.created_at),
  }));

  let demoOwnerLinks: DemandGuestPayload['demo_owner_links'] | undefined;
  if (!config.smsGatewayUrl) {
    const dispatches = db
      .prepare(
        `
        SELECT dd.dispatch_token, dd.responded_at, p.name as property_name, p.region
        FROM demand_dispatches dd
        JOIN properties p ON p.id = dd.property_id
        WHERE dd.demand_id = ?
        ORDER BY dd.responded_at IS NOT NULL ASC, dd.id ASC
        LIMIT 4
      `
      )
      .all(demandId) as {
      dispatch_token: string;
      responded_at: string | null;
      property_name: string;
      region: string;
    }[];
    demoOwnerLinks = dispatches.map((d) => ({
      property_name: d.property_name,
      region: d.region,
      dispatch_token: d.dispatch_token,
      responded: Boolean(d.responded_at),
    }));
  }

  return {
    demand: {
      ...baseDemand,
      guest_name: String(demandRow.guest_name),
      verified_at: demandRow.verified_at ? String(demandRow.verified_at) : null,
    },
    offers,
    ...(demoOwnerLinks ? { demo_owner_links: demoOwnerLinks } : {}),
  };
}

app.get('/api/demands', (req, res) => {
  const regionFilter = String(req.query.region || '').trim();
  const tagFilter = String(req.query.tag || '').trim();
  const statusFilter = String(req.query.status || 'all').trim();

  const clauses: string[] = [`status IN ('open', 'closed', 'matched')`];
  const params: unknown[] = [];

  if (regionFilter && regionFilter !== 'all') {
    clauses.push(`region = ?`);
    params.push(regionFilter);
  }
  if (statusFilter === 'open') {
    clauses.push(`status = 'open'`);
  }

  const rows = db
    .prepare(
      `
      SELECT *
      FROM demands
      WHERE ${clauses.join(' AND ')}
      ORDER BY CASE WHEN status = 'open' THEN 0 ELSE 1 END, id DESC
      LIMIT 40
    `
    )
    .all(...params) as Record<string, unknown>[];

  let demands = rows.map((r) => serializePublicDemand(r, true));
  if (tagFilter) {
    demands = demands.filter((d) => d.tags.includes(tagFilter));
  }

  const statsRow = db
    .prepare(
      `
      SELECT
        SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) as open_count,
        SUM(CASE WHEN status IN ('open', 'closed', 'matched') THEN budget_czk ELSE 0 END) as total_budget_czk
      FROM demands
    `
    )
    .get() as { open_count: number | null; total_budget_czk: number | null };

  const ownersRow = db
    .prepare(`SELECT COUNT(*) as cnt FROM properties`)
    .get() as { cnt: number };

  res.json({
    demands,
    stats: {
      open_count: Number(statsRow.open_count || 0),
      total_budget_czk: Number(statsRow.total_budget_czk || 0),
      active_owners_count: Number(ownersRow.cnt || 0),
    },
  });
});

app.post('/api/demands', async (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const region = String(body.region || '').trim();
  const dateFrom = String(body.date_from || '').trim().slice(0, 10);
  const dateTo = String(body.date_to || '').trim().slice(0, 10);
  const guestsCount = Math.round(Number(body.guests_count || 0));
  const petsCount = Math.max(0, Math.min(10, Math.round(Number(body.pets_count || 0))));
  const budgetCzk = Math.round(Number(body.budget_czk || 0));
  const rawTags = Array.isArray(body.tags) ? body.tags.map(String) : [];
  const tags = rawTags.filter((t) => DEMAND_TAG_SET.has(t)).slice(0, 8);
  const note = String(body.note || '').trim().slice(0, 500);
  const guestName = String(body.guest_name || '').trim().slice(0, 80);
  const guestEmail = String(body.guest_email || '').trim().toLowerCase().slice(0, 120);
  const guestPhone = String(body.guest_phone || '').trim().slice(0, 30);

  if (!region) {
    res.status(400).json({ error: 'Vyberte prosím lokalitu nebo kraj.' });
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
    res.status(400).json({ error: 'Zadejte platný termín příjezdu a odjezdu.' });
    return;
  }
  const nights = diffIsoDays(dateFrom, dateTo);
  if (nights < 2 || nights > 30) {
    res.status(400).json({ error: 'Minimální délka pobytu jsou 2 noci (maximálně 30 nocí).' });
    return;
  }
  if (!Number.isFinite(guestsCount) || guestsCount < 1 || guestsCount > 50) {
    res.status(400).json({ error: 'Zadejte počet osob mezi 1 a 50.' });
    return;
  }
  if (!Number.isFinite(budgetCzk) || budgetCzk < 2000 || budgetCzk > 500000) {
    res.status(400).json({ error: 'Zadejte orientační rozpočet (minimálně 2 000 Kč).' });
    return;
  }
  if (guestName.length < 2) {
    res.status(400).json({ error: 'Zadejte prosím své jméno.' });
    return;
  }
  if (!isValidEmail(guestEmail)) {
    res.status(400).json({ error: 'Zadejte platný e-mail, kam vám pošleme nabídky.' });
    return;
  }
  if (guestPhone.replace(/\D/g, '').length < 9) {
    res.status(400).json({ error: 'Zadejte platné telefonní číslo pro ověření SMS kódem.' });
    return;
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = hashVerificationCode(code);
  const guestToken = crypto.randomBytes(24).toString('hex');

  const insertRes = db
    .prepare(
      `
      INSERT INTO demands (
        region, date_from, date_to, nights, guests_count, pets_count, budget_czk,
        tags_json, note, guest_name, guest_email, guest_phone,
        verify_code_hash, verify_attempts, verify_expires_at, status, max_responses, guest_token
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, 0, datetime('now', '+15 minutes'), 'pending_verification', ?, ?
      )
    `
    )
    .run(
      region,
      dateFrom,
      dateTo,
      nights,
      guestsCount,
      petsCount,
      budgetCzk,
      JSON.stringify(tags),
      note,
      guestName,
      guestEmail,
      guestPhone,
      codeHash,
      DEMAND_MAX_RESPONSES,
      guestToken
    );

  const demandId = Number(insertRes.lastInsertRowid);

  await sendDemandVerificationCode({
    guestEmail,
    guestPhone,
    code,
    region,
    dateFrom,
    dateTo,
  });

  res.status(201).json({
    ok: true,
    demand_id: demandId,
    guest_token: guestToken,
    status: 'pending_verification',
    masked_contact: maskEmailOrPhone(guestEmail, guestPhone),
    ...(!config.smsGatewayUrl ? { preview_code: code } : {}),
  });
});

app.post('/api/demands/:id/verify', async (req, res) => {
  const demandId = Number(req.params.id);
  const code = String((req.body as Record<string, unknown>)?.code || '').trim();
  if (!Number.isInteger(demandId) || demandId <= 0 || !/^\d{6}$/.test(code)) {
    res.status(400).json({ error: 'Zadejte platný 6místný ověřovací kód.' });
    return;
  }

  const demandRow = db
    .prepare(`SELECT * FROM demands WHERE id = ?`)
    .get(demandId) as Record<string, unknown> | undefined;

  if (!demandRow) {
    res.status(404).json({ error: 'Poptávka nebyla nalezena.' });
    return;
  }

  if (String(demandRow.status) !== 'pending_verification') {
    const payload = buildDemandGuestPayload(String(demandRow.guest_token));
    res.json({
      ok: true,
      already_verified: true,
      guest_token: String(demandRow.guest_token),
      matched_owners_count: payload?.demand.matched_owners_count || 0,
      payload,
    });
    return;
  }

  const attempts = Number(demandRow.verify_attempts || 0);
  if (attempts >= 5) {
    res.status(429).json({
      error: 'Překročili jste počet pokusů pro tento kód. Zadejte prosím novou poptávku.',
    });
    return;
  }

  const expiredRow = db
    .prepare(`SELECT CASE WHEN verify_expires_at < datetime('now') THEN 1 ELSE 0 END as is_expired FROM demands WHERE id = ?`)
    .get(demandId) as { is_expired: number };

  if (expiredRow.is_expired === 1) {
    res.status(410).json({ error: 'Platnost kódu vypršela. Odešlete prosím poptávku znovu.' });
    return;
  }

  if (!verifyCodeConstantTime(code, String(demandRow.verify_code_hash))) {
    db.prepare(`UPDATE demands SET verify_attempts = verify_attempts + 1 WHERE id = ?`).run(
      demandId
    );
    res.status(400).json({
      error: `Neplatný ověřovací kód. Zbývá ${Math.max(0, 4 - attempts)} pokusů.`,
    });
    return;
  }

  db.prepare(
    `UPDATE demands SET status = 'open', verified_at = datetime('now') WHERE id = ?`
  ).run(demandId);

  const updatedRow = db
    .prepare(`SELECT * FROM demands WHERE id = ?`)
    .get(demandId) as Record<string, unknown>;

  const dispatched = await matchAndDispatchDemand(updatedRow);
  const payload = buildDemandGuestPayload(String(updatedRow.guest_token));

  res.json({
    ok: true,
    guest_token: String(updatedRow.guest_token),
    matched_owners_count: dispatched.length,
    payload,
  });
});

app.get('/api/demands/guest/:guestToken', (req, res) => {
  const token = String(req.params.guestToken || '').trim();
  if (!token || token.length < 16) {
    res.status(404).json({ error: 'Odkaz na poptávku není platný.' });
    return;
  }
  const payload = buildDemandGuestPayload(token);
  if (!payload) {
    res.status(404).json({ error: 'Poptávka nebyla nalezena.' });
    return;
  }
  res.json(payload);
});

app.post('/api/demands/guest/:guestToken/select', (req, res) => {
  const token = String(req.params.guestToken || '').trim();
  const offerId = Number((req.body as Record<string, unknown>)?.offer_id || 0);
  if (!token || !Number.isInteger(offerId) || offerId <= 0) {
    res.status(400).json({ error: 'Vyberte prosím platnou nabídku.' });
    return;
  }

  const demandRow = db
    .prepare(`SELECT id FROM demands WHERE guest_token = ?`)
    .get(token) as { id: number } | undefined;
  if (!demandRow) {
    res.status(404).json({ error: 'Poptávka nebyla nalezena.' });
    return;
  }

  const offerRow = db
    .prepare(`SELECT id FROM demand_offers WHERE id = ? AND demand_id = ?`)
    .get(offerId, demandRow.id) as { id: number } | undefined;
  if (!offerRow) {
    res.status(404).json({ error: 'Vybraná nabídka k této poptávce nepatří.' });
    return;
  }

  const selectTx = db.transaction(() => {
    db.prepare(`UPDATE demand_offers SET is_selected = 0 WHERE demand_id = ?`).run(demandRow.id);
    db.prepare(`UPDATE demand_offers SET is_selected = 1 WHERE id = ?`).run(offerId);
    db.prepare(`UPDATE demands SET status = 'matched' WHERE id = ?`).run(demandRow.id);
  });
  selectTx();

  const payload = buildDemandGuestPayload(token);
  res.json({
    ok: true,
    message: 'Vybranou nabídku jsme označili. Můžete majiteli rovnou zavolat nebo napsat.',
    payload,
  });
});

app.get('/api/demands/respond/:dispatchToken', (req, res) => {
  const dispatchToken = String(req.params.dispatchToken || '').trim();
  if (!dispatchToken || dispatchToken.length < 16) {
    res.status(404).json({ error: 'Odkaz pro odpověď na poptávku není platný.' });
    return;
  }
  const payload = buildDemandRespondPayload(dispatchToken);
  if (!payload) {
    res.status(404).json({ error: 'Poptávka nebo odkaz nebyl nalezen.' });
    return;
  }
  res.json(payload);
});

app.post('/api/demands/respond/:dispatchToken', (req, res) => {
  const dispatchToken = String(req.params.dispatchToken || '').trim();
  const body = (req.body || {}) as Record<string, unknown>;
  const priceCzk = Math.round(Number(body.price_czk || 0));
  const propertyUrl = normalizeDemandHttpUrl(body.property_url);
  const message = String(body.message || '').trim().slice(0, 600);

  if (!Number.isFinite(priceCzk) || priceCzk < 1000 || priceCzk > 500000) {
    res.status(400).json({ error: 'Zadejte prosím platnou cenu pobytu v Kč.' });
    return;
  }
  if (String(body.property_url || '').trim() && !propertyUrl) {
    res.status(400).json({ error: 'Odkaz na objekt musí být platná webová adresa (https://...).' });
    return;
  }

  const dispatch = db
    .prepare(
      `
      SELECT dd.id as dispatch_id, dd.demand_id, dd.property_id
      FROM demand_dispatches dd
      WHERE dd.dispatch_token = ?
    `
    )
    .get(dispatchToken) as
    | { dispatch_id: number; demand_id: number; property_id: number }
    | undefined;

  if (!dispatch) {
    res.status(404).json({ error: 'Odkaz pro odpověď není platný.' });
    return;
  }

  type TxResult =
    | { ok: true; responsesCount: number; maxResponses: number; guestEmail: string; guestToken: string; propertyName: string }
    | { ok: false; status: number; error: string; needsUpgrade?: boolean };

  const submitOfferTx = db.transaction((): TxResult => {
    const demandRow = db
      .prepare(`SELECT * FROM demands WHERE id = ?`)
      .get(dispatch.demand_id) as Record<string, unknown> | undefined;
    const propRow = db
      .prepare(`SELECT * FROM properties WHERE id = ?`)
      .get(dispatch.property_id) as Record<string, unknown> | undefined;

    if (!demandRow || !propRow) {
      return { ok: false, status: 404, error: 'Poptávka nebo objekt nebyl nalezen.' };
    }

    const already = db
      .prepare(`SELECT id FROM demand_offers WHERE demand_id = ? AND property_id = ?`)
      .get(dispatch.demand_id, dispatch.property_id);
    if (already) {
      return { ok: false, status: 409, error: 'Na tuto poptávku jste již svou nabídku odeslali.' };
    }

    const currentCount = (
      db
        .prepare(`SELECT COUNT(*) as cnt FROM demand_offers WHERE demand_id = ?`)
        .get(dispatch.demand_id) as { cnt: number }
    ).cnt;
    const maxResponses = Number(demandRow.max_responses || DEMAND_MAX_RESPONSES);

    if (String(demandRow.status) !== 'open' || currentCount >= maxResponses) {
      return {
        ok: false,
        status: 409,
        error: `Tato poptávka už dosáhla limitu ${maxResponses} nabídek a byla uzavřena.`,
      };
    }

    const annualActive = isPropertyAnnualPassActive(propRow);
    const freeUsed = Number(propRow.free_leads_used || 0);
    const credits = Number(propRow.lead_credits || 0);

    if (!annualActive && freeUsed >= DEMAND_FREE_LEADS_LIMIT && credits <= 0) {
      return {
        ok: false,
        status: 402,
        error: `Vyčerpali jste ${DEMAND_FREE_LEADS_LIMIT} zkušební poptávky zdarma. Aktivujte roční paušál nebo balíček kreditů níže.`,
        needsUpgrade: true,
      };
    }

    const finalUrl = propertyUrl || normalizeDemandHttpUrl(propRow.owner_url) || 'https://zain.cz';
    db.prepare(
      `
      INSERT INTO demand_offers (
        demand_id, property_id, dispatch_id, property_name, property_url,
        owner_name, owner_email, owner_phone, price_czk, message
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    ).run(
      dispatch.demand_id,
      dispatch.property_id,
      dispatch.dispatch_id,
      String(propRow.name),
      finalUrl,
      String(propRow.owner_name),
      String(propRow.owner_email),
      String(propRow.owner_phone),
      priceCzk,
      message
    );

    db.prepare(
      `UPDATE demand_dispatches SET responded_at = datetime('now') WHERE id = ?`
    ).run(dispatch.dispatch_id);

    if (!annualActive) {
      if (freeUsed < DEMAND_FREE_LEADS_LIMIT) {
        db.prepare(`UPDATE properties SET free_leads_used = free_leads_used + 1 WHERE id = ?`).run(
          dispatch.property_id
        );
      } else {
        db.prepare(`UPDATE properties SET lead_credits = MAX(0, lead_credits - 1) WHERE id = ?`).run(
          dispatch.property_id
        );
      }
    }

    const newCount = currentCount + 1;
    if (newCount >= maxResponses) {
      db.prepare(`UPDATE demands SET status = 'closed' WHERE id = ?`).run(dispatch.demand_id);
    }

    return {
      ok: true,
      responsesCount: newCount,
      maxResponses,
      guestEmail: String(demandRow.guest_email),
      guestToken: String(demandRow.guest_token),
      propertyName: String(propRow.name),
    };
  });

  const result = submitOfferTx();
  if (!result.ok) {
    res.status(result.status).json({
      error: result.error,
      ...(result.needsUpgrade ? { needs_upgrade: true } : {}),
    });
    return;
  }

  notifyGuestNewDemandOffer({
    guestEmail: result.guestEmail,
    propertyName: result.propertyName,
    priceCzk,
    responsesCount: result.responsesCount,
    maxResponses: result.maxResponses,
    guestToken: result.guestToken,
  });

  const payload = buildDemandRespondPayload(dispatchToken);
  res.json({
    ok: true,
    message:
      result.responsesCount >= result.maxResponses
        ? 'Nabídku jsme odeslali hostovi. Šlo o 5. nabídku, takže se poptávka právě uzavřela.'
        : `Nabídku jsme odeslali hostovi (${result.responsesCount} z ${result.maxResponses} nabídek).`,
    payload,
  });
});

app.post('/api/demands/respond/:dispatchToken/upgrade', (req, res) => {
  const dispatchToken = String(req.params.dispatchToken || '').trim();
  const plan = String((req.body as Record<string, unknown>)?.plan || '').trim();
  if (plan !== 'annual' && plan !== 'credits_5') {
    res.status(400).json({ error: 'Vyberte platný tarif (roční paušál nebo balíček kreditů).' });
    return;
  }

  const dispatch = db
    .prepare(`SELECT property_id FROM demand_dispatches WHERE dispatch_token = ?`)
    .get(dispatchToken) as { property_id: number } | undefined;

  if (!dispatch) {
    res.status(404).json({ error: 'Odkaz nebyl nalezen.' });
    return;
  }

  if (plan === 'annual') {
    db.prepare(
      `UPDATE properties SET demand_plan = 'annual', annual_pass_until = datetime('now', '+365 days') WHERE id = ?`
    ).run(dispatch.property_id);
  } else {
    db.prepare(`UPDATE properties SET lead_credits = lead_credits + 5 WHERE id = ?`).run(
      dispatch.property_id
    );
  }

  const payload = buildDemandRespondPayload(dispatchToken);
  res.json({
    ok: true,
    message:
      plan === 'annual'
        ? 'Roční paušál (3 900 Kč/rok) je aktivní. Nyní můžete odpovídat neomezeně celý rok.'
        : 'Připsali jsme 5 kreditů k vašemu objektu. Můžete rovnou odeslat nabídku.',
    payload,
  });
});

app.post('/api/demands/quick-owner', (req, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const propertyName = String(body.property_name || '').trim().slice(0, 90);
  const region = String(body.region || '').trim();
  const capacity = Math.max(1, Math.min(60, Math.round(Number(body.capacity || 8))));
  const ownerName = String(body.owner_name || '').trim().slice(0, 80) || propertyName;
  const ownerEmail = String(body.owner_email || '').trim().toLowerCase().slice(0, 120);
  const ownerPhone = String(body.owner_phone || '').trim().slice(0, 30);
  const ownerUrl = normalizeDemandHttpUrl(body.owner_url);
  const rawTags = Array.isArray(body.tags) ? body.tags.map(String) : [];
  const tags = rawTags.filter((t) => DEMAND_TAG_SET.has(t)).slice(0, 8);

  if (propertyName.length < 2) {
    res.status(400).json({ error: 'Zadejte název vaší chaty, chalupy nebo penzionu.' });
    return;
  }
  if (!region) {
    res.status(400).json({ error: 'Vyberte kraj, ze kterého chcete dostávat poptávky.' });
    return;
  }
  if (!isValidEmail(ownerEmail)) {
    res.status(400).json({ error: 'Zadejte platný e-mail pro zasílání poptávek.' });
    return;
  }
  if (ownerPhone.replace(/\D/g, '').length < 9) {
    res.status(400).json({ error: 'Zadejte platný telefon (pro SMS / WhatsApp upozornění).' });
    return;
  }

  const slugBase = propertyName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const uniqueSlug = `${slugBase || 'objekt'}-${crypto.randomBytes(3).toString('hex')}`;
  const ownerToken = crypto.randomBytes(24).toString('hex');
  const exportToken = crypto.randomBytes(16).toString('hex');

  const insertProp = db
    .prepare(
      `
      INSERT INTO properties (
        slug, name, public_title, property_type, region, city, address, description,
        capacity, default_night_price, mood_tags, amenities, images_json,
        owner_name, owner_email, owner_phone, owner_url, booking_mode,
        ical_export_token, owner_token, demand_plan, free_leads_used, lead_credits
      ) VALUES (
        ?, ?, ?, 'Chata', ?, ?, ?, ?,
        ?, 4500, '[]', ?, '[]',
        ?, ?, ?, ?, 'instant',
        ?, ?, 'free', 0, 0
      )
    `
    )
    .run(
      uniqueSlug,
      propertyName,
      propertyName,
      region,
      region,
      region,
      `Přímý odběr ověřených poptávek (${tags.join(', ') || 'bez filtru'}).`,
      capacity,
      JSON.stringify(tags),
      ownerName,
      ownerEmail,
      ownerPhone,
      ownerUrl,
      exportToken,
      ownerToken
    );

  const propertyId = Number(insertProp.lastInsertRowid);

  // Immediately pair with up to 2 open demands in that region (or any open demand) so owner gets instant proof
  const openDemands = db
    .prepare(
      `
      SELECT id, region, date_from, date_to, guests_count, budget_czk
      FROM demands
      WHERE status = 'open'
      ORDER BY CASE WHEN region = ? THEN 0 ELSE 1 END, id DESC
      LIMIT 2
    `
    )
    .all(region) as {
    id: number;
    region: string;
    date_from: string;
    date_to: string;
    guests_count: number;
    budget_czk: number;
  }[];

  const insertDispatch = db.prepare(
    `INSERT OR IGNORE INTO demand_dispatches (demand_id, property_id, dispatch_token) VALUES (?, ?, ?)`
  );

  let firstDispatchToken: string | null = null;
  for (const d of openDemands) {
    const dt = crypto.randomBytes(24).toString('hex');
    insertDispatch.run(d.id, propertyId, dt);
    if (!firstDispatchToken) firstDispatchToken = dt;
  }

  res.status(201).json({
    ok: true,
    property_id: propertyId,
    free_leads_limit: DEMAND_FREE_LEADS_LIMIT,
    first_dispatch_token: firstDispatchToken,
    message:
      'Jste v databázi. První 3 poptávky máte zdarma na zkoušku. Odpovídáte jedním kliknutím bez přihlášení.',
  });
});

// ===================================================
// Vite Dev Middleware / Production Static Serving
// ===================================================
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`zain.cz server listening on http://localhost:${config.port}`);
  });

  // Periodic background iCal sync & automatic slot publishing (every 15 minutes)
  let cronRunning = false;
  setInterval(() => {
    if (cronRunning) return;
    cronRunning = true;
    void runRemindersAndExpireCron()
      .catch((err) => {
        console.error('Background iCal/cron sync failed:', err);
      })
      .finally(() => {
        cronRunning = false;
      });
  }, 15 * 60 * 1000);
}

void startServer();
