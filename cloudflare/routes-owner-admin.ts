import { Hono, type Context } from 'hono';
import { calculateDeposit } from '../src/shared/types.ts';
import {
  getSessionSecret,
  hashPassword,
  randomHex,
  signAdminToken,
  timingSafeEqualStr,
  verifyAdminToken,
  verifyPassword,
} from './crypto.ts';
import {
  buildOwnerPortalPayloadD1,
  diffIsoDays,
  generatePropertyIcsEdge,
  isoDateAddDays,
  parseIcsTextEdge,
  serializeAdminOffer,
  serializeProperty,
  slugifyBase,
} from './helpers.ts';
import { sendCloudflareEmail } from './mailer.ts';
import { assertSafePublicUrl, csvEscape, safeExternalUrl } from './security.ts';
import type { CloudflareEnv } from './types.ts';

export const ownerAdminRoutes = new Hono<{ Bindings: CloudflareEnv }>();

async function requireAdminAuth(c: Context<{ Bindings: CloudflareEnv }>): Promise<string | null> {
  const header = c.req.header('authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  const verified = await verifyAdminToken(token, getSessionSecret(c.env.SESSION_SECRET));
  return verified ? verified.sub : null;
}

// ===================================================
// Owner Portal & Demo
// ===================================================
ownerAdminRoutes.get('/api/owner-demo', async (c) => {
  const prop = await c.env.DB.prepare(
    `SELECT id FROM properties ORDER BY id ASC LIMIT 1`
  ).first<{ id: number }>();
  if (!prop) return c.json({ error: 'V databázi zatím nejsou žádné ukázkové objekty.' }, 404);
  const payload = await buildOwnerPortalPayloadD1(c.env.DB, prop.id);
  return c.json({ ...payload, is_demo: true });
});

ownerAdminRoutes.post('/api/owner/request-link', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const email = String(body.email || '').trim().toLowerCase();
  if (!email.includes('@')) {
    return c.json({ error: 'Zadejte platný e-mail, na který máte objekt zaregistrovaný.' }, 400);
  }

  const rows = (
    await c.env.DB.prepare(
      `SELECT id, name, owner_token, owner_email FROM properties WHERE lower(owner_email) = ? ORDER BY id DESC LIMIT 5`
    )
      .bind(email)
      .all<{ id: number; name: string; owner_token: string; owner_email: string }>()
  ).results || [];

  for (const prop of rows) {
    await sendCloudflareEmail(c.env, {
      to: prop.owner_email,
      subject: `Přístup do portálu majitele: ${prop.name}`,
      body: `Dobrý den,\n\nzde je váš soukromý přihlašovací odkaz do správy objektu ${prop.name} na zain.cz.`,
      actionUrl: `/majitel?token=${prop.owner_token}`,
      actionLabel: 'Otevřít portál majitele',
    });
  }

  return c.json({
    ok: true,
    message:
      'Pokud máme váš e-mail v evidenci, právě jsme vám poslali soukromý odkaz do portálu majitele.',
  });
});

ownerAdminRoutes.get('/api/owner/:ownerToken', async (c) => {
  const token = c.req.param('ownerToken').trim();
  const prop = await c.env.DB.prepare(`SELECT id FROM properties WHERE owner_token = ?`)
    .bind(token)
    .first<{ id: number }>();
  if (!prop) return c.json({ error: 'Neplatný odkaz do portálu majitele.' }, 404);
  const payload = await buildOwnerPortalPayloadD1(c.env.DB, prop.id);
  return c.json(payload);
});

