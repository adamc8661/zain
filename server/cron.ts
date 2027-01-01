import crypto from 'crypto';
import { getRegionCountry } from '../src/shared/types.ts';
import { config } from './config.ts';
import { db } from './db.ts';
import { detectFreeGaps, fetchAndParseIcalUrl, rangesOverlap } from './ical.ts';
import {
  notifyBothPaid,
  notifyGuestOwnerExpired,
  notifyOwnerIcalConflict,
  notifyOwnerReminder,
  notifyWaitlistAvailable,
} from './mailer.ts';
import { calculateOwnerDeadlines, getElapsedDaytimeMinutes } from './timeLogic.ts';

export interface CronRemindersReport {
  remindersSent: number;
  expiredOwner: number;
  expiredPayment: number;
  waitlistNotified: number;
  pastOffersExpired: number;
  icalSyncedProperties: number;
  icalConflictsWithdrawn: number;
  icalAutoPublished: number;
  ranAt: string;
}

export interface CronBankSyncReport {
  configured: boolean;
  checkedTransactions: number;
  matchedPayments: number;
  message: string;
  ranAt: string;
}

export function markReservationPaidInternal(reservationId: number): boolean {
  const row = db
    .prepare(
      `
      SELECT r.*, o.property_id, o.private_name, o.private_address, o.owner_name, o.owner_email, o.owner_phone, o.owner_url, o.date_from, o.date_to
      FROM reservations r
      JOIN offers o ON o.id = r.offer_id
      WHERE r.id = ?
    `
    )
    .get(reservationId) as Record<string, unknown> | undefined;

  if (!row || row.status === 'paid' || row.status === 'confirmed') {
    return false;
  }

  const paidAt = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare(`UPDATE reservations SET status = 'paid', paid_at = ? WHERE id = ?`).run(
      paidAt,
      reservationId
    );
    db.prepare(`UPDATE offers SET status = 'sold' WHERE id = ?`).run(row.offer_id);
    if (row.property_id) {
      db.prepare(
        `
        INSERT INTO property_blocked_dates (property_id, date_from, date_to, source, summary, external_uid)
        VALUES (?, ?, ?, 'zain', ?, ?)
      `
      ).run(
        row.property_id,
        row.date_from,
        row.date_to,
        `Rezervace zain.cz: ${String(row.guest_name)}`,
        `zain-res-${reservationId}`
      );
    }
  });
  tx();

  notifyBothPaid({
    guestEmail: String(row.guest_email),
    guestName: String(row.guest_name),
    guestPhone: String(row.guest_phone),
    ownerEmail: String(row.owner_email),
    ownerName: String(row.owner_name),
    ownerPhone: String(row.owner_phone),
    privateName: String(row.private_name),
    privateAddress: String(row.private_address),
    ownerUrl: String(row.owner_url || ''),
    dateFrom: String(row.date_from),
    dateTo: String(row.date_to),
    depositAmount: Number(row.deposit_amount),
    remainingAmount: Number(row.remaining_amount),
    variableSymbol: String(row.variable_symbol || ''),
    guestToken: String(row.guest_token),
  });

  return true;
}

function slugifyAutoOffer(input: string): string {
  const base = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
  const suffix = crypto.randomBytes(4).toString('hex');
  return `${base || 'pobyt'}-${suffix}`;
}

/**
 * Automatically inserts free last-minute slots (min. 2 nights) detected from a property's
 * calendar blocks, respecting the property's weekend and CZ/SK public holiday exclusions.
 */
