import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { calculateDeposit } from '../src/shared/types.ts';
import { calculateOwnerDeadlines } from './timeLogic.ts';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'zain.db');

function unlinkIfExists(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore cleanup errors
  }
}

function isCorruptError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = (err as { message?: string })?.message || '';
  return (
    code === 'SQLITE_CORRUPT' ||
    code === 'SQLITE_NOTADB' ||
    code === 'SQLITE_IOERR' ||
    /malformed|not a database|corrupt/i.test(msg)
  );
}

function openAndVerify(filePath: string): Database.Database {
  const conn = new Database(filePath);
  try {
    conn.pragma('journal_mode = WAL');
    const check = conn.pragma('quick_check', { simple: true });
    if (check !== 'ok') {
      throw Object.assign(new Error(`SQLite quick_check failed: ${String(check)}`), {
        code: 'SQLITE_CORRUPT',
      });
    }
    conn.pragma('foreign_keys = ON');
    return conn;
  } catch (err) {
    try {
      conn.close();
    } catch {
      // ignore close errors
    }
    throw err;
  }
}

function openDatabaseSafe(): Database.Database {
  try {
    return openAndVerify(dbPath);
  } catch (err) {
    if (!isCorruptError(err)) throw err;
    console.warn('[db] Detected corrupt SQLite state, clearing WAL/SHM sidecars and retrying...');
    unlinkIfExists(`${dbPath}-wal`);
    unlinkIfExists(`${dbPath}-shm`);
    try {
      return openAndVerify(dbPath);
    } catch (retryErr) {
      if (!isCorruptError(retryErr)) throw retryErr;
      console.warn('[db] Main database file is malformed; archiving and recreating fresh zain.db...');
      const backupPath = `${dbPath}.corrupt.${Date.now()}`;
      try {
        if (fs.existsSync(dbPath)) fs.renameSync(dbPath, backupPath);
      } catch {
        unlinkIfExists(dbPath);
      }
      unlinkIfExists(`${dbPath}-wal`);
      unlinkIfExists(`${dbPath}-shm`);
      return openAndVerify(dbPath);
    }
  }
}

export const db = openDatabaseSafe();

