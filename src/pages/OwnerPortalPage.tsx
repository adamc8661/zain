import {
  ArrowRight,
  BedDouble,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  Link2,
  Plus,
  RefreshCw,
  Settings,
  Star,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { IcalRulesFields } from '../components/IcalRulesFields';
import { IcalSetupGuide } from '../components/IcalSetupGuide';
import { addDaysIso, WEEKDAYS_SUN_FIRST } from '../shared/dates';
import {
  calculateDeposit,
  calculateDiscountPercent,
  formatCzk,
  formatDateCz,
  formatDateRangeCz,
  formatDateTimeCz,
  formatNightsCz,
  formatRatingCz,
  ICAL_SOURCE_LABELS,
  type BlockedDateRange,
  type DetectedGap,
  type ExcludedDateInfo,
  type OwnerEarningsSummary,
  type PropertyIcalSource,
  type PropertyRecord,
  type PropertyUnit,
  type PublicOffer,
  type ReservationSummary,
  type UpcomingHoliday,
} from '../shared/types';

interface OwnerPortalPageProps {
  token: string;
  demoMode?: boolean;
  onNavigate: (path: string) => void;
}

interface OwnerPortalData {
  is_demo?: boolean;
  property: PropertyRecord;
  offers: PublicOffer[];
  units?: PropertyUnit[];
  reservations: ReservationSummary[];
  blocked_dates: BlockedDateRange[];
  detected_gaps: DetectedGap[];
  ical_sources?: PropertyIcalSource[];
  upcoming_holidays?: UpcomingHoliday[];
  excluded_dates?: ExcludedDateInfo[];
  earnings?: OwnerEarningsSummary;
  ical_export_path: string;
}

type PortalTab = 'calendar' | 'slots' | 'settings';

function getDayShortLabel(iso: string): { weekday: string; dayNum: string; monthNum: string } {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return {
    weekday: WEEKDAYS_SUN_FIRST[dt.getUTCDay()],
    dayNum: String(d),
    monthNum: String(m),
  };
}

export function OwnerPortalPage({ token, demoMode = false, onNavigate }: OwnerPortalPageProps) {
  const isDemo = Boolean(demoMode && !token);

  // Entry view state
  const [lookupEmail, setLookupEmail] = useState('');
  const [manualToken, setManualToken] = useState('');
  const [lookupMsg, setLookupMsg] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);

  // Authenticated or demo portal state
  const [data, setData] = useState<OwnerPortalData | null>(null);
  const [loading, setLoading] = useState(Boolean(token || demoMode));
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [activeTab, setActiveTab] = useState<PortalTab>('calendar');

  // Multi-iCal sources & automatic publishing rules
  const [newIcalLabel, setNewIcalLabel] = useState<string>(ICAL_SOURCE_LABELS[0]);
  const [newIcalUrl, setNewIcalUrl] = useState('');
  const [addingIcalSource, setAddingIcalSource] = useState(false);
  const [removingSourceId, setRemovingSourceId] = useState<number | null>(null);
  const [icalAutoPublish, setIcalAutoPublish] = useState(true);
  const [icalExcludeWeekends, setIcalExcludeWeekends] = useState(false);
  const [icalExcludeHolidays, setIcalExcludeHolidays] = useState(false);
  const [icalAutoDiscount, setIcalAutoDiscount] = useState('25');
  const [icalAutoHorizon, setIcalAutoHorizon] = useState('21');
  const [savingIcalRules, setSavingIcalRules] = useState(false);
  const [syncingIcal, setSyncingIcal] = useState(false);
  const [copiedExport, setCopiedExport] = useState(false);

  // Simple manual slot form
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [slotDateFrom, setSlotDateFrom] = useState(() =>
    addDaysIso(new Date().toISOString().slice(0, 10), 2)
  );
  const [slotDateTo, setSlotDateTo] = useState(() =>
    addDaysIso(new Date().toISOString().slice(0, 10), 4)
  );
  const [slotOriginalPrice, setSlotOriginalPrice] = useState('12000');
  const [slotDiscountPrice, setSlotDiscountPrice] = useState('8900');
  const [slotUnitId, setSlotUnitId] = useState<string>('');
  const [slotSubmitting, setSlotSubmitting] = useState(false);
  const [slotError, setSlotError] = useState('');

  // Settings tab: Check-in/out, Google Rating, Room types
  const [checkinTime, setCheckinTime] = useState('15:00');
  const [checkoutTime, setCheckoutTime] = useState('10:00');
  const [savingTimes, setSavingTimes] = useState(false);

  const [googlePlaceId, setGooglePlaceId] = useState('');
  const [googleRatingScore, setGoogleRatingScore] = useState('');
  const [googleReviewsCount, setGoogleReviewsCount] = useState('');
  const [savingGoogleRating, setSavingGoogleRating] = useState(false);

  const [showUnitForm, setShowUnitForm] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');
  const [newUnitCapacity, setNewUnitCapacity] = useState('2');
  const [newUnitPrice, setNewUnitPrice] = useState('4500');
  const [newUnitCount, setNewUnitCount] = useState('1');
  const [savingUnit, setSavingUnit] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 5000);
  };

  const applyPortalData = useCallback((payload: OwnerPortalData) => {
    setData(payload);
    setIcalAutoPublish(payload.property.ical_auto_publish !== false);
    setIcalExcludeWeekends(Boolean(payload.property.ical_exclude_weekends));
    setIcalExcludeHolidays(Boolean(payload.property.ical_exclude_holidays));
    setIcalAutoDiscount(String(payload.property.ical_auto_discount_percent || 25));
    setIcalAutoHorizon(String(payload.property.ical_auto_horizon_days || 21));
    setCheckinTime(payload.property.checkin_time || '15:00');
    setCheckoutTime(payload.property.checkout_time || '10:00');
    setGooglePlaceId(payload.property.google_place_id || '');
    setGoogleRatingScore(
      payload.property.rating_score && payload.property.rating_score > 0
        ? String(payload.property.rating_score)
        : ''
    );
    setGoogleReviewsCount(
      payload.property.reviews_count && payload.property.reviews_count > 0
        ? String(payload.property.reviews_count)
        : ''
    );
    if (payload.units && payload.units.length > 0) {
      setSlotUnitId((prev) =>
        prev && payload.units?.some((u) => String(u.id) === prev)
          ? prev
          : String(payload.units![0].id)
      );
    }
  }, []);

  const loadPortal = useCallback(async () => {
    if (!token && !isDemo) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const endpoint = isDemo ? '/api/owner-demo' : `/api/owner/${encodeURIComponent(token)}`;
      const res = await fetch(endpoint);
      const payload = (await res.json()) as OwnerPortalData & { error?: string };
      if (!res.ok || !payload.property) {
        throw new Error(payload.error || 'Odkaz do Portálu majitele není platný.');
      }
      applyPortalData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nepodařilo se načíst Portál majitele.');
    } finally {
      setLoading(false);
    }
  }, [token, isDemo, applyPortalData]);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  const handleRequestLink = async (e: FormEvent) => {
    e.preventDefault();
    setLookupError('');
    setLookupMsg('');
    setLookupLoading(true);
    try {
      const res = await fetch('/api/owner/request-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: lookupEmail }),
      });
      const resData = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setLookupError(resData.error || 'Odeslání se nezdařilo.');
      } else {
        setLookupMsg(resData.message || 'Odkaz jsme odeslali na váš e-mail.');
      }
    } catch {
      setLookupError('Nepodařilo se spojit se serverem.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleOpenManualToken = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = manualToken.trim().replace(/^.*token=/i, '');
    if (!cleaned) return;
    onNavigate(`/majitel?token=${encodeURIComponent(cleaned)}`);
  };

  const handleSaveIcalRules = async () => {
    if (isDemo) {
      setData((prev) =>
        prev
          ? {
              ...prev,
              property: {
                ...prev.property,
                ical_auto_publish: icalAutoPublish,
                ical_exclude_weekends: icalExcludeWeekends,
                ical_exclude_holidays: icalExcludeHolidays,
                ical_auto_discount_percent: Number(icalAutoDiscount) || 25,
                ical_auto_horizon_days: Number(icalAutoHorizon) || 21,
              },
            }
          : prev
      );
      showToast(
        'Ukázkový režim: pravidla automatického iCal se projevila v náhledu. U vlastního objektu se uloží natrvalo.'
      );
      return;
    }
    if (!token) return;
    setSavingIcalRules(true);
    try {
      const res = await fetch(`/api/owner/${encodeURIComponent(token)}/property`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ical_auto_publish: icalAutoPublish,
          ical_exclude_weekends: icalExcludeWeekends,
          ical_exclude_holidays: icalExcludeHolidays,
          ical_auto_discount_percent: Number(icalAutoDiscount) || 25,
          ical_auto_horizon_days: Number(icalAutoHorizon) || 21,
          apply_auto_publish: true,
        }),
      });
      const payload = (await res.json()) as OwnerPortalData & { message?: string; error?: string };
      if (!res.ok) {
        showToast(payload.error || 'Pravidla iCal se nepodařilo uložit.');
      } else {
        applyPortalData(payload);
        showToast(payload.message || 'Pravidla automatického iCal jsme uložili.');
      }
    } catch {
      showToast('Chyba při komunikaci se serverem.');
    } finally {
      setSavingIcalRules(false);
    }
  };

  const handleAddIcalSource = async (e: FormEvent) => {
    e.preventDefault();
    if (!newIcalUrl.trim()) return;
    if (isDemo) {
      const nowIso = new Date().toISOString();
      const demoSource: PropertyIcalSource = {
        id: Date.now(),
        property_id: data?.property.id || 0,
        label: newIcalLabel,
        url: newIcalUrl.trim(),
        last_synced_at: nowIso,
        last_error: null,
        events_count: 4,
        created_at: nowIso,
      };
      setData((prev) =>
        prev ? { ...prev, ical_sources: [...(prev.ical_sources || []), demoSource] } : prev
      );
      setNewIcalUrl('');
      showToast('Ukázkový režim: kalendář se přidal do náhledu. U vlastního objektu se ihned synchronizuje.');
      return;
    }
    if (!token) return;
    setAddingIcalSource(true);
    try {
      const res = await fetch(`/api/owner/${encodeURIComponent(token)}/ical/sources`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: newIcalLabel,
          url: newIcalUrl.trim(),
        }),
      });
      const payload = (await res.json()) as OwnerPortalData & { message?: string; error?: string };
      if (!res.ok) {
        showToast(payload.error || 'Kalendář se nepodařilo připojit.');
      } else {
        applyPortalData(payload);
        setNewIcalUrl('');
        const usedLabels = new Set((payload.ical_sources || []).map((s) => s.label));
        const nextUnused = ICAL_SOURCE_LABELS.find((l) => !usedLabels.has(l));
        if (nextUnused) setNewIcalLabel(nextUnused);
        showToast(payload.message || 'Kalendář jsme připojili a synchronizovali.');
      }
    } catch {
      showToast('Chyba při komunikaci se serverem.');
    } finally {
      setAddingIcalSource(false);
    }
  };

  const handleRemoveIcalSource = async (sourceId: number) => {
    if (isDemo) {
      setData((prev) =>
        prev
          ? {
              ...prev,
              ical_sources: (prev.ical_sources || []).filter((s) => s.id !== sourceId),
            }
          : prev
      );
      showToast('Ukázkový režim: kalendář byl odebrán z náhledu.');
      return;
    }
    if (!token) return;
    setRemovingSourceId(sourceId);
    try {
      const res = await fetch(
        `/api/owner/${encodeURIComponent(token)}/ical/sources/${sourceId}`,
        { method: 'DELETE' }
      );
      const payload = (await res.json()) as OwnerPortalData & { message?: string; error?: string };
      if (!res.ok) {
        showToast(payload.error || 'Kalendář se nepodařilo odebrat.');
      } else {
        applyPortalData(payload);
        showToast(payload.message || 'Kalendář jsme odebrali.');
      }
    } catch {
      showToast('Chyba při komunikaci se serverem.');
    } finally {
      setRemovingSourceId(null);
    }
  };

  const handleIcalSync = async (useSample: boolean) => {
    if (isDemo) {
      const nowIso = new Date().toISOString();
      setData((prev) =>
        prev
          ? {
              ...prev,
              ical_sources: (prev.ical_sources || []).map((s) => ({
                ...s,
                last_synced_at: nowIso,
                last_error: null,
              })),
            }
          : prev
      );
      showToast('Ukázkový režim: synchronizace Booking.com a Airbnb proběhla bez kolizí.');
      return;
    }
    if (!token) return;
    setSyncingIcal(true);
    setSlotError('');
    try {
      const res = await fetch(`/api/owner/${encodeURIComponent(token)}/ical/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(useSample
            ? { use_sample: true }
            : newIcalUrl.trim()
              ? { ical_url: newIcalUrl.trim(), label: newIcalLabel }
              : {}),
          ical_auto_publish: icalAutoPublish,
          ical_exclude_weekends: icalExcludeWeekends,
          ical_exclude_holidays: icalExcludeHolidays,
          ical_auto_discount_percent: Number(icalAutoDiscount) || 25,
          ical_auto_horizon_days: Number(icalAutoHorizon) || 21,
        }),
      });
      const payload = (await res.json()) as OwnerPortalData & { message?: string; error?: string };
      if (!res.ok) {
        showToast(payload.error || 'Synchronizace kalendáře se nezdařila.');
      } else {
        applyPortalData(payload);
        if (!useSample && newIcalUrl.trim()) setNewIcalUrl('');
        showToast(payload.message || 'Kalendáře jsme synchronizovali.');
      }
    } catch {
      showToast('Chyba při komunikaci se serverem.');
    } finally {
      setSyncingIcal(false);
    }
  };

  const handleToggleDay = async (dayIso: string) => {
    if (isDemo) {
      const existing = (data?.blocked_dates || []).find(
        (b) => b.date_from <= dayIso && b.date_to > dayIso
      );
      if (existing && existing.source !== 'manual') {
        showToast('Ukázkový režim: tento den je obsazený z Booking/Airbnb nebo z rezervace.');
        return;
      }
      setData((prev) => {
        if (!prev) return prev;
        if (existing) {
          return {
            ...prev,
            blocked_dates: prev.blocked_dates.filter((b) => b.id !== existing.id),
          };
        }
        return {
          ...prev,
          blocked_dates: [
            ...prev.blocked_dates,
            {
              id: Date.now(),
              property_id: prev.property.id,
              date_from: dayIso,
              date_to: addDaysIso(dayIso, 1),
              source: 'manual',
              summary: 'Ruční blokace (ukázka)',
              created_at: new Date().toISOString(),
            },
          ],
        };
      });
      showToast(
        existing
          ? 'Ukázkový režim: den byl v náhledu uvolněn.'
          : 'Ukázkový režim: den byl v náhledu označen jako obsazený.'
      );
      return;
    }
    if (!token) return;
    try {
      const res = await fetch(`/api/owner/${encodeURIComponent(token)}/blocks/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: dayIso }),
      });
      const payload = (await res.json()) as OwnerPortalData & { message?: string; error?: string };
      if (!res.ok) {
        showToast(payload.error || 'Den nelze změnit.');
      } else {
        applyPortalData(payload);
        if (payload.message) showToast(payload.message);
      }
    } catch {
      showToast('Nepodařilo se uložit změnu v kalendáři.');
    }
  };

  const handleCreateSlot = async (e: FormEvent) => {
    e.preventDefault();
    if (isDemo) {
      setSlotError('');
      const orig = Number(slotOriginalPrice) || 0;
      const disc = Number(slotDiscountPrice) || 0;
      if (!slotDateFrom || !slotDateTo || slotDateTo <= slotDateFrom) {
        setSlotError('Vyberte platný termín od–do.');
        return;
      }
      if (disc <= 0 || orig <= disc) {
        setSlotError('Last-minute cena musí být nižší než běžná cena.');
        return;
      }
      const nights = Math.max(
        1,
        Math.round(
          (new Date(`${slotDateTo}T00:00:00Z`).getTime() -
            new Date(`${slotDateFrom}T00:00:00Z`).getTime()) /
            86400000
        )
      );
      if (nights < 2) {
        setSlotError('Minimální délka pobytu jsou 2 noci.');
        return;
      }
      const baseOffer = data?.offers[0];
      const deposit = calculateDeposit(disc);
      const demoOffer: PublicOffer = {
        id: Date.now(),
        property_id: data?.property.id || 0,
        unit_id: slotUnitId ? Number(slotUnitId) : null,
        unit_name:
          data?.units?.find((u) => String(u.id) === slotUnitId)?.name || baseOffer?.unit_name || '',
        slug: baseOffer?.slug || 'ukazkovy-termin',
        public_title: data?.property.public_title || data?.property.name || 'Ukázkový objekt',
        property_name: data?.property.name || 'Ukázkový objekt',
        property_address: data?.property.address || '',
        property_type: data?.property.property_type || 'Chalupa',
        region: data?.property.region || 'Krkonoše',
        city: data?.property.city || 'Rokytnice nad Jizerou',
        mood_tags: data?.property.mood_tags || [],
        capacity: data?.property.capacity || 4,
        date_from: slotDateFrom,
        date_to: slotDateTo,
        nights,
        original_price: orig,
        discount_price: disc,
        base_discount_price: disc,
        savings_amount: Math.max(0, orig - disc),
        discount_percent: calculateDiscountPercent(orig, disc),
        deposit_amount: deposit,
        remaining_amount: Math.max(0, disc - deposit),
        pricing_mode: 'fixed',
        min_price: null,
        drop_step_czk: 0,
        next_drop_price: null,
        next_drop_amount: 0,
        days_until_start: 2,
        is_at_floor: false,
        booking_mode: 'instant',
        ical_connected: true,
        owner_name: data?.property.owner_name || 'Ukázkový majitel',
        owner_phone: data?.property.owner_phone || '',
        owner_email: data?.property.owner_email || '',
        owner_url: data?.property.owner_url || '',
        status: 'active',
        description: data?.property.description || '',
        amenities: data?.property.amenities || [],
        images: data?.property.images || [],
        is_featured: false,
        checkin_time: checkinTime,
        checkout_time: checkoutTime,
        rating_score: data?.property.rating_score || 4.9,
        reviews_count: data?.property.reviews_count || 42,
        created_at: new Date().toISOString(),
      };
      setData((prev) => (prev ? { ...prev, offers: [demoOffer, ...prev.offers] } : prev));
      showToast('Ukázkový režim: nový termín se zobrazil v náhledu.');
      return;
    }
    if (!token) return;
    setSlotError('');
    setSlotSubmitting(true);
    try {
      const res = await fetch(`/api/owner/${encodeURIComponent(token)}/slots`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date_from: slotDateFrom,
          date_to: slotDateTo,
          original_price: Number(slotOriginalPrice),
          discount_price: Number(slotDiscountPrice),
          unit_id: slotUnitId ? Number(slotUnitId) : null,
          pricing_mode: 'fixed',
          booking_mode: 'instant',
        }),
      });
      const payload = (await res.json()) as OwnerPortalData & { message?: string; error?: string };
      if (!res.ok) {
        setSlotError(payload.error || 'Termín se nepodařilo zveřejnit.');
      } else {
        applyPortalData(payload);
        showToast(payload.message || 'Termín jsme zveřejnili.');
      }
    } catch {
      setSlotError('Chyba připojení k serveru.');
    } finally {
      setSlotSubmitting(false);
    }
  };

  const handleSlotStatus = async (slotId: number, status: 'withdrawn' | 'active') => {
    if (isDemo) {
      setData((prev) =>
        prev
          ? {
              ...prev,
              offers: prev.offers.map((o) => (o.id === slotId ? { ...o, status } : o)),
            }
          : prev
      );
      showToast(
        status === 'withdrawn'
          ? 'Ukázkový režim: termín byl v náhledu stažen.'
          : 'Ukázkový režim: termín byl v náhledu znovu aktivován.'
      );
      return;
    }
    if (!token) return;
    const res = await fetch(`/api/owner/${encodeURIComponent(token)}/slots/${slotId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const payload = (await res.json()) as OwnerPortalData & { message?: string; error?: string };
    if (res.ok) {
      applyPortalData(payload);
      showToast(payload.message || 'Stav termínu jsme změnili.');
    } else {
      showToast(payload.error || 'Změna stavu se nezdařila.');
    }
  };

  const handleReservationDecision = async (reservationId: number, action: 'approve' | 'reject') => {
    if (isDemo) {
      setData((prev) =>
        prev
          ? {
              ...prev,
              reservations: prev.reservations.map((r) =>
                r.id === reservationId
                  ? { ...r, status: action === 'approve' ? 'confirmed' : 'cancelled' }
                  : r
              ),
            }
          : prev
      );
      showToast('Ukázkový režim: stav rezervace byl aktualizován v náhledu.');
      return;
    }
    if (!token) return;
    const res = await fetch(
      `/api/owner/${encodeURIComponent(token)}/reservations/${reservationId}/decision`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      }
    );
    const payload = (await res.json()) as OwnerPortalData & { message?: string; error?: string };
    if (res.ok) {
      applyPortalData(payload);
      showToast(payload.message || 'Rozhodnutí jsme uložili.');
    } else {
      showToast(payload.error || 'Akci se nepodařilo provést.');
    }
  };

  const handleSaveTimes = async (e: FormEvent) => {
    e.preventDefault();
    if (isDemo) {
      setData((prev) =>
        prev
          ? {
              ...prev,
              property: {
                ...prev.property,
                checkin_time: checkinTime,
                checkout_time: checkoutTime,
              },
            }
          : prev
      );
      showToast('Ukázkový režim: časy příjezdu a odjezdu byly aktualizovány v náhledu.');
      return;
    }
    if (!token) return;
    setSavingTimes(true);
    try {
      const res = await fetch(`/api/owner/${encodeURIComponent(token)}/property`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ checkin_time: checkinTime, checkout_time: checkoutTime }),
      });
      const payload = (await res.json()) as OwnerPortalData & { message?: string; error?: string };
      if (!res.ok) {
        showToast(payload.error || 'Časy se nepodařilo uložit.');
      } else {
        applyPortalData(payload);
        showToast(payload.message || 'Časy příjezdu a odjezdu jsme uložili.');
      }
    } catch {
      showToast('Chyba připojení k serveru.');
    } finally {
      setSavingTimes(false);
    }
  };

  const handleSaveGoogleRating = async (e: FormEvent) => {
    e.preventDefault();
    if (isDemo) {
      setData((prev) =>
        prev
          ? {
              ...prev,
              property: {
                ...prev.property,
                google_place_id: googlePlaceId.trim(),
                rating_score: googleRatingScore
                  ? Number(googleRatingScore.replace(',', '.'))
                  : prev.property.rating_score,
                reviews_count: googleReviewsCount
                  ? Number(googleReviewsCount)
                  : prev.property.reviews_count,
              },
            }
          : prev
      );
      showToast('Ukázkový režim: hodnocení Google bylo aktualizováno v náhledu.');
      return;
    }
    if (!token) return;
    setSavingGoogleRating(true);
    try {
      const res = await fetch(`/api/owner/${encodeURIComponent(token)}/google-rating`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          google_place_id: googlePlaceId.trim(),
          rating_score: googleRatingScore ? Number(googleRatingScore.replace(',', '.')) : undefined,
          reviews_count: googleReviewsCount ? Number(googleReviewsCount) : undefined,
        }),
      });
      const payload = (await res.json()) as OwnerPortalData & { message?: string; error?: string };
      if (!res.ok) {
        showToast(payload.error || 'Hodnocení se nepodařilo uložit.');
      } else {
        applyPortalData(payload);
        showToast(payload.message || 'Hodnocení z Google bylo uloženo.');
      }
    } catch {
      showToast('Chyba připojení k serveru.');
    } finally {
      setSavingGoogleRating(false);
    }
  };

  const handleCreateUnit = async (e: FormEvent) => {
    e.preventDefault();
    if (isDemo) {
      if (!newUnitName.trim()) return;
      const demoUnit: PropertyUnit = {
        id: Date.now(),
        property_id: data?.property.id || 0,
        name: newUnitName.trim(),
        capacity: Number(newUnitCapacity) || 2,
        default_night_price: Number(newUnitPrice) || 4000,
        units_count: Number(newUnitCount) || 1,
        description: '',
        created_at: new Date().toISOString(),
      };
      setData((prev) => (prev ? { ...prev, units: [...(prev.units || []), demoUnit] } : prev));
      setNewUnitName('');
      setShowUnitForm(false);
      showToast('Ukázkový režim: typ pokoje byl přidán do náhledu.');
      return;
    }
    if (!token) return;
    setSavingUnit(true);
    try {
      const res = await fetch(`/api/owner/${encodeURIComponent(token)}/units`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newUnitName,
          capacity: Number(newUnitCapacity) || 2,
          default_night_price: Number(newUnitPrice) || 4000,
          units_count: Number(newUnitCount) || 1,
          description: '',
        }),
      });
      const payload = (await res.json()) as OwnerPortalData & { message?: string; error?: string };
      if (!res.ok) {
        showToast(payload.error || 'Typ pokoje se nepodařilo uložit.');
      } else {
        applyPortalData(payload);
        setNewUnitName('');
        setShowUnitForm(false);
        showToast(payload.message || 'Typ pokoje jsme přidali.');
      }
    } catch {
      showToast('Chyba připojení k serveru.');
    } finally {
      setSavingUnit(false);
    }
  };

  const handleDeleteUnit = async (unitId: number) => {
    if (isDemo) {
      setData((prev) =>
        prev ? { ...prev, units: (prev.units || []).filter((u) => u.id !== unitId) } : prev
      );
      showToast('Ukázkový režim: typ pokoje byl odebrán z náhledu.');
      return;
    }
    if (!token) return;
    const res = await fetch(`/api/owner/${encodeURIComponent(token)}/units/${unitId}`, {
      method: 'DELETE',
    });
    const payload = (await res.json()) as OwnerPortalData & { message?: string; error?: string };
    if (res.ok) {
      applyPortalData(payload);
      showToast(payload.message || 'Typ pokoje odebrán.');
    }
  };

  const calendarDays = useMemo(() => {
    const blocked = data?.blocked_dates || [];
    const offers = data?.offers || [];
    const excludedMap = new Map((data?.excluded_dates || []).map((e) => [e.date, e]));
    return Array.from({ length: 21 }, (_, idx) => {
      const iso = addDaysIso(todayIso, idx);
      const block = blocked.find((b) => b.date_from <= iso && b.date_to > iso);
      const activeOffer = offers.find(
        (o) => ['active', 'checking'].includes(o.status) && o.date_from <= iso && o.date_to > iso
      );
      const excluded = excludedMap.get(iso) || null;
      return {
        iso,
        ...getDayShortLabel(iso),
        blockSource: block?.source || null,
        blockSummary: block?.summary || '',
        hasActiveOffer: Boolean(activeOffer),
        excludedReason: excluded?.reason || null,
        excludedLabel: excluded?.label || '',
      };
    });
  }, [data?.blocked_dates, data?.offers, data?.excluded_dates, todayIso]);

  const slotPreview = useMemo(() => {
    const orig = Number(slotOriginalPrice) || 0;
    const disc = Number(slotDiscountPrice) || 0;
    const pct = calculateDiscountPercent(orig, disc);
    const deposit = calculateDeposit(disc);
    const remaining = Math.max(0, disc - deposit);
    return { orig, disc, pct, deposit, remaining };
  }, [slotOriginalPrice, slotDiscountPrice]);

  // 1. Entry screen when no token and not in demo mode
  if (!token && !isDemo) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h1 className="font-editorial text-3xl sm:text-4xl font-bold tracking-tight text-[#161A18]">
            Správa objektu a automatického iCal
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-zinc-600 leading-relaxed">
            Připojte iCal kalendář, nastavte slevu a případně vylučte víkendy nebo státní svátky.
            Volné termíny se pak vkládají i stahují samy.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 bg-white p-6 sm:p-8 ring-1 ring-stone-200/90 space-y-6">
            <div>
              <h2 className="text-lg font-extrabold text-[#161A18]">Přihlášení bez hesla</h2>
              <p className="mt-1 text-xs text-zinc-600">
                Zadejte svůj e-mail a pošleme vám soukromý odkaz do Portálu majitele.
              </p>
            </div>

            <form onSubmit={handleRequestLink} className="space-y-3">
              <input
                type="email"
                required
                value={lookupEmail}
                onChange={(e) => setLookupEmail(e.target.value)}
                placeholder="majitel@chalupa.cz"
                aria-label="E-mail majitele"
                className="w-full border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
              />

              {lookupError && (
                <div className="bg-red-50 p-3 text-xs font-semibold text-red-800">
                  {lookupError}
                </div>
              )}
              {lookupMsg && (
                <div className="bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
                  {lookupMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={lookupLoading}
                className="w-full bg-[#161A18] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[#00B86B] disabled:opacity-60 cursor-pointer"
              >
                {lookupLoading ? 'Odesílám odkaz' : 'Poslat přístupový odkaz na e-mail'}
              </button>
            </form>

            <div className="border-t border-stone-100 pt-5">
              <form onSubmit={handleOpenManualToken} className="space-y-2">
                <label className="block text-xs font-bold text-zinc-700">
                  Máte už svůj přístupový odkaz nebo kód?
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualToken}
                    onChange={(e) => setManualToken(e.target.value)}
                    placeholder="Vložte odkaz nebo kód"
                    className="flex-1 border border-stone-200 px-3.5 py-2 text-sm focus:border-[#00B86B] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-[#161A18] hover:border-[#161A18] whitespace-nowrap cursor-pointer"
                  >
                    Otevřít
                  </button>
                </div>
              </form>
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#FAF9F6] p-6 sm:p-8 ring-1 ring-stone-200/80 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <h2 className="text-lg font-extrabold text-[#161A18]">Přidáváte objekt poprvé?</h2>
              <ul className="space-y-2.5 text-xs text-zinc-700 leading-relaxed">
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-[#00B86B] shrink-0 mt-0.5" />
                  <span>Inzerce je zdarma bez měsíčních poplatků.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-[#00B86B] shrink-0 mt-0.5" />
                  <span>Obousměrný iCal pro Booking, Airbnb i Google Kalendář.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-[#00B86B] shrink-0 mt-0.5" />
                  <span>Možnost vyloučit víkendy a státní svátky jedním klikem.</span>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => onNavigate('/pridat-termin')}
                className="inline-flex w-full items-center justify-center gap-2 bg-[#00B86B] px-5 py-3.5 text-sm font-extrabold text-white transition-colors hover:bg-[#009E5B] cursor-pointer"
              >
                Přidat objekt zdarma
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/majitel?demo=1')}
                className="inline-flex w-full items-center justify-center gap-2 border border-stone-300 bg-white px-5 py-3 text-sm font-bold text-[#161A18] transition-colors hover:border-[#161A18] cursor-pointer"
              >
                <Eye className="h-4 w-4 text-[#00B86B]" />
                Vyzkoušet ukázku Portálu majitele
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="h-96 animate-pulse bg-stone-100" />
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="text-2xl font-extrabold text-[#161A18]">Portál majitele není dostupný</h1>
        <p className="mt-2 text-sm text-zinc-600">
          {error || 'Zkontrolujte prosím svůj přístupový odkaz.'}
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/majitel')}
          className="mt-6 bg-[#161A18] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#00B86B] cursor-pointer"
        >
          Zpět na vstup pro majitele
        </button>
      </main>
    );
  }

  const {
    property,
    offers,
    units = [],
    reservations,
    ical_sources: icalSources = [],
    upcoming_holidays: upcomingHolidays = [],
    ical_export_path: icalExportPath,
  } = data;

  const fullExportUrl = `${window.location.origin}${icalExportPath}`;
  const activeOffersCount = offers.filter((o) => o.status === 'active').length;
  const confirmedCount =
    data.earnings?.paid_reservations_count ??
    reservations.filter((r) => r.status === 'confirmed').length;
  const ownerTotalPayout = data.earnings?.total_owner_payout_czk ?? 0;
  const propertyRatingScore = property.rating_score ?? 0;
  const propertyReviewsCount = property.reviews_count ?? 0;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {isDemo && (
        <section className="bg-[#161A18] text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Eye className="h-5 w-5 text-[#00B86B] shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-extrabold text-white">
                Ukázkový režim Portálu majitele
              </div>
              <p className="mt-0.5 text-xs text-stone-300 leading-relaxed">
                Prohlížíte si vzorový objekt. Vše si můžete vyzkoušet, změny se ukládají jen v
                náhledu.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/pridat-termin')}
              className="inline-flex items-center gap-1.5 bg-[#00B86B] px-4 py-2 text-xs font-extrabold text-white transition-colors hover:bg-[#009E5B] cursor-pointer"
            >
              Přidat vlastní objekt
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/majitel')}
              className="border border-white/25 px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-white/10 cursor-pointer"
            >
              Zavřít ukázku
            </button>
          </div>
        </section>
      )}

      {/* Compact Property Header */}
      <section className="bg-white p-6 ring-1 ring-stone-200/90 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-zinc-500">
            <span className="font-bold text-[#00B86B]">{property.property_type}</span>
            <span aria-hidden="true" className="font-extrabold">•</span>
            <span>
              {property.region}, {property.city}
            </span>
            {propertyRatingScore > 0 && propertyReviewsCount > 0 && (
              <>
                <span aria-hidden="true" className="font-extrabold">•</span>
                <span className="inline-flex items-center gap-1 font-bold text-[#161A18] tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  {formatRatingCz(propertyRatingScore)} ({propertyReviewsCount} • Google)
                </span>
              </>
            )}
          </div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#161A18]">
            {property.name}
          </h1>
          <p className="text-xs text-zinc-500">{property.address}</p>
        </div>

        {/* 3 Clean KPI stats */}
        <div className="grid grid-cols-3 gap-3 text-left sm:text-right shrink-0">
          <div className="bg-[#FAF9F6] px-4 py-2.5 ring-1 ring-stone-200/80">
            <div className="text-[11px] font-semibold text-zinc-500">Aktivní termíny</div>
            <div className="mt-0.5 text-lg font-extrabold text-[#161A18] tabular-nums">
              {activeOffersCount}
            </div>
          </div>
          <div className="bg-[#FAF9F6] px-4 py-2.5 ring-1 ring-stone-200/80">
            <div className="text-[11px] font-semibold text-zinc-500">Rezervace</div>
            <div className="mt-0.5 text-lg font-extrabold text-[#161A18] tabular-nums">
              {confirmedCount}
            </div>
          </div>
          <div className="bg-emerald-50/70 px-4 py-2.5 ring-1 ring-emerald-200/80">
            <div className="text-[11px] font-semibold text-[#009E5B]">Tržby pro vás</div>
            <div className="mt-0.5 text-lg font-extrabold text-[#161A18] tabular-nums">
              {formatCzk(ownerTotalPayout)}
            </div>
          </div>
        </div>
      </section>

      {toast && (
        <div className="flex items-center gap-2.5 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-950 ring-1 ring-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#009E5B]" />
          <span>{toast}</span>
        </div>
      )}

      {/* 3 Clean Top-Level Tabs */}
      <nav className="flex flex-wrap items-center gap-1 border-b border-stone-200">
        {(
          [
            { id: 'calendar', label: 'Kalendář a iCal', icon: Calendar },
            {
              id: 'slots',
              label: `Termíny a rezervace (${offers.length + reservations.length})`,
              icon: CheckCircle2,
            },
            { id: 'settings', label: 'Nastavení objektu', icon: Settings },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative inline-flex items-center gap-2 px-4 py-3 text-xs font-bold transition-colors cursor-pointer ${
                isActive ? 'text-[#00B86B]' : 'text-zinc-600 hover:text-[#161A18]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {isActive && <span className="absolute inset-x-0 -bottom-px h-0.5 bg-[#00B86B]" />}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: KALENDÁŘ A ICAL */}
      {activeTab === 'calendar' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left 7 cols: iCal sync + Auto-publish rules + 21-day Calendar */}
          <div className="lg:col-span-7 space-y-6">
            <section className="bg-white p-6 ring-1 ring-stone-200/90 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold text-[#161A18]">
                    Napojené iCal kalendáře ({icalSources.length})
                  </h2>
                  <p className="mt-1 text-xs text-zinc-500 leading-relaxed">
                    Připojte iCal z Booking.com, Airbnb, Previa i Google Kalendáře najednou. Všechny
                    obsazené noci se sloučí a volné bloky od 2 nocí se zveřejní samy.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {icalSources.length > 0 && (
                    <button
                      type="button"
                      disabled={syncingIcal}
                      onClick={() => void handleIcalSync(false)}
                      className="inline-flex items-center justify-center gap-1.5 bg-[#161A18] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#00B86B] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncingIcal ? 'animate-spin' : ''}`} />
                      Synchronizovat vše
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={syncingIcal}
                    onClick={() => void handleIcalSync(true)}
                    className="border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-[#161A18] hover:border-[#161A18] whitespace-nowrap cursor-pointer"
                  >
                    Ukázkový iCal
                  </button>
                </div>
              </div>

              {/* Connected iCal feeds list */}
              {icalSources.length > 0 && (
                <div className="divide-y divide-stone-200 border border-stone-200">
                  {icalSources.map((src) => (
                    <div
                      key={src.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#FAF9F6] px-3.5 py-2.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="bg-[#161A18] px-2 py-0.5 text-[10px] font-bold text-white">
                            {src.label}
                          </span>
                          <span className="text-[11px] font-semibold text-[#009E5B] tabular-nums">
                            {src.events_count}{' '}
                            {src.events_count === 1
                              ? 'obsazený blok'
                              : src.events_count >= 2 && src.events_count <= 4
                                ? 'obsazené bloky'
                                : 'obsazených bloků'}
                          </span>
                          {src.last_synced_at && (
                            <span className="text-[11px] text-zinc-400 tabular-nums">
                              • {formatDateTimeCz(src.last_synced_at)}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-500 truncate">{src.url}</div>
                        {src.last_error && (
                          <div className="text-[11px] font-semibold text-red-700">
                            Chyba synchronizace: {src.last_error}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={removingSourceId === src.id}
                        onClick={() => void handleRemoveIcalSource(src.id)}
                        title="Odebrat kalendář"
                        className="self-start sm:self-center inline-flex items-center gap-1 border border-stone-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-zinc-600 hover:border-red-300 hover:text-red-700 disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Odebrat
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Add another iCal feed form */}
              <form onSubmit={handleAddIcalSource} className="flex flex-col sm:flex-row gap-2">
                <select
                  value={newIcalLabel}
                  onChange={(e) => setNewIcalLabel(e.target.value)}
                  aria-label="Zdroj kalendáře"
                  className="border border-stone-200 bg-white px-3 py-2.5 text-xs font-bold text-[#161A18] focus:border-[#00B86B] focus:outline-none sm:w-40 shrink-0"
                >
                  {ICAL_SOURCE_LABELS.map((lbl) => (
                    <option key={lbl} value={lbl}>
                      {lbl}
                    </option>
                  ))}
                </select>
                <input
                  type="url"
                  required
                  value={newIcalUrl}
                  onChange={(e) => setNewIcalUrl(e.target.value)}
                  placeholder="https://admin.booking.com/... nebo airbnb.cz/calendar/ical/..."
                  className="flex-1 border border-stone-200 px-3.5 py-2.5 text-xs focus:border-[#00B86B] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={addingIcalSource}
                  className="inline-flex items-center justify-center gap-1.5 bg-[#00B86B] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#009E5B] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {addingIcalSource ? 'Připojuji' : 'Přidat kalendář'}
                </button>
              </form>

              {property.ical_last_synced_at && (
                <p className="text-[11px] text-zinc-500">
                  Poslední celková synchronizace: {formatDateTimeCz(property.ical_last_synced_at)}
                </p>
              )}

              <IcalSetupGuide
                exportUrl={fullExportUrl}
                defaultOpen={icalSources.length === 0}
              />

              {/* Shared Automatic Publishing & Weekend / Holiday Exclusion Rules */}
              <div className="border-t border-stone-100 pt-4">
                <IcalRulesFields
                  autoPublish={icalAutoPublish}
                  onAutoPublishChange={setIcalAutoPublish}
                  excludeWeekends={icalExcludeWeekends}
                  onExcludeWeekendsChange={setIcalExcludeWeekends}
                  excludeHolidays={icalExcludeHolidays}
                  onExcludeHolidaysChange={setIcalExcludeHolidays}
                  autoDiscount={icalAutoDiscount}
                  onAutoDiscountChange={setIcalAutoDiscount}
                  autoHorizon={icalAutoHorizon}
                  onAutoHorizonChange={setIcalAutoHorizon}
                  upcomingHolidays={upcomingHolidays}
                  onSave={() => void handleSaveIcalRules()}
                  saving={savingIcalRules}
                />
              </div>
            </section>

            {/* 21-day Interactive Calendar */}
            <section className="bg-white p-6 ring-1 ring-stone-200/90 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-[#161A18]">
                    Přehled nejbližších 21 dní
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Kliknutím na volný den ho ručně obsadíte nebo uvolníte.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 bg-emerald-100 ring-1 ring-[#00B86B]" />
                    Zveřejněno
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 bg-zinc-200" />
                    Obsazeno
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 bg-amber-100 ring-1 ring-amber-300" />
                    Vyloučeno
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {calendarDays.map((day) => {
                  const isBlocked = Boolean(day.blockSource);
                  const isExcluded = !isBlocked && Boolean(day.excludedReason);
                  const isPublished = !isBlocked && day.hasActiveOffer;

                  let cellClass =
                    'border-stone-200 bg-white text-[#161A18] hover:border-[#161A18]';
                  if (isBlocked) {
                    cellClass =
                      day.blockSource === 'ical'
                        ? 'border-zinc-300 bg-zinc-200 text-zinc-700'
                        : 'border-zinc-400 bg-zinc-800 text-white';
                  } else if (isExcluded) {
                    cellClass = 'border-amber-200 bg-amber-50 text-amber-950';
                  } else if (isPublished) {
                    cellClass = 'border-[#00B86B] bg-emerald-50 text-emerald-950';
                  }

                  return (
                    <button
                      key={day.iso}
                      type="button"
                      onClick={() => void handleToggleDay(day.iso)}
                      title={
                        isBlocked
                          ? `${day.blockSummary || 'Obsazeno'} (${day.blockSource})`
                          : isExcluded
                            ? day.excludedLabel
                            : isPublished
                              ? 'Zveřejněný last minute termín'
                              : 'Volný den, kliknutím obsadíte'
                      }
                      className={`flex flex-col items-center justify-between border p-2 text-center transition-colors cursor-pointer ${cellClass}`}
                    >
                      <span className="text-[10px] font-semibold opacity-70">{day.weekday}</span>
                      <span className="text-sm font-extrabold tabular-nums">
                        {day.dayNum}.{day.monthNum}.
                      </span>
                      <span className="mt-0.5 text-[9px] font-bold truncate max-w-full">
                        {isBlocked
                          ? day.blockSource === 'ical'
                            ? 'iCal'
                            : 'Obsazeno'
                          : isExcluded
                            ? day.excludedReason === 'holiday'
                              ? 'Svátek'
                              : 'Víkend'
                            : isPublished
                              ? 'V nabídce'
                              : 'Volno'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right 5 cols: Simple Manual Slot Add */}
          <aside className="lg:col-span-5 bg-white p-6 ring-1 ring-stone-200/90 space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-[#161A18]">Přidat termín ručně</h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Když chcete rychle zveřejnit konkrétní uvolněný termín mimo iCal.
              </p>
            </div>

            <form onSubmit={handleCreateSlot} className="space-y-3.5">
              {units.length > 1 && (
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Typ pokoje</label>
                  <select
                    value={slotUnitId}
                    onChange={(e) => setSlotUnitId(e.target.value)}
                    className="w-full border border-stone-200 bg-white px-3 py-2 text-sm focus:border-[#00B86B] focus:outline-none"
                  >
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} (až {u.capacity} os.)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Příjezd *</label>
                  <input
                    type="date"
                    required
                    value={slotDateFrom}
                    onChange={(e) => {
                      const nextFrom = e.target.value;
                      setSlotDateFrom(nextFrom);
                      if (nextFrom) {
                        const minTo = addDaysIso(nextFrom, 2);
                        if (!slotDateTo || slotDateTo < minTo) setSlotDateTo(minTo);
                      }
                    }}
                    className="w-full border border-stone-200 px-3 py-2 text-sm tabular-nums focus:border-[#00B86B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Odjezd * (min. 2 n.)
                  </label>
                  <input
                    type="date"
                    required
                    value={slotDateTo}
                    min={slotDateFrom ? addDaysIso(slotDateFrom, 2) : undefined}
                    onChange={(e) => setSlotDateTo(e.target.value)}
                    className="w-full border border-stone-200 px-3 py-2 text-sm tabular-nums focus:border-[#00B86B] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Běžná cena (Kč) *
                  </label>
                  <input
                    type="number"
                    min={1000}
                    step={100}
                    required
                    value={slotOriginalPrice}
                    onChange={(e) => setSlotOriginalPrice(e.target.value)}
                    className="w-full border border-stone-200 px-3 py-2 text-sm font-semibold tabular-nums focus:border-[#00B86B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Akční cena (Kč) *
                  </label>
                  <input
                    type="number"
                    min={500}
                    step={100}
                    required
                    value={slotDiscountPrice}
                    onChange={(e) => setSlotDiscountPrice(e.target.value)}
                    className="w-full border border-stone-200 px-3 py-2 text-sm font-semibold tabular-nums focus:border-[#00B86B] focus:outline-none"
                  />
                </div>
              </div>

              <div className="bg-[#FAF9F6] p-3.5 text-xs space-y-1 tabular-nums ring-1 ring-stone-200/80">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Sleva pro hosta</span>
                  <span
                    className={
                      slotPreview.pct >= 20
                        ? 'font-bold text-[#00B86B]'
                        : 'font-bold text-red-700'
                    }
                  >
                    -{slotPreview.pct} %
                  </span>
                </div>
                <div className="flex justify-between text-zinc-600">
                  <span>Záloha QR (host)</span>
                  <span className="font-semibold">{formatCzk(slotPreview.deposit)}</span>
                </div>
                <div className="flex justify-between font-bold text-[#161A18] pt-1 border-t border-stone-200">
                  <span>Doplatek přímo vám</span>
                  <span className="text-[#009E5B]">{formatCzk(slotPreview.remaining)}</span>
                </div>
              </div>

              {slotError && (
                <div className="bg-red-50 p-3 text-xs font-semibold text-red-800">{slotError}</div>
              )}

              <button
                type="submit"
                disabled={slotSubmitting}
                className="w-full bg-[#00B86B] px-4 py-3 text-xs font-extrabold text-white hover:bg-[#009E5B] disabled:opacity-60 cursor-pointer"
              >
                {slotSubmitting ? 'Zveřejňuji' : 'Zveřejnit termín v katalogu'}
              </button>
            </form>
          </aside>
        </div>
      )}

      {/* TAB 2: TERMÍNY A REZERVACE */}
      {activeTab === 'slots' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
          {/* Published Offers */}
          <section className="bg-white p-6 ring-1 ring-stone-200/90 space-y-4">
            <h2 className="text-base font-extrabold text-[#161A18]">
              Vaše zveřejněné termíny ({offers.length})
            </h2>

            {offers.length === 0 ? (
              <p className="text-xs text-zinc-500">
                Zatím nemáte žádný termín. Připojte iCal nebo termín přidejte v záložce Kalendář a
                iCal.
              </p>
            ) : (
              <div className="divide-y divide-stone-100">
                {offers.map((slot) => (
                  <div
                    key={slot.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-bold text-[#161A18] tabular-nums">
                        {formatDateRangeCz(slot.date_from, slot.date_to)} ({formatNightsCz(slot.nights)})
                      </div>
                      <div className="mt-0.5 text-xs text-zinc-500 tabular-nums">
                        {slot.unit_name ? `${slot.unit_name} • ` : ''}
                        {formatCzk(slot.discount_price)} (-{slot.discount_percent} %) •{' '}
                        <strong
                          className={
                            slot.status === 'active'
                              ? 'text-[#009E5B]'
                              : slot.status === 'sold'
                                ? 'text-[#161A18]'
                                : 'text-zinc-500'
                          }
                        >
                          {slot.status === 'active'
                            ? 'Aktivní'
                            : slot.status === 'sold'
                              ? 'Rezervováno'
                              : slot.status === 'checking'
                                ? 'Čeká na QR platbu'
                                : 'Staženo'}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {slot.status === 'active' && (
                        <>
                          <button
                            type="button"
                            onClick={() => onNavigate(`/detail/${slot.slug}`)}
                            className="inline-flex items-center gap-1 border border-stone-200 px-2.5 py-1.5 text-xs font-semibold text-[#161A18] hover:border-[#161A18] cursor-pointer"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Detail
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSlotStatus(slot.id, 'withdrawn')}
                            className="border border-stone-200 px-2.5 py-1.5 text-xs font-semibold text-zinc-600 hover:text-red-700 cursor-pointer"
                          >
                            Stáhnout
                          </button>
                        </>
                      )}
                      {slot.status === 'withdrawn' && (
                        <button
                          type="button"
                          onClick={() => void handleSlotStatus(slot.id, 'active')}
                          className="bg-[#00B86B] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#009E5B] cursor-pointer"
                        >
                          Znovu zveřejnit
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Reservations */}
          <section className="bg-white p-6 ring-1 ring-stone-200/90 space-y-4">
            <h2 className="text-base font-extrabold text-[#161A18]">
              Rezervace hostů ({reservations.length})
            </h2>

            {reservations.length === 0 ? (
              <p className="text-xs text-zinc-500">Zatím nepřišla žádná rezervace.</p>
            ) : (
              <div className="divide-y divide-stone-100">
                {reservations.map((resItem) => {
                  const ownerGets = Math.max(0, resItem.total_price - resItem.deposit_amount);
                  return (
                    <div key={resItem.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-bold text-[#161A18]">
                            {resItem.guest_name} ({resItem.guests_count} os.)
                          </div>
                          <div className="text-xs text-zinc-500 tabular-nums">
                            {resItem.date_from && resItem.date_to
                              ? `${formatDateRangeCz(resItem.date_from, resItem.date_to)} • `
                              : ''}
                            Doplatek pro vás:{' '}
                            <strong className="text-[#009E5B]">{formatCzk(ownerGets)}</strong>
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            {resItem.guest_email} • {resItem.guest_phone}
                          </div>
                        </div>

                        <span className="text-xs font-bold text-[#161A18] shrink-0">
                          {resItem.status === 'confirmed'
                            ? 'Potvrzeno'
                            : resItem.status === 'waiting_payment'
                              ? 'Čeká na QR platbu'
                              : resItem.status === 'waiting_owner'
                                ? 'Čeká na potvrzení'
                                : 'Zrušeno'}
                        </span>
                      </div>

                      {resItem.status === 'waiting_owner' && (
                        <div className="flex gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => void handleReservationDecision(resItem.id, 'approve')}
                            className="inline-flex items-center gap-1 bg-[#00B86B] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#009E5B] cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Potvrdit
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReservationDecision(resItem.id, 'reject')}
                            className="inline-flex items-center gap-1 border border-stone-300 px-3 py-1.5 text-xs font-bold text-zinc-700 hover:text-red-700 cursor-pointer"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Odmítnout
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: NASTAVENÍ OBJEKTU */}
      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
          {/* Check-in/out & iCal Export */}
          <div className="space-y-6">
            <section className="bg-white p-6 ring-1 ring-stone-200/90 space-y-4">
              <h2 className="text-base font-extrabold text-[#161A18]">Časy příjezdu a odjezdu</h2>
              <form onSubmit={handleSaveTimes} className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Příjezd od</label>
                  <input
                    type="time"
                    value={checkinTime}
                    onChange={(e) => setCheckinTime(e.target.value)}
                    className="border border-stone-200 px-3 py-2 text-sm font-semibold tabular-nums focus:border-[#00B86B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Odjezd do</label>
                  <input
                    type="time"
                    value={checkoutTime}
                    onChange={(e) => setCheckoutTime(e.target.value)}
                    className="border border-stone-200 px-3 py-2 text-sm font-semibold tabular-nums focus:border-[#00B86B] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingTimes}
                  className="bg-[#161A18] px-4 py-2 text-xs font-bold text-white hover:bg-[#00B86B] disabled:opacity-60 cursor-pointer"
                >
                  {savingTimes ? 'Ukládám' : 'Uložit časy'}
                </button>
              </form>
            </section>

            <section className="bg-white p-6 ring-1 ring-stone-200/90 space-y-3">
              <h2 className="text-base font-extrabold text-[#161A18]">
                iCal export ze zain.cz do vašeho kalendáře
              </h2>
              <p className="text-xs text-zinc-500">
                Vložte tento odkaz do Booking.com, Airbnb nebo Google Kalendáře, aby se rezervace ze
                zain.cz automaticky zablokovaly i tam.
              </p>
              <div className="flex items-center gap-2 bg-[#FAF9F6] p-3 ring-1 ring-stone-200/80">
                <Link2 className="h-4 w-4 text-[#00B86B] shrink-0" />
                <code className="flex-1 text-[11px] font-semibold text-zinc-700 truncate">
                  {fullExportUrl}
                </code>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(fullExportUrl);
                    setCopiedExport(true);
                    setTimeout(() => setCopiedExport(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 bg-white px-2.5 py-1.5 text-xs font-bold text-[#161A18] ring-1 ring-stone-200 cursor-pointer"
                >
                  {copiedExport ? (
                    <Check className="h-3.5 w-3.5 text-[#00B86B]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedExport ? 'Zkopírováno' : 'Kopírovat'}
                </button>
              </div>
            </section>
          </div>

          {/* Google Rating & Optional Room Types */}
          <div className="space-y-6">
            <section className="bg-white p-6 ring-1 ring-stone-200/90 space-y-4">
              <div className="flex items-center gap-2">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                <h2 className="text-base font-extrabold text-[#161A18]">Hodnocení z Google</h2>
              </div>
              <form onSubmit={handleSaveGoogleRating} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Skóre (1–5)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={1}
                      max={5}
                      value={googleRatingScore}
                      onChange={(e) => setGoogleRatingScore(e.target.value)}
                      placeholder="4.9"
                      className="w-full border border-stone-200 px-3 py-2 text-sm tabular-nums focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Počet recenzí
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      value={googleReviewsCount}
                      onChange={(e) => setGoogleReviewsCount(e.target.value)}
                      placeholder="48"
                      className="w-full border border-stone-200 px-3 py-2 text-sm tabular-nums focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Google Place ID (volitelné)
                  </label>
                  <input
                    type="text"
                    value={googlePlaceId}
                    onChange={(e) => setGooglePlaceId(e.target.value)}
                    placeholder="ChIJ..."
                    className="w-full border border-stone-200 px-3 py-2 text-sm focus:border-[#00B86B] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingGoogleRating}
                  className="bg-[#161A18] px-4 py-2 text-xs font-bold text-white hover:bg-[#00B86B] disabled:opacity-60 cursor-pointer"
                >
                  {savingGoogleRating ? 'Ukládám' : 'Uložit hodnocení'}
                </button>
              </form>
            </section>

            <section className="bg-white p-6 ring-1 ring-stone-200/90 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BedDouble className="h-4 w-4 text-[#00B86B]" />
                  <h2 className="text-base font-extrabold text-[#161A18]">
                    Typy pokojů ({units.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowUnitForm((v) => !v)}
                  className="inline-flex items-center gap-1 border border-stone-300 px-3 py-1.5 text-xs font-bold text-[#161A18] hover:border-[#161A18] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Přidat pokoj
                </button>
              </div>

              {showUnitForm && (
                <form
                  onSubmit={handleCreateUnit}
                  className="bg-[#FAF9F6] p-4 ring-1 ring-stone-200/80 space-y-3"
                >
                  <input
                    type="text"
                    required
                    value={newUnitName}
                    onChange={(e) => setNewUnitName(e.target.value)}
                    placeholder="Název pokoje (např. Rodinné apartmá)"
                    className="w-full border border-stone-200 bg-white px-3 py-2 text-xs focus:border-[#00B86B] focus:outline-none"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      min={1}
                      value={newUnitCapacity}
                      onChange={(e) => setNewUnitCapacity(e.target.value)}
                      placeholder="Osob"
                      className="border border-stone-200 bg-white px-2.5 py-2 text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      min={1000}
                      step={100}
                      value={newUnitPrice}
                      onChange={(e) => setNewUnitPrice(e.target.value)}
                      placeholder="Kč / noc"
                      className="border border-stone-200 bg-white px-2.5 py-2 text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      min={1}
                      value={newUnitCount}
                      onChange={(e) => setNewUnitCount(e.target.value)}
                      placeholder="Kusů"
                      className="border border-stone-200 bg-white px-2.5 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingUnit}
                    className="bg-[#00B86B] px-4 py-2 text-xs font-bold text-white hover:bg-[#009E5B] cursor-pointer"
                  >
                    {savingUnit ? 'Ukládám' : 'Uložit pokoj'}
                  </button>
                </form>
              )}

              {units.length > 0 && (
                <div className="divide-y divide-stone-100">
                  {units.map((u) => (
                    <div
                      key={u.id}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-bold text-[#161A18]">{u.name}</div>
                        <div className="text-zinc-500 tabular-nums">
                          Až {u.capacity} os. • {formatCzk(u.default_night_price)} / noc •{' '}
                          {u.units_count} ks
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteUnit(u.id)}
                        aria-label="Smazat typ pokoje"
                        className="p-1.5 text-zinc-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