ownerAdminRoutes.patch('/api/owner/:ownerToken/property', async (c) => {
  const token = c.req.param('ownerToken').trim();
  const prop = await c.env.DB.prepare(`SELECT * FROM properties WHERE owner_token = ?`)
    .bind(token)
    .first<Record<string, unknown>>();
  if (!prop) return c.json({ error: 'Objekt nebyl nalezen.' }, 404);

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 120) : String(prop.name);
  const publicTitle =
    typeof body.public_title === 'string' && body.public_title.trim()
      ? body.public_title.trim().slice(0, 140)
      : String(prop.public_title);
  const description =
    typeof body.description === 'string' ? body.description.trim().slice(0, 2000) : String(prop.description);
  const defaultNightPrice =
    body.default_night_price !== undefined
      ? Math.max(500, Math.round(Number(body.default_night_price)))
      : Number(prop.default_night_price);
  const capacity =
    body.capacity !== undefined
      ? Math.max(1, Math.min(80, Math.round(Number(body.capacity))))
      : Number(prop.capacity);
  const ownerUrl = body.owner_url !== undefined ? safeExternalUrl(body.owner_url) : String(prop.owner_url || '');
  const checkinTime =
    typeof body.checkin_time === 'string' && body.checkin_time.trim()
      ? body.checkin_time.trim().slice(0, 10)
      : String(prop.checkin_time || '15:00');
  const checkoutTime =
    typeof body.checkout_time === 'string' && body.checkout_time.trim()
      ? body.checkout_time.trim().slice(0, 10)
      : String(prop.checkout_time || '10:00');
  const icalAutoPublish =
    body.ical_auto_publish !== undefined ? (body.ical_auto_publish ? 1 : 0) : Number(prop.ical_auto_publish ?? 1);
  const icalExcludeWeekends =
    body.ical_exclude_weekends !== undefined
      ? body.ical_exclude_weekends
        ? 1
        : 0
      : Number(prop.ical_exclude_weekends ?? 0);
  const icalExcludeHolidays =
    body.ical_exclude_holidays !== undefined
      ? body.ical_exclude_holidays
        ? 1
        : 0
      : Number(prop.ical_exclude_holidays ?? 0);
  const icalAutoDiscount =
    body.ical_auto_discount_percent !== undefined
      ? Math.max(20, Math.min(60, Math.round(Number(body.ical_auto_discount_percent))))
      : Number(prop.ical_auto_discount_percent ?? 25);
  const icalAutoHorizon =
    body.ical_auto_horizon_days !== undefined
      ? Math.max(7, Math.min(60, Math.round(Number(body.ical_auto_horizon_days))))
      : Number(prop.ical_auto_horizon_days ?? 21);

  await c.env.DB.prepare(
    `UPDATE properties
     SET name = ?, public_title = ?, description = ?, default_night_price = ?, capacity = ?,
         owner_url = ?, checkin_time = ?, checkout_time = ?,
         ical_auto_publish = ?, ical_exclude_weekends = ?, ical_exclude_holidays = ?,
         ical_auto_discount_percent = ?, ical_auto_horizon_days = ?
     WHERE id = ?`
  )
    .bind(
      name,
      publicTitle,
      description,
      defaultNightPrice,
      capacity,
      ownerUrl,
      checkinTime,
      checkoutTime,
      icalAutoPublish,
      icalExcludeWeekends,
      icalExcludeHolidays,
      icalAutoDiscount,
      icalAutoHorizon,
      Number(prop.id)
    )
    .run();

  const payload = await buildOwnerPortalPayloadD1(c.env.DB, Number(prop.id));
  return c.json(payload);
});

ownerAdminRoutes.post('/api/owner/:ownerToken/blocks/toggle', async (c) => {
  const token = c.req.param('ownerToken').trim();
  const prop = await c.env.DB.prepare(`SELECT id FROM properties WHERE owner_token = ?`)
    .bind(token)
    .first<{ id: number }>();
  if (!prop) return c.json({ error: 'Objekt nebyl nalezen.' }, 404);

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const dateFrom = String(body.date_from || body.date || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
    return c.json({ error: 'Neplatné datum.' }, 400);
  }
  const dateTo =
    typeof body.date_to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date_to.slice(0, 10))
      ? body.date_to.slice(0, 10)
      : isoDateAddDays(dateFrom, 1);

  const existing = await c.env.DB.prepare(
    `SELECT id FROM property_blocked_dates
     WHERE property_id = ? AND source = 'manual' AND date_from = ? AND date_to = ?`
  )
    .bind(prop.id, dateFrom, dateTo)
    .first<{ id: number }>();

  if (existing) {
    await c.env.DB.prepare(`DELETE FROM property_blocked_dates WHERE id = ?`).bind(existing.id).run();
  } else {
    await c.env.DB.prepare(
      `INSERT INTO property_blocked_dates (property_id, date_from, date_to, source, summary)
       VALUES (?, ?, ?, 'manual', 'Ruční blokace majitele')`
    )
      .bind(prop.id, dateFrom, dateTo)
      .run();
  }

  const payload = await buildOwnerPortalPayloadD1(c.env.DB, prop.id);
  return c.json(payload);
});

