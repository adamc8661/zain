export type OfferStatus =
  | 'pending'
  | 'active'
  | 'checking'
  | 'sold'
  | 'expired'
  | 'rejected'
  | 'withdrawn';

export type BookingMode = 'instant' | 'request';
export type PricingMode = 'fixed' | 'dropping';

export type ReservationStatus =
  | 'confirmed'
  | 'waiting_owner'
  | 'waiting_payment'
  | 'paid'
  | 'rejected_owner'
  | 'expired_owner'
  | 'expired_payment'
  | 'cancelled';

export interface EffectivePricing {
  current_price: number;
  base_discount_price: number;
  original_price: number;
  savings_amount: number;
  discount_percent: number;
  pricing_mode: PricingMode;
  min_price: number | null;
  drop_step_czk: number;
  days_until_start: number;
  drops_applied: number;
  next_drop_price: number | null;
  next_drop_amount: number;
  is_at_floor: boolean;
}

export interface PublicOffer {
  id: number;
  property_id: number | null;
  unit_id?: number | null;
  unit_name?: string;
  slug: string;
  public_title: string;
  property_name: string;
  property_address: string;
  property_type: string;
  region: string;
  city: string;
  mood_tags: string[];
  amenities: string[];
  date_from: string;
  date_to: string;
  nights: number;
  capacity: number;
  original_price: number;
  discount_price: number;
  base_discount_price: number;
  savings_amount: number;
  discount_percent: number;
  deposit_amount: number;
  remaining_amount: number;
  pricing_mode: PricingMode;
  min_price: number | null;
  drop_step_czk: number;
  next_drop_price: number | null;
  next_drop_amount: number;
  days_until_start: number;
  is_at_floor: boolean;
  booking_mode: BookingMode;
  ical_connected: boolean;
  checkin_time?: string;
  checkout_time?: string;
  owner_name: string;
  owner_phone: string;
  owner_email: string;
  owner_url: string;
  description: string;
  images: string[];
  is_featured: boolean;
  rating_score: number;
  reviews_count: number;
  rating_source?: string;
  google_place_id?: string;
  google_maps_url?: string;
  status: OfferStatus;
  waitlist_count?: number;
  created_at: string;
}

export interface AdminOffer extends PublicOffer {
  private_name: string;
  private_address: string;
  manage_token: string;
}

export interface PropertyRecord {
  id: number;
  slug: string;
  name: string;
  public_title: string;
  property_type: string;
  region: string;
  city: string;
  address: string;
  description: string;
  capacity: number;
  default_night_price: number;
  mood_tags: string[];
  amenities: string[];
  images: string[];
  owner_name: string;
  owner_email: string;
  owner_phone: string;
  owner_url: string;
  booking_mode: BookingMode;
  checkin_time: string;
  checkout_time: string;
  ical_import_url: string;
  ical_export_token: string;
  ical_last_synced_at: string | null;
  ical_last_error: string | null;
  ical_auto_publish?: boolean;
  ical_exclude_weekends?: boolean;
  ical_exclude_holidays?: boolean;
  ical_auto_discount_percent?: number;
  ical_auto_horizon_days?: number;
  rating_score?: number;
  reviews_count?: number;
  rating_source?: string;
  google_place_id?: string;
  google_maps_url?: string;
  rating_synced_at?: string | null;
  owner_token?: string;
  active_slots_count?: number;
  blocked_ranges_count?: number;
  created_at: string;
}

export interface OwnerEarningsSummary {
  paid_reservations_count: number;
  waiting_payment_count: number;
  waiting_owner_count: number;
  total_owner_payout_czk: number;
  total_booking_fees_czk: number;
  pending_payout_czk: number;
}

export interface AdminFinancialSummary {
  collected_fees_czk: number;
  pending_fees_czk: number;
  owner_payout_czk: number;
  gross_bookings_czk: number;
  paid_count: number;
  waiting_payment_count: number;
  waiting_owner_count: number;
  conversion_rate_percent: number;
}

export interface BlockedDateRange {
  id: number;
  property_id: number;
  date_from: string;
  date_to: string;
  source: 'ical' | 'zain' | 'manual';
  summary: string;
  created_at: string;
}

export interface PropertyIcalSource {
  id: number;
  property_id: number;
  label: string;
  url: string;
  last_synced_at: string | null;
  last_error: string | null;
  events_count: number;
  created_at: string;
}

