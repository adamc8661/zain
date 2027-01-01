-- Cloudflare D1 initial schema for zain.cz
-- Apply locally:  npx wrangler d1 migrations apply zain-db --local
-- Apply remotely: npx wrangler d1 migrations apply zain-db --remote

PRAGMA foreign_keys = ON;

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
  booking_mode TEXT NOT NULL DEFAULT 'instant',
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
  rating_score REAL NOT NULL DEFAULT 0,
  reviews_count INTEGER NOT NULL DEFAULT 0,
  rating_source TEXT NOT NULL DEFAULT '',
  google_place_id TEXT NOT NULL DEFAULT '',
  google_maps_url TEXT NOT NULL DEFAULT '',
  rating_synced_at TEXT,
  demand_plan TEXT NOT NULL DEFAULT 'free',
  free_leads_used INTEGER NOT NULL DEFAULT 0,
  lead_credits INTEGER NOT NULL DEFAULT 0,
  annual_pass_until TEXT,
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

CREATE TABLE IF NOT EXISTS offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  property_id INTEGER,
  unit_id INTEGER,
  unit_name TEXT NOT NULL DEFAULT '',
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
  booking_mode TEXT NOT NULL DEFAULT 'instant',
  description TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  owner_email TEXT NOT NULL,
  owner_phone TEXT NOT NULL,
  owner_url TEXT NOT NULL DEFAULT '',
  manage_token TEXT NOT NULL UNIQUE,
  images_json TEXT NOT NULL DEFAULT '[]',
  is_featured INTEGER NOT NULL DEFAULT 0,
  rating_score REAL NOT NULL DEFAULT 0,
  reviews_count INTEGER NOT NULL DEFAULT 0,
  rating_source TEXT NOT NULL DEFAULT '',
  google_place_id TEXT NOT NULL DEFAULT '',
  google_maps_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE SET NULL,
  FOREIGN KEY (unit_id) REFERENCES property_units(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS reservations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  offer_id INTEGER NOT NULL,
  guest_name TEXT NOT NULL,
  guest_email TEXT NOT NULL,
  guest_phone TEXT NOT NULL,
  guests_count INTEGER NOT NULL DEFAULT 2,
  booking_mode TEXT NOT NULL DEFAULT 'instant',
  note TEXT NOT NULL DEFAULT '',
  stay_date_from TEXT NOT NULL DEFAULT '',
  stay_date_to TEXT NOT NULL DEFAULT '',
  stay_nights INTEGER NOT NULL DEFAULT 0,
  total_price INTEGER NOT NULL,
  deposit_amount INTEGER NOT NULL DEFAULT 0,
  remaining_amount INTEGER NOT NULL,
  variable_symbol TEXT UNIQUE,
  owner_token TEXT NOT NULL UNIQUE,
  guest_token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'waiting_payment',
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

CREATE INDEX IF NOT EXISTS idx_offers_status_date ON offers(status, date_from);
CREATE INDEX IF NOT EXISTS idx_offers_property_id ON offers(property_id);
CREATE INDEX IF NOT EXISTS idx_blocked_property_id ON property_blocked_dates(property_id);
CREATE INDEX IF NOT EXISTS idx_reservations_offer_id ON reservations(offer_id);
CREATE INDEX IF NOT EXISTS idx_reservations_status ON reservations(status);
CREATE INDEX IF NOT EXISTS idx_demands_status_created ON demands(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_demand_dispatches_demand ON demand_dispatches(demand_id);
CREATE INDEX IF NOT EXISTS idx_demand_offers_demand ON demand_offers(demand_id);
