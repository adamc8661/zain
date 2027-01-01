import type { D1Database } from '@cloudflare/workers-types';
import {
  calculateDeposit,
  computeEffectivePricing,
  DEMAND_TAGS,
  type AdminOffer,
  type BookingMode,
  type OfferStatus,
  type PricingMode,
  type PropertyRecord,
  type PublicOffer,
} from '../src/shared/types.ts';

export const DEMAND_TAG_SET = new Set<string>(DEMAND_TAGS as readonly string[]);
export const DEMAND_FREE_LEADS_LIMIT = 3;
export const DEMAND_MAX_RESPONSES = 5;

export function safeJsonParseArray(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function slugifyBase(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
}

export function isoDateAddDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function diffIsoDays(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.slice(0, 10).split('-').map(Number);
  const [y2, m2, d2] = toIso.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

export function rangesOverlap(aFrom: string, aTo: string, bFrom: string, bTo: string): boolean {
  return aFrom < bTo && bFrom < aTo;
}

export function buildSpdPayload(params: {
  iban: string;
  amount: number;
  variableSymbol: string;
  message: string;
}): string {
  const cleanIban = params.iban.replace(/\s+/g, '').toUpperCase();
  const msg = params.message
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\*/g, ' ')
    .slice(0, 60);
  const amountStr = Number(params.amount).toFixed(2);
  return `SPD*1.0*ACC:${cleanIban}*AM:${amountStr}*CC:CZK*X-VS:${params.variableSymbol}*MSG:${msg}`;
}

export function serializePublicOffer(
  row: Record<string, unknown>,
  waitlistCount = 0
): PublicOffer {
  const originalPrice = Number(row.original_price || 0);
  const baseDiscountPrice = Number(row.discount_price || 0);
  const pricingMode: PricingMode = String(row.pricing_mode) === 'dropping' ? 'dropping' : 'fixed';
  const minPrice = row.min_price !== null && row.min_price !== undefined ? Number(row.min_price) : null;
  const dropStepCzk = Number(row.drop_step_czk || 0);
  const dateFrom = String(row.date_from || '');
  const pricing = computeEffectivePricing({
    original_price: originalPrice,
    discount_price: baseDiscountPrice,
    date_from: dateFrom,
    pricing_mode: pricingMode,
    min_price: minPrice,
    drop_step_czk: dropStepCzk,
  });
  const bookingMode: BookingMode = String(row.booking_mode) === 'instant' ? 'instant' : 'request';
  const depositAmount = calculateDeposit(pricing.current_price);
  const remainingAmount = Math.max(0, pricing.current_price - depositAmount);

  return {
    id: Number(row.id),
    property_id: row.property_id !== null && row.property_id !== undefined ? Number(row.property_id) : null,
    unit_id: row.unit_id !== null && row.unit_id !== undefined ? Number(row.unit_id) : null,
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
    date_from: dateFrom,
    date_to: String(row.date_to || ''),
    nights: Number(row.nights || 2),
    capacity: Number(row.capacity || 2),
    original_price: originalPrice,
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
    ical_connected: Boolean(row.prop_ical_import_url && String(row.prop_ical_import_url).trim().length > 0),
    checkin_time: String(row.prop_checkin_time || '15:00'),
    checkout_time: String(row.prop_checkout_time || '10:00'),
    owner_name: '',
    owner_phone: '',
    owner_email: '',
    owner_url: '',
    description: String(row.description || ''),
    images: safeJsonParseArray(row.images_json),
    is_featured: Number(row.is_featured) === 1,
    rating_score: Number(row.rating_score || 0),
    reviews_count: Number(row.reviews_count || 0),
    rating_source: String(row.rating_source || (Number(row.rating_score) > 0 ? 'google' : '')),
    google_place_id: '',
    google_maps_url: '',
    status: String(row.status) as OfferStatus,
    waitlist_count: waitlistCount,
    created_at: String(row.created_at || ''),
  };
}

export function serializeAdminOffer(
  row: Record<string, unknown>,
  waitlistCount = 0
): AdminOffer {
  return {
    ...serializePublicOffer(row, waitlistCount),
    property_name: String(row.private_name || row.public_title),
    property_address: String(row.private_address || ''),
    owner_name: String(row.owner_name || ''),
    owner_phone: String(row.owner_phone || ''),
    owner_email: String(row.owner_email || ''),
    owner_url: String(row.owner_url || ''),
    private_name: String(row.private_name || ''),
    private_address: String(row.private_address || ''),
    manage_token: String(row.manage_token || ''),
  };
}

export function serializeProperty(
  row: Record<string, unknown>,
  includeOwnerToken = false
): PropertyRecord {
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
    ical_export_token: String(row.ical_export_token || ''),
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
    active_slots_count:
      row.active_slots_count !== undefined ? Number(row.active_slots_count) : undefined,
    blocked_ranges_count:
      row.blocked_ranges_count !== undefined ? Number(row.blocked_ranges_count) : undefined,
    created_at: String(row.created_at || ''),
  };
  if (includeOwnerToken) {
    result.owner_token = String(row.owner_token || '');
  }
  return result;
}