ownerAdminRoutes.post('/api/owner/:ownerToken/slots', async (c) => {
  const token = c.req.param('ownerToken').trim();
  const prop = await c.env.DB.prepare(`SELECT * FROM properties WHERE owner_token = ?`)
    .bind(token)
    .first<Record<string, unknown>>();
  if (!prop) return c.json({ error: 'Objekt nebyl nalezen.' }, 404);

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const dateFrom = String(body.date_from || '').trim().slice(0, 10);
  const dateTo = String(body.date_to || '').trim().slice(0, 10);
  const nights = diffIsoDays(dateFrom, dateTo);
  const originalPrice = Math.round(Number(body.original_price || 0));
  const discountPrice = Math.round(Number(body.discount_price || 0));
  const capacity = Math.max(1, Math.round(Number(body.capacity || prop.capacity || 2)));

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(dateTo) || nights < 2) {
    return c.json({ error: 'Minimální délka pobytu jsou 2 noci.' }, 400);
  }
  if (originalPrice < 1000 || discountPrice < 500 || discountPrice > Math.round(originalPrice * 0.8)) {
    return c.json({ error: 'Akční cena musí mít slevu alespoň 20 %.' }, 400);
  }

  const slug = `${slugifyBase(String(prop.public_title)) || 'pobyt'}-${dateFrom}-${randomHex(3)}`;
  const manageToken = randomHex(18);

  await c.env.DB.prepare(
    `INSERT INTO offers (
      property_id, slug, public_title, private_name, private_address, property_type,
      region, city, mood_tags, amenities, date_from, date_to, nights, capacity,
      original_price, discount_price, pricing_mode, booking_mode, description,
      owner_name, owner_email, owner_phone, owner_url, manage_token, images_json,
      rating_score, reviews_count, rating_source, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'fixed', 'instant', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`
  )
    .bind(
      Number(prop.id),
      slug,
      String(prop.public_title),
      String(prop.name),
      String(prop.address),
      String(prop.property_type),
      String(prop.region),
      String(prop.city),
      String(prop.mood_tags || '[]'),
      String(prop.amenities || '[]'),
      dateFrom,
      dateTo,
      nights,
      capacity,
      originalPrice,
      discountPrice,
      String(prop.description),
      String(prop.owner_name),
      String(prop.owner_email),
      String(prop.owner_phone),
      String(prop.owner_url || ''),
      manageToken,
      String(prop.images_json || '[]'),
      Number(prop.rating_score || 0),
      Number(prop.reviews_count || 0),
      String(prop.rating_source || '')
    )
    .run();

  const payload = await buildOwnerPortalPayloadD1(c.env.DB, Number(prop.id));
  return c.json(payload, 201);
});

ownerAdminRoutes.patch('/api/owner/:ownerToken/slots/:slotId', async (c) => {
  const token = c.req.param('ownerToken').trim();
  const slotId = Number(c.req.param('slotId'));
  const prop = await c.env.DB.prepare(`SELECT id FROM properties WHERE owner_token = ?`)
    .bind(token)
    .first<{ id: number }>();
  if (!prop) return c.json({ error: 'Objekt nebyl nalezen.' }, 404);

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const allowedStatus = new Set(['active', 'withdrawn', 'sold']);
  if (typeof body.status === 'string' && allowedStatus.has(body.status)) {
    await c.env.DB.prepare(`UPDATE offers SET status = ? WHERE id = ? AND property_id = ?`)
      .bind(body.status, slotId, prop.id)
      .run();
  }
  if (typeof body.discount_price === 'number' && body.discount_price >= 500) {
    await c.env.DB.prepare(`UPDATE offers SET discount_price = ? WHERE id = ? AND property_id = ?`)
      .bind(Math.round(body.discount_price), slotId, prop.id)
      .run();
  }

  const payload = await buildOwnerPortalPayloadD1(c.env.DB, prop.id);
  return c.json(payload);
});

