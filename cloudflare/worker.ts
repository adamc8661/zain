import type { ExecutionContext, Fetcher, ScheduledEvent } from '@cloudflare/workers-types';
import { Hono, type Context } from 'hono';
import { calculateDeposit } from '../src/shared/types.ts';
import { randomHex } from './crypto.ts';
import {
  buildSpdPayload,
  diffIsoDays,
  rangesOverlap,
  safeJsonParseArray,
  serializePublicOffer,
  slugifyBase,
} from './helpers.ts';
import { sendCloudflareEmail } from './mailer.ts';
import { demandRoutes } from './routes-demands.ts';
import { ownerAdminRoutes } from './routes-owner-admin.ts';
import {
  assertSafePublicUrl,
  safeExternalUrl,
  validateAndPrepareR2Image,
} from './security.ts';
import { getPublicBankConfig, type CloudflareEnv } from './types.ts';

const app = new Hono<{ Bindings: CloudflareEnv }>();

// Baseline security headers on every Worker response
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
});

// ===================================================
// Health & Public Config
// ===================================================
app.get('/api/health', async (c) => {
  try {
    await c.env.DB.prepare('SELECT 1').first();
    return c.json({ ok: true, runtime: 'cloudflare-workers-d1-r2' });
  } catch {
    return c.json({ ok: false, error: 'Database unavailable' }, 503);
  }
});

app.get('/api/config/public', (c) => {
  return c.json({
    minDiscountPercent: 20,
    bookingFeePercent: 12,
    depositRate: 0.12,
    minDepositCzk: 500,
  });
});

// ===================================================
// R2 Image Serving (/uploads/:key)
// ===================================================
const SAFE_R2_KEY_RE = /^img-[a-zA-Z0-9_-]+\.(jpg|png|webp|avif)$/;

app.get('/uploads/:key', async (c) => {
  const key = c.req.param('key');
  if (!SAFE_R2_KEY_RE.test(key)) {
    return c.text('Invalid file key', 400);
  }
  const obj = await c.env.UPLOADS.get(key);
  if (!obj) return c.text('Not found', 404);

  const headers = new Headers();
  headers.set('etag', obj.httpEtag);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('Content-Type', obj.httpMetadata?.contentType || 'application/octet-stream');
  return new Response(obj.body as unknown as BodyInit, { status: 200, headers });
});