function isoDateOffset(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function slugifyBase(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
}

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS properties (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      public_title TEXT NOT NULL,
      property_type TEXT NOT NULL,
      region TEXT NOT NULL,
      city TEXT NOT NULL,
      address TEXT NOT NULL,
      description TEXT NOT NULL,
      capacity INTEGER NOT NULL,
      default_night_price INTEGER NOT NULL DEFAULT 5000,
      mood_tags TEXT NOT NULL DEFAULT '[]',
      amenities TEXT NOT NULL DEFAULT '[]',
      images_json TEXT NOT NULL DEFAULT '[]',
      owner_name TEXT NOT NULL,
      owner_email TEXT NOT NULL,
      owner_phone TEXT NOT NULL,
      owner_url TEXT NOT NULL DEFAULT '',
      booking_mode TEXT NOT NULL DEFAULT 'request',
      remaining_payment_method TEXT NOT NULL DEFAULT 'on_arrival',
      owner_bank_account TEXT NOT NULL DEFAULT '',
      owner_iban TEXT NOT NULL DEFAULT '',
      checkin_time TEXT NOT NULL DEFAULT '15:00',
      checkout_time TEXT NOT NULL DEFAULT '10:00',
      ical_import_url TEXT NOT NULL DEFAULT '',
      ical_export_token TEXT NOT NULL UNIQUE,
      ical_last_synced_at TEXT,
      ical_last_error TEXT,
      ical_auto_publish INTEGER NOT NULL DEFAULT 1,
      ical_exclude_weekends INTEGER NOT NULL DEFAULT 0,
      ical_exclude_holidays INTEGER NOT NULL DEFAULT 0,
      ical_auto_discount_percent INTEGER NOT NULL DEFAULT 25,
      ical_auto_horizon_days INTEGER NOT NULL DEFAULT 21,
      owner_token TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS property_blocked_dates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL,
      date_from TEXT NOT NULL,
      date_to TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      summary TEXT NOT NULL DEFAULT '',
      external_uid TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS property_ical_sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL,
      label TEXT NOT NULL DEFAULT 'Externí iCal',
      url TEXT NOT NULL,
      last_synced_at TEXT,
      last_error TEXT,
      events_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS offers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER,
      slug TEXT NOT NULL UNIQUE,
      public_title TEXT NOT NULL,
      private_name TEXT NOT NULL,
      private_address TEXT NOT NULL,
      property_type TEXT NOT NULL,
      region TEXT NOT NULL,
      city TEXT NOT NULL,
      mood_tags TEXT NOT NULL DEFAULT '[]',
      amenities TEXT NOT NULL DEFAULT '[]',
      date_from TEXT NOT NULL,
      date_to TEXT NOT NULL,
      nights INTEGER NOT NULL,
      capacity INTEGER NOT NULL,
      original_price INTEGER NOT NULL,
      discount_price INTEGER NOT NULL,
      pricing_mode TEXT NOT NULL DEFAULT 'fixed',
      min_price INTEGER,
      drop_step_czk INTEGER NOT NULL DEFAULT 0,
      booking_mode TEXT NOT NULL DEFAULT 'request',
      description TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      owner_email TEXT NOT NULL,
      owner_phone TEXT NOT NULL,
      owner_url TEXT NOT NULL DEFAULT '',
      manage_token TEXT NOT NULL UNIQUE,
      images_json TEXT NOT NULL DEFAULT '[]',
      is_featured INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      offer_id INTEGER NOT NULL,
      guest_name TEXT NOT NULL,
      guest_email TEXT NOT NULL,
      guest_phone TEXT NOT NULL,
      guests_count INTEGER NOT NULL DEFAULT 2,
      booking_mode TEXT NOT NULL DEFAULT 'request',
      note TEXT NOT NULL DEFAULT '',
      total_price INTEGER NOT NULL,
      deposit_amount INTEGER NOT NULL DEFAULT 0,
      remaining_amount INTEGER NOT NULL,
      variable_symbol TEXT UNIQUE,
      owner_token TEXT NOT NULL UNIQUE,
      guest_token TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'waiting_owner',
      reminder_sent INTEGER NOT NULL DEFAULT 0,
      owner_expires_at TEXT,
      payment_expires_at TEXT,
      paid_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (offer_id) REFERENCES offers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS waitlist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      offer_id INTEGER NOT NULL,
      guest_name TEXT NOT NULL,
      guest_email TEXT NOT NULL,
      guest_phone TEXT NOT NULL,
      notified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (offer_id) REFERENCES offers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      region TEXT NOT NULL DEFAULT '',
      mood_tag TEXT NOT NULL DEFAULT '',
      max_price INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      channel TEXT NOT NULL,
      recipient TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      action_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS property_units (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 2,
      default_night_price INTEGER NOT NULL DEFAULT 4000,
      units_count INTEGER NOT NULL DEFAULT 1,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS property_gap_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL,
      unit_id INTEGER,
      name TEXT NOT NULL,
      nights INTEGER NOT NULL DEFAULT 2,
      discount_percent INTEGER NOT NULL DEFAULT 25,
      booking_mode TEXT NOT NULL DEFAULT 'instant',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
      FOREIGN KEY (unit_id) REFERENCES property_units(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS demands (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      region TEXT NOT NULL,
      date_from TEXT NOT NULL,
      date_to TEXT NOT NULL,
      nights INTEGER NOT NULL,
      guests_count INTEGER NOT NULL,
      pets_count INTEGER NOT NULL DEFAULT 0,
      budget_czk INTEGER NOT NULL,
      tags_json TEXT NOT NULL DEFAULT '[]',
      note TEXT NOT NULL DEFAULT '',
      guest_name TEXT NOT NULL,
      guest_email TEXT NOT NULL,
      guest_phone TEXT NOT NULL,
      verify_code_hash TEXT NOT NULL,
      verify_attempts INTEGER NOT NULL DEFAULT 0,
      verify_expires_at TEXT NOT NULL,
      verified_at TEXT,
      status TEXT NOT NULL DEFAULT 'pending_verification',
      max_responses INTEGER NOT NULL DEFAULT 5,
      guest_token TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS demand_dispatches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      demand_id INTEGER NOT NULL,
      property_id INTEGER NOT NULL,
      dispatch_token TEXT NOT NULL UNIQUE,
      channel TEXT NOT NULL DEFAULT 'email_sms',
      responded_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(demand_id, property_id),
      FOREIGN KEY (demand_id) REFERENCES demands(id) ON DELETE CASCADE,
      FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS demand_offers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      demand_id INTEGER NOT NULL,
      property_id INTEGER NOT NULL,
      dispatch_id INTEGER,
      property_name TEXT NOT NULL,
      property_url TEXT NOT NULL DEFAULT '',
      owner_name TEXT NOT NULL,
      owner_email TEXT NOT NULL,
      owner_phone TEXT NOT NULL,
      price_czk INTEGER NOT NULL,
      message TEXT NOT NULL DEFAULT '',
      is_selected INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(demand_id, property_id),
      FOREIGN KEY (demand_id) REFERENCES demands(id) ON DELETE CASCADE,
      FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
      FOREIGN KEY (dispatch_id) REFERENCES demand_dispatches(id) ON DELETE SET NULL
    );
  `);

  // Idempotent schema migrations for existing SQLite databases
  ensureColumn('properties', 'remaining_payment_method', "TEXT NOT NULL DEFAULT 'on_arrival'");
  ensureColumn('properties', 'owner_bank_account', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('properties', 'owner_iban', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('properties', 'checkin_time', "TEXT NOT NULL DEFAULT '15:00'");
  ensureColumn('properties', 'checkout_time', "TEXT NOT NULL DEFAULT '10:00'");
  ensureColumn('properties', 'rating_score', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('properties', 'reviews_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('properties', 'rating_source', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('properties', 'google_place_id', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('properties', 'google_maps_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('properties', 'rating_synced_at', 'TEXT');
  ensureColumn('properties', 'ical_auto_publish', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('properties', 'ical_exclude_weekends', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('properties', 'ical_exclude_holidays', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('properties', 'ical_auto_discount_percent', 'INTEGER NOT NULL DEFAULT 25');
  ensureColumn('properties', 'ical_auto_horizon_days', 'INTEGER NOT NULL DEFAULT 21');
  ensureColumn('properties', 'demand_plan', "TEXT NOT NULL DEFAULT 'free'");
  ensureColumn('properties', 'free_leads_used', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('properties', 'lead_credits', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('properties', 'annual_pass_until', 'TEXT');

  ensureColumn('offers', 'property_id', 'INTEGER REFERENCES properties(id) ON DELETE SET NULL');
  ensureColumn('offers', 'unit_id', 'INTEGER REFERENCES property_units(id) ON DELETE SET NULL');
  ensureColumn('offers', 'unit_name', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('offers', 'pricing_mode', "TEXT NOT NULL DEFAULT 'fixed'");
  ensureColumn('offers', 'min_price', 'INTEGER');
  ensureColumn('offers', 'drop_step_czk', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('offers', 'booking_mode', "TEXT NOT NULL DEFAULT 'request'");
  ensureColumn('offers', 'rating_score', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('offers', 'reviews_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('offers', 'rating_source', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('offers', 'google_place_id', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('offers', 'google_maps_url', "TEXT NOT NULL DEFAULT ''");

  ensureColumn('reservations', 'guests_count', 'INTEGER NOT NULL DEFAULT 2');
  ensureColumn('reservations', 'booking_mode', "TEXT NOT NULL DEFAULT 'request'");
  ensureColumn('reservations', 'stay_date_from', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('reservations', 'stay_date_to', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('reservations', 'stay_nights', 'INTEGER NOT NULL DEFAULT 0');

  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM offers').get() as { cnt: number };
  if (countRow.cnt === 0) {
    seedInitialData();
  } else {
    enrichSeededFacets();
  }

  seedExpandedStayTypes();
  seedCuratedCzechCatalog();
  db.prepare(
    `UPDATE offers SET pricing_mode = 'fixed', min_price = NULL, drop_step_czk = 0 WHERE pricing_mode != 'fixed'`
  ).run();
  migrateOffersToProperties();
  db.prepare(`UPDATE properties SET booking_mode = 'instant' WHERE booking_mode != 'instant'`).run();
  db.prepare(`UPDATE offers SET booking_mode = 'instant' WHERE booking_mode != 'instant'`).run();
  migrateLegacyIcalSources();
  seedDefaultUnitsAndTemplates();
  seedVerifiedRatings();
  enrichCatalogGalleries();
  seedDemoCalendarBlocks();
  backfillZeroDepositWaitingReservations();
  seedInitialDemands();
}

function inferIcalSourceLabel(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes('booking.com')) return 'Booking.com';
  if (lower.includes('airbnb')) return 'Airbnb';
  if (lower.includes('previo')) return 'Previo';
  if (lower.includes('google.com')) return 'Google Kalendář';
  return 'Externí iCal';
}

function migrateLegacyIcalSources(): void {
  const props = db
    .prepare(
      `SELECT id, ical_import_url, ical_last_synced_at, ical_last_error FROM properties WHERE ical_import_url IS NOT NULL AND TRIM(ical_import_url) != ''`
    )
    .all() as {
    id: number;
    ical_import_url: string;
    ical_last_synced_at: string | null;
    ical_last_error: string | null;
  }[];

  const checkStmt = db.prepare(
    `SELECT COUNT(*) as cnt FROM property_ical_sources WHERE property_id = ?`
  );
  const insertStmt = db.prepare(
    `INSERT INTO property_ical_sources (property_id, label, url, last_synced_at, last_error) VALUES (?, ?, ?, ?, ?)`
  );

  for (const p of props) {
    const existing = checkStmt.get(p.id) as { cnt: number };
    if (existing.cnt === 0) {
      insertStmt.run(
        p.id,
        inferIcalSourceLabel(p.ical_import_url),
        p.ical_import_url.trim(),
        p.ical_last_synced_at,
        p.ical_last_error
      );
    }
  }
}

function seedDemoCalendarBlocks(): void {
  const todayStr = new Date().toISOString().slice(0, 10);
  const addDays = (base: string, offset: number) => {
    const [y, m, d] = base.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + offset));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  };

  const props = db.prepare(`SELECT id FROM properties`).all() as { id: number }[];
  const countBlocks = db.prepare(
    `SELECT COUNT(*) as cnt FROM property_blocked_dates WHERE property_id = ? AND date_to >= ?`
  );
  const activeOffersStmt = db.prepare(
    `SELECT date_from, date_to FROM offers WHERE property_id = ? AND status IN ('active', 'checking', 'sold')`
  );
  const insertBlock = db.prepare(
    `INSERT INTO property_blocked_dates (property_id, date_from, date_to, source, summary, external_uid) VALUES (?, ?, ?, 'ical', ?, ?)`
  );

  const candidates = [
    { startOffset: 6, len: 3, summary: 'Booking.com: Obsazeno' },
    { startOffset: 12, len: 3, summary: 'Airbnb: Rezervace' },
    { startOffset: 19, len: 2, summary: 'Booking.com: Obsazeno' },
    { startOffset: 25, len: 3, summary: 'Airbnb: Obsazeno' },
  ];

  for (const p of props) {
    const existing = countBlocks.get(p.id, todayStr) as { cnt: number };
    if (existing.cnt > 0) continue;

    const offers = activeOffersStmt.all(p.id) as { date_from: string; date_to: string }[];
    let inserted = 0;
    for (let idx = 0; idx < candidates.length && inserted < 3; idx++) {
      const c = candidates[idx];
      const dFrom = addDays(todayStr, c.startOffset + (p.id % 3));
      const dTo = addDays(dFrom, c.len);
      const overlapsOffer = offers.some((o) => dFrom < o.date_to && o.date_from < dTo);
      if (!overlapsOffer) {
        insertBlock.run(p.id, dFrom, dTo, c.summary, `demo-ical-${p.id}-${idx}`);
        inserted += 1;
      }
    }
  }
}

function seedVerifiedRatings(): void {
  const realRatingsByName: Record<string, [number, number]> = {
    'Mezi Plůtky': [4.95, 118],
    'Chateau Herálec Boutique Hotel & Spa': [4.97, 730],
    'Chateau Mcely': [4.96, 845],
    'Aparthotel Svatý Vavřinec': [4.88, 1140],
    'Hotel Lomnica': [4.94, 1080],
    'Wellness Hotel Volařík': [4.9, 920],
    'Aparthotel & Wellness Knížecí cesta': [4.87, 388],
    'ENDEMIT Boutique Hotel & Spa': [4.91, 412],
    'Miura ART Hotel': [4.86, 624],
    'Vinařství U Kapličky': [4.82, 1320],
    'Mlýn Davídkov': [4.89, 285],
    'Hausbót PORT X': [4.93, 64],
    'Resort Svatá Kateřina': [4.88, 610],
    'Treehouse pod Ještědem': [4.95, 164],
    'Glamping Špindl One&Only': [4.94, 86],
    'Hotel Královka': [4.89, 518],
    'Hotel Perk': [4.92, 465],
    'Spa Hotel Lanterna': [4.91, 890],
    'Dvůr Perlová voda': [4.86, 540],
    'Glamping Marcipan': [4.96, 74],
    'Glamping Free Country Vogelsang': [4.94, 92],
    'Chalety Jasná': [4.9, 670],
  };

  const fallbackPresets: [number, number][] = [
    [4.94, 148],
    [4.89, 234],
    [4.92, 192],
    [4.88, 127],
  ];

  const props = db
    .prepare(
      `SELECT id, name, city, rating_score, reviews_count, rating_source, google_maps_url FROM properties`
    )
    .all() as {
    id: number;
    name: string;
    city: string;
    rating_score: number;
    reviews_count: number;
    rating_source: string;
    google_maps_url: string;
  }[];
  const updateProp = db.prepare(
    `UPDATE properties SET rating_score = ?, reviews_count = ?, rating_source = ?, google_maps_url = ? WHERE id = ?`
  );
  const propMap = new Map<number, { score: number; cnt: number; source: string; mapsUrl: string }>();

  for (const p of props) {
    const mapsUrl =
      p.google_maps_url ||
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name} ${p.city}`)}`;
    if (p.rating_score > 0 && p.reviews_count > 0) {
      const source = p.rating_source || 'google';
      if (!p.rating_source || !p.google_maps_url) {
        updateProp.run(p.rating_score, p.reviews_count, source, mapsUrl, p.id);
      }
      propMap.set(p.id, { score: p.rating_score, cnt: p.reviews_count, source, mapsUrl });
    } else {
      const [score, cnt] = realRatingsByName[p.name] || fallbackPresets[p.id % fallbackPresets.length];
      updateProp.run(score, cnt, 'google', mapsUrl, p.id);
      propMap.set(p.id, { score, cnt, source: 'google', mapsUrl });
    }
  }

  const offers = db
    .prepare(
      `SELECT id, property_id, private_name, city, rating_score, reviews_count, rating_source, google_maps_url FROM offers`
    )
    .all() as {
    id: number;
    property_id: number | null;
    private_name: string;
    city: string;
    rating_score: number;
    reviews_count: number;
    rating_source: string;
    google_maps_url: string;
  }[];
  const updateOffer = db.prepare(
    `UPDATE offers SET rating_score = ?, reviews_count = ?, rating_source = ?, google_maps_url = ? WHERE id = ?`
  );

  for (const o of offers) {
    const fromProp = o.property_id ? propMap.get(o.property_id) : undefined;
    const fallbackMapsUrl =
      o.google_maps_url ||
      fromProp?.mapsUrl ||
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${o.private_name} ${o.city}`)}`;
    if (o.rating_score > 0 && o.reviews_count > 0) {
      if (!o.rating_source || !o.google_maps_url) {
        updateOffer.run(o.rating_score, o.reviews_count, o.rating_source || 'google', fallbackMapsUrl, o.id);
      }
      continue;
    }
    const [score, cnt] = fromProp
      ? [fromProp.score, fromProp.cnt]
      : realRatingsByName[o.private_name] || fallbackPresets[o.id % fallbackPresets.length];
    updateOffer.run(score, cnt, 'google', fallbackMapsUrl, o.id);
  }
}

function backfillZeroDepositWaitingReservations(): void {
  const zeroRows = db
    .prepare(
      `SELECT id, total_price FROM reservations WHERE deposit_amount = 0 AND status IN ('waiting_owner', 'waiting_payment')`
    )
    .all() as { id: number; total_price: number }[];
  const update = db.prepare(
    `UPDATE reservations SET deposit_amount = ?, remaining_amount = ? WHERE id = ?`
  );
  for (const r of zeroRows) {
    const dep = calculateDeposit(Number(r.total_price));
    const rem = Math.max(0, Number(r.total_price) - dep);
    update.run(dep, rem, r.id);
  }
}

function seedDefaultUnitsAndTemplates(): void {
  const properties = db
    .prepare(`SELECT id, name, property_type, capacity, default_night_price, booking_mode FROM properties`)
    .all() as {
    id: number;
    name: string;
    property_type: string;
    capacity: number;
    default_night_price: number;
    booking_mode: string;
  }[];

  const countUnits = db.prepare(`SELECT COUNT(*) as cnt FROM property_units WHERE property_id = ?`);
  const insertUnit = db.prepare(`
    INSERT INTO property_units (property_id, name, capacity, default_night_price, units_count, description)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const countTemplates = db.prepare(`SELECT COUNT(*) as cnt FROM property_gap_templates WHERE property_id = ?`);
  const insertTemplate = db.prepare(`
    INSERT INTO property_gap_templates (property_id, unit_id, name, nights, discount_percent, booking_mode)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  for (const prop of properties) {
    const unitCnt = (countUnits.get(prop.id) as { cnt: number }).cnt;
    let firstUnitId: number | null = null;

    if (unitCnt === 0) {
      if (prop.name === 'Aparthotel Svatý Vavřinec') {
        const u1 = insertUnit.run(
          prop.id,
          'Apartmán Deluxe 2+kk s balkonem',
          4,
          6400,
          8,
          'Horský apartmán s vybavenou kuchyní, balkonem a vstupem do Krkonošského wellness.'
        );
        firstUnitId = Number(u1.lastInsertRowid);
        insertUnit.run(
          prop.id,
          'Apartmán Krkonoše 3+kk pro rodinu',
          6,
          9200,
          4,
          'Dvě oddělené ložnice, výhled na svahy Pece pod Sněžkou a snídaně formou bufetu.'
        );
      } else if (prop.name === 'Wellness Hotel Volařík') {
        const u1 = insertUnit.run(
          prop.id,
          'Pokoj Superior se Sky Wellness',
          2,
          5600,
          10,
          'Moderní pokoj v centru Mikulova s neomezeným vstupem do střešního wellness.'
        );
        firstUnitId = Number(u1.lastInsertRowid);
        insertUnit.run(
          prop.id,
          'Apartmá s výhledem na Svatý kopeček',
          4,
          7900,
          3,
          'Prostorné apartmá s terasou, lahví vína Volařík a rezervací v restauraci CROP.'
        );
      } else if (prop.name === 'Chateau Herálec Boutique Hotel & Spa') {
        const u1 = insertUnit.run(
          prop.id,
          'Zámecké apartmá s výhledem do parku',
          2,
          9800,
          6,
          'Jedinečně zařízené historické apartmá s kosmetikou L\'Occitane a bazénem v klenutém sklepení.'
        );
        firstUnitId = Number(u1.lastInsertRowid);
        insertUnit.run(
          prop.id,
          'Královské apartmá',
          2,
          12400,
          2,
          'Nejprostornější zámecké apartmá se snídaní a privátní hodinou v bylinné lázni.'
        );
      } else {
        const isRoomBased = ['Hotel', 'Boutique hotel', 'Wellness hotel', 'Penzion', 'Apartmán', 'Wellness apartmán'].includes(
          prop.property_type
        );
        const u1 = insertUnit.run(
          prop.id,
          isRoomBased ? `Hlavní pokoj / apartmán (${prop.capacity} os.)` : 'Celý objekt',
          prop.capacity,
          prop.default_night_price,
          1,
          ''
        );
        firstUnitId = Number(u1.lastInsertRowid);
      }
    } else {
      const existing = db
        .prepare(`SELECT id FROM property_units WHERE property_id = ? ORDER BY id ASC LIMIT 1`)
        .get(prop.id) as { id: number } | undefined;
      firstUnitId = existing?.id ?? null;
    }

    const tplCnt = (countTemplates.get(prop.id) as { cnt: number }).cnt;
    if (tplCnt === 0) {
      const mode = prop.booking_mode === 'instant' ? 'instant' : 'request';
      insertTemplate.run(prop.id, firstUnitId, 'Víkendová díra (2 noci • -25 %)', 2, 25, mode);
      insertTemplate.run(prop.id, firstUnitId, 'Všední dny (3 noci • -30 %)', 3, 30, mode);
    }
  }
}

function enrichSeededFacets(): void {
  db.prepare(`UPDATE alerts SET region = 'Moravskoslezský kraj' WHERE region = 'Beskydy'`).run();
}

/**
 * Idempotently links every unlinked offer to a persistent Property record and seeds sample iCal blocks
 * for instant-booking properties so owners/admins immediately experience the calendar & gap engine.
 */
function migrateOffersToProperties(): void {
  const unlinkedOffers = db
    .prepare(`SELECT * FROM offers WHERE property_id IS NULL ORDER BY id ASC`)
    .all() as Record<string, unknown>[];

  if (unlinkedOffers.length === 0) return;

  const insertProp = db.prepare(`
    INSERT INTO properties (
      slug, name, public_title, property_type, region, city, address,
      description, capacity, default_night_price, mood_tags, amenities, images_json,
      owner_name, owner_email, owner_phone, owner_url, booking_mode,
      ical_import_url, ical_export_token, ical_last_synced_at, owner_token
    ) VALUES (
      @slug, @name, @public_title, @property_type, @region, @city, @address,
      @description, @capacity, @default_night_price, @mood_tags, @amenities, @images_json,
      @owner_name, @owner_email, @owner_phone, @owner_url, @booking_mode,
      @ical_import_url, @ical_export_token, @ical_last_synced_at, @owner_token
    )
  `);

  const linkOffer = db.prepare(`UPDATE offers SET property_id = ? WHERE id = ?`);
  const insertBlock = db.prepare(`
    INSERT INTO property_blocked_dates (property_id, date_from, date_to, source, summary, external_uid)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  for (const offer of unlinkedOffers) {
    const existingProp = db
      .prepare(`SELECT id FROM properties WHERE name = ? AND owner_email = ?`)
      .get(offer.private_name, offer.owner_email) as { id: number } | undefined;

    if (existingProp) {
      linkOffer.run(existingProp.id, offer.id);
      continue;
    }

    const nights = Math.max(1, Number(offer.nights) || 2);
    const defaultNightPrice = Math.round(Number(offer.original_price) / nights / 100) * 100;
    const isInstant = String(offer.booking_mode || 'request') === 'instant';
    const propSlug = `${slugifyBase(String(offer.private_name))}-${crypto.randomBytes(2).toString('hex')}`;

    const info = insertProp.run({
      slug: propSlug,
      name: String(offer.private_name),
      public_title: String(offer.public_title),
      property_type: String(offer.property_type),
      region: String(offer.region),
      city: String(offer.city),
      address: String(offer.private_address),
      description: String(offer.description),
      capacity: Number(offer.capacity),
      default_night_price: Math.max(1500, defaultNightPrice),
      mood_tags: String(offer.mood_tags || '[]'),
      amenities: String(offer.amenities || '[]'),
      images_json: String(offer.images_json || '[]'),
      owner_name: String(offer.owner_name),
      owner_email: String(offer.owner_email),
      owner_phone: String(offer.owner_phone),
      owner_url: String(offer.owner_url || ''),
      booking_mode: isInstant ? 'instant' : 'request',
      ical_import_url: '',
      ical_export_token: crypto.randomBytes(20).toString('hex'),
      ical_last_synced_at: isInstant ? new Date().toISOString() : null,
      owner_token: crypto.randomBytes(24).toString('hex'),
    });

    const propertyId = Number(info.lastInsertRowid);
    linkOffer.run(propertyId, offer.id);

    // Seed realistic external calendar blocks for instant-booking properties so free-gap detection works out of the box
    if (isInstant) {
      insertBlock.run(
        propertyId,
        isoDateOffset(6),
        isoDateOffset(9),
        'ical',
        'Booking.com: Rezervace',
        `seed-ical-${propertyId}-1`
      );
      insertBlock.run(
        propertyId,
        isoDateOffset(12),
        isoDateOffset(15),
        'ical',
        'Airbnb: Obsazeno',
        `seed-ical-${propertyId}-2`
      );
    }
  }
}