ownerAdminRoutes.post('/api/owner/:ownerToken/units', async (c) => {
  const token = c.req.param('ownerToken').trim();
  const prop = await c.env.DB.prepare(`SELECT id FROM properties WHERE owner_token = ?`)
    .bind(token)
    .first<{ id: number }>();
  if (!prop) return c.json({ error: 'Objekt nebyl nalezen.' }, 404);

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = String(body.name || '').trim().slice(0, 100);
  const capacity = Math.max(1, Math.min(40, Math.round(Number(body.capacity || 2))));
  const price = Math.max(500, Math.round(Number(body.default_night_price || 3500)));
  const count = Math.max(1, Math.min(50, Math.round(Number(body.units_count || 1))));
  const desc = String(body.description || '').trim().slice(0, 400);
  if (name.length < 2) return c.json({ error: 'Zadejte název jednotky.' }, 400);

  await c.env.DB.prepare(
    `INSERT INTO property_units (property_id, name, capacity, default_night_price, units_count, description)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(prop.id, name, capacity, price, count, desc)
    .run();

  return c.json(await buildOwnerPortalPayloadD1(c.env.DB, prop.id), 201);
});

ownerAdminRoutes.delete('/api/owner/:ownerToken/units/:unitId', async (c) => {
  const token = c.req.param('ownerToken').trim();
  const unitId = Number(c.req.param('unitId'));
  const prop = await c.env.DB.prepare(`SELECT id FROM properties WHERE owner_token = ?`)
    .bind(token)
    .first<{ id: number }>();
  if (!prop) return c.json({ error: 'Objekt nebyl nalezen.' }, 404);
  await c.env.DB.prepare(`DELETE FROM property_units WHERE id = ? AND property_id = ?`)
    .bind(unitId, prop.id)
    .run();
  return c.json(await buildOwnerPortalPayloadD1(c.env.DB, prop.id));
});

ownerAdminRoutes.post('/api/owner/:ownerToken/templates', async (c) => {
  const token = c.req.param('ownerToken').trim();
  const prop = await c.env.DB.prepare(`SELECT id FROM properties WHERE owner_token = ?`)
    .bind(token)
    .first<{ id: number }>();
  if (!prop) return c.json({ error: 'Objekt nebyl nalezen.' }, 404);

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = String(body.name || '').trim().slice(0, 100);
  const nights = Math.max(2, Math.min(14, Math.round(Number(body.nights || 2))));
  const discount = Math.max(20, Math.min(60, Math.round(Number(body.discount_percent || 25))));
  const unitId = body.unit_id ? Number(body.unit_id) : null;
  if (name.length < 2) return c.json({ error: 'Zadejte název šablony.' }, 400);

  await c.env.DB.prepare(
    `INSERT INTO property_gap_templates (property_id, unit_id, name, nights, discount_percent, booking_mode)
     VALUES (?, ?, ?, ?, ?, 'instant')`
  )
    .bind(prop.id, unitId, name, nights, discount)
    .run();

  return c.json(await buildOwnerPortalPayloadD1(c.env.DB, prop.id), 201);
});

ownerAdminRoutes.delete('/api/owner/:ownerToken/templates/:templateId', async (c) => {
  const token = c.req.param('ownerToken').trim();
  const tplId = Number(c.req.param('templateId'));
  const prop = await c.env.DB.prepare(`SELECT id FROM properties WHERE owner_token = ?`)
    .bind(token)
    .first<{ id: number }>();
  if (!prop) return c.json({ error: 'Objekt nebyl nalezen.' }, 404);
  await c.env.DB.prepare(`DELETE FROM property_gap_templates WHERE id = ? AND property_id = ?`)
    .bind(tplId, prop.id)
    .run();
  return c.json(await buildOwnerPortalPayloadD1(c.env.DB, prop.id));
});

ownerAdminRoutes.post('/api/owner/:ownerToken/ical/sources', async (c) => {
  const token = c.req.param('ownerToken').trim();
  const prop = await c.env.DB.prepare(`SELECT id FROM properties WHERE owner_token = ?`)
    .bind(token)
    .first<{ id: number }>();
  if (!prop) return c.json({ error: 'Objekt nebyl nalezen.' }, 404);

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const label = String(body.label || 'Externí iCal').trim().slice(0, 60);
  let validUrl: URL;
  try {
    validUrl = assertSafePublicUrl(String(body.url || ''));
  } catch (err) {
    return c.json({ error: (err as Error).message }, 400);
  }

  await c.env.DB.prepare(
    `INSERT INTO property_ical_sources (property_id, label, url) VALUES (?, ?, ?)`
  )
    .bind(prop.id, label, validUrl.toString())
    .run();

  return c.json(await buildOwnerPortalPayloadD1(c.env.DB, prop.id), 201);
});

ownerAdminRoutes.delete('/api/owner/:ownerToken/ical/sources/:sourceId', async (c) => {
  const token = c.req.param('ownerToken').trim();
  const sourceId = Number(c.req.param('sourceId'));
  const prop = await c.env.DB.prepare(`SELECT id FROM properties WHERE owner_token = ?`)
    .bind(token)
    .first<{ id: number }>();
  if (!prop) return c.json({ error: 'Objekt nebyl nalezen.' }, 404);

  await c.env.DB.prepare(`DELETE FROM property_ical_sources WHERE id = ? AND property_id = ?`)
    .bind(sourceId, prop.id)
    .run();
  return c.json(await buildOwnerPortalPayloadD1(c.env.DB, prop.id));
});

ownerAdminRoutes.post('/api/owner/:ownerToken/ical/sync', async (c) => {
  const token = c.req.param('ownerToken').trim();
  const prop = await c.env.DB.prepare(`SELECT * FROM properties WHERE owner_token = ?`)
    .bind(token)
    .first<Record<string, unknown>>();
  if (!prop) return c.json({ error: 'Objekt nebyl nalezen.' }, 404);

  const sources = (
    await c.env.DB.prepare(`SELECT * FROM property_ical_sources WHERE property_id = ?`)
      .bind(Number(prop.id))
      .all<Record<string, unknown>>()
  ).results || [];

  await c.env.DB.prepare(
    `DELETE FROM property_blocked_dates WHERE property_id = ? AND source = 'ical'`
  )
    .bind(Number(prop.id))
    .run();

  const nowIso = new Date().toISOString();
  let importedCount = 0;

  for (const src of sources) {
    try {
      const safeUrl = assertSafePublicUrl(String(src.url || ''));
      const resp = await fetch(safeUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
        headers: { Accept: 'text/calendar, text/plain', 'User-Agent': 'zain.cz-ical-sync/1.0' },
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const text = await resp.text();
      if (text.length > 1024 * 1024 || !text.includes('BEGIN:VCALENDAR')) {
        throw new Error('Neplatný iCal soubor');
      }
      const events = parseIcsTextEdge(text);
      for (const ev of events) {
        await c.env.DB.prepare(
          `INSERT INTO property_blocked_dates (property_id, date_from, date_to, source, summary, external_uid)
           VALUES (?, ?, ?, 'ical', ?, ?)`
        )
          .bind(Number(prop.id), ev.date_from, ev.date_to, ev.summary, ev.uid)
          .run();
        importedCount++;
      }
      await c.env.DB.prepare(
        `UPDATE property_ical_sources SET last_synced_at = ?, last_error = NULL, events_count = ? WHERE id = ?`
      )
        .bind(nowIso, events.length, Number(src.id))
        .run();
    } catch (err) {
      await c.env.DB.prepare(
        `UPDATE property_ical_sources SET last_synced_at = ?, last_error = ? WHERE id = ?`
      )
        .bind(nowIso, (err as Error).message.slice(0, 200), Number(src.id))
        .run();
    }
  }

  await c.env.DB.prepare(
    `UPDATE properties SET ical_last_synced_at = ?, ical_last_error = NULL WHERE id = ?`
  )
    .bind(nowIso, Number(prop.id))
    .run();

  return c.json({
    ...(await buildOwnerPortalPayloadD1(c.env.DB, Number(prop.id))),
    synced_events: importedCount,
  });
});

// RFC 5545 iCal Export
ownerAdminRoutes.get('/api/ical/:exportToken', async (c) => {
  const rawParam = c.req.param('exportToken');
  const exportToken = rawParam.replace(/\.ics$/i, '').trim();
  const prop = await c.env.DB.prepare(
    `SELECT id, name, slug FROM properties WHERE ical_export_token = ?`
  )
    .bind(exportToken)
    .first<{ id: number; name: string; slug: string }>();
  if (!prop) return c.text('Not found', 404);

  const blocks = (
    await c.env.DB.prepare(
      `SELECT id, date_from, date_to, summary, source FROM property_blocked_dates WHERE property_id = ?`
    )
      .bind(prop.id)
      .all<{ id: number; date_from: string; date_to: string; summary: string; source: string }>()
  ).results || [];

  const ics = generatePropertyIcsEdge({
    propertyName: prop.name,
    propertySlug: prop.slug,
    blocks,
  });
  return new Response(ics, {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'no-cache, max-age=0',
    },
  });
});

// One-click Owner Confirm & Withdraw
ownerAdminRoutes.get('/api/owner-confirm/:token', async (c) => {
  const token = c.req.param('token').trim();
  const row = await c.env.DB.prepare(
    `SELECT r.*, o.public_title, o.private_name, o.region, o.city, o.date_from, o.date_to, o.nights
     FROM reservations r
     JOIN offers o ON o.id = r.offer_id
     WHERE r.owner_token = ?`
  )
    .bind(token)
    .first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'Odkaz nebyl nalezen.' }, 404);
  return c.json({ reservation: row });
});

ownerAdminRoutes.post('/api/owner-confirm/:token', async (c) => {
  const token = c.req.param('token').trim();
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const decision = String(body.decision || '').trim();
  const row = await c.env.DB.prepare(
    `SELECT r.*, o.public_title FROM reservations r JOIN offers o ON o.id = r.offer_id WHERE r.owner_token = ?`
  )
    .bind(token)
    .first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'Odkaz nebyl nalezen.' }, 404);
  if (String(row.status) !== 'waiting_owner') {
    return c.json({ error: 'Na tuto poptávku už bylo reagováno.' }, 409);
  }

  if (decision === 'confirm') {
    const paymentExpires = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
    await c.env.DB.prepare(
      `UPDATE reservations SET status = 'waiting_payment', payment_expires_at = ? WHERE id = ?`
    )
      .bind(paymentExpires, Number(row.id))
      .run();
    await sendCloudflareEmail(c.env, {
      to: String(row.guest_email),
      subject: `Majitel potvrdil dostupnost: ${String(row.public_title)}`,
      body: `Majitel potvrdil volný termín. Dokončete prosím úhradu zálohy do 3 hodin.`,
      actionUrl: `/platba?token=${String(row.guest_token)}`,
      actionLabel: 'Uhradit zálohu QR kódem',
    });
    return c.json({ ok: true, status: 'waiting_payment' });
  }

  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE reservations SET status = 'rejected_owner' WHERE id = ?`).bind(Number(row.id)),
    c.env.DB.prepare(`UPDATE offers SET status = 'active' WHERE id = ? AND status = 'checking'`).bind(
      Number(row.offer_id)
    ),
  ]);
  return c.json({ ok: true, status: 'rejected_owner' });
});

