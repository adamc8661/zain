import dns from 'dns/promises';
import net from 'net';
import type { BlockedDateRange, DetectedGap } from '../src/shared/types.ts';

export interface ParsedIcsEvent {
  uid: string;
  date_from: string; // YYYY-MM-DD inclusive start
  date_to: string; // YYYY-MM-DD exclusive end (checkout)
  summary: string;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (normalized.startsWith('::ffff:')) {
    const v4Part = normalized.slice(7);
    if (net.isIPv4(v4Part)) {
      return isPrivateOrReservedIp(v4Part);
    }
  }

  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some(Number.isNaN)) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA fc00::/7
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true; // fe80::/10 link-local
    }
    if (normalized.startsWith('ff')) return true; // multicast
    return false;
  }

  return true;
}

export async function validatePublicIcalUrl(rawUrl: string): Promise<URL> {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Zadejte platnou webovou adresu iCal kalendáře (https://...).');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Adresa iCal kalendáře musí začínat na https:// nebo http://.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Lokální nebo interní adresy nelze použít pro synchronizaci kalendáře.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Soukromé nebo rezervované IP adresy nejsou povoleny.');
    }
    return parsed;
  }

  let resolved: { address: string }[];
  try {
    resolved = await dns.lookup(host, { all: true });
  } catch {
    throw new Error('Nepodařilo se ověřit doménu iCal kalendáře.');
  }

  if (!resolved || resolved.length === 0) {
    throw new Error('Doména kalendáře nemá platný DNS záznam.');
  }

  for (const record of resolved) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error('Cílová adresa iCal kalendáře směřuje do neveřejné sítě.');
    }
  }

  return parsed;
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
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}

export function rangesOverlap(aFrom: string, aTo: string, bFrom: string, bTo: string): boolean {
  // Half-open intervals [date_from, date_to) so same-day checkout/checkin does NOT conflict
  return aFrom < bTo && bFrom < aTo;
}

function parseIcsDateValue(rawValue: string): string | null {
  const clean = rawValue.trim();
  const match = clean.match(/^(\d{4})(\d{2})(\d{2})/);
  if (!match) return null;
  const iso = `${match[1]}-${match[2]}-${match[3]}`;
  const dt = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return null;
  return iso;
}

/**
 * RFC 5545 compliant VEVENT parser for Booking.com, Airbnb, Previo, Google Calendar .ics feeds.
 */
export function parseIcsText(icsText: string): ParsedIcsEvent[] {
  // Unfold folded lines (CRLF + space/tab or LF + space/tab)
  const unfolded = icsText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);

  const events: ParsedIcsEvent[] = [];
  let inEvent = false;
  let uid = '';
  let dtStart: string | null = null;
  let dtEnd: string | null = null;
  let summary = '';
  let status = '';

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

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const keyPart = line.slice(0, colonIdx).toUpperCase();
    const keyName = keyPart.split(';')[0];
    const valuePart = line.slice(colonIdx + 1).trim();

    if (keyName === 'UID') uid = valuePart;
    else if (keyName === 'DTSTART') dtStart = parseIcsDateValue(valuePart);
    else if (keyName === 'DTEND') dtEnd = parseIcsDateValue(valuePart);
    else if (keyName === 'SUMMARY') summary = valuePart.replace(/\\n/g, ' ').replace(/\\,/g, ',');
    else if (keyName === 'STATUS') status = valuePart;
  }

  return events;
}

export async function fetchAndParseIcalUrl(rawUrl: string): Promise<ParsedIcsEvent[]> {
  const validatedUrl = await validatePublicIcalUrl(rawUrl);

  const response = await fetch(validatedUrl.toString(), {
    method: 'GET',
    redirect: 'manual',
    signal: AbortSignal.timeout(8000),
    headers: {
      Accept: 'text/calendar, text/plain;q=0.9',
      'User-Agent': 'zain.cz-ical-sync/1.0',
    },
  });

  if (response.status >= 300 && response.status < 400) {
    throw new Error('iCal odkaz přesměrovává na jinou adresu. Vložte prosím přímou cílovou URL.');
  }

  if (!response.ok) {
    throw new Error(`Kalendář vrátil stav ${response.status}. Ověřte platnost odkazu.`);
  }

  const text = await response.text();
  if (text.length > 1024 * 1024) {
    throw new Error('Soubor kalendáře překračuje limit 1 MB.');
  }

  if (!text.includes('BEGIN:VCALENDAR')) {
    throw new Error('Adresa nevrátila platný iCal formát (chybí hlavička VCALENDAR).');
  }

  return parseIcsText(text);
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\r|\n/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .slice(0, 120);
}