export function generatePropertyIcsEdge(params: {
  propertyName: string;
  propertySlug: string;
  blocks: { id: number; date_from: string; date_to: string; summary: string; source: string }[];
}): string {
  const esc = (v: string) =>
    v.replace(/\r|\n/g, ' ').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').slice(0, 120);
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//zain.cz//Last Minute Calendar//CS',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(`zain.cz: ${params.propertyName}`)}`,
  ];
  for (const b of params.blocks) {
    if (b.source === 'ical') continue;
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:zain-${params.propertySlug}-${b.id}@zain.cz`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${b.date_from.slice(0, 10).replace(/-/g, '')}`);
    lines.push(`DTEND;VALUE=DATE:${b.date_to.slice(0, 10).replace(/-/g, '')}`);
    lines.push(`SUMMARY:${esc(b.summary || 'Rezervace zain.cz')}`);
    lines.push('STATUS:CONFIRMED');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

export function parseIcsTextEdge(icsText: string): {
  uid: string;
  date_from: string;
  date_to: string;
  summary: string;
}[] {
  const unfolded = icsText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);
  const events: { uid: string; date_from: string; date_to: string; summary: string }[] = [];
  let inEvent = false;
  let uid = '';
  let dtStart: string | null = null;
  let dtEnd: string | null = null;
  let summary = '';
  let status = '';

  const parseDate = (raw: string): string | null => {
    const m = raw.trim().match(/^(\d{4})(\d{2})(\d{2})/);
    if (!m) return null;
    return `${m[1]}-${m[2]}-${m[3]}`;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line === 'BEGIN:VEVENT') {
      inEvent = true;
      uid = '';
      dtStart = null;
      dtEnd = null;
      summary = '';
      status = '';
      continue;
    }
    if (line === 'END:VEVENT') {
      if (inEvent && dtStart && status.toUpperCase() !== 'CANCELLED') {
        const endDate = dtEnd && dtEnd > dtStart ? dtEnd : isoDateAddDays(dtStart, 1);
        events.push({
          uid: uid || `${dtStart}-${endDate}-${events.length}`,
          date_from: dtStart,
          date_to: endDate,
          summary: (summary || 'Obsazeno (iCal)').slice(0, 120),
        });
      }
      inEvent = false;
      continue;
    }
    if (!inEvent) continue;
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const key = line.slice(0, colon).toUpperCase().split(';')[0];
    const val = line.slice(colon + 1).trim();
    if (key === 'UID') uid = val;
    else if (key === 'DTSTART') dtStart = parseDate(val);
    else if (key === 'DTEND') dtEnd = parseDate(val);
    else if (key === 'SUMMARY') summary = val.replace(/\\n/g, ' ').replace(/\\,/g, ',');
    else if (key === 'STATUS') status = val;
  }
  return events;
}

export function detectFreeGapsEdge(params: {
  blockedRanges: { date_from: string; date_to: string }[];
  existingOffers: { date_from: string; date_to: string; status: string }[];
  defaultNightPrice: number;
  todayIso: string;
  horizonDays?: number;
  discountPercent?: number;
}) {
  const horizon = Math.max(7, Math.min(60, Math.round(params.horizonDays ?? 21)));
  const discountPct = Math.max(20, Math.min(60, Math.round(params.discountPercent ?? 25)));
  const unavailable = new Set<string>();

  for (const b of params.blockedRanges) {
    const days = Math.min(90, Math.max(0, diffIsoDays(b.date_from, b.date_to)));
    for (let i = 0; i < days; i++) unavailable.add(isoDateAddDays(b.date_from, i));
  }
  const blocking = params.existingOffers.filter((o) =>
    ['active', 'checking', 'pending', 'sold'].includes(o.status)
  );
  for (const o of blocking) {
    const days = Math.min(60, Math.max(0, diffIsoDays(o.date_from, o.date_to)));
    for (let i = 0; i < days; i++) unavailable.add(isoDateAddDays(o.date_from, i));
  }

  const gaps: {
    date_from: string;
    date_to: string;
    nights: number;
    suggested_original_price: number;
    suggested_discount_price: number;
    suggested_min_price: number;
  }[] = [];

  let cursor = 0;
  while (cursor < horizon && gaps.length < 6) {
    const dayIso = isoDateAddDays(params.todayIso, cursor);
    if (unavailable.has(dayIso)) {
      cursor++;
      continue;
    }
    let len = 0;
    while (cursor + len < horizon && !unavailable.has(isoDateAddDays(params.todayIso, cursor + len))) {
      len++;
    }
    let offset = 0;
    while (len - offset >= 2 && gaps.length < 6) {
      const rem = len - offset;
      const win = rem === 5 ? 3 : Math.min(rem, 4);
      const from = isoDateAddDays(dayIso, offset);
      const to = isoDateAddDays(from, win);
      if (!blocking.some((o) => rangesOverlap(o.date_from, o.date_to, from, to))) {
        const orig = Math.max(2000, Math.round((params.defaultNightPrice * win) / 100) * 100);
        const disc = Math.max(1000, Math.round(((orig * (100 - discountPct)) / 100) / 100) * 100);
        const minP = Math.max(1000, Math.round((orig * 0.58) / 100) * 100);
        gaps.push({
          date_from: from,
          date_to: to,
          nights: win,
          suggested_original_price: orig,
          suggested_discount_price: disc,
          suggested_min_price: minP,
        });
      }
      offset += win;
    }
    cursor += len;
  }
  return gaps;
}