ownerAdminRoutes.get('/api/withdraw/:manageToken', async (c) => {
  const token = c.req.param('manageToken').trim();
  const row = await c.env.DB.prepare(`SELECT * FROM offers WHERE manage_token = ?`)
    .bind(token)
    .first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'Nabídka nebyla nalezena.' }, 404);
  return c.json({ offer: serializeAdminOffer(row) });
});

ownerAdminRoutes.post('/api/withdraw/:manageToken', async (c) => {
  const token = c.req.param('manageToken').trim();
  const row = await c.env.DB.prepare(`SELECT id FROM offers WHERE manage_token = ?`)
    .bind(token)
    .first<{ id: number }>();
  if (!row) return c.json({ error: 'Nabídka nebyla nalezena.' }, 404);
  await c.env.DB.prepare(`UPDATE offers SET status = 'withdrawn' WHERE id = ?`).bind(row.id).run();
  return c.json({ ok: true, message: 'Nabídka byla okamžitě stažena z katalogu.' });
});

// ===================================================
// Admin Auth (PBKDF2 + HMAC Bearer) & Dashboard
// ===================================================
ownerAdminRoutes.get('/api/admin/auth-status', async (c) => {
  const hasEnv = Boolean((c.env.ADMIN_PASSWORD || '').trim());
  const existing = await c.env.DB.prepare(`SELECT COUNT(*) as cnt FROM admins`).first<{ cnt: number }>();
  const needsSetup = !hasEnv && Number(existing?.cnt || 0) === 0;
  return c.json({ needs_setup: needsSetup, env_configured: hasEnv });
});

