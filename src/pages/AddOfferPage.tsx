import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  ImagePlus,
  Link2,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { IcalRulesFields } from '../components/IcalRulesFields';
import { IcalSetupGuide } from '../components/IcalSetupGuide';
import { OfferCard } from '../components/OfferCard';
import { addDaysIso, diffDaysIso, getTodayIso } from '../shared/dates';
import {
  AMENITIES,
  calculateDeposit,
  calculateDiscountPercent,
  formatCzk,
  ICAL_SOURCE_LABELS,
  PROPERTY_TYPES,
  REGION_GROUPS,
  type PublicOffer,
} from '../shared/types';

interface AddOfferPageProps {
  onNavigate: (path: string) => void;
  search?: string;
}

interface QuickTemplate {
  id: string;
  label: string;
  propertyType: string;
  defaultName: string;
  publicTitle: string;
  description: string;
  capacity: string;
  defaultNightPrice: string;
  amenities: string[];
  previewImage: string;
}

const QUICK_TEMPLATES: readonly QuickTemplate[] = [
  {
    id: 'roubenka',
    label: 'Horská roubenka se saunou',
    propertyType: 'Roubenka',
    defaultName: 'Roubenka Pod Smrkem',
    publicTitle: 'Dřevěná roubenka u lesa se soukromou saunou a krbem',
    description:
      'Celá stylová roubenka na klidném okraji lesa pro rodiny i přátele. K dispozici je plně vybavená kuchyň, kachlová kamna se dřevem v ceně, soukromá finská sauna a prostorná terasa s výhledem do přírody.',
    capacity: '6',
    defaultNightPrice: '5400',
    amenities: ['Celý objekt', 'Sauna', 'Krb', 'Wi-Fi', 'Parkování u objektu', 'Gril / ohniště'],
    previewImage: '/src/assets/images/offer_beskydy_roubenka_1797335783090.jpg',
  },
  {
    id: 'glamping',
    label: 'Glamping v přírodě',
    propertyType: 'Glamping',
    defaultName: 'Tiny House Na Mýtině',
    publicTitle: 'Designový glamping na samotě s horkým sudem pod hvězdami',
    description:
      'Únik z města do naprostého ticha jen pro dva. Velká panoramatická okna do lesa, vyhřívaný venkovní koupací sud, kamna na dřevo, výběrová káva a soukromá terasa bez sousedů.',
    capacity: '2',
    defaultNightPrice: '4200',
    amenities: [
      'Celý objekt',
      'Jen pro dospělé',
      'Venkovní koupací sud',
      'Krb',
      'Parkování u objektu',
    ],
    previewImage: '/src/assets/images/offer_tinyhouse_svycarsko_1797870908877.jpg',
  },
  {
    id: 'penzion',
    label: 'Rodinný penzion',
    propertyType: 'Penzion',
    defaultName: 'Penzion U Vinice',
    publicTitle: 'Klidný rodinný penzion s domácí snídaní a zahradou',
    description:
      'Komfortní pokoje s vlastní koupelnou v klidné části obce. Každé ráno podáváme čerstvou domácí snídani z lokálních surovin, hostům je k dispozici zahrada, úschovna kol i parkování zdarma.',
    capacity: '4',
    defaultNightPrice: '3600',
    amenities: ['Snídaně v ceně', 'Wi-Fi', 'Parkování u objektu', 'Soukromá zahrada'],
    previewImage: '/src/assets/images/offer_morava_vinarstvi_1797335786699.jpg',
  },
  {
    id: 'apartman',
    label: 'Boutique apartmán',
    propertyType: 'Apartmán',
    defaultName: 'Apartmán S Výhledem',
    publicTitle: 'Světlý boutique apartmán s terasou a vlastním wellness',
    description:
      'Moderně zařízený apartmán s oddělenou ložnicí, vybavenou kuchyní, terasou a privátním vstupem do vířivky. Ideální zázemí pro prodloužený víkend ve dvou nebo s rodinou.',
    capacity: '4',
    defaultNightPrice: '4500',
    amenities: ['Vířivka', 'Wi-Fi', 'Parkování u objektu', 'Klimatizace'],
    previewImage: '/src/assets/images/offer_tatry_wellness_1797335785330.jpg',
  },
];

function getFallbackPreviewImage(propertyType: string): string {
  if (propertyType === 'Roubenka' || propertyType === 'Chalupa' || propertyType === 'Chata') {
    return '/src/assets/images/offer_beskydy_roubenka_1797335783090.jpg';
  }
  if (propertyType === 'Glamping' || propertyType === 'Treehouse / dům na stromě') {
    return '/src/assets/images/offer_tinyhouse_svycarsko_1797870908877.jpg';
  }
  if (propertyType === 'Hausbót') {
    return '/src/assets/images/offer_hausbot_slapy_1797448171811.jpg';
  }
  if (propertyType === 'Penzion') {
    return '/src/assets/images/offer_morava_vinarstvi_1797335786699.jpg';
  }
  return '/src/assets/images/offer_tatry_wellness_1797335785330.jpg';
}

type FormStep = 1 | 2 | 3;

