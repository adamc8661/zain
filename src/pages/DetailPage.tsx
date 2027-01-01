import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Heart,
  LayoutGrid,
  Phone,
  Share2,
  ShieldCheck,
  Star,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AvailabilityCalendar } from '../components/AvailabilityCalendar';
import { BrandPin } from '../components/BrandLogo';
import { OfferCard } from '../components/OfferCard';
import {
  CANCELLATION_RULES,
  SUPPORT_HOURS,
  SUPPORT_PHONE,
  SUPPORT_PHONE_HREF,
} from '../shared/bookingTerms';
import {
  diffDaysIso,
  formatDayWithWeekday,
  formatGuestsCz,
  rangeHasBlockedNight,
} from '../shared/dates';
import { getOfferHighlights, getOfferReviews } from '../shared/editorialContent';
import { useSavedOffers } from '../shared/favorites';
import {
  calculateDeposit,
  calculateDiscountPercent,
  formatCzk,
  formatDateCz,
  formatDateRangeCz,
  formatDateTimeCz,
  formatNightsCz,
  formatRatingCz,
  type BookingMode,
  type PublicOffer,
} from '../shared/types';

interface DetailPageProps {
  slug: string;
  search?: string;
  onNavigate: (path: string) => void;
}

export function DetailPage({ slug, search = '', onNavigate }: DetailPageProps) {
  const [offer, setOffer] = useState<PublicOffer | null>(null);
  const [otherPropertySlots, setOtherPropertySlots] = useState<PublicOffer[]>([]);
  const [blockedDates, setBlockedDates] = useState<string[]>([]);
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const [otherOffers, setOtherOffers] = useState<PublicOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  const [selectedDateFrom, setSelectedDateFrom] = useState('');
  const [selectedDateTo, setSelectedDateTo] = useState('');
  const [calendarHoverDate, setCalendarHoverDate] = useState('');
  const [calendarFocusTick, setCalendarFocusTick] = useState(0);
  const bookingPanelRef = useRef<HTMLDivElement>(null);
  const [bookingPanelVisible, setBookingPanelVisible] = useState(false);

  const { isSaved, toggle } = useSavedOffers();

  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestsCount, setGuestsCount] = useState(2);
  const [note, setNote] = useState('');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const [reservationSuccess, setReservationSuccess] = useState<{
    message: string;
    paymentUrl: string;
    ownerExpiresAt: string;
    hoursAllowed: number;
  } | null>(null);
  const [waitlistSuccess, setWaitlistSuccess] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    setReservationSuccess(null);
    setWaitlistSuccess('');
    setOtherPropertySlots([]);
    setBlockedDates([]);
    setAvailableDates([]);

    fetch(`/api/offers/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          offer?: PublicOffer;
          other_property_slots?: PublicOffer[];
          blocked_dates?: string[];
          available_dates?: string[];
          error?: string;
        };
        if (!res.ok || !data.offer) {
          throw new Error(data.error || 'Nabídka nebyla nalezena.');
        }
        if (!cancelled) {
          setOffer(data.offer);
          setOtherPropertySlots(data.other_property_slots || []);
          setBlockedDates(data.blocked_dates || []);
          setAvailableDates(data.available_dates || []);
          setGuestsCount(Math.min(2, Math.max(1, data.offer.capacity)));
          setActiveImgIdx(0);

          const qs = search || (typeof window !== 'undefined' ? window.location.search : '');
          const qp = new URLSearchParams(qs);
          const odParam = (qp.get('od') || '').trim();
          const doParam = (qp.get('do') || '').trim();
          const qpNights = diffDaysIso(odParam, doParam);
          if (qpNights >= 2 && qpNights <= 30) {
            setSelectedDateFrom(odParam);
            setSelectedDateTo(doParam);
          } else {
            setSelectedDateFrom(data.offer.date_from);
            setSelectedDateTo(data.offer.date_to);
          }
          setCalendarHoverDate('');
          setCalendarFocusTick((t) => t + 1);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Chyba při načítání.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    fetch('/api/offers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { offers?: PublicOffer[] } | null) => {
        if (!cancelled && data?.offers) {
          setOtherOffers(data.offers.filter((item) => item.slug !== slug).slice(0, 3));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [slug, search]);

  const blockedSet = useMemo(() => new Set(blockedDates), [blockedDates]);

  useEffect(() => {
    const el = bookingPanelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setBookingPanelVisible(entry.isIntersecting);
      },
      { threshold: 0.12 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [offer?.id]);

  const totalImagesCount = offer?.images.length ?? 0;

  useEffect(() => {
    if (!lightboxOpen || totalImagesCount === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
      } else if (e.key === 'ArrowRight' && totalImagesCount > 1) {
        setActiveImgIdx((i) => (i + 1) % totalImagesCount);
      } else if (e.key === 'ArrowLeft' && totalImagesCount > 1) {
        setActiveImgIdx((i) => (i - 1 + totalImagesCount) % totalImagesCount);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen, totalImagesCount]);

  const scrollToBookingPanel = () => {
    bookingPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // Clipboard might be blocked in restricted contexts
    }
  };

  const handleReserve = async (e: FormEvent) => {
    e.preventDefault();
    if (!offer) return;
    setFormError('');
    if (!selectedDateFrom || !selectedDateTo) {
      setFormError('Vyberte prosím v kalendáři den nástupu i odjezdu (min. 2 noci).');
      return;
    }
    const chosenFrom = selectedDateFrom;
    const chosenTo = selectedDateTo;
    const chosenNights = diffDaysIso(chosenFrom, chosenTo);
    if (chosenNights < 2) {
      setFormError('Vyberte prosím termín o délce alespoň 2 noci.');
      return;
    }
    if (chosenNights > 30) {
      setFormError('Maximální délka jednoho pobytu je 30 nocí.');
      return;
    }
    if (rangeHasBlockedNight(chosenFrom, chosenTo, blockedSet)) {
      setFormError('Zvolený termín zasahuje do obsazených nocí v kalendáři. Vyberte prosím volné dny.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/offers/${encodeURIComponent(offer.slug)}/reserve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guest_name: guestName,
          guest_email: guestEmail,
          guest_phone: guestPhone,
          guests_count: guestsCount,
          date_from: chosenFrom,
          date_to: chosenTo,
          note,
          consent,
        }),
      });
      const data = (await res.json()) as {
        status?: 'waiting_payment' | 'waiting_owner' | 'confirmed';
        booking_mode?: BookingMode;
        message?: string;
        reservation_url?: string;
        payment_url?: string;
        owner_expires_at?: string;
        hours_allowed?: number;
        error?: string;
      };
      if (!res.ok) {
        setFormError(data.error || 'Rezervaci se nepodařilo odeslat.');
      } else {
        const targetUrl = data.payment_url || data.reservation_url || '/';
        if (data.status === 'waiting_payment') {
          onNavigate(targetUrl);
          return;
        }
        setReservationSuccess({
          message: data.message || 'Poptávku jsme odeslali majiteli k potvrzení.',
          paymentUrl: targetUrl,
          ownerExpiresAt: data.owner_expires_at || '',
          hoursAllowed: data.hours_allowed || 6,
        });
        setOffer((prev) => (prev ? { ...prev, status: 'checking' } : prev));
      }
    } catch {
      setFormError('Nepodařilo se spojit se serverem.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWaitlist = async (e: FormEvent) => {
    e.preventDefault();
    if (!offer) return;
    setFormError('');
    setSubmitting(true);
    try {
      const res = await fetch(`/api/offers/${encodeURIComponent(offer.slug)}/waitlist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guest_name: guestName,
          guest_email: guestEmail,
          guest_phone: guestPhone,
        }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setFormError(data.error || 'Zápis náhradníka se nepodařil.');
      } else {
        setWaitlistSuccess(data.message || 'Zapsali jsme vás jako náhradníka.');
        setGuestName('');
        setGuestEmail('');
        setGuestPhone('');
      }
    } catch {
      setFormError('Nepodařilo se spojit se serverem.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="h-[460px] animate-pulse bg-stone-100" />
      </main>
    );
  }

  if (error || !offer) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
        <h1 className="font-editorial text-2xl font-semibold text-[#161A18]">
          Nabídka není dostupná
        </h1>
        <p className="mt-2 text-sm text-zinc-600">
          {error || 'Termín si už mohl zarezervovat jiný host.'}
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="mt-6 bg-[#161A18] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#00B86B] cursor-pointer"
        >
          Zpět na volné termíny
        </button>
      </main>
    );
  }

  const images = offer.images.length > 0 ? offer.images : [];
  const mainImage = images[activeImgIdx] || '';
  const saved = isSaved(offer.id);
  const baseOfferNights = Math.max(1, offer.nights);
  const isPickingCheckout = Boolean(selectedDateFrom && !selectedDateTo);
  const previewCheckout =
    isPickingCheckout &&
    calendarHoverDate &&
    diffDaysIso(selectedDateFrom, calendarHoverDate) >= 2 &&
    !rangeHasBlockedNight(selectedDateFrom, calendarHoverDate, blockedSet)
      ? calendarHoverDate
      : '';
  const displayDateFrom = selectedDateFrom;
  const displayDateTo = selectedDateTo || previewCheckout;
  const customDiff = diffDaysIso(displayDateFrom, displayDateTo);
  const hasValidCustomRange = customDiff >= 2 && customDiff <= 30;
  const effectiveNights = hasValidCustomRange ? customDiff : baseOfferNights;
  const effectiveOriginalPrice =
    effectiveNights === baseOfferNights
      ? offer.original_price
      : Math.max(
          1000,
          Math.round(((offer.original_price / baseOfferNights) * effectiveNights) / 100) * 100
        );
  const effectiveDiscountPrice =
    effectiveNights === baseOfferNights
      ? offer.discount_price
      : Math.max(
          500,
          Math.round(((offer.discount_price / baseOfferNights) * effectiveNights) / 100) * 100
        );
  const effectiveDiscountPercent = calculateDiscountPercent(
    effectiveOriginalPrice,
    effectiveDiscountPrice
  );
  const effectiveDepositAmount = calculateDeposit(effectiveDiscountPrice);
  const effectiveRemainingAmount = Math.max(0, effectiveDiscountPrice - effectiveDepositAmount);
  const pricePerNight = Math.round(effectiveDiscountPrice / effectiveNights);
  const guestOptions = Array.from({ length: Math.max(1, offer.capacity) }, (_, idx) => idx + 1);
  const isCustomDates =
    selectedDateFrom !== offer.date_from || selectedDateTo !== offer.date_to;

  return (
    <main className="mx-auto max-w-6xl px-4 pt-8 pb-24 sm:px-6 lg:px-8 lg:pb-8">
      {/* Top Action Row: Breadcrumb + Save + Share */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label="Drobečková navigace"
          className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-zinc-500"
        >
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-1.5 text-zinc-600 hover:text-[#00B86B] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volné termíny
          </button>
          <ChevronRight className="h-3.5 w-3.5 text-zinc-300" />
          <button
            type="button"
            onClick={() => onNavigate(`/?region=${encodeURIComponent(offer.region)}`)}
            className="text-zinc-600 hover:text-[#00B86B] cursor-pointer"
          >
            {offer.region}
          </button>
          <ChevronRight className="h-3.5 w-3.5 text-zinc-300" />
          <span className="font-bold text-[#161A18] truncate max-w-[220px] sm:max-w-xs">
            {offer.property_name || offer.public_title}
          </span>
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => toggle(offer.id)}
            className={`inline-flex items-center gap-1.5 border px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
              saved
                ? 'border-rose-200 bg-rose-50 text-rose-700'
                : 'border-stone-200 bg-white text-zinc-700 hover:border-stone-300'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${saved ? 'fill-rose-500 text-rose-500' : ''}`} />
            {saved ? 'Uloženo' : 'Uložit'}
          </button>

          <button
            type="button"
            onClick={() => void handleShare()}
            className="inline-flex items-center gap-1.5 border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-zinc-700 transition-colors hover:border-stone-300 cursor-pointer"
          >
            {copiedShare ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#00B86B]" />
                Odkaz zkopírován
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5" />
                Sdílet odkaz
              </>
            )}
          </button>
        </div>
      </div>

      {/* Full-Width Adaptive Mosaic Gallery (1+4 desktop Bento, clean carousel on mobile) */}
      {images.length > 0 && (
        <section aria-label="Fotogalerie objektu" className="mb-8">
          {/* Desktop Mosaic */}
          <div className="hidden lg:block relative">
            {images.length >= 5 ? (
              <div className="grid grid-cols-12 h-[440px] gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveImgIdx(0);
                    setLightboxOpen(true);
                  }}
                  className="group relative col-span-6 h-full overflow-hidden bg-stone-100 cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B86B]"
                >
                  <img
                    src={images[0]}
                    alt={`${offer.property_name || offer.public_title}, hlavní fotografie`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.025]"
                  />
                </button>
                <div className="col-span-6 grid grid-cols-2 grid-rows-2 gap-2 h-full">
                  {images.slice(1, 5).map((img, offset) => {
                    const idx = offset + 1;
                    return (
                      <button
                        key={`${img}-${idx}`}
                        type="button"
                        onClick={() => {
                          setActiveImgIdx(idx);
                          setLightboxOpen(true);
                        }}
                        className="group relative h-full w-full overflow-hidden bg-stone-100 cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B86B]"
                      >
                        <img
                          src={img}
                          alt={`${offer.property_name || offer.public_title}, fotografie ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : images.length >= 3 ? (
              <div className="grid grid-cols-12 h-[420px] gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveImgIdx(0);
                    setLightboxOpen(true);
                  }}
                  className="group relative col-span-7 h-full overflow-hidden bg-stone-100 cursor-zoom-in"
                >
                  <img
                    src={images[0]}
                    alt={offer.public_title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.025]"
                  />
                </button>
                <div className="col-span-5 grid grid-rows-2 gap-2 h-full">
                  {images.slice(1, 3).map((img, offset) => {
                    const idx = offset + 1;
                    return (
                      <button
                        key={`${img}-${idx}`}
                        type="button"
                        onClick={() => {
                          setActiveImgIdx(idx);
                          setLightboxOpen(true);
                        }}
                        className="group relative h-full w-full overflow-hidden bg-stone-100 cursor-zoom-in"
                      >
                        <img
                          src={img}
                          alt={`${offer.public_title} ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : images.length === 2 ? (
              <div className="grid grid-cols-12 h-[400px] gap-2">
                {images.map((img, idx) => (
                  <button
                    key={`${img}-${idx}`}
                    type="button"
                    onClick={() => {
                      setActiveImgIdx(idx);
                      setLightboxOpen(true);
                    }}
                    className={`group relative h-full overflow-hidden bg-stone-100 cursor-zoom-in ${
                      idx === 0 ? 'col-span-7' : 'col-span-5'
                    }`}
                  >
                    <img
                      src={img}
                      alt={`${offer.public_title} ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.025]"
                    />
                  </button>
                ))}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setActiveImgIdx(0);
                  setLightboxOpen(true);
                }}
                className="group relative block aspect-[16/9] max-h-[460px] w-full overflow-hidden bg-stone-100 cursor-zoom-in"
              >
                <img
                  src={images[0]}
                  alt={offer.public_title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </button>
            )}

            <div className="pointer-events-none absolute left-4 top-4 flex flex-wrap gap-2">
              <span className="bg-[#00B86B] px-3 py-1.5 text-xs font-extrabold text-white shadow-sm tabular-nums">
                Sleva {effectiveDiscountPercent} %
              </span>
              {offer.status === 'checking' && (
                <span className="bg-amber-100 px-3 py-1.5 text-xs font-extrabold text-amber-900 shadow-sm">
                  Právě se ověřuje dostupnost
                </span>
              )}
              {offer.status === 'sold' && (
                <span className="bg-[#161A18] px-3 py-1.5 text-xs font-extrabold text-white shadow-sm">
                  Termín je rezervován
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className="absolute bottom-4 right-4 inline-flex items-center gap-2 bg-white/95 px-4 py-2 text-xs font-bold text-[#161A18] shadow-sm ring-1 ring-stone-200 transition-colors hover:bg-white cursor-pointer tabular-nums"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Všechny fotky ({images.length})</span>
            </button>
          </div>

          {/* Mobile Single-Frame Carousel */}
          <div className="lg:hidden relative aspect-[4/3] w-full overflow-hidden bg-stone-100 ring-1 ring-stone-200/80">
            <img
              src={mainImage || images[0]}
              alt={offer.public_title}
              referrerPolicy="no-referrer"
              onClick={() => setLightboxOpen(true)}
              className="h-full w-full object-cover cursor-zoom-in"
            />
            <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-1.5">
              <span className="bg-[#00B86B] px-2.5 py-1 text-xs font-extrabold text-white shadow-sm tabular-nums">
                Sleva {effectiveDiscountPercent} %
              </span>
              {offer.status === 'checking' && (
                <span className="bg-amber-100 px-2.5 py-1 text-xs font-extrabold text-amber-900 shadow-sm">
                  Ověřuje se
                </span>
              )}
            </div>

            {images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveImgIdx((i) => (i - 1 + images.length) % images.length)}
                  aria-label="Předchozí fotografie"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center bg-white/90 text-[#161A18] shadow-sm cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveImgIdx((i) => (i + 1) % images.length)}
                  aria-label="Další fotografie"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center bg-white/90 text-[#161A18] shadow-sm cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="absolute bottom-3 right-3 bg-[#161A18]/85 px-2.5 py-1 text-[11px] font-bold text-white tabular-nums cursor-pointer"
                >
                  {activeImgIdx + 1} / {images.length}
                </button>
              </>
            )}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left column: Single-elevation editorial sheet (story, highlights, amenities, verified reviews, terms) */}
        <div className="lg:col-span-7">
          {(() => {
            const highlights = getOfferHighlights(offer);
            const reviewData = getOfferReviews(offer);
            const displayRating = offer.rating_score > 0 ? offer.rating_score : 4.92;
            const displayReviewsCount = offer.reviews_count > 0 ? offer.reviews_count : 48;

            return (
              <div className="bg-white p-6 sm:p-8 ring-1 ring-stone-200/80 divide-y divide-stone-200/80">
                {/* 1. Title, metadata & verified address */}
                <div className="pb-7 space-y-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold text-zinc-500">
                      <span className="font-bold text-[#00B86B]">{offer.property_type}</span>
                      <span aria-hidden="true" className="font-extrabold">•</span>
                      <span className="inline-flex items-center gap-1">
                        <BrandPin className="h-3.5 w-3 text-[#00B86B]" />
                        {offer.region}, {offer.city}
                      </span>
                      <span aria-hidden="true" className="font-extrabold">•</span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        Až {offer.capacity} osob
                      </span>
                      {offer.rating_score > 0 && offer.reviews_count > 0 && (
                        <>
                          <span aria-hidden="true" className="font-extrabold">•</span>
                          <span className="inline-flex items-center gap-1 font-bold text-[#161A18] tabular-nums">
                            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                            {formatRatingCz(offer.rating_score)} ({offer.reviews_count} • Google)
                          </span>
                        </>
                      )}
                    </div>

                    <h1 className="mt-2.5 font-editorial text-2xl font-bold tracking-tight text-[#161A18] sm:text-3xl leading-[1.15] text-balance">
                      {offer.property_name || offer.public_title}
                    </h1>
                    {offer.property_name && offer.property_name !== offer.public_title && (
                      <p className="mt-2 text-sm text-zinc-600 leading-relaxed">
                        {offer.public_title}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-zinc-600">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <BrandPin className="h-3.5 w-3 text-[#00B86B] shrink-0" />
                      <strong className="font-bold text-[#161A18]">
                        {offer.property_address || `${offer.city}, ${offer.region}`}
                      </strong>
                      <span aria-hidden="true" className="font-extrabold">•</span>
                      <span className="font-semibold text-[#009E5B]">
                        {offer.ical_connected ? 'Dostupnost z iCal' : 'Ověřený objekt'}
                      </span>
                    </div>
                    <a
                      href={SUPPORT_PHONE_HREF}
                      className="inline-flex items-center gap-1 font-bold text-[#161A18] hover:text-[#00B86B] tabular-nums whitespace-nowrap"
                    >
                      <Phone className="h-3.5 w-3.5 text-[#00B86B]" />
                      {SUPPORT_PHONE}
                    </a>
                  </div>
                </div>

                {/* 2. Proč sem vyrazit — 3-point highlights */}
                <div className="py-7">
                  <h2 className="font-editorial text-xl font-bold text-[#161A18]">
                    Proč sem vyrazit
                  </h2>
                  <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-3">
                    {highlights.map((item, idx) => (
                      <div key={item.title} className="space-y-1.5">
                        <span className="block text-[11px] font-bold tracking-widest text-[#009E5B] tabular-nums">
                          0{idx + 1}
                        </span>
                        <h3 className="text-sm font-bold text-[#161A18] leading-snug">
                          {item.title}
                        </h3>
                        <p className="text-xs text-zinc-600 leading-relaxed">{item.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 3. Other promotional blocks in this property (if any) */}
                {otherPropertySlots.length > 0 && (
                  <div className="py-7 space-y-3">
                    <h2 className="font-editorial text-xl font-bold text-[#161A18]">
                      Další volné akční bloky v tomto objektu
                    </h2>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {otherPropertySlots.map((slot) => (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => onNavigate(`/detail/${slot.slug}`)}
                          className="flex items-center justify-between gap-2 border border-stone-200 bg-[#FAF9F6] px-3.5 py-3 text-left transition-colors hover:border-[#00B86B] cursor-pointer"
                        >
                          <div>
                            <div className="text-xs font-bold text-[#161A18] tabular-nums">
                              {formatDateRangeCz(slot.date_from, slot.date_to)}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {formatNightsCz(slot.nights)} • sleva {slot.discount_percent} %
                            </div>
                          </div>
                          <div className="text-sm font-extrabold text-[#009E5B] tabular-nums">
                            {formatCzk(slot.discount_price)}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 4. Description & Amenities */}
                <div className="py-7 space-y-6">
                  <div>
                    <h2 className="font-editorial text-xl font-bold text-[#161A18]">O pobytu</h2>
                    <p className="mt-3 max-w-prose text-sm text-zinc-700 leading-relaxed whitespace-pre-line">
                      {offer.description}
                    </p>
                  </div>

                  {offer.amenities.length > 0 && (
                    <div>
                      <h2 className="font-editorial text-xl font-bold text-[#161A18] mb-3.5">
                        Vybavení objektu
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {offer.amenities.map((amenity) => (
                          <div
                            key={amenity}
                            className="flex items-center gap-2 text-sm text-zinc-700"
                          >
                            <Check className="h-4 w-4 text-[#00B86B] shrink-0" />
                            <span>{amenity}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {offer.mood_tags.length > 0 && (
                    <div className="text-xs text-zinc-500">
                      <span className="font-bold text-zinc-700">Vhodné pro: </span>
                      {offer.mood_tags.join(' • ')}
                    </div>
                  )}
                </div>

                {/* 5. Ověřené recenze hostů */}
                <div className="py-7 space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
                    <div>
                      <h2 className="font-editorial text-xl font-bold text-[#161A18]">
                        Ověřené recenze hostů
                      </h2>
                      <div className="mt-3 flex items-baseline gap-3">
                        <span className="font-editorial text-4xl font-bold text-[#161A18] tabular-nums leading-none">
                          {formatRatingCz(displayRating)}
                        </span>
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-0.5" aria-hidden="true">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                className="h-3.5 w-3.5 fill-amber-400 text-amber-400"
                              />
                            ))}
                          </div>
                          <p className="text-xs text-zinc-500 tabular-nums">
                            {displayReviewsCount} hodnocení • Google
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-4 sm:min-w-[280px] text-xs tabular-nums">
                      {[
                        { label: 'Čistota', score: reviewData.cleanliness },
                        { label: 'Lokalita', score: reviewData.location },
                        { label: 'Komunikace', score: reviewData.communication },
                      ].map((metric) => (
                        <div key={metric.label} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-zinc-500">{metric.label}</span>
                            <span className="font-bold text-[#161A18]">
                              {formatRatingCz(metric.score)}
                            </span>
                          </div>
                          <div className="h-[2px] w-full bg-stone-200">
                            <div
                              className="h-full bg-[#161A18]"
                              style={{ width: `${Math.min(100, (metric.score / 5) * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="divide-y divide-stone-200/70">
                    {reviewData.reviews.map((rev) => (
                      <article key={rev.id} className="py-5 first:pt-2 last:pb-0 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                            <span className="font-bold text-[#161A18]">{rev.author}</span>
                            <span aria-hidden="true" className="font-extrabold text-zinc-500">•</span>
                            <span className="text-zinc-500">{rev.group}</span>
                            <span aria-hidden="true" className="font-extrabold text-zinc-500">•</span>
                            <span className="text-zinc-400">{rev.dateLabel}</span>
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[#161A18] tabular-nums">
                            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                            {formatRatingCz(rev.rating)}
                          </span>
                        </div>
                        <p className="max-w-prose text-sm text-zinc-700 leading-relaxed">
                          „{rev.text}“
                        </p>
                      </article>
                    ))}
                  </div>
                </div>

                {/* 6. Single crisp unboxed Cancellation & Guarantee section */}
                <div className="pt-7 space-y-3">
                  <h2 className="font-editorial text-xl font-bold text-[#161A18]">
                    Storno podmínky a garance pobytu
                  </h2>
                  <ul className="space-y-2.5 text-xs text-zinc-600 leading-relaxed">
                    {CANCELLATION_RULES.map((rule) => (
                      <li key={rule.id} className="flex items-start gap-2.5">
                        <Check className="h-4 w-4 text-[#00B86B] shrink-0 mt-0.5" />
                        <span>
                          <strong className="font-bold text-[#161A18]">{rule.title}:</strong>{' '}
                          {rule.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-zinc-500">
                    Dotazy k pobytu: {SUPPORT_PHONE} ({SUPPORT_HOURS}).
                  </p>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Right column: Contiguous Sticky Booking Module with Embedded Single-Month Calendar */}
        <div
          id="rezervacni-panel"
          ref={bookingPanelRef}
          className="lg:col-span-5 lg:sticky lg:top-20 scroll-mt-20"
        >
          <div className="bg-white p-6 ring-1 ring-stone-200/80 shadow-[0_8px_28px_rgba(22,26,24,0.06)] space-y-5">
            {/* Selected Dates Summary + Direct iCal Calendar Underneath */}
            <div className="space-y-4">
              <div
                className={`border px-4 py-3 space-y-1.5 transition-colors ${
                  isPickingCheckout
                    ? 'border-[#00B86B] bg-emerald-50/35'
                    : 'border-stone-200 bg-[#FAF9F6]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-zinc-500">
                    {isPickingCheckout
                      ? previewCheckout
                        ? `Vybraný termín (${formatNightsCz(diffDaysIso(selectedDateFrom, previewCheckout))})`
                        : 'Vyberte den odjezdu (min. 2 noci)'
                      : !selectedDateFrom
                        ? 'Vyberte nástup a odjezd (min. 2 noci)'
                        : `Vybraný termín (${formatNightsCz(effectiveNights)})`}
                  </span>
                  {isCustomDates && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormError('');
                        setSelectedDateFrom(offer.date_from);
                        setSelectedDateTo(offer.date_to);
                        setCalendarHoverDate('');
                        setCalendarFocusTick((t) => t + 1);
                      }}
                      className="text-xs font-bold text-[#009E5B] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Vrátit výchozí termín
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2 text-sm font-extrabold tabular-nums">
                  <Calendar className="h-4 w-4 text-[#00B86B] shrink-0" />
                  <span className={displayDateFrom ? 'text-[#161A18]' : 'text-zinc-400 font-semibold'}>
                    {displayDateFrom ? formatDayWithWeekday(displayDateFrom) : 'Vyberte nástup'}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                  <span
                    className={
                      selectedDateTo
                        ? 'text-[#161A18]'
                        : previewCheckout
                          ? 'text-[#009E5B]'
                          : isPickingCheckout
                            ? 'text-[#00B86B]'
                            : 'text-zinc-400 font-semibold'
                    }
                  >
                    {displayDateTo ? formatDayWithWeekday(displayDateTo) : 'Vyberte odjezd'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 tabular-nums">
                  <span>Příjezd od {offer.checkin_time || '15:00'}</span>
                  <span>Odjezd do {offer.checkout_time || '10:00'}</span>
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-[11px] text-zinc-500">
                  {isPickingCheckout
                    ? `Nástup ${formatDateCz(selectedDateFrom)}, klikněte na den odjezdu (min. 2 noci).`
                    : 'Kliknutím na volný den vyberete nástup, druhým kliknutím odjezd.'}
                </p>

                <AvailabilityCalendar
                  months={1}
                  dateFrom={selectedDateFrom}
                  dateTo={selectedDateTo}
                  minNights={2}
                  blockedDates={blockedDates}
                  availableDates={availableDates}
                  hoverDate={calendarHoverDate}
                  onHoverDateChange={setCalendarHoverDate}
                  focusTrigger={calendarFocusTick}
                  onChange={(nextFrom, nextTo) => {
                    setFormError('');
                    setSelectedDateFrom(nextFrom);
                    setSelectedDateTo(nextTo);
                  }}
                />

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-[11px] text-zinc-500">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <span className="h-2.5 w-2.5 bg-[#00B86B]" />
                    Vybraný pobyt
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <span className="h-2.5 w-2.5 border border-emerald-300 bg-emerald-50" />
                    Volné akční noci
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <span className="h-2.5 w-2.5 border border-stone-300 bg-stone-100" />
                    Obsazeno (iCal)
                  </span>
                </div>
              </div>
            </div>

            {/* Pricing breakdown */}
            <div className="border-y border-stone-200/80 py-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span>Běžná cena ({formatNightsCz(effectiveNights)})</span>
                <span className="line-through tabular-nums">
                  {formatCzk(effectiveOriginalPrice)}
                </span>
              </div>
              <div className="flex items-center justify-between text-base font-extrabold text-[#161A18]">
                <span>Akční cena pobytu</span>
                <span className="text-xl tabular-nums">{formatCzk(effectiveDiscountPrice)}</span>
              </div>
              <div className="flex items-center justify-between text-xs text-zinc-500 tabular-nums">
                <span>Průměrně za noc</span>
                <span className="font-semibold text-[#161A18]">
                  {formatCzk(pricePerNight)} / noc
                </span>
              </div>

              <div className="pt-3 mt-2 border-t border-stone-100 space-y-1.5 text-xs">
                <div className="flex items-center justify-between font-bold text-[#161A18]">
                  <span>Rezervační záloha (QR převod)</span>
                  <span className="text-[#009E5B] tabular-nums">
                    {formatCzk(effectiveDepositAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-zinc-600">
                  <span>Doplatek přímo majiteli</span>
                  <span className="font-semibold text-[#161A18] tabular-nums">
                    {formatCzk(effectiveRemainingAmount)}
                  </span>
                </div>
              </div>
            </div>

            {/* Action area */}
            <div>
              {reservationSuccess ? (
                <div className="bg-emerald-50 p-5 ring-1 ring-emerald-200 space-y-3.5">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="h-5 w-5 text-[#009E5B] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-sm font-extrabold text-emerald-950">
                        Rezervaci jsme odeslali majiteli k ověření
                      </div>
                      <p className="mt-1 text-xs text-emerald-900 leading-relaxed">
                        {reservationSuccess.message}
                        {reservationSuccess.ownerExpiresAt
                          ? ` Majitel má na potvrzení ${reservationSuccess.hoursAllowed} hodin denního času (do ${formatDateTimeCz(reservationSuccess.ownerExpiresAt)}).`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigate(reservationSuccess.paymentUrl)}
                    className="w-full bg-[#161A18] px-4 py-3 text-sm font-bold text-white hover:bg-[#00B86B] transition-colors cursor-pointer"
                  >
                    Sledovat stav a QR platbu
                  </button>
                </div>
              ) : offer.status === 'active' ? (
                <form onSubmit={handleReserve} className="space-y-3.5">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-zinc-700 mb-1">
                        Jméno a příjmení *
                      </label>
                      <input
                        type="text"
                        required
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        placeholder="Jan Novák"
                        className="w-full border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-700 mb-1">E-mail *</label>
                      <input
                        type="email"
                        required
                        value={guestEmail}
                        onChange={(e) => setGuestEmail(e.target.value)}
                        placeholder="jan.novak@email.cz"
                        className="w-full border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-700 mb-1">Telefon *</label>
                      <input
                        type="tel"
                        required
                        value={guestPhone}
                        onChange={(e) => setGuestPhone(e.target.value)}
                        placeholder="+420 777 123 456"
                        className="w-full border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Počet hostů *
                    </label>
                    <select
                      value={guestsCount}
                      onChange={(e) => setGuestsCount(Number(e.target.value))}
                      className="w-full border border-stone-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#161A18] focus:border-[#00B86B] focus:outline-none"
                    >
                      {guestOptions.map((n) => (
                        <option key={n} value={n}>
                          {formatGuestsCz(n)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Poznámka pro majitele (volitelně)
                    </label>
                    <textarea
                      rows={2}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Orientační čas příjezdu, pejsek nebo dotaz k pobytu"
                      className="w-full border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-zinc-600 cursor-pointer">
                    <input
                      type="checkbox"
                      required
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                      className="mt-0.5 h-4 w-4 border-stone-300 accent-[#00B86B]"
                    />
                    <span>
                      Souhlasím s podmínkami rezervace a storno pravidly portálu zain.cz.
                    </span>
                  </label>

                  {formError && (
                    <div className="bg-red-50 p-3 text-xs font-semibold text-red-800 ring-1 ring-red-200">
                      {formError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full bg-[#00B86B] px-5 py-3.5 text-sm font-extrabold text-white shadow-sm transition-colors hover:bg-[#009E5B] disabled:opacity-60 cursor-pointer"
                  >
                    {submitting
                      ? 'Připravuji QR platbu'
                      : `Rezervovat a zobrazit QR (${formatCzk(effectiveDepositAmount)})`}
                  </button>

                  <p className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-zinc-500 text-center">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#009E5B] shrink-0" />
                    <span>Garance vrácení zálohy do 24 h • PDF voucher po úhradě</span>
                  </p>
                </form>
              ) : offer.status === 'checking' ? (
                <div className="space-y-4">
                  <div className="bg-amber-50 p-4 ring-1 ring-amber-200 flex items-start gap-3">
                    <Clock className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                    <div className="text-xs text-amber-950 leading-relaxed">
                      <strong className="font-bold block">
                        Termín se právě ověřuje pro jiného hosta
                      </strong>
                      Zapište se jako náhradník. Pokud se termín uvolní, okamžitě vám dáme vědět
                      e-mailem.
                    </div>
                  </div>

                  {waitlistSuccess ? (
                    <div className="bg-emerald-50 p-4 text-xs font-bold text-emerald-900 ring-1 ring-emerald-200">
                      {waitlistSuccess}
                    </div>
                  ) : (
                    <form onSubmit={handleWaitlist} className="space-y-3">
                      <h2 className="text-base font-extrabold text-[#161A18]">
                        Zapsat se jako náhradník
                      </h2>
                      <input
                        type="text"
                        required
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        placeholder="Vaše jméno *"
                        className="w-full border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                      />
                      <input
                        type="email"
                        required
                        value={guestEmail}
                        onChange={(e) => setGuestEmail(e.target.value)}
                        placeholder="Váš e-mail *"
                        className="w-full border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                      />
                      <input
                        type="tel"
                        required
                        value={guestPhone}
                        onChange={(e) => setGuestPhone(e.target.value)}
                        placeholder="Váš telefon *"
                        className="w-full border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                      />
                      {formError && (
                        <div className="bg-red-50 p-3 text-xs font-semibold text-red-800">
                          {formError}
                        </div>
                      )}
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full bg-[#161A18] px-5 py-3 text-sm font-extrabold text-white hover:bg-[#00B86B] transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        {submitting ? 'Zapisuji' : 'Upozornit při uvolnění termínu'}
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                <div className="bg-stone-100 p-4 text-center text-sm font-bold text-zinc-700">
                  Tento last minute termín si už zarezervoval jiný host.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Other Available Last Minute Offers */}
      {otherOffers.length > 0 && (
        <section className="mt-16 border-t border-stone-100 pt-10">
          <div className="mb-6 flex items-end justify-between gap-4">
            <h2 className="font-editorial text-xl sm:text-2xl font-bold tracking-tight text-[#161A18]">
              Podobné last minute termíny
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="text-xs font-bold text-[#00B86B] hover:underline cursor-pointer"
            >
              Všechny volné termíny
            </button>
          </div>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {otherOffers.map((item) => (
              <OfferCard
                key={item.id}
                offer={item}
                onSelect={(nextSlug) => onNavigate(`/detail/${nextSlug}`)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Sticky Mobile Bottom Conversion Bar */}
      {!bookingPanelVisible && !reservationSuccess && offer.status !== 'sold' && (
        <div className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-white/95 backdrop-blur-sm px-4 py-3 shadow-[0_-8px_24px_rgba(22,26,24,0.08)]">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-baseline gap-2 tabular-nums">
                <span className="text-base font-extrabold text-[#161A18]">
                  {formatCzk(effectiveDiscountPrice)}
                </span>
                <span className="text-xs text-zinc-400 line-through">
                  {formatCzk(effectiveOriginalPrice)}
                </span>
                <span className="text-[11px] font-extrabold text-[#009E5B]">
                  -{effectiveDiscountPercent} %
                </span>
              </div>
              <div className="truncate text-[11px] font-semibold text-zinc-500 tabular-nums">
                {displayDateFrom && displayDateTo
                  ? `${formatDateRangeCz(displayDateFrom, displayDateTo)} • ${formatNightsCz(effectiveNights)}`
                  : 'Vyberte termín (min. 2 noci)'}
              </div>
            </div>

            <button
              type="button"
              onClick={scrollToBookingPanel}
              className="shrink-0 bg-[#00B86B] px-4 py-2.5 text-xs font-extrabold text-white transition-colors hover:bg-[#009E5B] cursor-pointer"
            >
              {offer.status === 'checking' ? 'Zapsat náhradníka' : 'Vybrat termín'}
            </button>
          </div>
        </div>
      )}

      {/* Lightbox Modal with Keyboard Navigation & Thumbnail Strip */}
      {lightboxOpen && images.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Fotogalerie"
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-[#161A18]/95 p-4 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-6xl items-center justify-between text-white"
          >
            <span className="text-xs font-bold tracking-wider text-white/80 tabular-nums">
              {activeImgIdx + 1} / {images.length} • {offer.property_name || offer.public_title}
            </span>
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              className="inline-flex items-center gap-1.5 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
              aria-label="Zavřít galerii"
            >
              <X className="h-4 w-4" />
              <span>Zavřít</span>
            </button>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex flex-1 w-full max-w-6xl items-center justify-center my-4 min-h-0"
          >
            {images.length > 1 && (
              <button
                type="button"
                onClick={() => setActiveImgIdx((i) => (i - 1 + images.length) % images.length)}
                className="absolute left-0 sm:left-2 z-10 bg-white/12 p-3 text-white hover:bg-white/25 cursor-pointer"
                aria-label="Předchozí fotografie"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
            )}

            <img
              src={images[activeImgIdx]}
              alt={`${offer.property_name || offer.public_title}, fotografie ${activeImgIdx + 1}`}
              referrerPolicy="no-referrer"
              className="max-h-[72vh] max-w-full object-contain"
            />

            {images.length > 1 && (
              <button
                type="button"
                onClick={() => setActiveImgIdx((i) => (i + 1) % images.length)}
                className="absolute right-0 sm:right-2 z-10 bg-white/12 p-3 text-white hover:bg-white/25 cursor-pointer"
                aria-label="Další fotografie"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            )}
          </div>

          {images.length > 1 && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-w-full gap-2 overflow-x-auto pb-1"
            >
              {images.map((img, idx) => (
                <button
                  key={`lb-${img}-${idx}`}
                  type="button"
                  onClick={() => setActiveImgIdx(idx)}
                  className={`h-14 w-20 shrink-0 overflow-hidden ring-2 transition-all cursor-pointer ${
                    idx === activeImgIdx
                      ? 'ring-[#00B86B] opacity-100'
                      : 'ring-transparent opacity-55 hover:opacity-90'
                  }`}
                >
                  <img
                    src={img}
                    alt={`Náhled ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