ownerAdminRoutes.post('/api/admin/bootstrap', async (c) => {
  if ((c.env.ADMIN_PASSWORD || '').trim()) {
    return c.json({ error: 'Heslo správce je již nastaveno v konfiguraci prostředí.' }, 409);
  }
  const existing = await c.env.DB.prepare(`SELECT COUNT(*) as cnt FROM admins`).first<{ cnt: number }>();
  if (Number(existing?.cnt || 0) > 0) {
    return c.json({ error: 'Účet správce už byl založen.' }, 409);
  }

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const username = String(body.username || 'admin').trim().slice(0, 40) || 'admin';
  const password = String(body.password || '');
  if (password.length < 8) {
    return c.json({ error: 'Heslo musí mít alespoň 8 znaků.' }, 400);
  }

  const passwordHash = await hashPassword(password);
  await c.env.DB.prepare(`INSERT INTO admins (username, password_hash) VALUES (?, ?)`)
    .bind(username, passwordHash)
    .run();

  const token = await signAdminToken(username, getSessionSecret(c.env.SESSION_SECRET));
  return c.json({ ok: true, token, username }, 201);
});

ownerAdminRoutes.post('/api/admin/login', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const username = String(body.username || 'admin').trim() || 'admin';
  const password = String(body.password || '');
  if (!password) return c.json({ error: 'Zadejte heslo.' }, 400);

  const envPass = (c.env.ADMIN_PASSWORD || '').trim();
  if (envPass) {
    if (!timingSafeEqualStr(password, envPass)) {
      return c.json({ error: 'Neplatné přihlašovací údaje.' }, 401);
    }
    const token = await signAdminToken(username, getSessionSecret(c.env.SESSION_SECRET));
    return c.json({ ok: true, token, username });
  }

  const row = await c.env.DB.prepare(`SELECT * FROM admins WHERE username = ?`)
    .bind(username)
    .first<{ username: string; password_hash: string }>();
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    return c.json({ error: 'Neplatné přihlašovací údaje.' }, 401);
  }
  const token = await signAdminToken(row.username, getSessionSecret(c.env.SESSION_SECRET));
  return c.json({ ok: true, token, username: row.username });
});