function isoToIcsDate(isoDate: string): string {
  return isoDate.slice(0, 10).replace(/-/g, '');
}

/**
 * Generates an RFC 5545 .ics feed for a property so owners can import zain.cz bookings into Booking/Airbnb/Google Calendar.
 */
export function generatePropertyIcs(params: {
  propertyName: string;
  propertySlug: string;
  blocks: { id: number; date_from: string; date_to: string; summary: string; source: string }[];
}): string {
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//zain.cz//Last Minute Calendar//CS',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`zain.cz: ${params.propertyName}`)}`,
  ];

  for (const block of params.blocks) {
    if (block.source === 'ical') continue; // Do not re-export external iCal blocks to prevent echo loops
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:zain-${params.propertySlug}-${block.id}@zain.cz`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${isoToIcsDate(block.date_from)}`);
    lines.push(`DTEND;VALUE=DATE:${isoToIcsDate(block.date_to)}`);
    lines.push(`SUMMARY:${escapeIcsText(block.summary || 'Rezervace zain.cz')}`);
    lines.push('STATUS:CONFIRMED');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

/**
 * Anonymous Gregorian algorithm for Easter Sunday (UTC) for any year.
 */
function getEasterSundayIso(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const holidayCache = new Map<string, Map<string, string>>();

/**
 * Returns a Map<YYYY-MM-DD, HolidayName> for Czech Republic or Slovakia in a given year.
 */
export function getPublicHolidaysForYear(year: number, country: 'CZ' | 'SK' = 'CZ'): Map<string, string> {
  const cacheKey = `${country}-${year}`;
  const cached = holidayCache.get(cacheKey);
  if (cached) return cached;

  const easterSunday = getEasterSundayIso(year);
  const goodFriday = isoDateAddDays(easterSunday, -2);
  const easterMonday = isoDateAddDays(easterSunday, 1);

  const map = new Map<string, string>();
  if (country === 'SK') {
    map.set(`${year}-01-01`, 'Deň vzniku SR / Nový rok');
    map.set(`${year}-01-06`, 'Zjavenie Pána (Traja králi)');
    map.set(goodFriday, 'Veľký piatok');
    map.set(easterMonday, 'Veľkonočný pondelok');
    map.set(`${year}-05-01`, 'Sviatok práce');
    map.set(`${year}-05-08`, 'Deň víťazstva nad fašizmom');
    map.set(`${year}-07-05`, 'Sviatok sv. Cyrila a Metoda');
    map.set(`${year}-08-29`, 'Výročie SNP');
    map.set(`${year}-09-01`, 'Deň Ústavy SR');
    map.set(`${year}-09-15`, 'Sedembolestná Panna Mária');
    map.set(`${year}-11-01`, 'Sviatok Všetkých svätých');
    map.set(`${year}-11-17`, 'Deň boja za slobodu a demokraciu');
    map.set(`${year}-12-24`, 'Štedrý deň');
    map.set(`${year}-12-25`, '1. sviatok vianočný');
    map.set(`${year}-12-26`, '2. sviatok vianočný');
  } else {
    map.set(`${year}-01-01`, 'Nový rok / Den obnovy státu');
    map.set(goodFriday, 'Velký pátek');
    map.set(easterMonday, 'Velikonoční pondělí');
    map.set(`${year}-05-01`, 'Svátek práce');
    map.set(`${year}-05-08`, 'Den vítězství');
    map.set(`${year}-07-05`, 'Den věrozvěstů Cyrila a Metoděje');
    map.set(`${year}-07-06`, 'Den upálení mistra Jana Husa');
    map.set(`${year}-09-28`, 'Den české státnosti');
    map.set(`${year}-10-28`, 'Den vzniku samostatného státu');
    map.set(`${year}-11-17`, 'Den boje za svobodu a demokracii');
    map.set(`${year}-12-24`, 'Štědrý den');
    map.set(`${year}-12-25`, '1. svátek vánoční');
    map.set(`${year}-12-26`, '2. svátek vánoční');
  }

  holidayCache.set(cacheKey, map);
  return map;
}

export function getPublicHolidayName(isoDate: string, country: 'CZ' | 'SK' = 'CZ'): string | null {
  const clean = isoDate.slice(0, 10);
  const year = Number(clean.slice(0, 4));
  if (!Number.isFinite(year)) return null;
  return getPublicHolidaysForYear(year, country).get(clean) ?? null;
}

/**
 * Weekend nights for accommodation bookings: Friday night (5) and Saturday night (6).
 * Weekday stays checking out Friday morning (Mon-Fri) have nights Mon, Tue, Wed, Thu and remain allowed.
 */
export function isWeekendNight(isoDate: string): boolean {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 5 || dow === 6;
}

/**
 * A night touches a public holiday if either the night itself is a holiday
 * or the following day (morning of stay) is a public holiday (e.g. Sunday night before Easter Monday).
 */
export function getHolidayExclusionLabel(isoDate: string, country: 'CZ' | 'SK' = 'CZ'): string | null {
  const onDay = getPublicHolidayName(isoDate, country);
  if (onDay) return onDay;
  const nextDay = getPublicHolidayName(isoDateAddDays(isoDate, 1), country);
  if (nextDay) return `Předvečer: ${nextDay}`;
  return null;
}

export function getUpcomingHolidays(
  todayIso: string,
  daysAhead = 90,
  country: 'CZ' | 'SK' = 'CZ'
): { date: string; name: string }[] {
  const result: { date: string; name: string }[] = [];
  for (let i = 0; i <= daysAhead; i++) {
    const dayIso = isoDateAddDays(todayIso, i);
    const name = getPublicHolidayName(dayIso, country);
    if (name) {
      result.push({ date: dayIso, name });
    }
  }
  return result;
}

export function getExcludedDatesInRange(params: {
  todayIso: string;
  days: number;
  excludeWeekends: boolean;
  excludeHolidays: boolean;
  country?: 'CZ' | 'SK';
}): { date: string; reason: 'weekend' | 'holiday'; label: string }[] {
  const country = params.country ?? 'CZ';
  const result: { date: string; reason: 'weekend' | 'holiday'; label: string }[] = [];
  for (let i = 0; i < params.days; i++) {
    const dayIso = isoDateAddDays(params.todayIso, i);
    if (params.excludeHolidays) {
      const holidayLabel = getHolidayExclusionLabel(dayIso, country);
      if (holidayLabel) {
        result.push({ date: dayIso, reason: 'holiday', label: holidayLabel });
        continue;
      }
    }
    if (params.excludeWeekends && isWeekendNight(dayIso)) {
      result.push({ date: dayIso, reason: 'weekend', label: 'Víkendová noc' });
    }
  }
  return result;
}

/**
 * Finds contiguous free last-minute windows (2 to 4 nights) in the next `horizonDays` days
 * based on occupied blocks, excluding dates already covered by active last-minute offers
 * as well as optional weekend / public holiday exclusions.
 */
export function detectFreeGaps(params: {
  blockedRanges: Pick<BlockedDateRange, 'date_from' | 'date_to'>[];
  existingOffers: { date_from: string; date_to: string; status: string }[];
  defaultNightPrice: number;
  todayIso: string;
  horizonDays?: number;
  excludeWeekends?: boolean;
  excludeHolidays?: boolean;
  country?: 'CZ' | 'SK';
  discountPercent?: number;
}): DetectedGap[] {
  const horizon = Math.max(7, Math.min(60, Math.round(params.horizonDays ?? 21)));
  const country = params.country ?? 'CZ';
  const discountPct = Math.max(20, Math.min(60, Math.round(params.discountPercent ?? 25)));
  const unavailable = new Set<string>();

  for (const b of params.blockedRanges) {
    const days = Math.min(90, Math.max(0, diffIsoDays(b.date_from, b.date_to)));
    for (let i = 0; i < days; i++) {
      unavailable.add(isoDateAddDays(b.date_from, i));
    }
  }

  const blockingOffers = params.existingOffers.filter((o) =>
    ['active', 'checking', 'pending', 'sold'].includes(o.status)
  );
  for (const o of blockingOffers) {
    const days = Math.min(60, Math.max(0, diffIsoDays(o.date_from, o.date_to)));
    for (let i = 0; i < days; i++) {
      unavailable.add(isoDateAddDays(o.date_from, i));
    }
  }

  for (let i = 0; i < horizon; i++) {
    const dayIso = isoDateAddDays(params.todayIso, i);
    if (params.excludeWeekends && isWeekendNight(dayIso)) {
      unavailable.add(dayIso);
      continue;
    }
    if (params.excludeHolidays && getHolidayExclusionLabel(dayIso, country)) {
      unavailable.add(dayIso);
    }
  }

  const gaps: DetectedGap[] = [];
  let cursor = 0;
  while (cursor < horizon && gaps.length < 6) {
    const dayIso = isoDateAddDays(params.todayIso, cursor);
    if (unavailable.has(dayIso)) {
      cursor += 1;
      continue;
    }

    let len = 0;
    while (cursor + len < horizon && !unavailable.has(isoDateAddDays(params.todayIso, cursor + len))) {
      len += 1;
    }

    // Split longer contiguous free spans into manageable 2-to-4-night last minute windows
    let offset = 0;
    while (len - offset >= 2 && gaps.length < 6) {
      const remaining = len - offset;
      // Avoid leaving a 1-night orphan at the end (e.g., split 5 nights into 3+2 instead of 4+1)
      let windowNights = Math.min(remaining, 4);
      if (remaining === 5) {
        windowNights = 3;
      }

      const gapFrom = isoDateAddDays(dayIso, offset);
      const gapTo = isoDateAddDays(gapFrom, windowNights);

      const alreadyListed = blockingOffers.some((o) =>
        rangesOverlap(o.date_from, o.date_to, gapFrom, gapTo)
      );
      if (!alreadyListed && windowNights >= 2) {
        const orig = Math.max(2000, Math.round((params.defaultNightPrice * windowNights) / 100) * 100);
        const disc = Math.max(1000, Math.round((orig * (100 - discountPct)) / 100 / 100) * 100);
        const minP = Math.max(1000, Math.round((orig * 0.58) / 100) * 100);
        gaps.push({
          date_from: gapFrom,
          date_to: gapTo,
          nights: windowNights,
          suggested_original_price: orig,
          suggested_discount_price: disc,
          suggested_min_price: minP,
        });
      }
      offset += windowNights;
    }

    cursor += len;
  }

  return gaps;
}

/**
 * Generates realistic sample Booking/Airbnb .ics events relative to today for instant demo testing in Owner Portal.
 */
export function generateSampleExternalIcs(todayIso: string): ParsedIcsEvent[] {
  return [
    {
      uid: `sample-booking-${todayIso}-1`,
      date_from: isoDateAddDays(todayIso, 4),
      date_to: isoDateAddDays(todayIso, 7),
      summary: 'Booking.com: Rezervace',
    },
    {
      uid: `sample-airbnb-${todayIso}-2`,
      date_from: isoDateAddDays(todayIso, 10),
      date_to: isoDateAddDays(todayIso, 13),
      summary: 'Airbnb: Obsazeno',
    },
    {
      uid: `sample-gcal-${todayIso}-3`,
      date_from: isoDateAddDays(todayIso, 16),
      date_to: isoDateAddDays(todayIso, 18),
      summary: 'Google Kalendář: Údržba',
    },
  ];
}