// ===================================================
// Public Catalog: GET /api/offers & GET /api/offers/:slug
// ===================================================
function splitCsv(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

app.get('/api/offers', async (c) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const singleRegion = (c.req.query('region') || '').trim();
  const regionsList = splitCsv(c.req.query('regions'));
  if (singleRegion && !regionsList.includes(singleRegion)) regionsList.push(singleRegion);

  const dateFrom = (c.req.query('date_from') || '').trim();
  const dateTo = (c.req.query('date_to') || '').trim();
  const capacity = Number(c.req.query('capacity') || 0);

  const singleMood = (c.req.query('mood') || '').trim();
  const moodsList = splitCsv(c.req.query('moods'));
  if (singleMood && !moodsList.includes(singleMood)) moodsList.push(singleMood);

  const singleType = (c.req.query('property_type') || '').trim();
  const typesList = splitCsv(c.req.query('property_types'));
  if (singleType && !typesList.includes(singleType)) typesList.push(singleType);

  const amenitiesList = splitCsv(c.req.query('amenities'));
  const queryText = (c.req.query('q') || '').trim().toLowerCase();
  const maxPrice = Number(c.req.query('max_price') || 0);
  const minDiscount = Number(c.req.query('min_discount') || 0);
  const minNights = Number(c.req.query('min_nights') || 0);
  const maxNights = Number(c.req.query('max_nights') || 0);
  const featured = c.req.query('featured') === '1';
  const sort = (c.req.query('sort') || 'soonest').trim();

  const rows = (
    await c.env.DB.prepare(
      `SELECT o.*, p.checkin_time as prop_checkin_time, p.checkout_time as prop_checkout_time,
              p.ical_import_url as prop_ical_import_url
       FROM offers o
       LEFT JOIN properties p ON p.id = o.property_id
       WHERE o.status IN ('active', 'checking') AND o.date_to >= ?
       ORDER BY o.date_from ASC, o.id DESC`
    )
      .bind(todayStr)
      .all<Record<string, unknown>>()
  ).results || [];

  let items = rows.map((r) => serializePublicOffer(r, 0));

  if (regionsList.length > 0) items = items.filter((o) => regionsList.includes(o.region));
  if (typesList.length > 0) items = items.filter((o) => typesList.includes(o.property_type));
  if (moodsList.length > 0) {
    items = items.filter((o) => moodsList.some((m) => o.mood_tags.includes(m)));
  }
  if (amenitiesList.length > 0) {
    items = items.filter((o) => amenitiesList.every((a) => o.amenities.includes(a)));
  }
  if (capacity > 0) items = items.filter((o) => o.capacity >= capacity);
  if (maxPrice > 0) items = items.filter((o) => o.discount_price <= maxPrice);
  if (minDiscount > 0) items = items.filter((o) => o.discount_percent >= minDiscount);
  if (minNights > 0) items = items.filter((o) => o.nights >= minNights);
  if (maxNights > 0) items = items.filter((o) => o.nights <= maxNights);
  if (featured) items = items.filter((o) => o.is_featured);
  if (dateFrom && dateTo) {
    items = items.filter((o) => o.date_from <= dateFrom && o.date_to >= dateTo);
  } else if (dateFrom) {
    items = items.filter((o) => o.date_from >= dateFrom);
  }
  if (queryText) {
    items = items.filter((o) =>
      `${o.public_title} ${o.property_name} ${o.city} ${o.region} ${o.property_type} ${o.description}`
        .toLowerCase()
        .includes(queryText)
    );
  }

  if (sort === 'price_asc') items.sort((a, b) => a.discount_price - b.discount_price);
  else if (sort === 'discount_desc') items.sort((a, b) => b.discount_percent - a.discount_percent);
  else if (sort === 'rating_desc') items.sort((a, b) => b.rating_score - a.rating_score);
  else items.sort((a, b) => a.date_from.localeCompare(b.date_from));

  return c.json({ offers: items, total: items.length });
});

app.get('/api/offers/:slug', async (c) => {
  const slug = c.req.param('slug').trim();
  const row = await c.env.DB.prepare(
    `SELECT o.*, p.checkin_time as prop_checkin_time, p.checkout_time as prop_checkout_time,
            p.ical_import_url as prop_ical_import_url
     FROM offers o
     LEFT JOIN properties p ON p.id = o.property_id
     WHERE o.slug = ?`
  )
    .bind(slug)
    .first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'Nabídka nebyla nalezena.' }, 404);

  const waitlistRow = await c.env.DB.prepare(
    `SELECT COUNT(*) as cnt FROM waitlist WHERE offer_id = ?`
  )
    .bind(Number(row.id))
    .first<{ cnt: number }>();

  const offer = serializePublicOffer(row, Number(waitlistRow?.cnt || 0));

  let otherSlots: ReturnType<typeof serializePublicOffer>[] = [];
  let blockedDates: Record<string, unknown>[] = [];
  let units: Record<string, unknown>[] = [];

  if (offer.property_id) {
    const [slotsRes, blockedRes, unitsRes] = await Promise.all([
      c.env.DB.prepare(
        `SELECT o.*, p.checkin_time as prop_checkin_time, p.checkout_time as prop_checkout_time,
                p.ical_import_url as prop_ical_import_url
         FROM offers o LEFT JOIN properties p ON p.id = o.property_id
         WHERE o.property_id = ? AND o.status IN ('active', 'checking')
         ORDER BY o.date_from ASC`
      )
        .bind(offer.property_id)
        .all<Record<string, unknown>>(),
      c.env.DB.prepare(
        `SELECT id, property_id, date_from, date_to, source, summary, created_at
         FROM property_blocked_dates WHERE property_id = ? ORDER BY date_from ASC`
      )
        .bind(offer.property_id)
        .all<Record<string, unknown>>(),
      c.env.DB.prepare(
        `SELECT id, property_id, name, capacity, default_night_price, units_count, description, created_at
         FROM property_units WHERE property_id = ? ORDER BY id ASC`
      )
        .bind(offer.property_id)
        .all<Record<string, unknown>>(),
    ]);
    otherSlots = (slotsRes.results || []).map((r) => serializePublicOffer(r, 0));
    blockedDates = blockedRes.results || [];
    units = unitsRes.results || [];
  }

  return c.json({
    offer,
    other_slots: otherSlots,
    blocked_dates: blockedDates,
    units,
  });
});