export function AddOfferPage({ onNavigate, search = '' }: AddOfferPageProps) {
  const [step, setStep] = useState<FormStep>(1);

  // Quick URL Prefill
  const [prefillUrl, setPrefillUrl] = useState('');
  const [prefilling, setPrefilling] = useState(false);
  const [prefillFeedback, setPrefillFeedback] = useState('');
  const [prefillError, setPrefillError] = useState('');
  const [activeTemplateId, setActiveTemplateId] = useState<string>('');

  // Step 1: Property info
  const [propertyName, setPropertyName] = useState('');
  const [publicTitle, setPublicTitle] = useState('');
  const [address, setAddress] = useState('');
  const [propertyType, setPropertyType] = useState<string>(PROPERTY_TYPES[0]);
  const [region, setRegion] = useState<string>('Jihočeský kraj');
  const [city, setCity] = useState('');
  const [capacity, setCapacity] = useState('4');
  const [defaultNightPrice, setDefaultNightPrice] = useState('4500');
  const [description, setDescription] = useState('');
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>(['Celý objekt']);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);

  // Step 2: Multi-iCal automation + optional first manual slot
  const [icalSources, setIcalSources] = useState<{ label: string; url: string }[]>([
    { label: ICAL_SOURCE_LABELS[0], url: '' },
  ]);
  const [icalAutoPublish, setIcalAutoPublish] = useState(true);
  const [icalExcludeWeekends, setIcalExcludeWeekends] = useState(false);
  const [icalExcludeHolidays, setIcalExcludeHolidays] = useState(false);
  const [icalAutoDiscount, setIcalAutoDiscount] = useState('25');

  const [includeFirstSlot, setIncludeFirstSlot] = useState(false);
  const [dateFrom, setDateFrom] = useState(() => addDaysIso(getTodayIso(), 2));
  const [dateTo, setDateTo] = useState(() => addDaysIso(getTodayIso(), 4));
  const [originalPrice, setOriginalPrice] = useState('12000');
  const [discountPrice, setDiscountPrice] = useState('8900');

  // Step 3: Owner contact & check-in/out
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [checkinTime, setCheckinTime] = useState('15:00');
  const [checkoutTime, setCheckoutTime] = useState('10:00');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [copiedIcal, setCopiedIcal] = useState(false);
  const [submitted, setSubmitted] = useState<{
    message: string;
    ownerPortalUrl: string;
    icalExportUrl: string;
    firstSlotSlug: string | null;
    icalWarning: string | null;
  } | null>(null);

  // Sync optional ?cena=...&sleva=... from earnings calculator on Pro majitele
  useEffect(() => {
    const qs = search || (typeof window !== 'undefined' ? window.location.search : '');
    if (!qs) return;
    const qp = new URLSearchParams(qs);
    const cena = Number(qp.get('cena') || '');
    const sleva = Number(qp.get('sleva') || '');
    if (Number.isFinite(cena) && cena >= 1000 && cena <= 50000) {
      setDefaultNightPrice(String(Math.round(cena)));
      setOriginalPrice(String(Math.round(cena * 2)));
      const effectivePct = Number.isFinite(sleva) && sleva >= 20 && sleva <= 40 ? sleva : 25;
      setDiscountPrice(
        String(Math.round(((cena * 2 * (100 - effectivePct)) / 100) / 100) * 100)
      );
    }
    if (Number.isFinite(sleva) && [20, 25, 30, 35].includes(sleva)) {
      setIcalAutoDiscount(String(sleva));
    }
  }, [search]);

  const calc = useMemo(() => {
    const orig = Number(originalPrice) || 0;
    const disc = Number(discountPrice) || 0;
    const pct = calculateDiscountPercent(orig, disc);
    const deposit = calculateDeposit(disc);
    const remaining = Math.max(0, disc - deposit);
    return { orig, disc, pct, deposit, remaining };
  }, [originalPrice, discountPrice]);

  // Live preview OfferCard + payout summary
  const livePreview = useMemo(() => {
    const night = Math.max(1000, Number(defaultNightPrice) || 4500);
    const autoPct = Math.max(20, Math.min(60, Number(icalAutoDiscount) || 25));
    const slotNights = includeFirstSlot ? Math.max(2, diffDaysIso(dateFrom, dateTo)) : 2;
    const previewOrig = includeFirstSlot ? Math.max(1000, Number(originalPrice) || night * 2) : night * 2;
    const previewDisc = includeFirstSlot
      ? Math.max(500, Number(discountPrice) || Math.round((previewOrig * (100 - autoPct)) / 100))
      : Math.round(((previewOrig * (100 - autoPct)) / 100) / 100) * 100;
    const previewPct = calculateDiscountPercent(previewOrig, previewDisc);
    const previewDeposit = calculateDeposit(previewDisc);
    const previewRemaining = Math.max(0, previewDisc - previewDeposit);
    const previewFrom = includeFirstSlot ? dateFrom : addDaysIso(getTodayIso(), 3);
    const previewTo = includeFirstSlot ? dateTo : addDaysIso(getTodayIso(), 5);

    const activeTpl = QUICK_TEMPLATES.find((t) => t.id === activeTemplateId);
    const previewImages =
      previews.length > 0
        ? previews
        : [activeTpl?.previewImage || getFallbackPreviewImage(propertyType)];

    const offerObj: PublicOffer = {
      id: 0,
      property_id: 0,
      slug: 'nahled',
      property_name: propertyName.trim() || 'Název vašeho objektu',
      public_title:
        publicTitle.trim() ||
        'Krátký popisek objektu, který hosty zaujme v katalogu',
      property_address: address.trim() || `${city.trim() || 'Vaše obec'}, ${region}`,
      property_type: propertyType,
      region,
      city: city.trim() || 'Vaše obec',
      capacity: Math.max(1, Number(capacity) || 4),
      date_from: previewFrom,
      date_to: previewTo,
      nights: slotNights,
      original_price: previewOrig,
      discount_price: previewDisc,
      base_discount_price: previewDisc,
      savings_amount: Math.max(0, previewOrig - previewDisc),
      discount_percent: previewPct,
      deposit_amount: previewDeposit,
      remaining_amount: previewRemaining,
      pricing_mode: 'fixed',
      min_price: null,
      drop_step_czk: 0,
      next_drop_price: null,
      next_drop_amount: 0,
      days_until_start: 3,
      is_at_floor: false,
      booking_mode: 'instant',
      ical_connected: icalSources.some((s) => s.url.trim().length > 0),
      mood_tags: [],
      amenities: selectedAmenities,
      owner_name: ownerName.trim() || 'Majitel objektu',
      owner_phone: ownerPhone.trim() || '',
      owner_email: ownerEmail.trim() || '',
      owner_url: '',
      description: description.trim(),
      images: previewImages,
      is_featured: false,
      checkin_time: checkinTime,
      checkout_time: checkoutTime,
      status: 'active',
      created_at: new Date().toISOString(),
      waitlist_count: 0,
      rating_score: 4.9,
      reviews_count: 24,
    };

    return {
      offer: offerObj,
      nights: slotNights,
      orig: previewOrig,
      disc: previewDisc,
      pct: previewPct,
      deposit: previewDeposit,
      remaining: previewRemaining,
    };
  }, [
    defaultNightPrice,
    icalAutoDiscount,
    includeFirstSlot,
    dateFrom,
    dateTo,
    originalPrice,
    discountPrice,
    activeTemplateId,
    previews,
    propertyType,
    propertyName,
    publicTitle,
    address,
    city,
    region,
    capacity,
    icalSources,
    selectedAmenities,
    description,
    checkinTime,
    checkoutTime,
  ]);

  const checklist = useMemo(
    () => [
      {
        label: 'Název, obec a přesná adresa',
        done: Boolean(propertyName.trim() && city.trim() && address.trim()),
      },
      {
        label: 'Krátký popis a běžná cena za noc',
        done: Boolean(publicTitle.trim() && description.trim() && Number(defaultNightPrice) >= 1000),
      },
      {
        label: 'Fotografie nebo iCal kalendář',
        done: files.length > 0 || icalSources.some((s) => s.url.trim().length > 0) || includeFirstSlot,
      },
      {
        label: 'Kontakt na majitele pro magic link',
        done: Boolean(ownerName.trim() && ownerEmail.trim() && ownerPhone.trim()),
      },
    ],
    [
      propertyName,
      city,
      address,
      publicTitle,
      description,
      defaultNightPrice,
      files.length,
      icalSources,
      includeFirstSlot,
      ownerName,
      ownerEmail,
      ownerPhone,
    ]
  );

  const toggleAmenity = (item: string) => {
    setSelectedAmenities((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const applyTemplate = (tpl: QuickTemplate) => {
    setActiveTemplateId(tpl.id);
    setPropertyType(tpl.propertyType);
    if (!propertyName.trim()) setPropertyName(tpl.defaultName);
    setPublicTitle(tpl.publicTitle);
    setDescription(tpl.description);
    setCapacity(tpl.capacity);
    setDefaultNightPrice(tpl.defaultNightPrice);
    setSelectedAmenities(tpl.amenities);
    setPrefillError('');
    setPrefillFeedback(
      `Šablona „${tpl.label}“ je předvyplněná. Stačí upravit váš název, obec a přidat fotky.`
    );
    setStep(1);
  };

  const handlePrefillFromUrl = async () => {
    if (!prefillUrl.trim()) return;
    setPrefilling(true);
    setPrefillError('');
    setPrefillFeedback('');
    try {
      const res = await fetch('/api/properties/prefill-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: prefillUrl.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        prefill?: {
          property_name: string;
          public_title: string;
          description: string;
          property_type: string;
          amenities: string[];
          source_host: string;
        };
      };
      if (!res.ok || !data.prefill) {
        setPrefillError(
          data.error ||
            'Z tohoto odkazu se údaje nepodařilo načíst. Použijte prosím jednu ze šablon níže.'
        );
      } else {
        const pf = data.prefill;
        if (pf.property_name) setPropertyName(pf.property_name);
        if (pf.public_title) setPublicTitle(pf.public_title);
        if (pf.description) setDescription(pf.description);
        if (pf.property_type && PROPERTY_TYPES.includes(pf.property_type as (typeof PROPERTY_TYPES)[number])) {
          setPropertyType(pf.property_type);
        }
        if (pf.amenities.length > 0) {
          setSelectedAmenities((prev) => Array.from(new Set([...prev, ...pf.amenities])));
        }
        setPrefillFeedback(
          `Načetli jsme název a popis z webu ${pf.source_host}. Zkontrolujte údaje a doplňte obec a fotky.`
        );
        setStep(1);
      }
    } catch {
      setPrefillError('Nepodařilo se spojit se serverem. Použijte prosím rychlou šablonu níže.');
    } finally {
      setPrefilling(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []).slice(0, 6 - files.length);
    const nextFiles = [...files, ...picked].slice(0, 6);
    setFiles(nextFiles);
    setPreviews(nextFiles.map((f) => URL.createObjectURL(f)));
  };

  const removeFile = (index: number) => {
    const nextFiles = files.filter((_, i) => i !== index);
    setFiles(nextFiles);
    setPreviews(nextFiles.map((f) => URL.createObjectURL(f)));
  };

  const validateStep1 = (): string => {
    if (!propertyName.trim()) return 'Vyplňte prosím název objektu.';
    if (!address.trim()) return 'Vyplňte prosím přesnou adresu objektu.';
    if (!publicTitle.trim()) return 'Vyplňte prosím krátký popisek do katalogu.';
    if (!city.trim()) return 'Vyplňte prosím obec.';
    if (!description.trim()) return 'Vyplňte prosím krátký popis pobytu.';
    return '';
  };

  const goToStep = (next: FormStep) => {
    setError('');
    setStep(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const step1Err = validateStep1();
    if (step1Err) {
      setStep(1);
      setError(step1Err);
      return;
    }

    if (includeFirstSlot) {
      const nightsDiff = diffDaysIso(dateFrom, dateTo);
      if (!Number.isFinite(nightsDiff) || nightsDiff < 2) {
        setStep(2);
        setError('Minimální délka pobytu jsou 2 noci.');
        return;
      }
      if (calc.pct < 20) {
        setStep(2);
        setError('Akční sleva musí být alespoň 20 % oproti běžné ceně.');
        return;
      }
    }

    if (!ownerName.trim() || !ownerEmail.trim() || !ownerPhone.trim()) {
      setStep(3);
      setError('Vyplňte prosím jméno, e-mail a telefon majitele.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('property_name', propertyName);
      formData.append('public_title', publicTitle.trim() || propertyName);
      formData.append('address', address);
      formData.append('property_type', propertyType);
      formData.append('region', region);
      formData.append('city', city);
      formData.append('capacity', capacity);
      formData.append('default_night_price', defaultNightPrice);
      formData.append('description', description);
      const validIcalSources = icalSources
        .map((row) => ({ label: row.label.trim() || 'Jiný iCal', url: row.url.trim() }))
        .filter((row) => row.url.length > 0);
      formData.append('booking_mode', 'instant');
      formData.append('ical_import_url', validIcalSources[0]?.url || '');
      if (validIcalSources.length > 0) {
        formData.append('ical_sources_json', JSON.stringify(validIcalSources));
      }
      formData.append('ical_auto_publish', icalAutoPublish ? 'true' : 'false');
      formData.append('ical_exclude_weekends', icalExcludeWeekends ? 'true' : 'false');
      formData.append('ical_exclude_holidays', icalExcludeHolidays ? 'true' : 'false');
      formData.append('ical_auto_discount_percent', icalAutoDiscount);
      formData.append('owner_name', ownerName);
      formData.append('owner_email', ownerEmail);
      formData.append('owner_phone', ownerPhone);
      formData.append('checkin_time', checkinTime);
      formData.append('checkout_time', checkoutTime);
      formData.append('mood_tags', JSON.stringify([]));
      formData.append('amenities', JSON.stringify(selectedAmenities));

      if (includeFirstSlot) {
        formData.append('date_from', dateFrom);
        formData.append('date_to', dateTo);
        formData.append('original_price', originalPrice);
        formData.append('discount_price', discountPrice);
      }

      files.forEach((file) => formData.append('images', file));

      const res = await fetch('/api/properties', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as {
        message?: string;
        owner_portal_url?: string;
        ical_export_url?: string;
        slug?: string | null;
        ical_warning?: string | null;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Objekt se nepodařilo uložit.');
      } else {
        setSubmitted({
          message: data.message || 'Objekt jsme uložili.',
          ownerPortalUrl: data.owner_portal_url || '/majitel',
          icalExportUrl: data.ical_export_url || '',
          firstSlotSlug: data.slug || null,
          icalWarning: data.ical_warning || null,
        });
      }
    } catch {
      setError('Nepodařilo se spojit se serverem.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    const fullExport = submitted.icalExportUrl
      ? `${window.location.origin}${submitted.icalExportUrl}`
      : '';
    return (
      <main className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
        <div className="bg-white p-8 ring-1 ring-stone-200 space-y-6">
          <div className="text-center space-y-2">
            <CheckCircle2 className="mx-auto h-12 w-12 text-[#00B86B]" />
            <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#161A18]">
              Objekt je uložený v Portálu majitele
            </h1>
            <p className="text-sm text-zinc-600 leading-relaxed">{submitted.message}</p>
          </div>

          {submitted.icalWarning && (
            <div className="bg-amber-50 p-4 text-xs font-semibold text-amber-950 ring-1 ring-amber-200">
              Upozornění k iCal: {submitted.icalWarning}. Odkaz můžete kdykoliv upravit v Portálu
              majitele.
            </div>
          )}

          {fullExport && (
            <div className="bg-[#FAF9F6] p-4 ring-1 ring-stone-200/80 space-y-2">
              <div className="text-xs font-bold text-[#161A18]">
                iCal export pro váš kalendář (Booking, Airbnb, Google)
              </div>
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-[#00B86B] shrink-0" />
                <code className="flex-1 text-[11px] font-semibold text-zinc-700 truncate">
                  {fullExport}
                </code>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(fullExport);
                    setCopiedIcal(true);
                    setTimeout(() => setCopiedIcal(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 bg-white px-2.5 py-1.5 text-xs font-bold text-[#161A18] ring-1 ring-stone-200 cursor-pointer"
                >
                  {copiedIcal ? (
                    <Check className="h-3.5 w-3.5 text-[#00B86B]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedIcal ? 'Zkopírováno' : 'Kopírovat'}
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate(submitted.ownerPortalUrl)}
              className="flex-1 inline-flex items-center justify-center gap-2 bg-[#00B86B] px-5 py-3.5 text-sm font-extrabold text-white hover:bg-[#009E5B] cursor-pointer"
            >
              Otevřít Portál majitele
              <ArrowRight className="h-4 w-4" />
            </button>
            {submitted.firstSlotSlug && (
              <button
                type="button"
                onClick={() => onNavigate(`/detail/${submitted.firstSlotSlug}`)}
                className="bg-[#161A18] px-5 py-3.5 text-sm font-bold text-white hover:bg-zinc-800 cursor-pointer"
              >
                Zobrazit nabídku
              </button>
            )}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header Row */}
      <div className="mb-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-bold tracking-tight text-[#161A18]">
            Přidat objekt zdarma
          </h1>
          <p className="mt-2 text-sm text-zinc-600 max-w-xl leading-relaxed">
            Předvyplňte profil z odkazu na svůj web nebo zvolte šablonu. Vpravo rovnou vidíte, jak
            bude pobyt vypadat pro hosty.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('/majitel?demo=1')}
            className="border border-stone-300 bg-[#FAF9F6] px-4 py-2.5 text-xs font-bold text-[#161A18] hover:border-[#00B86B] whitespace-nowrap cursor-pointer"
          >
            Ukázka Portálu majitele
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/majitel')}
            className="border border-stone-300 bg-white px-4 py-2.5 text-xs font-bold text-[#161A18] hover:border-[#161A18] whitespace-nowrap cursor-pointer"
          >
            Už mám objekt
          </button>
        </div>
      </div>

      {/* Quick Start Bar: URL Auto-Prefill + 1-Click Templates */}
      <section className="mb-8 border border-stone-200 bg-[#FAF9F6] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-extrabold text-[#161A18]">
              Rychlé předvyplnění bez ručního psaní
            </h2>
            <p className="mt-0.5 text-xs text-zinc-600">
              Vložte odkaz na svůj web pro načtení názvu a popisu, nebo jedním kliknutím použijte
              připravenou šablonu.
            </p>
          </div>

          <div className="flex w-full lg:w-auto lg:min-w-[420px] gap-2">
            <div className="relative flex-1">
              <Globe className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
              <input
                type="text"
                value={prefillUrl}
                onChange={(e) => setPrefillUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handlePrefillFromUrl();
                  }
                }}
                placeholder="https://www.vasechalupa.cz"
                aria-label="Adresa webu vašeho ubytování"
                className="w-full border border-stone-200 bg-white pl-9 pr-3 py-2.5 text-xs sm:text-sm focus:border-[#00B86B] focus:outline-none"
              />
            </div>
            <button
              type="button"
              disabled={prefilling || !prefillUrl.trim()}
              onClick={() => void handlePrefillFromUrl()}
              className="inline-flex items-center gap-1.5 bg-[#161A18] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#00B86B] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {prefilling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{prefilling ? 'Načítám' : 'Načíst z webu'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-stone-200/80">
          <span className="text-xs font-semibold text-zinc-500 mr-1">Nebo šablona:</span>
          {QUICK_TEMPLATES.map((tpl) => {
            const active = activeTemplateId === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => applyTemplate(tpl)}
                className={`px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#00B86B] text-white'
                    : 'border border-stone-200 bg-white text-[#161A18] hover:border-[#00B86B]'
                }`}
              >
                {tpl.label}
              </button>
            );
          })}
        </div>

        {prefillFeedback && (
          <div className="flex items-center gap-2 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-950 ring-1 ring-emerald-200">
            <Check className="h-4 w-4 text-[#009E5B] shrink-0" />
            <span>{prefillFeedback}</span>
          </div>
        )}
        {prefillError && (
          <div className="bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-950 ring-1 ring-amber-200">
            {prefillError}
          </div>
        )}
      </section>

      {/* Main 7 / 5 Split: 3-Step Form + Sticky Live OfferCard Preview */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-7">
          {/* Stepper Navigation */}
          <div className="mb-5 grid grid-cols-3 border border-stone-200 bg-[#FAF9F6] text-xs">
            {(
              [
                { id: 1, title: '1. Objekt a fotky' },
                { id: 2, title: '2. Kalendář iCal' },
                { id: 3, title: '3. Kontakt' },
              ] as const
            ).map((item) => {
              const isCurrent = step === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStep(item.id)}
                  className={`py-3 px-3 text-center font-bold transition-colors border-r last:border-r-0 border-stone-200 whitespace-nowrap cursor-pointer ${
                    isCurrent
                      ? 'bg-[#161A18] text-white'
                      : 'text-zinc-600 hover:bg-white hover:text-[#161A18]'
                  }`}
                >
                  {item.title}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Step 1: Property info, amenities & photos */}
            {step === 1 && (
              <section className="bg-white p-6 ring-1 ring-stone-200/90 space-y-5">
                <h2 className="text-lg font-extrabold text-[#161A18]">
                  Základní údaje o ubytování
                </h2>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Název objektu *
                    </label>
                    <input
                      type="text"
                      required
                      value={propertyName}
                      onChange={(e) => setPropertyName(e.target.value)}
                      placeholder="Např. Roubenka Pod Smrkem"
                      className="w-full border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Přesná adresa *
                    </label>
                    <input
                      type="text"
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Ulice a č.p., PSČ, obec"
                      className="w-full border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Krátký popisek do katalogu *
                  </label>
                  <input
                    type="text"
                    required
                    value={publicTitle}
                    onChange={(e) => setPublicTitle(e.target.value)}
                    placeholder="Např. Dřevěná roubenka na kraji lesa se saunou a koupacím sudem"
                    className="w-full border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">Typ *</label>
                    <select
                      value={propertyType}
                      onChange={(e) => setPropertyType(e.target.value)}
                      className="w-full border border-stone-200 bg-white px-3 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                    >
                      {PROPERTY_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">Kraj *</label>
                    <select
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      className="w-full border border-stone-200 bg-white px-3 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                    >
                      {REGION_GROUPS.map((group) => (
                        <optgroup key={group.id} label={group.label}>
                          {group.regions.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">Obec *</label>
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Čeladná"
                      className="w-full border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Kapacita osob *
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={40}
                      required
                      value={capacity}
                      onChange={(e) => setCapacity(e.target.value)}
                      className="w-full border border-stone-200 px-3.5 py-2.5 text-sm tabular-nums focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Běžná cena za noc (Kč) *
                    </label>
                    <input
                      type="number"
                      min={1000}
                      step={100}
                      required
                      value={defaultNightPrice}
                      onChange={(e) => setDefaultNightPrice(e.target.value)}
                      className="w-full border border-stone-200 px-3.5 py-2.5 text-sm font-semibold tabular-nums focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Popis pobytu *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Popište dispozici, soukromí, vybavení a co je v ceně."
                    className="w-full border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="text-xs font-bold text-zinc-700 mb-2">Vybavení</div>
                  <div className="flex flex-wrap gap-1.5">
                    {AMENITIES.map((am) => {
                      const active = selectedAmenities.includes(am);
                      return (
                        <button
                          key={am}
                          type="button"
                          onClick={() => toggleAmenity(am)}
                          className={`px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#161A18] text-white'
                              : 'bg-stone-100 text-zinc-700 hover:bg-stone-200'
                          }`}
                        >
                          {am}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-2">
                    Fotografie objektu (až 6 fotek, hned se zobrazí v náhledu vpravo)
                  </label>
                  <label className="flex cursor-pointer flex-col items-center justify-center border border-dashed border-stone-300 bg-[#FAF9F6] px-4 py-5 text-center hover:border-[#161A18] transition-colors">
                    <ImagePlus className="h-6 w-6 text-zinc-500" />
                    <span className="mt-1.5 text-xs font-bold text-[#161A18]">
                      Vybrat fotky z telefonu nebo počítače ({files.length}/6)
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>

                  {previews.length > 0 && (
                    <div className="mt-3 grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {previews.map((src, idx) => (
                        <div key={src} className="relative aspect-square overflow-hidden">
                          <img
                            src={src}
                            alt={`Náhled ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => removeFile(idx)}
                            className="absolute right-1 top-1 bg-black/70 p-1 text-white hover:bg-red-600 cursor-pointer"
                            aria-label="Odstranit fotografii"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {error && (
                  <div className="bg-red-50 p-3.5 text-xs font-semibold text-red-800 ring-1 ring-red-200">
                    {error}
                  </div>
                )}

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      const err = validateStep1();
                      if (err) {
                        setError(err);
                        return;
                      }
                      goToStep(2);
                    }}
                    className="inline-flex items-center gap-2 bg-[#161A18] px-6 py-3 text-xs font-bold text-white transition-colors hover:bg-[#00B86B] cursor-pointer"
                  >
                    <span>Pokračovat na kalendář iCal</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </section>
            )}

            {/* Step 2: iCal Automation & Optional First Manual Slot */}
            {step === 2 && (
              <section className="bg-white p-6 ring-1 ring-stone-200/90 space-y-5">
                <div>
                  <h2 className="text-lg font-extrabold text-[#161A18]">
                    Automatický kalendář (iCal) a pravidla slevy
                  </h2>
                  <p className="mt-1 text-xs text-zinc-500">
                    Vložte odkaz na `.ics` z Booking.com, Airbnb, Previa nebo Google Kalendáře.
                    Volné termíny od 2 nocí se pak vloží samy.
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-bold text-zinc-700">
                      Odkazy na vaše iCal kalendáře (volitelně, lze zadat Booking i Airbnb najednou)
                    </label>
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-bold text-zinc-500">Výchozí sleva:</label>
                      <select
                        value={icalAutoDiscount}
                        onChange={(e) => setIcalAutoDiscount(e.target.value)}
                        className="border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-bold text-[#161A18] focus:border-[#00B86B] focus:outline-none"
                      >
                        <option value="20">-20 %</option>
                        <option value="25">-25 %</option>
                        <option value="30">-30 %</option>
                        <option value="35">-35 %</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {icalSources.map((row, idx) => (
                      <div key={idx} className="flex flex-col sm:flex-row gap-2">
                        <select
                          value={row.label}
                          onChange={(e) => {
                            const val = e.target.value;
                            setIcalSources((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, label: val } : item))
                            );
                          }}
                          aria-label="Platforma kalendáře"
                          className="border border-stone-200 bg-white px-3 py-2.5 text-xs font-bold text-[#161A18] focus:border-[#00B86B] focus:outline-none sm:w-44 shrink-0"
                        >
                          {ICAL_SOURCE_LABELS.map((lbl) => (
                            <option key={lbl} value={lbl}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                        <input
                          type="url"
                          value={row.url}
                          onChange={(e) => {
                            const val = e.target.value;
                            setIcalSources((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, url: val } : item))
                            );
                          }}
                          placeholder={
                            row.label === 'Airbnb'
                              ? 'https://www.airbnb.cz/calendar/ical/...'
                              : 'https://admin.booking.com/.../calendar.ics'
                          }
                          className="flex-1 border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                        />
                        {icalSources.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setIcalSources((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label="Odebrat kalendář"
                            className="inline-flex items-center justify-center border border-stone-200 bg-white px-3 py-2.5 text-zinc-500 hover:border-red-300 hover:text-red-700 cursor-pointer shrink-0"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {icalSources.length < 6 && (
                    <button
                      type="button"
                      onClick={() => {
                        const used = new Set(icalSources.map((s) => s.label));
                        const nextLabel =
                          ICAL_SOURCE_LABELS.find((lbl) => !used.has(lbl)) || 'Jiný iCal';
                        setIcalSources((prev) => [...prev, { label: nextLabel, url: '' }]);
                      }}
                      className="inline-flex items-center gap-1.5 border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-[#161A18] hover:border-[#00B86B] hover:text-[#009E5B] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Přidat další kalendář (např. Airbnb nebo Google)
                    </button>
                  )}

                  <IcalSetupGuide />
                </div>

                <IcalRulesFields
                  autoPublish={icalAutoPublish}
                  onAutoPublishChange={setIcalAutoPublish}
                  excludeWeekends={icalExcludeWeekends}
                  onExcludeWeekendsChange={setIcalExcludeWeekends}
                  excludeHolidays={icalExcludeHolidays}
                  onExcludeHolidaysChange={setIcalExcludeHolidays}
                  autoDiscount={icalAutoDiscount}
                  onAutoDiscountChange={setIcalAutoDiscount}
                  showDiscountInFooter={false}
                />

                <div className="border-t border-stone-100 pt-4 space-y-4">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-[#161A18] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeFirstSlot}
                      onChange={(e) => setIncludeFirstSlot(e.target.checked)}
                      className="h-4 w-4 accent-[#00B86B]"
                    />
                    Chci rovnou přidat i první termín ručně
                  </label>

                  {includeFirstSlot && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-bold text-zinc-700 mb-1">
                            Příjezd *
                          </label>
                          <input
                            type="date"
                            required
                            value={dateFrom}
                            onChange={(e) => {
                              const nextFrom = e.target.value;
                              setDateFrom(nextFrom);
                              if (nextFrom) {
                                const minTo = addDaysIso(nextFrom, 2);
                                if (!dateTo || dateTo < minTo) setDateTo(minTo);
                              }
                            }}
                            className="w-full border border-stone-200 px-3 py-2 text-sm tabular-nums focus:border-[#00B86B] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-zinc-700 mb-1">
                            Odjezd * (min. 2 noci)
                          </label>
                          <input
                            type="date"
                            required
                            value={dateTo}
                            min={dateFrom ? addDaysIso(dateFrom, 2) : undefined}
                            onChange={(e) => setDateTo(e.target.value)}
                            className="w-full border border-stone-200 px-3 py-2 text-sm tabular-nums focus:border-[#00B86B] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-zinc-700 mb-1">
                            Běžná cena (Kč) *
                          </label>
                          <input
                            type="number"
                            min={1000}
                            step={100}
                            required
                            value={originalPrice}
                            onChange={(e) => setOriginalPrice(e.target.value)}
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
                            value={discountPrice}
                            onChange={(e) => setDiscountPrice(e.target.value)}
                            className="w-full border border-stone-200 px-3 py-2 text-sm font-semibold tabular-nums focus:border-[#00B86B] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FAF9F6] px-4 py-3 text-xs tabular-nums ring-1 ring-stone-200/80">
                        <span
                          className={
                            calc.pct >= 20 ? 'font-bold text-[#00B86B]' : 'font-bold text-red-700'
                          }
                        >
                          Sleva: -{calc.pct} %
                        </span>
                        <span className="text-zinc-600">
                          Záloha QR: <strong>{formatCzk(calc.deposit)}</strong> • Doplatek přímo
                          vám: <strong className="text-[#009E5B]">{formatCzk(calc.remaining)}</strong>
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {error && (
                  <div className="bg-red-50 p-3.5 text-xs font-semibold text-red-800 ring-1 ring-red-200">
                    {error}
                  </div>
                )}

                <div className="pt-2 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => goToStep(1)}
                    className="inline-flex items-center gap-1.5 border border-stone-300 bg-white px-4 py-3 text-xs font-bold text-[#161A18] hover:border-[#161A18] cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Zpět
                  </button>
                  <button
                    type="button"
                    onClick={() => goToStep(3)}
                    className="inline-flex items-center gap-2 bg-[#161A18] px-6 py-3 text-xs font-bold text-white transition-colors hover:bg-[#00B86B] cursor-pointer"
                  >
                    <span>Pokračovat na kontakt</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </section>
            )}

            {/* Step 3: Owner Contact & Check-in Times */}
            {step === 3 && (
              <section className="bg-white p-6 ring-1 ring-stone-200/90 space-y-5">
                <div>
                  <h2 className="text-lg font-extrabold text-[#161A18]">
                    Kontakt na majitele a zveřejnění
                  </h2>
                  <p className="mt-1 text-xs text-zinc-500">
                    Na zadaný e-mail vám ihned pošleme soukromý odkaz do Portálu majitele, bez
                    hesla a složité registrace.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Jméno a příjmení *
                    </label>
                    <input
                      type="text"
                      required
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="Jan Novák"
                      className="w-full border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      E-mail pro Portál majitele *
                    </label>
                    <input
                      type="email"
                      required
                      value={ownerEmail}
                      onChange={(e) => setOwnerEmail(e.target.value)}
                      placeholder="majitel@chalupa.cz"
                      className="w-full border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">Telefon *</label>
                    <input
                      type="tel"
                      required
                      value={ownerPhone}
                      onChange={(e) => setOwnerPhone(e.target.value)}
                      placeholder="+420 603 123 456"
                      className="w-full border border-stone-200 px-3.5 py-2.5 text-sm focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 sm:max-w-sm">
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">Příjezd od</label>
                    <input
                      type="time"
                      value={checkinTime}
                      onChange={(e) => setCheckinTime(e.target.value)}
                      className="w-full border border-stone-200 px-3 py-2 text-sm font-semibold tabular-nums focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">Odjezd do</label>
                    <input
                      type="time"
                      value={checkoutTime}
                      onChange={(e) => setCheckoutTime(e.target.value)}
                      className="w-full border border-stone-200 px-3 py-2 text-sm font-semibold tabular-nums focus:border-[#00B86B] focus:outline-none"
                    />
                  </div>
                </div>

                {error && (
                  <div className="bg-red-50 p-3.5 text-sm font-semibold text-red-800 ring-1 ring-red-200">
                    {error}
                  </div>
                )}

                <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => goToStep(2)}
                    className="inline-flex items-center justify-center gap-1.5 border border-stone-300 bg-white px-4 py-3.5 text-xs font-bold text-[#161A18] hover:border-[#161A18] cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Zpět na kalendář
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 bg-[#00B86B] px-6 py-3.5 text-sm font-extrabold text-white transition-colors hover:bg-[#009E5B] disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Ukládám objekt' : 'Uložit objekt a otevřít Portál majitele'}
                  </button>
                </div>
              </section>
            )}
          </form>
        </div>

        {/* Right Sticky Column: Live OfferCard Preview + Live Payout Breakdown */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 space-y-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-[#161A18]">
                Živý náhled nabídky v katalogu
              </h2>
              <span className="text-[11px] font-semibold text-zinc-500">
                Aktualizuje se při psaní
              </span>
            </div>

            <div className="pointer-events-none">
              <OfferCard offer={livePreview.offer} onSelect={() => {}} />
            </div>
          </div>

          <div className="border border-stone-200 bg-[#FAF9F6] p-5 space-y-3 text-xs tabular-nums">
            <h3 className="text-sm font-bold text-[#161A18]">
              Přehled výplaty ({livePreview.nights}{' '}
              {livePreview.nights <= 4 ? 'noci' : 'nocí'})
            </h3>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-zinc-600">
                <span>Běžná cena</span>
                <span className="line-through">{formatCzk(livePreview.orig)}</span>
              </div>
              <div className="flex items-center justify-between font-bold text-[#161A18]">
                <span>Akční cena pobytu (-{livePreview.pct} %)</span>
                <span>{formatCzk(livePreview.disc)}</span>
              </div>
              <div className="flex items-center justify-between text-zinc-600 pt-1.5 border-t border-stone-200">
                <span>Rezervační záloha (platí host QR převodem)</span>
                <span className="font-semibold text-[#161A18]">
                  {formatCzk(livePreview.deposit)}
                </span>
              </div>
              <div className="flex items-center justify-between font-extrabold text-[#009E5B]">
                <span>Doplatek přímo vám</span>
                <span className="text-base">{formatCzk(livePreview.remaining)}</span>
              </div>
            </div>
          </div>

          <div className="border border-stone-200 bg-white p-5 space-y-2.5">
            <h3 className="text-xs font-bold text-[#161A18]">Připravenost profilu</h3>
            <ul className="space-y-1.5 text-xs">
              {checklist.map((item) => (
                <li key={item.label} className="flex items-center gap-2">
                  <Check
                    className={`h-3.5 w-3.5 shrink-0 ${
                      item.done ? 'text-[#00B86B]' : 'text-stone-300'
                    }`}
                  />
                  <span className={item.done ? 'text-[#161A18] font-semibold' : 'text-zinc-500'}>
                    {item.label}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </main>
  );
}