ownerAdminRoutes.get('/api/admin/dashboard', async (c) => {
  const admin = await requireAdminAuth(c);
  if (!admin) return c.json({ error: 'Přihlaste se prosím do administrace.' }, 401);

  const [offersRes, propsRes, resRes, alertsRes, logsRes] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM offers ORDER BY id DESC LIMIT 200`).all<Record<string, unknown>>(),
    c.env.DB.prepare(`SELECT * FROM properties ORDER BY id DESC LIMIT 200`).all<Record<string, unknown>>(),
    c.env.DB.prepare(
      `SELECT r.*, o.public_title as offer_title, o.slug as offer_slug, o.region as offer_region,
              o.city as offer_city, o.date_from, o.date_to, o.nights, o.private_name as property_name
       FROM reservations r
       JOIN offers o ON o.id = r.offer_id
       ORDER BY r.id DESC LIMIT 200`
    ).all<Record<string, unknown>>(),
    c.env.DB.prepare(`SELECT * FROM alerts ORDER BY id DESC LIMIT 200`).all<Record<string, unknown>>(),
    c.env.DB.prepare(`SELECT * FROM notification_log ORDER BY id DESC LIMIT 100`).all<Record<string, unknown>>(),
  ]);

  const reservations = resRes.results || [];
  let collectedFees = 0;
  let pendingFees = 0;
  let ownerPayout = 0;
  let grossBookings = 0;
  let paidCount = 0;
  let waitingPaymentCount = 0;
  let waitingOwnerCount = 0;

  for (const r of reservations) {
    const st = String(r.status || '');
    if (st === 'paid' || st === 'confirmed') {
      paidCount++;
      collectedFees += Number(r.deposit_amount || 0);
      ownerPayout += Number(r.remaining_amount || 0);
      grossBookings += Number(r.total_price || 0);
    } else if (st === 'waiting_payment') {
      waitingPaymentCount++;
      pendingFees += Number(r.deposit_amount || 0);
    } else if (st === 'waiting_owner') {
      waitingOwnerCount++;
      pendingFees += Number(r.deposit_amount || 0);
    }
  }

  return c.json({
    offers: (offersRes.results || []).map((o) => serializeAdminOffer(o, 0)),
    properties: (propsRes.results || []).map((p) => serializeProperty(p, true)),
    reservations,
    alerts: alertsRes.results || [],
    notifications: logsRes.results || [],
    financials: {
      collected_fees_czk: collectedFees,
      pending_fees_czk: pendingFees,
      owner_payout_czk: ownerPayout,
      gross_bookings_czk: grossBookings,
      paid_count: paidCount,
      waiting_payment_count: waitingPaymentCount,
      waiting_owner_count: waitingOwnerCount,
      conversion_rate_percent:
        reservations.length > 0 ? Math.round((paidCount / reservations.length) * 100) : 0,
    },
  });
});

ownerAdminRoutes.patch('/api/admin/offers/:id', async (c) => {
  const admin = await requireAdminAuth(c);
  if (!admin) return c.json({ error: 'Neautorizováno.' }, 401);

  const id = Number(c.req.param('id'));
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const existing = await c.env.DB.prepare(`SELECT * FROM offers WHERE id = ?`)
    .bind(id)
    .first<Record<string, unknown>>();
  if (!existing) return c.json({ error: 'Nabídka nebyla nalezena.' }, 404);

  const status = typeof body.status === 'string' ? body.status : String(existing.status);
  const isFeatured =
    body.is_featured !== undefined ? (body.is_featured ? 1 : 0) : Number(existing.is_featured || 0);
  const discountPrice =
    typeof body.discount_price === 'number'
      ? Math.max(500, Math.round(body.discount_price))
      : Number(existing.discount_price);

  await c.env.DB.prepare(
    `UPDATE offers SET status = ?, is_featured = ?, discount_price = ? WHERE id = ?`
  )
    .bind(status, isFeatured, discountPrice, id)
    .run();

  const updated = await c.env.DB.prepare(`SELECT * FROM offers WHERE id = ?`)
    .bind(id)
    .first<Record<string, unknown>>();
  return c.json({ ok: true, offer: updated ? serializeAdminOffer(updated, 0) : null });
});

ownerAdminRoutes.delete('/api/admin/offers/:id', async (c) => {
  const admin = await requireAdminAuth(c);
  if (!admin) return c.json({ error: 'Neautorizováno.' }, 401);
  const id = Number(c.req.param('id'));
  await c.env.DB.prepare(`DELETE FROM offers WHERE id = ?`).bind(id).run();
  return c.json({ ok: true });
});

ownerAdminRoutes.post('/api/admin/reservations/:id/mark-paid', async (c) => {
  const admin = await requireAdminAuth(c);
  if (!admin) return c.json({ error: 'Neautorizováno.' }, 401);

  const id = Number(c.req.param('id'));
  const row = await c.env.DB.prepare(
    `SELECT r.*, o.property_id, o.public_title, o.date_from, o.date_to
     FROM reservations r JOIN offers o ON o.id = r.offer_id WHERE r.id = ?`
  )
    .bind(id)
    .first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'Rezervace nebyla nalezena.' }, 404);

  const nowIso = new Date().toISOString();
  const dep = Number(row.deposit_amount || 0) || calculateDeposit(Number(row.total_price || 0));
  const rem = Math.max(0, Number(row.total_price || 0) - dep);

  const batch = [
    c.env.DB.prepare(
      `UPDATE reservations SET status = 'paid', paid_at = ?, deposit_amount = ?, remaining_amount = ? WHERE id = ?`
    ).bind(nowIso, dep, rem, id),
    c.env.DB.prepare(`UPDATE offers SET status = 'sold' WHERE id = ?`).bind(Number(row.offer_id)),
  ];
  if (row.property_id) {
    batch.push(
      c.env.DB.prepare(
        `INSERT INTO property_blocked_dates (property_id, date_from, date_to, source, summary)
         VALUES (?, ?, ?, 'zain', ?)`
      ).bind(
        Number(row.property_id),
        String(row.stay_date_from || row.date_from),
        String(row.stay_date_to || row.date_to),
        `Rezervace zain.cz #${id}`
      )
    );
  }
  await c.env.DB.batch(batch);

  await sendCloudflareEmail(c.env, {
    to: String(row.guest_email),
    subject: `Potvrzená rezervace a voucher: ${String(row.public_title)}`,
    body: `Vaše záloha byla spárována a termín je závazně blokován. Voucher i kontakty na majitele najdete v odkazu níže.`,
    actionUrl: `/potvrzeni?token=${String(row.guest_token)}`,
    actionLabel: 'Zobrazit potvrzení pobytu',
  });

  return c.json({ ok: true, status: 'paid' });
});