// ===================================================
// URL Prefill (with SSRF guard)
// ===================================================
app.post('/api/properties/prefill-url', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  let parsedUrl: URL;
  try {
    parsedUrl = assertSafePublicUrl(String(body.url || ''));
  } catch (err) {
    return c.json({ error: (err as Error).message }, 400);
  }

  try {
    const resp = await fetch(parsedUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(7000),
      headers: { 'User-Agent': 'zain.cz-prefill/1.0', Accept: 'text/html' },
    });
    if (!resp.ok) {
      return c.json({ error: `Stránku se nepodařilo načíst (HTTP ${resp.status}).` }, 400);
    }
    const html = (await resp.text()).slice(0, 200_000);
    const pickMeta = (prop: string) => {
      const m = html.match(
        new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i')
      );
      return m ? m[1].trim() : '';
    };
    const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() || '';
    const rawName = (pickMeta('og:title') || titleTag).split(/\s+[|\-–—]\s+/)[0].trim();
    const description = (pickMeta('og:description') || pickMeta('description')).slice(0, 600);
    const image = safeExternalUrl(pickMeta('og:image'));

    return c.json({
      ok: true,
      prefill: {
        name: rawName.slice(0, 100),
        description,
        image,
        owner_url: parsedUrl.toString(),
      },
    });
  } catch {
    return c.json({ error: 'Nepodařilo se načíst údaje ze zadané adresy.' }, 400);
  }
});