export const ICAL_SOURCE_LABELS = [
  'Booking.com',
  'Airbnb',
  'Previo',
  'Google Kalendář',
  'Jiný iCal',
] as const;

export interface DetectedGap {
  date_from: string;
  date_to: string;
  nights: number;
  suggested_original_price: number;
  suggested_discount_price: number;
  suggested_min_price: number;
}

export interface UpcomingHoliday {
  date: string;
  name: string;
}

export interface ExcludedDateInfo {
  date: string;
  reason: 'weekend' | 'holiday';
  label: string;
}

export interface PropertyUnit {
  id: number;
  property_id: number;
  name: string;
  capacity: number;
  default_night_price: number;
  units_count: number;
  description: string;
  created_at: string;
}

export interface GapTemplate {
  id: number;
  property_id: number;
  unit_id: number | null;
  unit_name?: string;
  name: string;
  nights: number;
  discount_percent: number;
  booking_mode: BookingMode;
  created_at: string;
}

export interface ReservationSummary {
  id: number;
  offer_id: number;
  property_id?: number | null;
  offer_title?: string;
  property_name?: string;
  offer_slug?: string;
  offer_region?: string;
  offer_city?: string;
  date_from?: string;
  date_to?: string;
  nights?: number;
  booking_mode?: BookingMode;
  guests_count?: number;
  guest_name: string;
  guest_email: string;
  guest_phone: string;
  note: string;
  total_price: number;
  deposit_amount: number;
  remaining_amount: number;
  variable_symbol: string | null;
  owner_token: string;
  guest_token: string;
  status: ReservationStatus;
  reminder_sent: boolean;
  owner_expires_at: string | null;
  payment_expires_at: string | null;
  paid_at: string | null;
  created_at: string;
  waitlist_count?: number;
}

export interface WaitlistEntry {
  id: number;
  offer_id: number;
  guest_name: string;
  guest_email: string;
  guest_phone: string;
  notified: boolean;
  created_at: string;
}

export interface AlertEntry {
  id: number;
  email: string;
  phone: string;
  region: string;
  mood_tag: string;
  max_price: number | null;
  created_at: string;
}

export interface NotificationLogEntry {
  id: number;
  channel: 'email' | 'sms';
  recipient: string;
  subject: string;
  body: string;
  action_url: string | null;
  created_at: string;
}

export interface RegionGroup {
  id: string;
  label: string;
  country: 'CZ' | 'SK';
  regions: readonly string[];
}

export const REGION_GROUPS: readonly RegionGroup[] = [
  {
    id: 'cz',
    label: 'Česko',
    country: 'CZ',
    regions: [
      'Hlavní město Praha',
      'Jihočeský kraj',
      'Jihomoravský kraj',
      'Karlovarský kraj',
      'Královéhradecký kraj',
      'Liberecký kraj',
      'Moravskoslezský kraj',
      'Olomoucký kraj',
      'Pardubický kraj',
      'Plzeňský kraj',
      'Středočeský kraj',
      'Ústecký kraj',
      'Vysočina',
      'Zlínský kraj',
    ],
  },
  {
    id: 'sk',
    label: 'Slovensko',
    country: 'SK',
    regions: [
      'Bratislavský kraj',
      'Trnavský kraj',
      'Trenčínský kraj',
      'Nitranský kraj',
      'Žilinský kraj',
      'Banskobystrický kraj',
      'Prešovský kraj',
      'Košický kraj',
    ],
  },
] as const;

export function getRegionCountry(region: string): 'CZ' | 'SK' {
  const skGroup = REGION_GROUPS.find((g) => g.country === 'SK');
  if (skGroup && skGroup.regions.includes(region)) {
    return 'SK';
  }
  return 'CZ';
}

export const REGIONS = [
  'Hlavní město Praha',
  'Jihočeský kraj',
  'Jihomoravský kraj',
  'Karlovarský kraj',
  'Královéhradecký kraj',
  'Liberecký kraj',
  'Moravskoslezský kraj',
  'Olomoucký kraj',
  'Pardubický kraj',
  'Plzeňský kraj',
  'Středočeský kraj',
  'Ústecký kraj',
  'Vysočina',
  'Zlínský kraj',
  'Bratislavský kraj',
  'Trnavský kraj',
  'Trenčínský kraj',
  'Nitranský kraj',
  'Žilinský kraj',
  'Banskobystrický kraj',
  'Prešovský kraj',
  'Košický kraj',
] as const;