export async function buildOwnerPortalPayloadD1(db: D1Database, propertyId: number) {
  const propRow = await db
    .prepare(`SELECT * FROM properties WHERE id = ?`)
    .bind(propertyId)
    .first<Record<string, unknown>>();
  if (!propRow) return null;

  const [offerRes, blockedRes, resRows, unitRes, tplRes, icalRes] = await Promise.all([
    db
      .prepare(
        `SELECT o.*, p.checkin_time as prop_checkin_time, p.checkout_time as prop_checkout_time,
                p.ical_import_url as prop_ical_import_url
         FROM offers o
         LEFT JOIN properties p ON p.id = o.property_id
         WHERE o.property_id = ?
         ORDER BY o.date_from ASC, o.id DESC`
      )
      .bind(propertyId)
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT id, property_id, date_from, date_to, source, summary, created_at
         FROM property_blocked_dates
         WHERE property_id = ?
         ORDER BY date_from ASC`
      )
      .bind(propertyId)
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT r.*, o.public_title as offer_title, o.slug as offer_slug, o.region as offer_region,
                o.city as offer_city, o.date_from, o.date_to, o.nights, o.private_name as property_name
         FROM reservations r
         JOIN offers o ON o.id = r.offer_id
         WHERE o.property_id = ?
         ORDER BY r.id DESC
         LIMIT 50`
      )
      .bind(propertyId)
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT id, property_id, name, capacity, default_night_price, units_count, description, created_at
         FROM property_units
         WHERE property_id = ?
         ORDER BY id ASC`
      )
      .bind(propertyId)
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT t.id, t.property_id, t.unit_id, COALESCE(u.name, '') as unit_name,
                t.name, t.nights, t.discount_percent, t.booking_mode, t.created_at
         FROM property_gap_templates t
         LEFT JOIN property_units u ON u.id = t.unit_id
         WHERE t.property_id = ?
         ORDER BY t.id ASC`
      )
      .bind(propertyId)
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT id, property_id, label, url, last_synced_at, last_error, events_count, created_at
         FROM property_ical_sources
         WHERE property_id = ?
         ORDER BY id ASC`
      )
      .bind(propertyId)
      .all<Record<string, unknown>>(),
  ]);

  const offers = (offerRes.results || []).map((r) => serializeAdminOffer(r, 0));
  const blocked = (blockedRes.results || []) as {
    id: number;
    property_id: number;
    date_from: string;
    date_to: string;
    source: string;
    summary: string;
    created_at: string;
  }[];
  const reservations = resRows.results || [];

  const earnings = {
    paid_reservations_count: 0,
    waiting_payment_count: 0,
    waiting_owner_count: 0,
    total_owner_payout_czk: 0,
    total_booking_fees_czk: 0,
    pending_payout_czk: 0,
  };
  for (const r of reservations) {
    const st = String(r.status || '');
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

  const todayIso = new Date().toISOString().slice(0, 10);
  const detectedGaps = detectFreeGapsEdge({
    blockedRanges: blocked,
    existingOffers: offers.map((o) => ({
      date_from: o.date_from,
      date_to: o.date_to,
      status: o.status,
    })),
    defaultNightPrice: Number(propRow.default_night_price || 5000),
    todayIso,
    horizonDays: Number(propRow.ical_auto_horizon_days ?? 21),
    discountPercent: Number(propRow.ical_auto_discount_percent ?? 25),
  });

  return {
    property: serializeProperty(propRow, false),
    offers,
    units: unitRes.results || [],
    gap_templates: tplRes.results || [],
    ical_sources: icalRes.results || [],
    reservations: reservations.map((r) => ({
      ...r,
      reminder_sent: Number(r.reminder_sent) === 1,
    })),
    blocked_dates: blocked,
    detected_gaps: detectedGaps,
    upcoming_holidays: [],
    excluded_dates: [],
    earnings,
    ical_export_path: `/api/ical/${String(propRow.ical_export_token)}.ics`,
  };
}