// ===================================================
// Create Property + First Offer (with R2 photo uploads)
// ===================================================
async function handleCreatePropertyOffer(c: Context<{ Bindings: CloudflareEnv }>) {
  const contentType = c.req.header('content-type') || '';
  let fields: Record<string, string> = {};
  const uploadedImageUrls: string[] = [];

  if (contentType.includes('multipart/form-data')) {
    const formData = await c.req.formData();
    const files: File[] = [];
    for (const [k, v] of formData.entries()) {
      if (v instanceof File) {
        if (k === 'images' && v.size > 0) files.push(v);
      } else {
        fields[k] = String(v);
      }
    }
    if (files.length > 6) {
      return c.json({ error: 'Nahrát můžete maximálně 6 fotografií.' }, 400);
    }
    for (const file of files) {
      try {
        const prepared = await validateAndPrepareR2Image(file);
        await c.env.UPLOADS.put(prepared.key, prepared.bytes, {
          httpMetadata: { contentType: prepared.contentType },
        });
        uploadedImageUrls.push(`/uploads/${prepared.key}`);
      } catch (err) {
        return c.json({ error: (err as Error).message }, 400);
      }
    }
  } else {
    const json = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    for (const [k, v] of Object.entries(json)) {
      fields[k] = typeof v === 'string' ? v : JSON.stringify(v);
    }
  }

  const privateName = (fields.private_name || fields.name || '').trim().slice(0, 120);
  const publicTitle = (fields.public_title || privateName).trim().slice(0, 140);
  const propertyType = (fields.property_type || 'Chalupa').trim();
  const region = (fields.region || '').trim();
  const city = (fields.city || '').trim();
  const address = (fields.private_address || fields.address || city).trim().slice(0, 200);
  const description = (fields.description || '').trim().slice(0, 2000);
  const capacity = Math.max(1, Math.min(80, Math.round(Number(fields.capacity || 4))));
  const dateFrom = (fields.date_from || '').trim().slice(0, 10);
  const dateTo = (fields.date_to || '').trim().slice(0, 10);
  const nights = diffIsoDays(dateFrom, dateTo);
  const originalPrice = Math.round(Number(fields.original_price || 0));
  const discountPrice = Math.round(Number(fields.discount_price || 0));
  const ownerName = (fields.owner_name || '').trim().slice(0, 100);
  const ownerEmail = (fields.owner_email || '').trim().toLowerCase().slice(0, 120);
  const ownerPhone = (fields.owner_phone || '').trim().slice(0, 30);
  const ownerUrl = safeExternalUrl(fields.owner_url);

  if (privateName.length < 2 || !region || !city || !ownerEmail.includes('@') || ownerName.length < 2) {
    return c.json({ error: 'Vyplňte název objektu, region, obec a kontaktní údaje majitele.' }, 400);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(dateTo) || nights < 2) {
    return c.json({ error: 'Minimální délka pobytu jsou 2 noci.' }, 400);
  }
  if (originalPrice < 1000 || discountPrice < 500 || discountPrice > Math.round(originalPrice * 0.8)) {
    return c.json({ error: 'Last minute cena musí mít slevu alespoň 20 %.' }, 400);
  }

  const moodTags = safeJsonParseArray(fields.mood_tags);
  const amenities = safeJsonParseArray(fields.amenities);
  const externalImages = safeJsonParseArray(fields.image_urls)
    .map((u) => safeExternalUrl(u))
    .filter(Boolean);
  const allImages = [...uploadedImageUrls, ...externalImages].slice(0, 8);

  const propSlug = `${slugifyBase(privateName) || 'objekt'}-${randomHex(3)}`;
  const offerSlug = `${slugifyBase(publicTitle) || 'pobyt'}-${dateFrom}-${randomHex(3)}`;
  const ownerToken = randomHex(20);
  const icalExportToken = randomHex(16);
  const manageToken = randomHex(18);
  const nightPrice = Math.max(800, Math.round(originalPrice / nights));

  const propRes = await c.env.DB.prepare(
    `INSERT INTO properties (
      slug, name, public_title, property_type, region, city, address, description,
      capacity, default_night_price, mood_tags, amenities, images_json,
      owner_name, owner_email, owner_phone, owner_url, booking_mode,
      ical_export_token, owner_token
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'instant', ?, ?)`
  )
    .bind(
      propSlug,
      privateName,
      publicTitle,
      propertyType,
      region,
      city,
      address,
      description,
      capacity,
      nightPrice,
      JSON.stringify(moodTags),
      JSON.stringify(amenities),
      JSON.stringify(allImages),
      ownerName,
      ownerEmail,
      ownerPhone,
      ownerUrl,
      icalExportToken,
      ownerToken
    )
    .run();

  const propertyId = Number(propRes.meta.last_row_id);

  await c.env.DB.prepare(
    `INSERT INTO offers (
      property_id, slug, public_title, private_name, private_address, property_type,
      region, city, mood_tags, amenities, date_from, date_to, nights, capacity,
      original_price, discount_price, pricing_mode, booking_mode, description,
      owner_name, owner_email, owner_phone, owner_url, manage_token, images_json, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'fixed', 'instant', ?, ?, ?, ?, ?, ?, ?, 'active')`
  )
    .bind(
      propertyId,
      offerSlug,
      publicTitle,
      privateName,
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
      description,
      ownerName,
      ownerEmail,
      ownerPhone,
      ownerUrl,
      manageToken,
      JSON.stringify(allImages)
    )
    .run();

  await sendCloudflareEmail(c.env, {
    to: ownerEmail,
    subject: `Objekt ${privateName} je online na zain.cz`,
    body: `Dobrý den ${ownerName},\n\nváš objekt ${privateName} a první termín byly zveřejněny. Spravovat kalendář a další volná okna můžete kdykoliv ve svém portálu majitele.`,
    actionUrl: `/majitel?token=${ownerToken}`,
    actionLabel: 'Otevřít portál majitele',
  });

  return c.json(
    {
      ok: true,
      property_id: propertyId,
      offer_slug: offerSlug,
      owner_token: ownerToken,
      manage_token: manageToken,
      owner_portal_url: `/majitel?token=${ownerToken}`,
      images: allImages,
    },
    201
  );
}