export function autoPublishPropertyIcalGaps(propertyId: number): {
  autoPublishedCount: number;
  publishedSlugs: string[];
} {
  const prop = db.prepare(`SELECT * FROM properties WHERE id = ?`).get(propertyId) as
    | Record<string, unknown>
    | undefined;
  if (!prop) {
    return { autoPublishedCount: 0, publishedSlugs: [] };
  }

  const autoPublishEnabled = Number(prop.ical_auto_publish ?? 1) === 1;
  if (!autoPublishEnabled) {
    return { autoPublishedCount: 0, publishedSlugs: [] };
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const blockedRows = db
    .prepare(
      `
      SELECT date_from, date_to
      FROM property_blocked_dates
      WHERE property_id = ? AND date_to >= ?
      ORDER BY date_from ASC
    `
    )
    .all(propertyId, todayStr) as { date_from: string; date_to: string }[];

  const existingOffers = db
    .prepare(
      `
      SELECT date_from, date_to, status
      FROM offers
      WHERE property_id = ? AND date_to >= ?
    `
    )
    .all(propertyId, todayStr) as { date_from: string; date_to: string; status: string }[];

  const excludeWeekends = Number(prop.ical_exclude_weekends ?? 0) === 1;
  const excludeHolidays = Number(prop.ical_exclude_holidays ?? 0) === 1;
  const discountPercent = Math.max(
    20,
    Math.min(60, Math.round(Number(prop.ical_auto_discount_percent ?? 25)))
  );
  const horizonDays = Math.max(
    7,
    Math.min(60, Math.round(Number(prop.ical_auto_horizon_days ?? 21)))
  );
  const country = getRegionCountry(String(prop.region || ''));
  const baseNightPrice = Math.max(1000, Number(prop.default_night_price || 4500));

  const gaps = detectFreeGaps({
    blockedRanges: blockedRows,
    existingOffers,
    defaultNightPrice: baseNightPrice,
    todayIso: todayStr,
    horizonDays,
    excludeWeekends,
    excludeHolidays,
    country,
    discountPercent,
  });

  if (gaps.length === 0) {
    return { autoPublishedCount: 0, publishedSlugs: [] };
  }

  const insertStmt = db.prepare(`
    INSERT INTO offers (
      property_id, unit_id, unit_name, slug, public_title, private_name, private_address, property_type,
      region, city, mood_tags, amenities, date_from, date_to, nights, capacity,
      original_price, discount_price, pricing_mode, min_price, drop_step_czk, booking_mode,
      description, owner_name, owner_email, owner_phone, owner_url,
      rating_score, reviews_count, rating_source, google_place_id, google_maps_url,
      manage_token, images_json, is_featured, status
    ) VALUES (?, NULL, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'fixed', NULL, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active')
  `);

  const bookingMode = String(prop.booking_mode) === 'instant' ? 'instant' : 'request';
  const offerTitle = String(prop.public_title || prop.name || 'Last minute pobyt');
  const publishedSlugs: string[] = [];

  db.transaction(() => {
    for (const gap of gaps) {
      if (gap.nights < 2) continue;
      const origPrice = Math.max(2000, Math.round((baseNightPrice * gap.nights) / 100) * 100);
      const discPrice = Math.max(
        1000,
        Math.round((origPrice * (100 - discountPercent)) / 100 / 100) * 100
      );
      const slug = slugifyAutoOffer(offerTitle);
      const manageToken = crypto.randomBytes(24).toString('hex');

      insertStmt.run(
        propertyId,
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
        Number(prop.capacity || 2),
        origPrice,
        discPrice,
        bookingMode,
        prop.description,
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
      publishedSlugs.push(slug);
    }
  })();

  return {
    autoPublishedCount: publishedSlugs.length,
    publishedSlugs,
  };
}

export async function syncPropertyIcalInternal(
  propertyId: number,
  overrideEvents?: { uid: string; date_from: string; date_to: string; summary: string }[]
): Promise<{
  syncedEvents: number;
  syncedSources: number;
  failedSources: number;
  withdrawnConflicts: number;
  autoPublishedCount: number;
  syncedAt: string;
}> {
  const prop = db.prepare(`SELECT * FROM properties WHERE id = ?`).get(propertyId) as
    | Record<string, unknown>
    | undefined;
  if (!prop) {
    throw new Error('Objekt nebyl nalezen.');
  }

  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);
  let events: { uid: string; date_from: string; date_to: string; summary: string }[] = [];
  let syncedSources = 0;
  let failedSources = 0;
  const sourceErrors: string[] = [];

  if (overrideEvents) {
    events = overrideEvents;
    syncedSources = 1;
  } else {
    const sources = db
      .prepare(`SELECT id, label, url FROM property_ical_sources WHERE property_id = ? ORDER BY id ASC`)
      .all(propertyId) as { id: number; label: string; url: string }[];

    if (sources.length === 0) {
      const legacyUrl = String(prop.ical_import_url || '').trim();
      if (!legacyUrl) {
        throw new Error('Objekt nemá připojený žádný iCal kalendář.');
      }
      events = await fetchAndParseIcalUrl(legacyUrl);
      syncedSources = 1;
    } else {
      const updateSourceOk = db.prepare(
        `UPDATE property_ical_sources SET last_synced_at = ?, last_error = NULL, events_count = ? WHERE id = ?`
      );
      const updateSourceErr = db.prepare(
        `UPDATE property_ical_sources SET last_error = ? WHERE id = ?`
      );

      for (const src of sources) {
        try {
          const parsed = await fetchAndParseIcalUrl(src.url);
          const relevant = parsed.filter((ev) => ev.date_to >= todayStr);
          for (const ev of relevant) {
            const hasLabelPrefix = ev.summary.toLowerCase().startsWith(src.label.toLowerCase());
            events.push({
              uid: `src-${src.id}-${ev.uid}`,
              date_from: ev.date_from,
              date_to: ev.date_to,
              summary: hasLabelPrefix ? ev.summary : `${src.label}: ${ev.summary}`,
            });
          }
          updateSourceOk.run(nowIso, relevant.length, src.id);
          syncedSources += 1;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Synchronizace selhala';
          updateSourceErr.run(msg, src.id);
          failedSources += 1;
          sourceErrors.push(`${src.label}: ${msg}`);
        }
      }

      if (syncedSources === 0 && failedSources > 0) {
        throw new Error(sourceErrors.join(' | '));
      }
    }
  }

  const relevantEvents = events.filter((ev) => ev.date_to >= todayStr);

  const withdrawnOffers: { date_from: string; date_to: string }[] = [];

  db.transaction(() => {
    db.prepare(`DELETE FROM property_blocked_dates WHERE property_id = ? AND source = 'ical'`).run(
      propertyId
    );

    const insertBlock = db.prepare(`
      INSERT INTO property_blocked_dates (property_id, date_from, date_to, source, summary, external_uid)
      VALUES (?, ?, ?, 'ical', ?, ?)
    `);

    for (const ev of relevantEvents) {
      insertBlock.run(propertyId, ev.date_from, ev.date_to, ev.summary, ev.uid);
    }

    // Auto-withdraw any active last minute offers that now collide with imported iCal events
    const activeOffers = db
      .prepare(`SELECT id, date_from, date_to FROM offers WHERE property_id = ? AND status = 'active'`)
      .all(propertyId) as { id: number; date_from: string; date_to: string }[];

    for (const offer of activeOffers) {
      const collides = relevantEvents.some((ev) =>
        rangesOverlap(offer.date_from, offer.date_to, ev.date_from, ev.date_to)
      );
      if (collides) {
        db.prepare(`UPDATE offers SET status = 'withdrawn' WHERE id = ?`).run(offer.id);
        withdrawnOffers.push({ date_from: offer.date_from, date_to: offer.date_to });
      }
    }

    const combinedErr = sourceErrors.length > 0 ? sourceErrors.join(' | ') : null;
    db.prepare(
      `UPDATE properties SET ical_last_synced_at = ?, ical_last_error = ? WHERE id = ?`
    ).run(nowIso, combinedErr, propertyId);
  })();

  for (const w of withdrawnOffers) {
    notifyOwnerIcalConflict({
      ownerEmail: String(prop.owner_email),
      propertyName: String(prop.name),
      dateFrom: w.date_from,
      dateTo: w.date_to,
      ownerToken: String(prop.owner_token),
    });
  }

  // Automatically publish free gaps detected from updated iCal availability
  const { autoPublishedCount } = autoPublishPropertyIcalGaps(propertyId);

  return {
    syncedEvents: relevantEvents.length,
    syncedSources,
    failedSources,
    withdrawnConflicts: withdrawnOffers.length,
    autoPublishedCount,
    syncedAt: nowIso,
  };
}

export async function runRemindersAndExpireCron(): Promise<CronRemindersReport> {
  const now = new Date();
  const nowIso = now.toISOString();
  const todayStr = nowIso.slice(0, 10);

  let remindersSent = 0;
  let expiredOwner = 0;
  let expiredPayment = 0;
  let waitlistNotified = 0;
  let icalSyncedProperties = 0;
  let icalConflictsWithdrawn = 0;
  let icalAutoPublished = 0;

  // 1. Check waiting_owner reservations
  const waitingOwnerRows = db
    .prepare(
      `
      SELECT r.*, o.public_title, o.owner_email, o.owner_phone, o.date_from
      FROM reservations r
      JOIN offers o ON o.id = r.offer_id
      WHERE r.status = 'waiting_owner'
    `
    )
    .all() as Record<string, unknown>[];

  for (const r of waitingOwnerRows) {
    const expiresAt = r.owner_expires_at ? new Date(String(r.owner_expires_at)) : null;
    if (expiresAt && now > expiresAt) {
      db.transaction(() => {
        db.prepare(`UPDATE reservations SET status = 'expired_owner' WHERE id = ?`).run(r.id);
        db.prepare(`UPDATE offers SET status = 'active' WHERE id = ? AND status = 'checking'`).run(
          r.offer_id
        );
      })();
      notifyGuestOwnerExpired({
        guestEmail: String(r.guest_email),
        offerTitle: String(r.public_title),
      });
      expiredOwner += 1;
      continue;
    }

    if (Number(r.reminder_sent) === 0) {
      const createdAt = new Date(
        String(r.created_at).replace(' ', 'T') + (String(r.created_at).includes('T') ? '' : 'Z')
      );
      const { reminderAfterMinutes } = calculateOwnerDeadlines(createdAt, String(r.date_from));
      const elapsedDaytime = getElapsedDaytimeMinutes(createdAt, now);
      if (elapsedDaytime >= reminderAfterMinutes) {
        db.prepare(`UPDATE reservations SET reminder_sent = 1 WHERE id = ?`).run(r.id);
        await notifyOwnerReminder({
          ownerEmail: String(r.owner_email),
          ownerPhone: String(r.owner_phone),
          offerTitle: String(r.public_title),
          ownerToken: String(r.owner_token),
        });
        remindersSent += 1;
      }
    }
  }

  // 2. Check legacy waiting_payment reservations if any remain
  const waitingPaymentRows = db
    .prepare(
      `
      SELECT r.*, o.public_title, o.slug
      FROM reservations r
      JOIN offers o ON o.id = r.offer_id
      WHERE r.status = 'waiting_payment'
    `
    )
    .all() as Record<string, unknown>[];

  for (const r of waitingPaymentRows) {
    const payExpires = r.payment_expires_at ? new Date(String(r.payment_expires_at)) : null;
    if (payExpires && now > payExpires) {
      db.transaction(() => {
        db.prepare(`UPDATE reservations SET status = 'expired_payment' WHERE id = ?`).run(r.id);
        db.prepare(`UPDATE offers SET status = 'active' WHERE id = ? AND status = 'checking'`).run(
          r.offer_id
        );
      })();
      expiredPayment += 1;

      const waiters = db
        .prepare(`SELECT * FROM waitlist WHERE offer_id = ? AND notified = 0 ORDER BY id ASC`)
        .all(r.offer_id) as Record<string, unknown>[];

      for (const w of waiters) {
        await notifyWaitlistAvailable({
          guestName: String(w.guest_name),
          guestEmail: String(w.guest_email),
          guestPhone: String(w.guest_phone),
          offerTitle: String(r.public_title),
          offerSlug: String(r.slug),
        });
        db.prepare(`UPDATE waitlist SET notified = 1 WHERE id = ?`).run(w.id);
        waitlistNotified += 1;
      }
    }
  }

  // 3. Sync external iCal calendars for properties that configured one or more import URLs
  const propsWithIcal = db
    .prepare(
      `
      SELECT DISTINCT p.id
      FROM properties p
      LEFT JOIN property_ical_sources s ON s.property_id = p.id
      WHERE s.id IS NOT NULL OR (p.ical_import_url IS NOT NULL AND TRIM(p.ical_import_url) != '')
    `
    )
    .all() as { id: number }[];

  for (const p of propsWithIcal) {
    try {
      const res = await syncPropertyIcalInternal(p.id);
      icalSyncedProperties += 1;
      icalConflictsWithdrawn += res.withdrawnConflicts;
      icalAutoPublished += res.autoPublishedCount;
    } catch (err) {
      db.prepare(`UPDATE properties SET ical_last_error = ? WHERE id = ?`).run(
        err instanceof Error ? err.message : 'Synchronizace selhala',
        p.id
      );
    }
  }

  // 4. Expire offers whose start date is in the past
  const pastRes = db
    .prepare(`UPDATE offers SET status = 'expired' WHERE status = 'active' AND date_from < ?`)
    .run(todayStr);

  return {
    remindersSent,
    expiredOwner,
    expiredPayment,
    waitlistNotified,
    pastOffersExpired: pastRes.changes,
    icalSyncedProperties,
    icalConflictsWithdrawn,
    icalAutoPublished,
    ranAt: nowIso,
  };
}

interface FioTransaction {
  column1?: { value: number };
  column5?: { value: string };
  column14?: { value: string };
}

export async function runBankSyncCron(): Promise<CronBankSyncReport> {
  const ranAt = new Date().toISOString();

  if (!config.fioApiToken) {
    return {
      configured: false,
      checkedTransactions: 0,
      matchedPayments: 0,
      message:
        'Fio API token není nastaven v proměnné prostředí FIO_API_TOKEN. Platby 12 % rezervačního poplatku lze potvrdit ručně v záložce Rezervace.',
      ranAt,
    };
  }

  try {
    const endpoint = `https://fioapi.fio.cz/ib_api/rest/last/${encodeURIComponent(config.fioApiToken)}/transactions.json`;
    const response = await fetch(endpoint, { headers: { Accept: 'application/json' } });
    if (!response.ok) {
      return {
        configured: true,
        checkedTransactions: 0,
        matchedPayments: 0,
        message: `Fio API vrátilo stav ${response.status}.`,
        ranAt,
      };
    }

    const payload = (await response.json()) as {
      accountStatement?: { transactionList?: { transaction?: FioTransaction[] } };
    };
    const transactions = payload.accountStatement?.transactionList?.transaction || [];

    const waitingRows = db
      .prepare(
        `SELECT id, variable_symbol, deposit_amount FROM reservations WHERE status = 'waiting_payment' AND variable_symbol IS NOT NULL`
      )
      .all() as { id: number; variable_symbol: string; deposit_amount: number }[];

    let matchedPayments = 0;

    for (const tx of transactions) {
      const amount = Number(tx.column1?.value || 0);
      const vs = String(tx.column5?.value || '').replace(/\D/g, '');
      const currency = String(tx.column14?.value || 'CZK').toUpperCase();
      if (amount <= 0 || !vs || currency !== 'CZK') continue;

      const match = waitingRows.find(
        (r) => r.variable_symbol === vs && Math.abs(Number(r.deposit_amount) - amount) <= 0.01
      );
      if (match && markReservationPaidInternal(match.id)) {
        matchedPayments += 1;
      }
    }

    return {
      configured: true,
      checkedTransactions: transactions.length,
      matchedPayments,
      message: `Zkontrolováno ${transactions.length} pohybů, spárováno ${matchedPayments} plateb.`,
      ranAt,
    };
  } catch (err) {
    return {
      configured: true,
      checkedTransactions: 0,
      matchedPayments: 0,
      message: `Chyba při komunikaci s Fio API: ${err instanceof Error ? err.message : 'neznámá chyba'}`,
      ranAt,
    };
  }
}