ownerAdminRoutes.post('/api/admin/reservations/:id/cancel', async (c) => {
  const admin = await requireAdminAuth(c);
  if (!admin) return c.json({ error: 'Neautorizováno.' }, 401);
  const id = Number(c.req.param('id'));
  const row = await c.env.DB.prepare(`SELECT offer_id FROM reservations WHERE id = ?`)
    .bind(id)
    .first<{ offer_id: number }>();
  if (!row) return c.json({ error: 'Rezervace nebyla nalezena.' }, 404);

  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE reservations SET status = 'cancelled' WHERE id = ?`).bind(id),
    c.env.DB.prepare(`UPDATE offers SET status = 'active' WHERE id = ? AND status IN ('checking', 'sold')`).bind(
      row.offer_id
    ),
  ]);
  return c.json({ ok: true, status: 'cancelled' });
});

ownerAdminRoutes.get('/api/admin/alerts/export.csv', async (c) => {
  const admin = await requireAdminAuth(c);
  if (!admin) return c.json({ error: 'Neautorizováno.' }, 401);
  const rows = (
    await c.env.DB.prepare(`SELECT * FROM alerts ORDER BY id DESC`).all<Record<string, unknown>>()
  ).results || [];
  const header = ['id', 'email', 'phone', 'region', 'mood_tag', 'max_price', 'created_at'];
  const csv = [
    header.join(','),
    ...rows.map((r) => header.map((k) => csvEscape(r[k])).join(',')),
  ].join('\n');
  return new Response(`\uFEFF${csv}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="zain-alerts.csv"',
    },
  });
});

ownerAdminRoutes.get('/api/admin/reservations/export.csv', async (c) => {
  const admin = await requireAdminAuth(c);
  if (!admin) return c.json({ error: 'Neautorizováno.' }, 401);
  const rows = (
    await c.env.DB.prepare(
      `SELECT r.id, r.status, r.guest_name, r.guest_email, r.guest_phone,
              r.total_price, r.deposit_amount, r.remaining_amount, r.variable_symbol, r.created_at,
              o.private_name as property_name
       FROM reservations r JOIN offers o ON o.id = r.offer_id ORDER BY r.id DESC`
    ).all<Record<string, unknown>>()
  ).results || [];
  const header = [
    'id',
    'status',
    'property_name',
    'guest_name',
    'guest_email',
    'guest_phone',
    'total_price',
    'deposit_amount',
    'remaining_amount',
    'variable_symbol',
    'created_at',
  ];
  const csv = [
    header.join(','),
    ...rows.map((r) => header.map((k) => csvEscape(r[k])).join(',')),
  ].join('\n');
  return new Response(`\uFEFF${csv}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="zain-reservations.csv"',
    },
  });
});