app.post('/api/properties', handleCreatePropertyOffer);
app.post('/api/offers', handleCreatePropertyOffer);

// ===================================================
// Reservations, Payments, Receipts, Waitlist, Alerts
// ===================================================
app.post('/api/offers/:slug/reserve', async (c) => {
  const slug = c.req.param('slug').trim();
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const guestName = String(body.guest_name || '').trim().slice(0, 100);
  const guestEmail = String(body.guest_email || '').trim().toLowerCase().slice(0, 120);
  const guestPhone = String(body.guest_phone || '').trim().slice(0, 30);
  const guestsCount = Math.max(1, Math.round(Number(body.guests_count || 2)));
  const note = String(body.note || '').trim().slice(0, 500);

  if (guestName.length < 2 || !guestEmail.includes('@') || guestPhone.length < 7) {
    return c.json({ error: 'Vyplňte jméno, platný e-mail a telefon.' }, 400);
  }

  const offer = await c.env.DB.prepare(`SELECT * FROM offers WHERE slug = ?`)
    .bind(slug)
    .first<Record<string, unknown>>();
  if (!offer) return c.json({ error: 'Nabídka nebyla nalezena.' }, 404);
  if (String(offer.status) !== 'active') {
    return c.json({ error: 'Tento termín už není volný.' }, 409);
  }

  const stayFrom =
    typeof body.date_from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date_from.slice(0, 10))
      ? body.date_from.slice(0, 10)
      : String(offer.date_from);
  const stayTo =
    typeof body.date_to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date_to.slice(0, 10))
      ? body.date_to.slice(0, 10)
      : String(offer.date_to);
  const stayNights = Math.max(2, diffIsoDays(stayFrom, stayTo));

  if (offer.property_id) {
    const blocks = (
      await c.env.DB.prepare(
        `SELECT date_from, date_to FROM property_blocked_dates WHERE property_id = ?`
      )
        .bind(Number(offer.property_id))
        .all<{ date_from: string; date_to: string }>()
    ).results || [];
    if (blocks.some((b) => rangesOverlap(b.date_from, b.date_to, stayFrom, stayTo))) {
      return c.json({ error: 'Vybraný termín koliduje s obsazenými dny v kalendáři.' }, 409);
    }
  }

  const baseNights = Math.max(1, Number(offer.nights || 2));
  const totalPrice =
    stayNights === baseNights
      ? Number(offer.discount_price)
      : Math.max(1000, Math.round((Number(offer.discount_price) / baseNights) * stayNights));
  const depositAmount = calculateDeposit(totalPrice);
  const remainingAmount = Math.max(0, totalPrice - depositAmount);

  const guestToken = randomHex(20);
  const ownerToken = randomHex(20);
  const vs = `${new Date().getFullYear().toString().slice(-2)}${String(Date.now()).slice(-7)}`;
  const paymentExpiresAt = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();

  // Atomically mark offer checking only if still active
  const lockResult = await c.env.DB.prepare(
    `UPDATE offers SET status = 'checking' WHERE id = ? AND status = 'active'`
  )
    .bind(Number(offer.id))
    .run();
  if (!lockResult.meta.changes) {
    return c.json({ error: 'Tento termín si právě zarezervoval někdo jiný.' }, 409);
  }

  await c.env.DB.prepare(
    `INSERT INTO reservations (
      offer_id, guest_name, guest_email, guest_phone, guests_count, booking_mode, note,
      stay_date_from, stay_date_to, stay_nights, total_price, deposit_amount, remaining_amount,
      variable_symbol, owner_token, guest_token, status, payment_expires_at
    ) VALUES (?, ?, ?, ?, ?, 'instant', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting_payment', ?)`
  )
    .bind(
      Number(offer.id),
      guestName,
      guestEmail,
      guestPhone,
      guestsCount,
      note,
      stayFrom,
      stayTo,
      stayNights,
      totalPrice,
      depositAmount,
      remainingAmount,
      vs,
      ownerToken,
      guestToken,
      paymentExpiresAt
    )
    .run();

  await sendCloudflareEmail(c.env, {
    to: guestEmail,
    subject: `Dokončete rezervaci: ${String(offer.public_title)}`,
    body: `Dobrý den ${guestName},\n\ntermín ${stayFrom} až ${stayTo} jsme vám dočasně podrželi. Uhradíte rezervační zálohu ${depositAmount.toLocaleString('cs-CZ')} Kč přes QR kód (VS ${vs}) a termín se závazně potvrdí.`,
    actionUrl: `/platba?token=${guestToken}`,
    actionLabel: 'Zobrazit QR platbu',
  });

  return c.json(
    {
      ok: true,
      guest_token: guestToken,
      payment_url: `/platba?token=${guestToken}`,
      status: 'waiting_payment',
    },
    201
  );
});