export const PROPERTY_TYPES = [
  'Hotel',
  'Boutique hotel',
  'Wellness hotel',
  'Penzion',
  'Apartmán',
  'Wellness apartmán',
  'Chata',
  'Chalupa',
  'Roubenka',
  'Glamping',
  'Treehouse / dům na stromě',
  'Vila',
  'Zámek nebo mlýn',
  'Statek nebo vinný sklep',
  'Hausbót',
  'Kemp nebo mobilheim',
] as const;

export const MOOD_TAGS = [
  'Wellness a relax',
  'Samota v přírodě',
  'Krb a atmosféra',
  'Romantika pro dva',
  'Pro rodiny',
  'Pro partu',
  'Hory a příroda',
  'Krásný výhled',
  'U vody',
  'Digitální detox',
  'Za vínem a jídlem',
  'Do hodiny od Prahy',
] as const;

export const AMENITIES = [
  'Celý objekt',
  'Snídaně v ceně',
  'Polopenze',
  'Restaurace',
  'Vířivka',
  'Sauna',
  'Venkovní koupací sud',
  'Bazén',
  'Krb',
  'Gril a ohniště',
  'Klimatizace',
  'Mazlíčci povoleni',
  'Pro rodiny s dětmi',
  'Jen pro dospělé',
  'Soukromé molo',
  'Wi-Fi zdarma',
  'Parkování u objektu',
] as const;

export const DROP_WINDOW_DAYS = 5;

export function calculateDeposit(discountPrice: number, rate = 0.12, minDeposit = 500): number {
  const raw = Math.round(discountPrice * rate);
  return Math.max(minDeposit, raw);
}

export function calculateGuestPriceFromNet(
  netOwnerCzk: number,
  rate = 0.12,
  minDeposit = 500
): number {
  const cleanNet = Math.max(0, Math.round(netOwnerCzk));
  if (cleanNet === 0) return 0;
  const fromRate = Math.ceil(cleanNet / (1 - rate) / 10) * 10;
  const fromMin = cleanNet + minDeposit;
  return Math.max(fromRate, fromMin);
}

export function calculateDiscountPercent(originalPrice: number, discountPrice: number): number {
  if (originalPrice <= 0) return 0;
  return Math.round(((originalPrice - discountPrice) / originalPrice) * 100);
}

export function daysUntilIsoDate(dateFromIso: string, now: Date = new Date()): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const parts = dateFromIso.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return 0;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function computeEffectivePricing(params: {
  original_price: number;
  discount_price: number;
  date_from: string;
  pricing_mode?: string | null;
  min_price?: number | null;
  drop_step_czk?: number | null;
  now?: Date;
}): EffectivePricing {
  const original = Math.max(0, Math.round(Number(params.original_price) || 0));
  const baseDiscount = Math.max(0, Math.round(Number(params.discount_price) || 0));
  const daysUntilStart = Math.max(0, daysUntilIsoDate(params.date_from, params.now));

  return {
    current_price: baseDiscount,
    base_discount_price: baseDiscount,
    original_price: original,
    savings_amount: Math.max(0, original - baseDiscount),
    discount_percent: calculateDiscountPercent(original, baseDiscount),
    pricing_mode: 'fixed',
    min_price: null,
    drop_step_czk: 0,
    days_until_start: daysUntilStart,
    drops_applied: 0,
    next_drop_price: null,
    next_drop_amount: 0,
    is_at_floor: true,
  };
}

export function formatCzk(amount: number): string {
  return `${Math.round(amount).toLocaleString('cs-CZ')} Kč`;
}

export function formatRatingCz(score: number): string {
  const safe = Math.min(5, Math.max(1, Number(score) || 4.9));
  return safe.toFixed(2).replace('.', ',');
}

export function formatDateCz(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  const day = Number(parts[2]);
  const month = Number(parts[1]);
  const year = Number(parts[0]);
  return `${day}. ${month}. ${year}`;
}