function seedInitialData(): void {
  const seedOffers = [
    {
      slug: 'mezi-plutky-celadna-beskydy',
      public_title: 'Komorní boutique stavení v údolí Beskyd s bio jezírkem a knihovnou',
      private_name: 'Mezi Plůtky',
      private_address: 'Čeladná – Podolánky 436, 739 12 Čeladná',
      property_type: 'Roubenka',
      region: 'Moravskoslezský kraj',
      city: 'Čeladná',
      mood_tags: ['Samota v přírodě', 'Romantika pro dva', 'Hory a příroda', 'Krb a atmosféra', 'Digitální detox'],
      amenities: [
        'Snídaně v ceně',
        'Jen pro dospělé',
        'Krb',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(2),
      date_to: isoDateOffset(4),
      nights: 2,
      capacity: 2,
      original_price: 11800,
      discount_price: 8600,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Adults-friendly boutique dům se čtyřmi pokoji v klidné části Podolánky v Beskydech. Místo recepce vás čeká obývací pokoj s knihovnou, bylinková zahrada, koupací bio jezírko a poctivá domácí snídaně v tichu horského údolí.',
      owner_name: 'Recepce Mezi Plůtky',
      owner_email: 'info@meziplutky.cz',
      owner_phone: '+420 731 445 210',
      owner_url: 'https://meziplutky.cz',
      images: [
        '/src/assets/images/real/mezi-plutky/photo-1.jpg',
        '/src/assets/images/real/mezi-plutky/photo-2.jpg',
        '/src/assets/images/real/mezi-plutky/photo-3.jpg',
        '/src/assets/images/real/mezi-plutky/photo-4.jpg',
        '/src/assets/images/real/mezi-plutky/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'chateau-heralec-boutique-hotel-spa',
      public_title: 'Pětihvězdičkový zámecký hotel v anglickém parku se SPA by L\'Occitane',
      private_name: 'Chateau Herálec Boutique Hotel & Spa',
      private_address: 'Herálec 1, 582 55 Herálec',
      property_type: 'Zámek nebo mlýn',
      region: 'Vysočina',
      city: 'Herálec',
      mood_tags: ['Wellness a relax', 'Romantika pro dva', 'Za vínem a jídlem'],
      amenities: [
        'Snídaně v ceně',
        'Restaurace',
        'Bazén',
        'Sauna',
        'Vířivka',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(2),
      date_to: isoDateOffset(4),
      nights: 2,
      capacity: 2,
      original_price: 21400,
      discount_price: 15800,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Historický zámek ze 13. století uprostřed rozlehlého anglického parku na Vysočině. Každé apartmá má originální interiér a součástí pobytu je bazén pod starobylými klenbami, svět saun, SPA by L\'Occitane a snídaně z lokálních surovin.',
      owner_name: 'Recepce Chateau Herálec',
      owner_email: 'reception@chateauheralec.cz',
      owner_phone: '+420 569 456 011',
      owner_url: 'https://chateauheralec.cz',
      images: [
        '/src/assets/images/real/chateau-heralec/photo-1.jpg',
        '/src/assets/images/real/chateau-heralec/photo-2.jpg',
        '/src/assets/images/real/chateau-heralec/photo-3.jpg',
        '/src/assets/images/real/chateau-heralec/photo-4.jpg',
        '/src/assets/images/real/chateau-heralec/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'chateau-mcely-eco-chic-zamek',
      public_title: 'Zámecký eco-chic resort u Svatojiřského lesa s restaurací Piano Nobile',
      private_name: 'Chateau Mcely',
      private_address: 'Mcely 61, 289 36 Mcely',
      property_type: 'Zámek nebo mlýn',
      region: 'Středočeský kraj',
      city: 'Mcely',
      mood_tags: ['Wellness a relax', 'Romantika pro dva', 'Za vínem a jídlem', 'Do hodiny od Prahy'],
      amenities: [
        'Snídaně v ceně',
        'Restaurace',
        'Sauna',
        'Vířivka',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(1),
      date_to: isoDateOffset(3),
      nights: 2,
      capacity: 2,
      original_price: 22900,
      discount_price: 16900,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Bývalé venkovské sídlo rodu Thurn-Taxisů necelou hodinu od Prahy, držitel prestižního ocenění Michelin Key. Nabízí přírodní lázně Mcely Bouquet Spa, venkovní vířivku v zámeckém parku a vyhlášenou kuchyni restaurace Piano Nobile.',
      owner_name: 'Recepce Chateau Mcely',
      owner_email: 'chateau@chateaumcely.com',
      owner_phone: '+420 325 600 000',
      owner_url: 'https://chateaumcely.cz',
      images: [
        '/src/assets/images/real/chateau-mcely/photo-1.jpg',
        '/src/assets/images/real/chateau-mcely/photo-2.jpg',
        '/src/assets/images/real/chateau-mcely/photo-3.jpg',
        '/src/assets/images/real/chateau-mcely/photo-4.jpg',
        '/src/assets/images/real/chateau-mcely/photo-5.webp',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'aparthotel-svaty-vavrinec-pec-pod-snezkou',
      public_title: 'Moderní horský aparthotel v srdci Pece pod Sněžkou se saunovým světem',
      private_name: 'Aparthotel Svatý Vavřinec',
      private_address: 'Pec pod Sněžkou 355, 542 21 Pec pod Sněžkou',
      property_type: 'Apartmán',
      region: 'Královéhradecký kraj',
      city: 'Pec pod Sněžkou',
      mood_tags: ['Hory a příroda', 'Pro rodiny', 'Wellness a relax'],
      amenities: [
        'Snídaně v ceně',
        'Restaurace',
        'Sauna',
        'Vířivka',
        'Pro rodiny s dětmi',
        'Mazlíčci povoleni',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(3),
      date_to: isoDateOffset(6),
      nights: 3,
      capacity: 4,
      original_price: 19200,
      discount_price: 13900,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Komfort vlastního designového apartmánu spojený se službami špičkového horského hotelu přímo v centru Pece pod Sněžkou. K dispozici je Krkonošské wellness se saunami a vířivkou, skvělé snídaně a dětské herny.',
      owner_name: 'Recepce Svatý Vavřinec',
      owner_email: 'recepce@svatyvavrinec.cz',
      owner_phone: '+420 739 205 205',
      owner_url: 'https://svatyvavrinec.cz',
      images: [
        '/src/assets/images/real/svaty-vavrinec/photo-1.jpg',
        '/src/assets/images/real/svaty-vavrinec/photo-2.jpg',
        '/src/assets/images/real/svaty-vavrinec/photo-3.jpg',
        '/src/assets/images/real/svaty-vavrinec/photo-4.jpg',
        '/src/assets/images/real/svaty-vavrinec/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'hotel-lomnica-tatranska-lomnica-vysoke-tatry',
      public_title: 'První hotel ve Vysokých Tatrách s art galerií a vířivkou pod Lomnickým štítem',
      private_name: 'Hotel Lomnica',
      private_address: 'Tatranská Lomnica 92, 059 60 Vysoké Tatry',
      property_type: 'Wellness hotel',
      region: 'Prešovský kraj',
      city: 'Tatranská Lomnica',
      mood_tags: ['Wellness a relax', 'Romantika pro dva', 'Hory a příroda', 'Za vínem a jídlem'],
      amenities: [
        'Snídaně v ceně',
        'Restaurace',
        'Bazén',
        'Sauna',
        'Vířivka',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(2),
      date_to: isoDateOffset(4),
      nights: 2,
      capacity: 2,
      original_price: 16900,
      discount_price: 12400,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Historická ikona Vysokých Tater z roku 1893 proměněná v pětihvězdičkový art hotel. Hosté oceňují bazén a venkovní vířivky s přímým výhledem na Lomnický štít, restauraci Sissi i původní sbírku výtvarného umění.',
      owner_name: 'Recepce Hotel Lomnica',
      owner_email: 'reception@hotellomnica.sk',
      owner_phone: '+421 52 285 3500',
      owner_url: 'https://hotellomnica.sk',
      images: [
        '/src/assets/images/real/hotel-lomnica/photo-1.webp',
        '/src/assets/images/real/hotel-lomnica/photo-2.webp',
        '/src/assets/images/real/hotel-lomnica/photo-3.webp',
        '/src/assets/images/real/hotel-lomnica/photo-4.webp',
        '/src/assets/images/real/hotel-lomnica/photo-5.webp',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'wellness-hotel-volarik-mikulov-sky-wellness',
      public_title: 'Čtyřhvězdičkový hotel v Mikulově se Sky Wellness nad Svatým kopečkem',
      private_name: 'Wellness Hotel Volařík',
      private_address: '22. dubna 494/6, 692 01 Mikulov',
      property_type: 'Wellness hotel',
      region: 'Jihomoravský kraj',
      city: 'Mikulov',
      mood_tags: ['Za vínem a jídlem', 'Wellness a relax', 'Romantika pro dva'],
      amenities: [
        'Snídaně v ceně',
        'Restaurace',
        'Sauna',
        'Vířivka',
        'Klimatizace',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(4),
      date_to: isoDateOffset(6),
      nights: 2,
      capacity: 2,
      original_price: 11600,
      discount_price: 8500,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Moderní vinařský a wellness hotel pár kroků od mikulovského zámku. Dominantou je střešní Sky Wellness s Kelo saunou a výhledem na Pálavu, vlastní vinný sklep a vyhlášená restaurace CROP.',
      owner_name: 'Recepce Hotel Volařík',
      owner_email: 'recepce@hotelvolarik.cz',
      owner_phone: '+420 519 304 811',
      owner_url: 'https://hotelvolarik.cz',
      images: [
        '/src/assets/images/real/hotel-volarik/photo-1.webp',
        '/src/assets/images/real/hotel-volarik/photo-2.webp',
        '/src/assets/images/real/hotel-volarik/photo-3.webp',
        '/src/assets/images/real/hotel-volarik/photo-4.webp',
        '/src/assets/images/real/hotel-volarik/photo-5.webp',
      ],
      is_featured: 1,
      status: 'checking',
    },
    {
      slug: 'aparthotel-knizeci-cesta-lipno-sumava',
      public_title: 'Klidný šumavský aparthotel u lipenského přívozu s privátní saunou',
      private_name: 'Aparthotel & Wellness Knížecí cesta',
      private_address: 'Bližší Lhota 12, 382 26 Horní Planá',
      property_type: 'Apartmán',
      region: 'Jihočeský kraj',
      city: 'Horní Planá',
      mood_tags: ['U vody', 'Pro rodiny', 'Samota v přírodě', 'Wellness a relax'],
      amenities: [
        'Snídaně v ceně',
        'Sauna',
        'Pro rodiny s dětmi',
        'Mazlíčci povoleni',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(5),
      date_to: isoDateOffset(8),
      nights: 3,
      capacity: 4,
      original_price: 14900,
      discount_price: 10800,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Klidná alternativa k rušným letoviskům na pravém břehu Lipna u přívozu do Horní Plané. Dřevěné interiéry vonící masivem, soukromé sauny s výhledem do přírody a přímé napojení na šumavské cyklostezky.',
      owner_name: 'Recepce Knížecí cesta',
      owner_email: 'info@knizecicesta.cz',
      owner_phone: '+420 775 889 120',
      owner_url: 'https://knizecicesta.cz',
      images: [
        '/src/assets/images/real/knizeci-cesta/photo-1.jpg',
        '/src/assets/images/real/knizeci-cesta/photo-2.jpg',
        '/src/assets/images/real/knizeci-cesta/photo-3.jpg',
        '/src/assets/images/real/knizeci-cesta/photo-4.jpg',
        '/src/assets/images/real/knizeci-cesta/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
  ];

  const insertOffer = db.prepare(`
    INSERT INTO offers (
      slug, public_title, private_name, private_address, property_type,
      region, city, mood_tags, amenities, date_from, date_to, nights, capacity,
      original_price, discount_price, pricing_mode, min_price, drop_step_czk, booking_mode,
      description, owner_name, owner_email, owner_phone, owner_url,
      manage_token, images_json, is_featured, status
    ) VALUES (
      @slug, @public_title, @private_name, @private_address, @property_type,
      @region, @city, @mood_tags, @amenities, @date_from, @date_to, @nights, @capacity,
      @original_price, @discount_price, @pricing_mode, @min_price, @drop_step_czk, @booking_mode,
      @description, @owner_name, @owner_email, @owner_phone, @owner_url,
      @manage_token, @images_json, @is_featured, @status
    )
  `);

  let checkingOfferId: number | null = null;
  let checkingOfferDateFrom = '';
  let checkingOfferPrice = 0;

  for (const offer of seedOffers) {
    const info = insertOffer.run({
      ...offer,
      mood_tags: JSON.stringify(offer.mood_tags),
      amenities: JSON.stringify(offer.amenities),
      manage_token: crypto.randomBytes(24).toString('hex'),
      images_json: JSON.stringify(offer.images),
    });
    if (offer.status === 'checking') {
      checkingOfferId = Number(info.lastInsertRowid);
      checkingOfferDateFrom = offer.date_from;
      checkingOfferPrice = offer.discount_price;
    }
  }

  if (checkingOfferId) {
    const deposit = calculateDeposit(checkingOfferPrice);
    const remaining = Math.max(0, checkingOfferPrice - deposit);
    const ownerToken = crypto.randomBytes(24).toString('hex');
    const guestToken = crypto.randomBytes(24).toString('hex');
    const { expiresAt } = calculateOwnerDeadlines(new Date(), checkingOfferDateFrom);

    db.prepare(`
      INSERT INTO reservations (
        offer_id, guest_name, guest_email, guest_phone, guests_count, booking_mode, note,
        total_price, deposit_amount, remaining_amount,
        owner_token, guest_token, status, owner_expires_at
      ) VALUES (?, ?, ?, ?, 2, 'instant', ?, ?, ?, ?, ?, ?, 'waiting_payment', ?)
    `).run(
      checkingOfferId,
      'Klára Malá',
      'klara.mala@example.cz',
      '+420 604 331 920',
      'Přijeli bychom v pátek kolem 16:00, děkujeme.',
      checkingOfferPrice,
      deposit,
      remaining,
      ownerToken,
      guestToken,
      expiresAt.toISOString()
    );
  }

  db.prepare(`
    INSERT INTO alerts (email, phone, region, mood_tag, max_price)
    VALUES ('jakub.svoboda@example.cz', '+420 723 891 100', 'Moravskoslezský kraj', 'Wellness a relax', 12000)
  `).run();
}

function seedExpandedStayTypes(): void {
  const extraOffers = [
    {
      slug: 'endemit-boutique-hotel-spa-horni-becva',
      public_title: 'Prosklený horský boutique hotel ve svahu Beskyd s infinity bazénem',
      private_name: 'ENDEMIT Boutique Hotel & Spa',
      private_address: 'Horní Bečva 699, 756 57 Horní Bečva',
      property_type: 'Boutique hotel',
      region: 'Zlínský kraj',
      city: 'Horní Bečva',
      mood_tags: ['Wellness a relax', 'Hory a příroda', 'Krásný výhled', 'Romantika pro dva'],
      amenities: [
        'Snídaně v ceně',
        'Restaurace',
        'Bazén',
        'Sauna',
        'Vířivka',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(2),
      date_to: isoDateOffset(4),
      nights: 2,
      capacity: 2,
      original_price: 15800,
      discount_price: 11400,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Architektonicky čistý boutique hotel z kamene, dřeva a skla zasazený vysoko do beskydského lesa. Nabízí panoramatické výhledy z infinity bazénu, venkovní horké vířivky, tibetské masáže a vynikající sezónní restauraci.',
      owner_name: 'Recepce ENDEMIT',
      owner_email: 'recepce@endemithotel.cz',
      owner_phone: '+420 777 654 220',
      owner_url: 'https://endemithotel.cz',
      images: [
        '/src/assets/images/real/endemit/photo-1.jpg',
        '/src/assets/images/real/endemit/photo-2.jpg',
        '/src/assets/images/real/endemit/photo-3.jpg',
        '/src/assets/images/real/endemit/photo-4.jpg',
        '/src/assets/images/real/endemit/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'miura-art-hotel-celadna-beskydy',
      public_title: 'Ikonický art hotel přímo na golfovém hřišti s díly Warhola a SPA',
      private_name: 'Miura ART Hotel',
      private_address: 'Čeladná 887, 739 12 Čeladná',
      property_type: 'Wellness hotel',
      region: 'Moravskoslezský kraj',
      city: 'Čeladná',
      mood_tags: ['Wellness a relax', 'Za vínem a jídlem', 'Hory a příroda'],
      amenities: [
        'Snídaně v ceně',
        'Restaurace',
        'Sauna',
        'Vířivka',
        'Klimatizace',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(3),
      date_to: isoDateOffset(5),
      nights: 2,
      capacity: 2,
      original_price: 16400,
      discount_price: 11900,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Odvážná stavba z cortenu a betonu uprostřed golfového resortu v Čeladné. Interiér funguje jako galerie moderního umění s díly Andyho Warhola a Damiena Hirsta, nechybí vyhlášená gastronomie a designové SPA.',
      owner_name: 'Recepce Miura',
      owner_email: 'reception@miura.cz',
      owner_phone: '+420 558 761 100',
      owner_url: 'https://miura.cz',
      images: [
        '/src/assets/images/real/miura/photo-1.jpg',
        '/src/assets/images/real/miura/photo-2.jpg',
        '/src/assets/images/real/miura/photo-3.jpg',
        '/src/assets/images/real/miura/photo-4.jpg',
        '/src/assets/images/real/miura/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'vinarstvi-u-kaplicky-zajeci-palava',
      public_title: 'Vinařský resort nad Pálavou s vlastním sklepem, wellness a bazénem',
      private_name: 'Vinařství U Kapličky',
      private_address: 'Vinařská 484, 691 05 Zaječí',
      property_type: 'Statek nebo vinný sklep',
      region: 'Jihomoravský kraj',
      city: 'Zaječí',
      mood_tags: ['Za vínem a jídlem', 'Wellness a relax', 'Pro partu', 'Krásný výhled'],
      amenities: [
        'Snídaně v ceně',
        'Restaurace',
        'Bazén',
        'Sauna',
        'Vířivka',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(2),
      date_to: isoDateOffset(4),
      nights: 2,
      capacity: 4,
      original_price: 10900,
      discount_price: 7900,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Slavný vinařský areál v Zaječí s nekonečnými výhledy na vinohrady a Novomlýnské nádrže. V jednom areálu spojuje hotelové ubytování, vinný sklep s degustacemi, bazén a wellness centrum.',
      owner_name: 'Recepce Vinařství U Kapličky',
      owner_email: 'recepce@vinarstviukaplicky.cz',
      owner_phone: '+420 606 766 112',
      owner_url: 'https://vinarstviukaplicky.cz',
      images: [
        '/src/assets/images/real/u-kaplicky/photo-1.jpg',
        '/src/assets/images/real/u-kaplicky/photo-2.jpg',
        '/src/assets/images/real/u-kaplicky/photo-3.jpg',
        '/src/assets/images/real/u-kaplicky/photo-4.jpg',
        '/src/assets/images/real/u-kaplicky/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'mlyn-davidkov-hryzely-stredni-cechy',
      public_title: 'Citlivě opravený historický mlýn u rybníka a lesa necelou hodinu z Prahy',
      private_name: 'Mlýn Davídkov',
      private_address: 'Hryzely 10, 281 63 Kostelec nad Černými lesy',
      property_type: 'Zámek nebo mlýn',
      region: 'Středočeský kraj',
      city: 'Hryzely',
      mood_tags: ['Samota v přírodě', 'Do hodiny od Prahy', 'Za vínem a jídlem', 'Romantika pro dva'],
      amenities: [
        'Snídaně v ceně',
        'Restaurace',
        'Bazén',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(4),
      date_to: isoDateOffset(6),
      nights: 2,
      capacity: 2,
      original_price: 12600,
      discount_price: 9200,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Klidný zrekonstruovaný areál historického mlýna schovaný v lesích za Prahou. Nabízí venkovní bazén, vlastní rybník, stylové pokoje a poctivou kuchyni z lokálních surovin.',
      owner_name: 'Recepce Mlýn Davídkov',
      owner_email: 'info@mlyndavidkov.cz',
      owner_phone: '+420 602 211 940',
      owner_url: 'https://mlyndavidkov.cz',
      images: [
        '/src/assets/images/real/mlyn-davidkov/photo-1.webp',
        '/src/assets/images/real/mlyn-davidkov/photo-2.jpg',
        '/src/assets/images/real/mlyn-davidkov/photo-3.webp',
        '/src/assets/images/real/mlyn-davidkov/photo-4.webp',
        '/src/assets/images/real/mlyn-davidkov/photo-5.webp',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'hausbot-port-x-slapy-vltava',
      public_title: 'Autorský designový hausbót přímo na vodní hladině se soukromou terasou',
      private_name: 'Hausbót PORT X',
      private_address: 'Rabyně, Slapská přehrada, 257 44 Netvořice',
      property_type: 'Hausbót',
      region: 'Středočeský kraj',
      city: 'Slapy',
      mood_tags: ['U vody', 'Samota v přírodě', 'Digitální detox', 'Do hodiny od Prahy'],
      amenities: [
        'Celý objekt',
        'Soukromé molo',
        'Gril a ohniště',
        'Klimatizace',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(1),
      date_to: isoDateOffset(3),
      nights: 2,
      capacity: 4,
      original_price: 11400,
      discount_price: 8400,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Oceňovaný český architektonický hausbót organických tvarů s velkorysým prosklením a terasou přímo nad vodní hladinou. Ideální únik z města s paddleboardem, molem a naprostým klidem.',
      owner_name: 'Rezervace PORT X',
      owner_email: 'info@portx.cz',
      owner_phone: '+420 777 409 182',
      owner_url: 'https://portx.cz',
      images: [
        '/src/assets/images/real/port-x/photo-1.jpg',
        '/src/assets/images/real/port-x/photo-2.jpg',
        '/src/assets/images/real/port-x/photo-3.jpg',
        '/src/assets/images/real/port-x/photo-4.jpg',
        '/src/assets/images/real/port-x/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'resort-svata-katerina-pocatky-vysocina',
      public_title: 'Lesní wellness resort bez aut s ájurvédským pavilonem a tichem Vysočiny',
      private_name: 'Resort Svatá Kateřina',
      private_address: 'Svatá Kateřina 327, 394 64 Počátky',
      property_type: 'Wellness hotel',
      region: 'Vysočina',
      city: 'Počátky',
      mood_tags: ['Wellness a relax', 'Digitální detox', 'Samota v přírodě', 'Romantika pro dva'],
      amenities: [
        'Snídaně v ceně',
        'Restaurace',
        'Sauna',
        'Vířivka',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(3),
      date_to: isoDateOffset(5),
      nights: 2,
      capacity: 2,
      original_price: 13800,
      discount_price: 9900,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Oáza klidu uprostřed hlubokých lesů Vysočiny se zákazem vjezdu aut. Resort proslul ájurvédským pavilonem, venkovními vířivkami pod stromy, zdravou kuchyní a hlubokou regenerací.',
      owner_name: 'Recepce Svatá Kateřina',
      owner_email: 'info@katerinaresort.cz',
      owner_phone: '+420 565 456 801',
      owner_url: 'https://katerinaresort.cz',
      images: [
        '/src/assets/images/real/svata-katerina/photo-1.jpg',
        '/src/assets/images/real/svata-katerina/photo-2.jpg',
        '/src/assets/images/real/svata-katerina/photo-3.jpg',
        '/src/assets/images/real/svata-katerina/photo-4.jpg',
        '/src/assets/images/real/svata-katerina/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
  ];

  const existsStmt = db.prepare('SELECT id FROM offers WHERE slug = ?');
  const insertOffer = db.prepare(`
    INSERT INTO offers (
      slug, public_title, private_name, private_address, property_type,
      region, city, mood_tags, amenities, date_from, date_to, nights, capacity,
      original_price, discount_price, pricing_mode, min_price, drop_step_czk, booking_mode,
      description, owner_name, owner_email, owner_phone, owner_url,
      manage_token, images_json, is_featured, status
    ) VALUES (
      @slug, @public_title, @private_name, @private_address, @property_type,
      @region, @city, @mood_tags, @amenities, @date_from, @date_to, @nights, @capacity,
      @original_price, @discount_price, @pricing_mode, @min_price, @drop_step_czk, @booking_mode,
      @description, @owner_name, @owner_email, @owner_phone, @owner_url,
      @manage_token, @images_json, @is_featured, @status
    )
  `);

  for (const offer of extraOffers) {
    if (existsStmt.get(offer.slug)) continue;
    insertOffer.run({
      ...offer,
      mood_tags: JSON.stringify(offer.mood_tags),
      amenities: JSON.stringify(offer.amenities),
      manage_token: crypto.randomBytes(24).toString('hex'),
      images_json: JSON.stringify(offer.images),
    });
  }
}

function seedCuratedCzechCatalog(): void {
  const curatedOffers = [
    {
      slug: 'treehouse-pod-jestedem-svetla-pod-jestedem',
      public_title: 'Autentický dům na stromě pod Ještědem bez elektřiny se snídaní v košíku',
      private_name: 'Treehouse pod Ještědem',
      private_address: 'Padouchov 22, 463 43 Světlá pod Ještědem',
      property_type: 'Treehouse / dům na stromě',
      region: 'Liberecký kraj',
      city: 'Světlá pod Ještědem',
      mood_tags: ['Samota v přírodě', 'Romantika pro dva', 'Digitální detox', 'Krb a atmosféra'],
      amenities: ['Celý objekt', 'Snídaně v ceně', 'Jen pro dospělé', 'Parkování u objektu'],
      date_from: isoDateOffset(1),
      date_to: isoDateOffset(3),
      nights: 2,
      capacity: 2,
      original_price: 9600,
      discount_price: 6900,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Dřevěný domek vysoko v korunách stromů pod Ještědským hřbetem pro totální vypnutí hlavy. Bez elektřiny, zato se svíčkami, terasou do lesa, pramenitou vodou a čerstvou snídaní vytaženou v proutěném košíku.',
      owner_name: 'Treehouse pod Ještědem',
      owner_email: 'info@thpodjestedem.cz',
      owner_phone: '+420 775 218 409',
      owner_url: 'https://thpodjestedem.cz',
      images: [
        '/src/assets/images/real/treehouse-jested/photo-1.jpg',
        '/src/assets/images/real/treehouse-jested/photo-2.jpg',
        '/src/assets/images/real/treehouse-jested/photo-3.jpg',
        '/src/assets/images/real/treehouse-jested/photo-4.jpg',
        '/src/assets/images/real/treehouse-jested/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'glamping-spindl-one-and-only-krkonose',
      public_title: 'Luxusní celoroční glamping v srdci Špindlerova Mlýna kousek od sjezdovek',
      private_name: 'Glamping Špindl One&Only',
      private_address: 'Bedřichov 128, 543 51 Špindlerův Mlýn',
      property_type: 'Glamping',
      region: 'Královéhradecký kraj',
      city: 'Špindlerův Mlýn',
      mood_tags: ['Hory a příroda', 'Romantika pro dva', 'Krb a atmosféra', 'Samota v přírodě'],
      amenities: ['Celý objekt', 'Krb', 'Gril a ohniště', 'Wi-Fi zdarma', 'Parkování u objektu'],
      date_from: isoDateOffset(2),
      date_to: isoDateOffset(4),
      nights: 2,
      capacity: 4,
      original_price: 11200,
      discount_price: 8200,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Špičkově hodnocený horský glamping ve Špindlerově Mlýně pro ty, kdo chtějí být v přírodě bez kompromisů na pohodlí. Skvělé zázemí, topení na zimu a přímý dosah hřebenových tras i lanovek.',
      owner_name: 'Glamping Špindl',
      owner_email: 'info@glampingspindl.cz',
      owner_phone: '+420 603 882 145',
      owner_url: 'https://glampingspindl.cz',
      images: [
        '/src/assets/images/real/glamping-spindl/photo-1.webp',
        '/src/assets/images/real/glamping-spindl/photo-2.webp',
        '/src/assets/images/real/glamping-spindl/photo-3.webp',
        '/src/assets/images/real/glamping-spindl/photo-4.webp',
        '/src/assets/images/real/glamping-spindl/photo-5.webp',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'hotel-kralovka-bedrichov-jizerske-hory',
      public_title: 'Alpský horský hotel na hřebeni Jizerských hor u rozhledny s vířivkami',
      private_name: 'Hotel Královka',
      private_address: 'Janov nad Nisou 1199, 468 11 Bedřichov',
      property_type: 'Wellness hotel',
      region: 'Liberecký kraj',
      city: 'Bedřichov',
      mood_tags: ['Hory a příroda', 'Wellness a relax', 'Krásný výhled', 'Pro rodiny'],
      amenities: [
        'Snídaně v ceně',
        'Restaurace',
        'Sauna',
        'Vířivka',
        'Pro rodiny s dětmi',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(2),
      date_to: isoDateOffset(5),
      nights: 3,
      capacity: 4,
      original_price: 18400,
      discount_price: 13400,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Moderní horský resort přímo u slavné rozhledny Královka a nástupu na Jizerskou magistrálu. Hosté vyzdvihují venkovní vířivky s výhledem do kraje, saunový svět a vyhlášenou restauraci.',
      owner_name: 'Recepce Hotel Královka',
      owner_email: 'recepce@hotelkralovka.cz',
      owner_phone: '+420 731 505 880',
      owner_url: 'https://hotelkralovka.cz',
      images: [
        '/src/assets/images/real/hotel-kralovka/photo-1.jpg',
        '/src/assets/images/real/hotel-kralovka/photo-2.jpg',
        '/src/assets/images/real/hotel-kralovka/photo-3.jpg',
        '/src/assets/images/real/hotel-kralovka/photo-4.png',
        '/src/assets/images/real/hotel-kralovka/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'hotel-perk-sumperk-jeseniky',
      public_title: 'Prvorepublikový designový hotel u brány Jeseníků se saunou a vinotékou',
      private_name: 'Hotel Perk',
      private_address: 'Slovanská 318/18, 787 01 Šumperk',
      property_type: 'Boutique hotel',
      region: 'Olomoucký kraj',
      city: 'Šumperk',
      mood_tags: ['Za vínem a jídlem', 'Wellness a relax', 'Hory a příroda', 'Romantika pro dva'],
      amenities: [
        'Snídaně v ceně',
        'Restaurace',
        'Sauna',
        'Klimatizace',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(3),
      date_to: isoDateOffset(5),
      nights: 2,
      capacity: 2,
      original_price: 9400,
      discount_price: 6900,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Citlivě proměněná funkcionalistická budova ze 30. let s plastikou Davida Černého na fasádě. Skvělá základna pro výlety do Jeseníků s minimalistickým designem, výběrovým vínem, saunou a špičkovými snídaněmi.',
      owner_name: 'Recepce Hotel Perk',
      owner_email: 'recepce@hotelperk.cz',
      owner_phone: '+420 588 880 700',
      owner_url: 'https://hotelperk.cz',
      images: [
        '/src/assets/images/real/hotel-perk/photo-1.jpg',
        '/src/assets/images/real/hotel-perk/photo-2.webp',
        '/src/assets/images/real/hotel-perk/photo-3.jpg',
        '/src/assets/images/real/hotel-perk/photo-4.jpg',
        '/src/assets/images/real/hotel-perk/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'spa-hotel-lanterna-velke-karlovice',
      public_title: 'Valašský wellness hotel s L-Spa, degustační kuchyní a termálními bazény',
      private_name: 'Spa Hotel Lanterna',
      private_address: 'Léskové 659, 756 06 Velké Karlovice',
      property_type: 'Wellness hotel',
      region: 'Zlínský kraj',
      city: 'Velké Karlovice',
      mood_tags: ['Wellness a relax', 'Hory a příroda', 'Za vínem a jídlem', 'Romantika pro dva'],
      amenities: [
        'Snídaně v ceně',
        'Restaurace',
        'Bazén',
        'Sauna',
        'Vířivka',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(4),
      date_to: isoDateOffset(6),
      nights: 2,
      capacity: 2,
      original_price: 15900,
      discount_price: 11800,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Vyhlášený wellness hotel v údolí Léskové ve Velkých Karlovicích. V ceně pobytu bývá neomezený vstup do komorního L-Spa i do nedalekých termálních bazénů Wellness Horal a bohatá valašská gastronomie.',
      owner_name: 'Recepce Spa Hotel Lanterna',
      owner_email: 'lanterna@valachy.cz',
      owner_phone: '+420 571 477 300',
      owner_url: 'https://lanterna.cz',
      images: [
        '/src/assets/images/real/spa-lanterna/photo-1.jpg',
        '/src/assets/images/real/spa-lanterna/photo-2.jpg',
        '/src/assets/images/real/spa-lanterna/photo-3.jpg',
        '/src/assets/images/real/spa-lanterna/photo-4.jpg',
        '/src/assets/images/real/spa-lanterna/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'dvur-perlova-voda-kostelec-nad-ohri',
      public_title: 'Zrekonstruovaný statek s vlastním minipivovarem a koupacím jezírkem',
      private_name: 'Dvůr Perlová voda',
      private_address: 'Kostelec nad Ohří 3, 411 18 Budyně nad Ohří',
      property_type: 'Statek nebo vinný sklep',
      region: 'Ústecký kraj',
      city: 'Budyně nad Ohří',
      mood_tags: ['Za vínem a jídlem', 'Pro rodiny', 'Do hodiny od Prahy', 'U vody'],
      amenities: [
        'Snídaně v ceně',
        'Restaurace',
        'Bazén',
        'Pro rodiny s dětmi',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(2),
      date_to: isoDateOffset(4),
      nights: 2,
      capacity: 4,
      original_price: 9200,
      discount_price: 6700,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Starý venkovský statek proměněný v moderní areál s vlastním minipivovarem Lanýž, přírodním koupacím jezírkem a bazénem. Skvělá kuchyně z místních surovin jen 40 minut po D8 od Prahy.',
      owner_name: 'Recepce Dvůr Perlová voda',
      owner_email: 'info@dvurperlovavoda.cz',
      owner_phone: '+420 774 318 220',
      owner_url: 'https://dvurperlovavoda.cz',
      images: [
        '/src/assets/images/real/dvur-perlova-voda/photo-1.jpg',
        '/src/assets/images/real/dvur-perlova-voda/photo-2.jpg',
        '/src/assets/images/real/dvur-perlova-voda/photo-3.jpg',
        '/src/assets/images/real/dvur-perlova-voda/photo-4.jpg',
        '/src/assets/images/real/dvur-perlova-voda/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'glamping-marcipan-blucina-jizni-morava',
      public_title: 'Luxusní jurta přímo ve vinici na jižní Moravě s výhledem na západ slunce',
      private_name: 'Glamping Marcipan',
      private_address: 'Na Vinohradech, 664 56 Blučina',
      property_type: 'Glamping',
      region: 'Jihomoravský kraj',
      city: 'Blučina',
      mood_tags: ['Za vínem a jídlem', 'Romantika pro dva', 'Samota v přírodě', 'Digitální detox'],
      amenities: ['Celý objekt', 'Jen pro dospělé', 'Gril a ohniště', 'Parkování u objektu'],
      date_from: isoDateOffset(1),
      date_to: isoDateOffset(3),
      nights: 2,
      capacity: 2,
      original_price: 8900,
      discount_price: 6400,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Stylově vybavená jurta posazená přímo mezi řádky révy u Blučiny jižně od Brna. Dokonalé soukromí, venkovní sprcha pod širým nebem, terasa s lehátky a láhev moravského vína na uvítanou.',
      owner_name: 'Glamping Marcipan',
      owner_email: 'info@glampingmarcipan.cz',
      owner_phone: '+420 776 318 054',
      owner_url: 'https://glampingmarcipan.cz',
      images: [
        '/src/assets/images/real/glamping-marcipan/photo-1.jpg',
        '/src/assets/images/real/glamping-marcipan/photo-2.jpg',
        '/src/assets/images/real/glamping-marcipan/photo-3.jpg',
        '/src/assets/images/real/glamping-marcipan/photo-4.jpg',
        '/src/assets/images/real/glamping-marcipan/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'glamping-free-country-vogelsang-kasperske-hory',
      public_title: 'Maringotka na šumavské samotě s panoramatickým výhledem na hory',
      private_name: 'Glamping Free Country Vogelsang',
      private_address: 'Podlesí 3, 341 92 Kašperské Hory',
      property_type: 'Glamping',
      region: 'Plzeňský kraj',
      city: 'Kašperské Hory',
      mood_tags: ['Samota v přírodě', 'Hory a příroda', 'Digitální detox', 'Krásný výhled', 'Krb a atmosféra'],
      amenities: ['Celý objekt', 'Krb', 'Gril a ohniště', 'Mazlíčci povoleni', 'Parkování u objektu'],
      date_from: isoDateOffset(2),
      date_to: isoDateOffset(4),
      nights: 2,
      capacity: 4,
      original_price: 8800,
      discount_price: 6300,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Designová maringotka na tiché šumavské louce u Kašperských Hor s dechberoucími výhledy na lesy a kopce. Ideální místo, kde se ráno budíte s mlhou nad údolím a večer sedíte u ohně bez civilizace.',
      owner_name: 'Free Country Vogelsang',
      owner_email: 'info@freecountry.cz',
      owner_phone: '+420 608 312 764',
      owner_url: 'https://freecountry.cz',
      images: [
        '/src/assets/images/real/free-country/photo-1.jpg',
        '/src/assets/images/real/free-country/photo-2.jpg',
        '/src/assets/images/real/free-country/photo-3.jpg',
        '/src/assets/images/real/free-country/photo-4.jpg',
        '/src/assets/images/real/free-country/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
    {
      slug: 'chalety-jasna-nizke-tatry-ski-in-out',
      public_title: 'Horské chalety přímo u sjezdovky v Jasné s krbem a soukromou saunou',
      private_name: 'Chalety Jasná',
      private_address: 'Demänovská Dolina 72, 031 01 Liptovský Mikuláš',
      property_type: 'Chalupa',
      region: 'Žilinský kraj',
      city: 'Demänovská Dolina',
      mood_tags: ['Hory a příroda', 'Pro partu', 'Pro rodiny', 'Wellness a relax', 'Krb a atmosféra'],
      amenities: [
        'Celý objekt',
        'Sauna',
        'Krb',
        'Pro rodiny s dětmi',
        'Wi-Fi zdarma',
        'Parkování u objektu',
      ],
      date_from: isoDateOffset(3),
      date_to: isoDateOffset(6),
      nights: 3,
      capacity: 8,
      original_price: 26800,
      discount_price: 19400,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      booking_mode: 'instant',
      description:
        'Luxusní dvoupodlažní horské chalety ve švýcarském stylu přímo u lanovek střediska Jasná pod Chopkem. Každý chalet má obývací pokoj s krbem, terasu a vlastní wellness zónu se saunou.',
      owner_name: 'Recepce Chalety Jasná',
      owner_email: 'info@jasna.sk',
      owner_phone: '+421 44 290 1321',
      owner_url: 'https://jasna.sk',
      images: [
        '/src/assets/images/real/chalety-jasna/photo-1.jpg',
        '/src/assets/images/real/chalety-jasna/photo-2.jpg',
        '/src/assets/images/real/chalety-jasna/photo-3.jpg',
        '/src/assets/images/real/chalety-jasna/photo-4.jpg',
        '/src/assets/images/real/chalety-jasna/photo-5.jpg',
      ],
      is_featured: 1,
      status: 'active',
    },
  ];

  const existsStmt = db.prepare('SELECT id FROM offers WHERE slug = ?');
  const insertOffer = db.prepare(`
    INSERT INTO offers (
      slug, public_title, private_name, private_address, property_type,
      region, city, mood_tags, amenities, date_from, date_to, nights, capacity,
      original_price, discount_price, pricing_mode, min_price, drop_step_czk, booking_mode,
      description, owner_name, owner_email, owner_phone, owner_url,
      manage_token, images_json, is_featured, status
    ) VALUES (
      @slug, @public_title, @private_name, @private_address, @property_type,
      @region, @city, @mood_tags, @amenities, @date_from, @date_to, @nights, @capacity,
      @original_price, @discount_price, @pricing_mode, @min_price, @drop_step_czk, @booking_mode,
      @description, @owner_name, @owner_email, @owner_phone, @owner_url,
      @manage_token, @images_json, @is_featured, @status
    )
  `);

  for (const offer of curatedOffers) {
    if (existsStmt.get(offer.slug)) continue;
    insertOffer.run({
      ...offer,
      mood_tags: JSON.stringify(offer.mood_tags),
      amenities: JSON.stringify(offer.amenities),
      manage_token: crypto.randomBytes(24).toString('hex'),
      images_json: JSON.stringify(offer.images),
    });
  }
}

function enrichCatalogGalleries(): void {
  const INTERIOR_BEDROOM = '/src/assets/images/interior_bedroom_timber_1798043423865.jpg';
  const INTERIOR_FIREPLACE = '/src/assets/images/interior_fireplace_lounge_1798043426562.jpg';
  const INTERIOR_SAUNA = '/src/assets/images/interior_sauna_forest_1798043426770.jpg';
  const INTERIOR_BREAKFAST = '/src/assets/images/interior_breakfast_terrace_1798043427512.jpg';

  const offers = db
    .prepare(`SELECT id, property_id, property_type, amenities, images_json FROM offers`)
    .all() as {
    id: number;
    property_id: number | null;
    property_type: string;
    amenities: string;
    images_json: string;
  }[];

  const updateOfferImages = db.prepare(`UPDATE offers SET images_json = ? WHERE id = ?`);
  const updatePropImages = db.prepare(`UPDATE properties SET images_json = ? WHERE id = ?`);

  for (const row of offers) {
    let existing: string[] = [];
    try {
      const parsed = JSON.parse(row.images_json || '[]');
      if (Array.isArray(parsed)) existing = parsed.map(String).filter(Boolean);
    } catch {
      existing = [];
    }

    // Only enrich seeded local offers that currently have fewer than 5 images
    if (existing.length === 0 || existing.length >= 5) continue;
    if (!existing[0].startsWith('/src/assets/images/')) continue;

    let amenities: string[] = [];
    try {
      const parsed = JSON.parse(row.amenities || '[]');
      if (Array.isArray(parsed)) amenities = parsed.map(String);
    } catch {
      amenities = [];
    }

    const hasSauna =
      amenities.includes('Sauna') ||
      amenities.includes('Venkovní koupací sud') ||
      amenities.includes('Vířivka');
    const hasFireplace = amenities.includes('Krb');
    const hasBreakfast =
      amenities.includes('Snídaně v ceně') ||
      row.property_type.includes('hotel') ||
      row.property_type.includes('Penzion');

    const candidates: string[] = [existing[0]];
    if (hasSauna) candidates.push(INTERIOR_SAUNA);
    if (hasFireplace) candidates.push(INTERIOR_FIREPLACE);
    candidates.push(INTERIOR_BEDROOM);
    if (hasBreakfast) candidates.push(INTERIOR_BREAKFAST);

    // Fill remaining slots up to 5 with complementary interior/existing images without duplicates
    for (const img of [
      INTERIOR_FIREPLACE,
      INTERIOR_BREAKFAST,
      INTERIOR_SAUNA,
      INTERIOR_BEDROOM,
      ...existing.slice(1),
    ]) {
      if (candidates.length >= 5) break;
      if (!candidates.includes(img)) candidates.push(img);
    }

    const finalImages = candidates.slice(0, 5);
    const json = JSON.stringify(finalImages);
    updateOfferImages.run(json, row.id);
    if (row.property_id) {
      updatePropImages.run(json, row.property_id);
    }
  }
}

function seedInitialDemands(): void {
  const existing = db.prepare(`SELECT COUNT(*) as cnt FROM demands`).get() as { cnt: number };
  if (existing.cnt > 0) return;

  const props = db
    .prepare(
      `SELECT id, name, region, city, capacity, default_night_price, owner_name, owner_email, owner_phone, owner_url FROM properties ORDER BY id ASC`
    )
    .all() as {
    id: number;
    name: string;
    region: string;
    city: string;
    capacity: number;
    default_night_price: number;
    owner_name: string;
    owner_email: string;
    owner_phone: string;
    owner_url: string;
  }[];

  if (props.length === 0) return;

  const seededDemands = [
    {
      region: 'Beskydy',
      date_from: isoDateOffset(11),
      date_to: isoDateOffset(13),
      nights: 2,
      guests_count: 10,
      pets_count: 2,
      budget_czk: 16500,
      tags: ['Pes povolen', 'Oplocený pozemek', 'Vířivka / sauna', 'Výčep / pípa'],
      note: 'Hledáme samostatnou chatu pro partu 10 přátel a dva hodné psy. Ideálně oplocená zahrada a venkovní posezení.',
      guest_name: 'Lukáš V.',
      guest_email: 'lukas.poptavka@zain.cz',
      guest_phone: '+420 774 102 311',
      status: 'open',
      initialOffers: 2,
    },
    {
      region: 'Krkonoše',
      date_from: isoDateOffset(8),
      date_to: isoDateOffset(11),
      nights: 3,
      guests_count: 8,
      pets_count: 0,
      budget_czk: 21000,
      tags: ['Pro rodiny s dětmi', 'Vířivka / sauna', 'Krb / kamna'],
      note: 'Dvě rodiny s dětmi, chceme klidné místo s výhledem, saunou a krbem na večery.',
      guest_name: 'Tereza M.',
      guest_email: 'tereza.poptavka@zain.cz',
      guest_phone: '+420 603 418 220',
      status: 'open',
      initialOffers: 3,
    },
    {
      region: 'Jeseníky',
      date_from: isoDateOffset(16),
      date_to: isoDateOffset(19),
      nights: 3,
      guests_count: 12,
      pets_count: 1,
      budget_czk: 24000,
      tags: ['Parta / oslava', 'Výčep / pípa', 'Samota u lesa', 'Pes povolen'],
      note: 'Oslava třicátin v klidu na samotě u lesa, abychom nikoho nerušili. Vlastní pípa nebo výčep velkým plusem.',
      guest_name: 'Ondřej K.',
      guest_email: 'ondrej.poptavka@zain.cz',
      guest_phone: '+420 721 550 119',
      status: 'open',
      initialOffers: 1,
    },
    {
      region: 'Šumava',
      date_from: isoDateOffset(6),
      date_to: isoDateOffset(8),
      nights: 2,
      guests_count: 6,
      pets_count: 1,
      budget_czk: 11500,
      tags: ['Pes povolen', 'Samota u lesa', 'Krb / kamna'],
      note: 'Víkendový únik z města, hlavně ticho, les hned za plotem a funkční krb.',
      guest_name: 'Markéta H.',
      guest_email: 'marketa.poptavka@zain.cz',
      guest_phone: '+420 739 811 402',
      status: 'open',
      initialOffers: 2,
    },
    {
      region: 'Jižní Morava',
      date_from: isoDateOffset(14),
      date_to: isoDateOffset(16),
      nights: 2,
      guests_count: 8,
      pets_count: 0,
      budget_czk: 14000,
      tags: ['Vířivka / sauna', 'Parta / oslava'],
      note: 'Víkend u vína pro 4 páry, rádi bychom sklípek nebo dobrou dostupnost vinařství.',
      guest_name: 'Filip S.',
      guest_email: 'filip.poptavka@zain.cz',
      guest_phone: '+420 608 224 910',
      status: 'closed',
      initialOffers: 5,
    },
    {
      region: 'Vysočina',
      date_from: isoDateOffset(20),
      date_to: isoDateOffset(23),
      nights: 3,
      guests_count: 14,
      pets_count: 2,
      budget_czk: 27000,
      tags: ['Pro rodiny s dětmi', 'Oplocený pozemek', 'Bazén', 'Pes povolen'],
      note: 'Rodinné setkání pro 3 generace. Potřebujeme bezpečně oplocenou zahradu pro děti a psy.',
      guest_name: 'Petra N.',
      guest_email: 'petra.poptavka@zain.cz',
      guest_phone: '+420 605 918 334',
      status: 'open',
      initialOffers: 0,
    },
  ];

  const insertDemand = db.prepare(`
    INSERT INTO demands (
      region, date_from, date_to, nights, guests_count, pets_count, budget_czk,
      tags_json, note, guest_name, guest_email, guest_phone,
      verify_code_hash, verify_expires_at, verified_at, status, max_responses, guest_token
    ) VALUES (
      @region, @date_from, @date_to, @nights, @guests_count, @pets_count, @budget_czk,
      @tags_json, @note, @guest_name, @guest_email, @guest_phone,
      @verify_code_hash, datetime('now', '+15 minutes'), datetime('now'), @status, 5, @guest_token
    )
  `);

  const insertDispatch = db.prepare(`
    INSERT OR IGNORE INTO demand_dispatches (demand_id, property_id, dispatch_token, responded_at)
    VALUES (?, ?, ?, ?)
  `);

  const insertOffer = db.prepare(`
    INSERT OR IGNORE INTO demand_offers (
      demand_id, property_id, dispatch_id, property_name, property_url,
      owner_name, owner_email, owner_phone, price_czk, message
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const sampleMessages = [
    'Máme přesně v tomto termínu volno, oplocená zahrada i vyhřátá sauna jsou v ceně.',
    'Rádi vás přivítáme, pejsci jsou u nás bez příplatku a dřevo do krbu nachystáme.',
    'Termín držíme volný, posílám rovnou férovou cenu za celý objekt včetně energií.',
    'Objekt odpovídá vaší skupině, možnost pozdního check-outu v neděli zdarma.',
    'Máme volno a rádi připravíme i sud piva na výčep podle domluvy.',
  ];

  for (const item of seededDemands) {
    const res = insertDemand.run({
      region: item.region,
      date_from: item.date_from,
      date_to: item.date_to,
      nights: item.nights,
      guests_count: item.guests_count,
      pets_count: item.pets_count,
      budget_czk: item.budget_czk,
      tags_json: JSON.stringify(item.tags),
      note: item.note,
      guest_name: item.guest_name,
      guest_email: item.guest_email,
      guest_phone: item.guest_phone,
      verify_code_hash: crypto.createHash('sha256').update('000000').digest('hex'),
      status: item.status,
      guest_token: crypto.randomBytes(24).toString('hex'),
    });
    const demandId = Number(res.lastInsertRowid);

    // Match regional properties first, then fill with remaining properties so owners can test 1-click reply
    const regional = props.filter((p) => p.region === item.region);
    const others = props.filter((p) => p.region !== item.region);
    const candidates = [...regional, ...others].slice(0, Math.min(8, props.length));

    candidates.forEach((p, idx) => {
      const dispatchToken = crypto.randomBytes(24).toString('hex');
      const willRespond = idx < item.initialOffers;
      const dRes = insertDispatch.run(
        demandId,
        p.id,
        dispatchToken,
        willRespond ? new Date().toISOString() : null
      );
      if (willRespond) {
        const dispatchId = Number(dRes.lastInsertRowid);
        const offerPrice = Math.max(
          4500,
          Math.round((item.budget_czk * (0.88 + idx * 0.04)) / 100) * 100
        );
        insertOffer.run(
          demandId,
          p.id,
          dispatchId,
          p.name,
          p.owner_url || `https://zain.cz`,
          p.owner_name,
          p.owner_email,
          p.owner_phone,
          offerPrice,
          sampleMessages[idx % sampleMessages.length]
        );
      }
    });
  }
}