app.get('/api/payment/:guestToken', async (c) => {
  const token = c.req.param('guestToken').trim();
  const row = await c.env.DB.prepare(
    `SELECT r.*, o.public_title, o.private_name, o.private_address, o.region, o.city,
            o.date_from, o.date_to, o.nights, o.owner_name, o.owner_email, o.owner_phone, o.owner_url, o.images_json,
            p.checkin_time, p.checkout_time
     FROM reservations r
     JOIN offers o ON o.id = r.offer_id
     LEFT JOIN properties p ON p.id = o.property_id
     WHERE r.guest_token = ?`
  )
    .bind(token)
    .first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'Odkaz na rezervaci nebyl nalezen.' }, 404);

  const bank = getPublicBankConfig(c.env);
  const isUnlocked = row.status === 'paid' || row.status === 'confirmed';
  const vs = row.variable_symbol ? String(row.variable_symbol) : '';
  const spdPayload =
    vs && Number(row.deposit_amount) > 0
      ? buildSpdPayload({
          iban: bank.iban,
          amount: Number(row.deposit_amount),
          variableSymbol: vs,
          message: `ZAIN.CZ REZERVACE ${vs}`,
        })
      : null;

  return c.json({
    reservation: {
      id: Number(row.id),
      status: String(row.status),
      booking_mode: String(row.booking_mode || 'instant'),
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
      bank_account_cz: bank.accountCz,
      bank_iban: bank.iban,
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

app.post('/api/payment/:guestToken/cancel', async (c) => {
  const token = c.req.param('guestToken').trim();
  const row = await c.env.DB.prepare(
    `SELECT r.id, r.status, r.offer_id FROM reservations r WHERE r.guest_token = ?`
  )
    .bind(token)
    .first<{ id: number; status: string; offer_id: number }>();
  if (!row) return c.json({ error: 'Rezervace nebyla nalezena.' }, 404);
  if (row.status === 'paid' || row.status === 'confirmed') {
    return c.json({ error: 'Uhrazenou rezervaci nelze zrušit jedním klikem.' }, 409);
  }
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE reservations SET status = 'cancelled' WHERE id = ?`).bind(row.id),
    c.env.DB.prepare(`UPDATE offers SET status = 'active' WHERE id = ? AND status = 'checking'`).bind(
      row.offer_id
    ),
  ]);
  return c.json({
    ok: true,
    status: 'cancelled',
    message: 'Rezervaci jsme zrušili a termín okamžitě uvolnili zpět do katalogu.',
  });
});

app.get('/api/receipt/:guestToken', async (c) => {
  const token = c.req.param('guestToken').trim();
  const row = await c.env.DB.prepare(
    `SELECT r.*, o.public_title, o.private_name, o.private_address, o.region, o.city,
            o.date_from, o.date_to, o.nights, o.owner_name, o.owner_email, o.owner_phone,
            p.checkin_time, p.checkout_time
     FROM reservations r
     JOIN offers o ON o.id = r.offer_id
     LEFT JOIN properties p ON p.id = o.property_id
     WHERE r.guest_token = ? AND r.status IN ('confirmed', 'paid')`
  )
    .bind(token)
    .first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'Potvrzení je dostupné až po úhradě rezervační zálohy.' }, 404);

  const bank = getPublicBankConfig(c.env);
  return c.json({
    receipt: {
      receipt_number: `ZAIN-${new Date(String(row.paid_at || row.created_at)).getFullYear()}-${String(row.id).padStart(5, '0')}`,
      issued_at: String(row.paid_at || row.created_at),
      supplier_name: bank.companyName,
      supplier_ico: bank.companyIco,
      vat_note: bank.vatNote,
      bank_account_cz: bank.accountCz,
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

app.post('/api/offers/:slug/waitlist', async (c) => {
  const slug = c.req.param('slug').trim();
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const offer = await c.env.DB.prepare(`SELECT id FROM offers WHERE slug = ?`)
    .bind(slug)
    .first<{ id: number }>();
  if (!offer) return c.json({ error: 'Nabídka nebyla nalezena.' }, 404);
  const name = String(body.guest_name || '').trim().slice(0, 100);
  const email = String(body.guest_email || '').trim().toLowerCase().slice(0, 120);
  const phone = String(body.guest_phone || '').trim().slice(0, 30);
  if (name.length < 2 || !email.includes('@')) {
    return c.json({ error: 'Vyplňte jméno a platný e-mail.' }, 400);
  }
  await c.env.DB.prepare(
    `INSERT INTO waitlist (offer_id, guest_name, guest_email, guest_phone) VALUES (?, ?, ?, ?)`
  )
    .bind(offer.id, name, email, phone)
    .run();
  return c.json({ ok: true, message: 'Dáme vám vědět, pokud se termín uvolní.' }, 201);
});

app.post('/api/alerts', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const email = String(body.email || '').trim().toLowerCase().slice(0, 120);
  const phone = String(body.phone || '').trim().slice(0, 30);
  const region = String(body.region || '').trim().slice(0, 80);
  const moodTag = String(body.mood_tag || '').trim().slice(0, 80);
  const maxPrice = body.max_price ? Math.max(0, Math.round(Number(body.max_price))) : null;
  if (!email.includes('@')) return c.json({ error: 'Zadejte platný e-mail.' }, 400);

  await c.env.DB.prepare(
    `INSERT INTO alerts (email, phone, region, mood_tag, max_price) VALUES (?, ?, ?, ?, ?)`
  )
    .bind(email, phone, region, moodTag, maxPrice)
    .run();
  return c.json({ ok: true, message: 'Hlídací pes je aktivní.' }, 201);
});

// Mount Reverse Demand Marketplace & Owner/Admin routers
app.route('/', demandRoutes);
app.route('/', ownerAdminRoutes);

// ===================================================
// Static Assets SPA Fallback (Cloudflare Workers Assets)
// ===================================================
app.all('*', async (c) => {
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: 'API endpoint nebyl nalezen.' }, 404);
  }
  if (c.env.ASSETS) {
    const assetReq = c.req.raw as unknown as Parameters<Fetcher['fetch']>[0];
    return (await c.env.ASSETS.fetch(assetReq)) as unknown as Response;
  }
  return c.text('Static assets binding (ASSETS) not configured.', 404);
});

// ===================================================
// Scheduled Cron Trigger (every 15 min on Cloudflare Free)
// ===================================================
async function runScheduledCleanup(env: CloudflareEnv): Promise<void> {
  const nowIso = new Date().toISOString();
  const expiredPayments = (
    await env.DB.prepare(
      `SELECT id, offer_id FROM reservations
       WHERE status = 'waiting_payment' AND payment_expires_at IS NOT NULL AND payment_expires_at < ?`
    )
      .bind(nowIso)
      .all<{ id: number; offer_id: number }>()
  ).results || [];

  for (const r of expiredPayments) {
    await env.DB.batch([
      env.DB.prepare(`UPDATE reservations SET status = 'expired_payment' WHERE id = ?`).bind(r.id),
      env.DB.prepare(`UPDATE offers SET status = 'active' WHERE id = ? AND status = 'checking'`).bind(
        r.offer_id
      ),
    ]);
  }

  const todayIso = nowIso.slice(0, 10);
  await env.DB.prepare(
    `UPDATE offers SET status = 'expired' WHERE status = 'active' AND date_to < ?`
  )
    .bind(todayIso)
    .run();
}

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: CloudflareEnv, ctx: ExecutionContext) {
    ctx.waitUntil(runScheduledCleanup(env));
  },
};