export function formatDateRangeCz(dateFrom: string, dateTo: string): string {
  if (!dateFrom || !dateTo) return '';
  const p1 = dateFrom.slice(0, 10).split('-');
  const p2 = dateTo.slice(0, 10).split('-');
  if (p1.length !== 3 || p2.length !== 3) return `${dateFrom} až ${dateTo}`;
  const d1 = Number(p1[2]);
  const m1 = Number(p1[1]);
  const d2 = Number(p2[2]);
  const m2 = Number(p2[1]);
  if (m1 === m2) {
    return `${d1}. až ${d2}. ${m2}.`;
  }
  return `${d1}. ${m1}. až ${d2}. ${m2}.`;
}

export function formatNightsCz(nights: number): string {
  if (nights === 1) return '1 noc';
  if (nights >= 2 && nights <= 4) return `${nights} noci`;
  return `${nights} nocí`;
}

export function formatPeopleCz(count: number): string {
  if (count === 1) return '1 osoba';
  if (count >= 2 && count <= 4) return `${count} osoby`;
  return `${count} osob`;
}

export function formatPetsCz(count: number): string {
  if (count === 1) return '1 pes';
  if (count >= 2 && count <= 4) return `${count} psi`;
  return `${count} psů`;
}

export function formatDateTimeCz(isoDateTime: string | null): string {
  if (!isoDateTime) return '';
  const d = new Date(isoDateTime);
  if (Number.isNaN(d.getTime())) return isoDateTime;
  return d.toLocaleString('cs-CZ', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildSpdPayload(params: {
  iban: string;
  amount: number;
  variableSymbol: string;
  message: string;
}): string {
  const cleanIban = params.iban.replace(/\s+/g, '').toUpperCase();
  const cleanAmount = Number(params.amount).toFixed(2);
  const cleanVs = params.variableSymbol.replace(/\D/g, '').slice(0, 10);
  const cleanMsg = params.message
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 .:/]/g, ' ')
    .trim()
    .slice(0, 60);
  return `SPD*1.0*ACC:${cleanIban}*AM:${cleanAmount}*CC:CZK*X-VS:${cleanVs}*MSG:${cleanMsg}`;
}

export const DEMAND_TAGS = [
  'Pes povolen',
  'Oplocený pozemek',
  'Vířivka / sauna',
  'Výčep / pípa',
  'Parta / oslava',
  'Pro rodiny s dětmi',
  'Bazén',
  'Krb / kamna',
  'Samota u lesa',
  'Blízko sjezdovky',
] as const;

export const DEMAND_MAX_RESPONSES = 5;
export const DEMAND_FREE_LEADS_LIMIT = 3;
export const DEMAND_ANNUAL_PASS_CZK = 3900;
export const DEMAND_CREDITS_PACK_CZK = 590;
export const DEMAND_CREDITS_PACK_COUNT = 5;

export type DemandStatus = 'pending_verification' | 'open' | 'closed' | 'matched';

export interface PublicDemand {
  id: number;
  region: string;
  date_from: string;
  date_to: string;
  nights: number;
  guests_count: number;
  pets_count: number;
  budget_czk: number;
  tags: string[];
  note: string;
  status: DemandStatus;
  responses_count: number;
  max_responses: number;
  matched_owners_count: number;
  created_at: string;
  demo_dispatch_token?: string | null;
}

export interface DemandOfferItem {
  id: number;
  demand_id: number;
  property_id: number;
  property_name: string;
  property_region: string;
  property_city: string;
  property_url: string;
  owner_name: string;
  owner_phone: string;
  owner_email: string;
  price_czk: number;
  message: string;
  is_selected: boolean;
  created_at: string;
}

export interface DemandRespondPayload {
  dispatch_token: string;
  demand: PublicDemand;
  owner: {
    property_id: number;
    property_name: string;
    owner_name: string;
    owner_email: string;
    owner_phone: string;
    owner_url: string;
    region: string;
    city: string;
    default_night_price: number;
    demand_plan: 'free' | 'annual';
    free_leads_used: number;
    free_leads_limit: number;
    lead_credits: number;
    annual_pass_until: string | null;
  };
  already_responded: boolean;
  existing_offer: {
    price_czk: number;
    property_url: string;
    message: string;
    created_at: string;
  } | null;
  can_respond: boolean;
  needs_upgrade: boolean;
}

export interface DemandGuestPayload {
  demand: PublicDemand & {
    guest_name: string;
    verified_at: string | null;
  };
  offers: DemandOfferItem[];
  demo_owner_links?: {
    property_name: string;
    region: string;
    dispatch_token: string;
    responded: boolean;
  }[];
}

