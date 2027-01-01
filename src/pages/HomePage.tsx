import {
  ArrowRight,
  ArrowUpDown,
  Calendar,
  Check,
  LayoutGrid,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { BrandPin } from '../components/BrandLogo';
import { DateRangePicker } from '../components/DateRangePicker';
import {
  FilterDrawer,
  type FacetCounts,
  type FullFilterState,
  type NightsFilterValue,
} from '../components/FilterDrawer';
import { LocationPicker } from '../components/LocationPicker';
import { CategoryIcon, type CategoryIconId } from '../components/MinimalIcons';
import { OfferCard } from '../components/OfferCard';
import { OfferQuickViewModal } from '../components/OfferQuickViewModal';
import { RegionMapView } from '../components/RegionMapView';
import { CURATED_COLLECTIONS } from '../shared/editorialContent';
import { useSavedOffers } from '../shared/favorites';
import {
  formatCzk,
  formatDateCz,
  formatDateRangeCz,
  formatNightsCz,
  formatRatingCz,
  REGIONS,
  type PublicOffer,
} from '../shared/types';

interface HomePageProps {
  onNavigate: (path: string) => void;
  search?: string;
}

type SortOption = 'date_asc' | 'discount_desc' | 'price_asc';
type ViewMode = 'grid' | 'map';
type CategoryFilterId = CategoryIconId;

const HERO_IMAGE = '/src/assets/images/hero_horska_chalupa_1797621045724.jpg';
const OWNER_BANNER_IMAGE = '/src/assets/images/owner_banner_penzion_1797621044059.jpg';

const CATEGORY_ITEMS: { id: CategoryFilterId; label: string }[] = [
  { id: 'all', label: 'Vše' },
  { id: 'Hotely', label: 'Hotely' },
  { id: 'Glamping', label: 'Glamping' },
  { id: 'Vily a zámky', label: 'Zámky a mlýny' },
  { id: 'Statky a sklepy', label: 'Statky a víno' },
  { id: 'Apartmány', label: 'Apartmány' },
  { id: 'Chaty a chalupy', label: 'Chalupy' },
  { id: 'Hausbóty a kempy', label: 'Hausbóty' },
];

function formatNightsFilterLabel(val: NightsFilterValue): string {
  if (val === '2') return '2 noci';
  if (val === '3') return '3 noci';
  if (val === '4+') return '4 a více nocí';
  return '';
}

export function HomePage({ onNavigate, search = '' }: HomePageProps) {
  const [offers, setOffers] = useState<PublicOffer[]>([]);
  const [allUnfilteredOffers, setAllUnfilteredOffers] = useState<PublicOffer[]>([]);
  const [counts, setCounts] = useState<FacetCounts>({
    total: 0,
    moods: {},
    regions: {},
    property_types: {},
    amenities: {},
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { savedIds } = useSavedOffers();

  const [quickViewOffer, setQuickViewOffer] = useState<PublicOffer | null>(null);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

  // Inline Watchdog
  const [alertEmail, setAlertEmail] = useState('');
  const [alertRegion, setAlertRegion] = useState('');
  const [alertSubmitting, setAlertSubmitting] = useState(false);
  const [alertSuccess, setAlertSuccess] = useState('');
  const [alertError, setAlertError] = useState('');

  // Filters
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [selectedPropertyTypes, setSelectedPropertyTypes] = useState<string[]>([]);
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
  const [selectedMoods, setSelectedMoods] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [nights, setNights] = useState<NightsFilterValue>('');
  const [capacity, setCapacity] = useState('');
  const [maxPrice, setMaxPrice] = useState(0);
  const [minDiscount, setMinDiscount] = useState(0);
  const [activeCategory, setActiveCategory] = useState<CategoryFilterId>('all');
  const [onlySaved, setOnlySaved] = useState(
    () =>
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('ulozene') === '1'
  );
  const [sortBy, setSortBy] = useState<SortOption>('date_asc');
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('mapa') === '1'
      ? 'map'
      : 'grid'
  );

  // Sync URL query params
  useEffect(() => {
    const queryStr = search || (typeof window !== 'undefined' ? window.location.search : '');
    if (!queryStr) return;
    const qp = new URLSearchParams(queryStr);
    const regionParam = qp.get('region');
    const moodParam = qp.get('mood');
    const catParam = qp.get('kategorie');
    const savedParam = qp.get('ulozene');
    const mapParam = qp.get('mapa');

    let applied = false;
    if (regionParam) {
      setSelectedRegions(
        regionParam
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      );
      setOnlySaved(false);
      applied = true;
    }
    if (moodParam) {
      setSelectedMoods([moodParam]);
      setOnlySaved(false);
      applied = true;
    }
    if (catParam && CATEGORY_ITEMS.some((c) => c.id === catParam)) {
      setActiveCategory(catParam as CategoryFilterId);
      setSelectedPropertyTypes([]);
      setOnlySaved(false);
      applied = true;
    }
    if (savedParam === '1') {
      setOnlySaved(true);
      setViewMode('grid');
      applied = true;
    }
    if (mapParam === '1') {
      setViewMode('map');
      applied = true;
    }

    if (applied) {
      setTimeout(() => {
        document.getElementById('nabidky')?.scrollIntoView({ behavior: 'smooth' });
      }, 120);
    }
  }, [search]);

  useEffect(() => {
    const onOpenSaved = () => {
      setOnlySaved(true);
      setViewMode('grid');
    };
    const onOpenMap = () => {
      setViewMode('map');
    };
    window.addEventListener('zain-open-saved-filter', onOpenSaved);
    window.addEventListener('zain-open-map-view', onOpenMap);
    return () => {
      window.removeEventListener('zain-open-saved-filter', onOpenSaved);
      window.removeEventListener('zain-open-map-view', onOpenMap);
    };
  }, []);

  const loadOffers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (selectedRegions.length > 0) params.set('regions', selectedRegions.join(','));
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);
      if (capacity) params.set('capacity', capacity);
      if (selectedMoods.length > 0) params.set('moods', selectedMoods.join(','));
      if (selectedAmenities.length > 0) params.set('amenities', selectedAmenities.join(','));
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (maxPrice > 0) params.set('max_price', String(maxPrice));
      if (minDiscount > 0) params.set('min_discount', String(minDiscount));

      if (nights === '2' || nights === '3') {
        params.set('min_nights', nights);
        params.set('max_nights', nights);
      } else if (nights === '4+') {
        params.set('min_nights', '4');
      }

      const effectivePropertyTypes = [...selectedPropertyTypes];
      if (activeCategory !== 'all' && activeCategory !== 'featured') {
        if (!effectivePropertyTypes.includes(activeCategory)) {
          effectivePropertyTypes.push(activeCategory);
        }
      }
      if (effectivePropertyTypes.length > 0) {
        params.set('property_types', effectivePropertyTypes.join(','));
      }

      const qs = params.toString();
      const res = await fetch(qs ? `/api/offers?${qs}` : '/api/offers');
      if (!res.ok) throw new Error('Nepodařilo se načíst nabídky.');
      const data = (await res.json()) as { offers: PublicOffer[]; counts: FacetCounts };
      setOffers(data.offers);
      setCounts(data.counts);
      if (!qs) {
        setAllUnfilteredOffers(data.offers);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chyba při načítání.');
    } finally {
      setLoading(false);
    }
  }, [
    selectedRegions,
    selectedPropertyTypes,
    selectedAmenities,
    selectedMoods,
    searchQuery,
    dateFrom,
    dateTo,
    nights,
    capacity,
    maxPrice,
    minDiscount,
    activeCategory,
  ]);

  useEffect(() => {
    void loadOffers();
  }, [loadOffers]);

  const visibleOffers = useMemo(() => {
    let list = [...offers];
    if (onlySaved) {
      list = list.filter((o) => savedIds.includes(o.id));
    }

    list.sort((a, b) => {
      switch (sortBy) {
        case 'discount_desc':
          return b.discount_percent - a.discount_percent || a.date_from.localeCompare(b.date_from);
        case 'price_asc':
          return a.discount_price - b.discount_price;
        case 'date_asc':
        default:
          return a.date_from.localeCompare(b.date_from) || b.discount_percent - a.discount_percent;
      }
    });

    return list;
  }, [offers, onlySaved, savedIds, sortBy]);

  const handleQuickAlertSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!alertEmail.trim()) return;
    setAlertSubmitting(true);
    setAlertError('');
    setAlertSuccess('');
    try {
      const res = await fetch('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: alertEmail.trim(),
          region: alertRegion,
        }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) throw new Error(data.error || 'Nepodařilo se zapnout hlídač.');
      setAlertSuccess(data.message || 'Hlídač je zapnutý. Nové termíny vám pošleme na e-mail.');
      setAlertEmail('');
    } catch (err) {
      setAlertError(err instanceof Error ? err.message : 'Nepodařilo se uložit hlídač.');
    } finally {
      setAlertSubmitting(false);
    }
  };

  const categoryCounts = useMemo(() => {
    const base = allUnfilteredOffers.length > 0 ? allUnfilteredOffers : offers;
    return {
      all: base.length,
      Hotely: base.filter((o) =>
        ['Hotel', 'Boutique hotel', 'Wellness hotel'].includes(o.property_type)
      ).length,
      Glamping: base.filter((o) =>
        ['Glamping', 'Treehouse / dům na stromě'].includes(o.property_type)
      ).length,
      'Vily a zámky': base.filter((o) => ['Vila', 'Zámek nebo mlýn'].includes(o.property_type))
        .length,
      'Statky a sklepy': base.filter((o) => o.property_type === 'Statek nebo vinný sklep').length,
      Apartmány: base.filter((o) => ['Apartmán', 'Wellness apartmán'].includes(o.property_type))
        .length,
      'Chaty a chalupy': base.filter((o) =>
        ['Chata', 'Chalupa', 'Roubenka'].includes(o.property_type)
      ).length,
      'Hausbóty a kempy': base.filter((o) =>
        ['Hausbót', 'Kemp nebo mobilheim'].includes(o.property_type)
      ).length,
    } as Record<string, number>;
  }, [allUnfilteredOffers, offers]);

  const scrollToOffers = () => {
    document.getElementById('nabidky')?.scrollIntoView({ behavior: 'smooth' });
  };

  const openOfferDetail = (slug: string) => {
    const qs =
      dateFrom && dateTo
        ? `?od=${encodeURIComponent(dateFrom)}&do=${encodeURIComponent(dateTo)}`
        : '';
    onNavigate(`/detail/${slug}${qs}`);
  };

  const resetFilters = () => {
    setSelectedRegions([]);
    setSelectedPropertyTypes([]);
    setSelectedAmenities([]);
    setSelectedMoods([]);
    setSearchQuery('');
    setDateFrom('');
    setDateTo('');
    setNights('');
    setCapacity('');
    setMaxPrice(0);
    setMinDiscount(0);
    setActiveCategory('all');
    setOnlySaved(false);
  };

  const handleDrawerFilterChange = (patch: Partial<FullFilterState>) => {
    if (patch.regions !== undefined) setSelectedRegions(patch.regions);
    if (patch.propertyTypes !== undefined) {
      setSelectedPropertyTypes(patch.propertyTypes);
      if (patch.propertyTypes.length > 0 && activeCategory !== 'all') {
        setActiveCategory('all');
      }
    }
    if (patch.amenities !== undefined) setSelectedAmenities(patch.amenities);
    if (patch.moods !== undefined) setSelectedMoods(patch.moods);
    if (patch.capacity !== undefined) setCapacity(patch.capacity);
    if (patch.nights !== undefined) setNights(patch.nights);
    if (patch.maxPrice !== undefined) setMaxPrice(patch.maxPrice);
    if (patch.minDiscount !== undefined) setMinDiscount(patch.minDiscount);
    if (patch.searchQuery !== undefined) setSearchQuery(patch.searchQuery);
  };

  const selectCategory = (id: CategoryFilterId) => {
    setActiveCategory(id);
    setSelectedPropertyTypes([]);
    setOnlySaved(false);
    if (id !== 'all') {
      scrollToOffers();
    }
  };

  const activeFilterPills = useMemo(() => {
    const pills: { key: string; label: string; onRemove: () => void }[] = [];
    for (const r of selectedRegions) {
      pills.push({
        key: `reg-${r}`,
        label: r,
        onRemove: () => setSelectedRegions((prev) => prev.filter((x) => x !== r)),
      });
    }
    for (const pt of selectedPropertyTypes) {
      pills.push({
        key: `pt-${pt}`,
        label: pt,
        onRemove: () => setSelectedPropertyTypes((prev) => prev.filter((x) => x !== pt)),
      });
    }
    for (const am of selectedAmenities) {
      pills.push({
        key: `am-${am}`,
        label: am,
        onRemove: () => setSelectedAmenities((prev) => prev.filter((x) => x !== am)),
      });
    }
    for (const m of selectedMoods) {
      pills.push({
        key: `mood-${m}`,
        label: m,
        onRemove: () => setSelectedMoods((prev) => prev.filter((x) => x !== m)),
      });
    }
    if (searchQuery.trim()) {
      pills.push({
        key: 'q',
        label: `Hledání: ${searchQuery.trim()}`,
        onRemove: () => setSearchQuery(''),
      });
    }
    if (nights) {
      pills.push({
        key: 'nights',
        label: formatNightsFilterLabel(nights),
        onRemove: () => setNights(''),
      });
    }
    if (capacity) {
      pills.push({
        key: 'cap',
        label: `${capacity}+ osob`,
        onRemove: () => setCapacity(''),
      });
    }
    if (maxPrice > 0) {
      pills.push({
        key: 'price',
        label: `Do ${formatCzk(maxPrice)}`,
        onRemove: () => setMaxPrice(0),
      });
    }
    if (minDiscount > 0) {
      pills.push({
        key: 'disc',
        label: `Sleva ${minDiscount} %+`,
        onRemove: () => setMinDiscount(0),
      });
    }
    if (dateFrom && dateTo) {
      pills.push({
        key: 'dateRange',
        label: `Termín: ${formatDateCz(dateFrom)} – ${formatDateCz(dateTo)}`,
        onRemove: () => {
          setDateFrom('');
          setDateTo('');
        },
      });
    } else if (dateFrom) {
      pills.push({
        key: 'dateFrom',
        label: `Nástup od ${formatDateCz(dateFrom)}`,
        onRemove: () => setDateFrom(''),
      });
    } else if (dateTo) {
      pills.push({
        key: 'dateTo',
        label: `Odjezd do ${formatDateCz(dateTo)}`,
        onRemove: () => setDateTo(''),
      });
    }
    if (onlySaved) {
      pills.push({
        key: 'saved',
        label: 'Jen uložené',
        onRemove: () => setOnlySaved(false),
      });
    }
    return pills;
  }, [
    selectedRegions,
    selectedPropertyTypes,
    selectedAmenities,
    selectedMoods,
    searchQuery,
    nights,
    capacity,
    maxPrice,
    minDiscount,
    dateFrom,
    dateTo,
    onlySaved,
  ]);

  const spotlightOffer = useMemo(() => {
    const pool = allUnfilteredOffers.length > 0 ? allUnfilteredOffers : offers;
    const candidates = pool.filter((o) => o.status === 'active' && o.images.length > 0);
    if (candidates.length === 0) return null;
    return [...candidates].sort(
      (a, b) =>
        b.rating_score - a.rating_score ||
        b.discount_percent - a.discount_percent ||
        a.date_from.localeCompare(b.date_from)
    )[0];
  }, [allUnfilteredOffers, offers]);

  const collectionCounts = useMemo(() => {
    const pool = allUnfilteredOffers.length > 0 ? allUnfilteredOffers : offers;
    const map: Record<string, number> = {};
    for (const col of CURATED_COLLECTIONS) {
      map[col.id] = pool.filter((o) => o.mood_tags.includes(col.moodTag)).length;
    }
    return map;
  }, [allUnfilteredOffers, offers]);

  const showEditorialShowcase =
    !loading &&
    !error &&
    viewMode === 'grid' &&
    activeFilterPills.length === 0 &&
    activeCategory === 'all';

  const catalogOffers = useMemo(() => {
    if (showEditorialShowcase && spotlightOffer) {
      return visibleOffers.filter((o) => o.id !== spotlightOffer.id);
    }
    return visibleOffers;
  }, [showEditorialShowcase, spotlightOffer, visibleOffers]);

  const selectCollection = (moodTag: string) => {
    setSelectedMoods([moodTag]);
    setActiveCategory('all');
    setSelectedPropertyTypes([]);
    setOnlySaved(false);
    setViewMode('grid');
    setTimeout(() => scrollToOffers(), 60);
  };

  return (
    <main className="bg-white">
      {/* 1. Editorial Hero + Single Clean Search Bar */}
      <section
        id="vyhledavani"
        className="relative flex min-h-[500px] sm:min-h-[550px] w-full flex-col justify-between bg-[#161A18]"
      >
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <img
            src={HERO_IMAGE}
            alt="Horská chalupa připravená na last minute pobyt"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/35 to-black/70" />
        </div>

        <div className="h-8" />

        <div className="relative z-10 mx-auto max-w-3xl px-4 text-center">
          <h1 className="font-editorial text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-[54px] leading-[1.08] text-balance drop-shadow-sm">
            Nejkrásnější místa, která se právě uvolnila
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-sm sm:text-base font-normal text-white/90 leading-relaxed">
            Výjimečné chalupy, roubenky a butikové pobyty od 2 nocí se slevou alespoň 20 %.
            Ověřená volná místa přímo od majitelů, bez zbytečného obvolávání.
          </p>
        </div>

        <div className="relative z-30 mx-auto w-full max-w-5xl px-4 pb-8 pt-8 sm:pb-10">
          <div className="bg-white p-2 shadow-[0_18px_48px_rgba(0,0,0,0.24)]">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-[1.25fr_1.45fr_0.75fr_auto] md:gap-0 md:items-center">
              <div className="px-3 py-2 md:border-r md:border-stone-200">
                <LocationPicker
                  selectedRegions={selectedRegions}
                  onChange={setSelectedRegions}
                  regionCounts={counts.regions}
                  searchQuery={searchQuery}
                  onSearchQueryChange={setSearchQuery}
                />
              </div>

              <div className="px-3 py-2 md:border-r md:border-stone-200">
                <DateRangePicker
                  dateFrom={dateFrom}
                  dateTo={dateTo}
                  minNights={2}
                  offers={allUnfilteredOffers.length > 0 ? allUnfilteredOffers : offers}
                  onChange={(nextFrom, nextTo) => {
                    setDateFrom(nextFrom);
                    setDateTo(nextTo);
                  }}
                  onApply={() => {
                    setViewMode('grid');
                    scrollToOffers();
                  }}
                />
              </div>

              <div className="px-3 py-2">
                <label className="block text-[11px] font-semibold text-zinc-400">Hosté</label>
                <div className="mt-0.5 flex items-center gap-2">
                  <Users className="h-4 w-4 shrink-0 text-[#00B86B]" />
                  <select
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                    aria-label="Počet osob"
                    className="w-full bg-transparent text-sm font-bold text-[#161A18] focus:outline-none cursor-pointer"
                  >
                    <option value="">Libovolný</option>
                    <option value="2">2+ osob</option>
                    <option value="4">4+ osob</option>
                    <option value="6">6+ osob</option>
                    <option value="8">8+ osob</option>
                  </select>
                </div>
              </div>

              <div className="flex items-stretch md:pl-2">
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('grid');
                    scrollToOffers();
                  }}
                  className="inline-flex w-full items-center justify-center gap-1.5 bg-[#00B86B] px-5 py-3.5 text-sm font-bold text-white transition-colors hover:bg-[#009E5B] whitespace-nowrap cursor-pointer"
                >
                  <Search className="h-4 w-4" />
                  Vyhledat
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Compact Category Strip */}
      <section id="kategorie" className="border-b border-stone-200/80 bg-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-start md:justify-center gap-5 sm:gap-7 overflow-x-auto no-scrollbar">
            {CATEGORY_ITEMS.filter((item) => item.id === 'all' || (categoryCounts[item.id] ?? 0) > 0).map((item) => {
              const isActive = activeCategory === item.id;
              const catCount = categoryCounts[item.id] ?? 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectCategory(item.id)}
                  className={`relative flex shrink-0 flex-col items-center gap-1 border-b-2 py-3.5 transition-colors cursor-pointer ${
                    isActive
                      ? 'border-[#00B86B] text-[#00B86B]'
                      : 'border-transparent text-zinc-600 hover:text-[#161A18]'
                  }`}
                >
                  <CategoryIcon id={item.id} active={isActive} />
                  <span className="text-[11px] font-bold whitespace-nowrap">
                    {item.label}{' '}
                    <span className="font-semibold text-zinc-400 tabular-nums">({catCount})</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2.5 Editorial Spotlight: Tip týdne (collapses automatically when filters/search are active) */}
      {showEditorialShowcase && spotlightOffer && (
        <section className="border-b border-stone-200/80 bg-[#FAF9F6] py-10 sm:py-12">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 bg-white ring-1 ring-stone-200/90 md:grid-cols-12 md:items-stretch">
              <button
                type="button"
                onClick={() => openOfferDetail(spotlightOffer.slug)}
                className="group relative block aspect-[4/3] w-full overflow-hidden bg-stone-100 text-left md:col-span-6 lg:col-span-7 md:aspect-auto md:h-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B86B]"
              >
                <img
                  src={spotlightOffer.images[0]}
                  alt={spotlightOffer.property_name || spotlightOffer.public_title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]"
                />
                <span className="absolute left-4 top-4 bg-[#00B86B] px-3 py-1 text-xs font-bold tracking-wide text-white shadow-sm tabular-nums">
                  -{spotlightOffer.discount_percent} %
                </span>
              </button>

              <div className="flex flex-col justify-between bg-white p-6 sm:p-8 md:col-span-6 lg:col-span-5 lg:p-10">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#009E5B]">
                    Tip týdne • {spotlightOffer.region}
                  </p>
                  <h2 className="mt-2.5 font-editorial text-2xl sm:text-3xl font-bold leading-[1.18] text-[#161A18] text-balance">
                    {spotlightOffer.property_name || spotlightOffer.public_title}
                  </h2>

                  <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
                    <span className="font-semibold text-[#161A18]">
                      {spotlightOffer.property_type}
                    </span>
                    <span aria-hidden="true" className="font-extrabold">•</span>
                    <span>{spotlightOffer.city}</span>
                    <span aria-hidden="true" className="font-extrabold">•</span>
                    <span>Až {spotlightOffer.capacity} osob</span>
                    {spotlightOffer.rating_score > 0 && spotlightOffer.reviews_count > 0 && (
                      <>
                        <span aria-hidden="true" className="font-extrabold">•</span>
                        <span className="inline-flex items-center gap-1 font-bold text-[#161A18] tabular-nums">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          {formatRatingCz(spotlightOffer.rating_score)} (
                          {spotlightOffer.reviews_count})
                        </span>
                      </>
                    )}
                  </div>

                  <p className="mt-4 text-sm text-zinc-600 leading-relaxed line-clamp-3">
                    {spotlightOffer.description}
                  </p>
                </div>

                <div className="mt-7 pt-6 border-t border-stone-200/80 space-y-5">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Volný termín
                      </div>
                      <div className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-[#161A18] tabular-nums">
                        <Calendar className="h-4 w-4 text-[#00B86B]" />
                        <span>
                          {formatDateRangeCz(spotlightOffer.date_from, spotlightOffer.date_to)} (
                          {formatNightsCz(spotlightOffer.nights)})
                        </span>
                      </div>
                    </div>

                    <div className="text-right tabular-nums">
                      <div className="text-xs text-zinc-400 line-through">
                        {formatCzk(spotlightOffer.original_price)}
                      </div>
                      <div className="text-2xl font-extrabold text-[#161A18] leading-tight">
                        {formatCzk(spotlightOffer.discount_price)}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openOfferDetail(spotlightOffer.slug)}
                    className="inline-flex w-full items-center justify-center gap-2 bg-[#161A18] px-6 py-3 text-xs font-bold text-white transition-colors hover:bg-[#00B86B] cursor-pointer"
                  >
                    <span>Prohlédnout pobyt</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 2.75 Thematic Collections */}
      {showEditorialShowcase && (
        <section className="mx-auto max-w-6xl px-4 pt-12 pb-2 sm:px-6 lg:px-8">
          <div className="mb-6">
            <h2 className="font-editorial text-2xl sm:text-3xl font-bold tracking-tight text-[#161A18]">
              Vyberte si podle nálady
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {CURATED_COLLECTIONS.map((col) => {
              const count = collectionCounts[col.id] ?? 0;
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => selectCollection(col.moodTag)}
                  className="group relative aspect-[4/3] sm:aspect-[4/5] w-full overflow-hidden bg-stone-200 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B86B]"
                >
                  <img
                    src={col.image}
                    alt={col.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.05]"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-5 text-white">
                    <h3 className="font-editorial text-lg font-bold leading-snug text-white">
                      {col.title}
                    </h3>
                    <p className="mt-1 text-xs text-white/85 leading-snug line-clamp-2">
                      {col.subtitle}
                    </p>
                    <div className="mt-3 inline-flex items-center gap-1 text-[11px] font-bold tracking-wide text-white tabular-nums">
                      <span>
                        {count}{' '}
                        {count === 1
                          ? 'volný pobyt'
                          : count >= 2 && count <= 4
                            ? 'volné pobyty'
                            : 'volných pobytů'}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Clean Catalog Section */}
      <section id="nabidky" className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-7">
          <h2 className="font-editorial text-2xl sm:text-3xl font-bold tracking-tight text-[#161A18]">
            Volné termíny{' '}
            <span className="font-sans text-base font-medium text-zinc-400 tabular-nums">
              ({catalogOffers.length})
            </span>
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFilterDrawerOpen(true)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                activeFilterPills.length > 0
                  ? 'bg-[#00B86B] text-white hover:bg-[#009E5B]'
                  : 'border border-stone-300 bg-white text-[#161A18] hover:border-[#161A18]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filtry</span>
              {activeFilterPills.length > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center bg-white px-1.5 text-[10px] font-extrabold text-[#009E5B] tabular-nums">
                  {activeFilterPills.length}
                </span>
              )}
            </button>

            <div className="inline-flex items-center gap-1.5 border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-[#161A18]">
              <ArrowUpDown className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Řazení nabídek"
                className="bg-transparent font-bold text-[#161A18] focus:outline-none cursor-pointer"
              >
                <option value="date_asc">Nejbližší termín</option>
                <option value="discount_desc">Nejvyšší sleva</option>
                <option value="price_asc">Nejnižší cena</option>
              </select>
            </div>

            <div className="inline-flex bg-stone-100 p-1 ring-1 ring-stone-200/80">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-white text-[#161A18] shadow-xs'
                    : 'text-zinc-500 hover:text-[#161A18]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Katalog
              </button>
              <button
                type="button"
                onClick={() => setViewMode('map')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  viewMode === 'map'
                    ? 'bg-white text-[#161A18] shadow-xs'
                    : 'text-zinc-500 hover:text-[#161A18]'
                }`}
              >
                <BrandPin
                  className={`h-3.5 w-3 ${viewMode === 'map' ? 'text-[#00B86B]' : 'text-current'}`}
                />
                Mapa
              </button>
            </div>
          </div>
        </div>

        {/* Active removable filter chips (only shown when a filter is active) */}
        {activeFilterPills.length > 0 && (
          <div className="mb-6 flex flex-wrap items-center gap-1.5">
            {activeFilterPills.map((pill) => (
              <button
                key={pill.key}
                type="button"
                onClick={pill.onRemove}
                className="inline-flex items-center gap-1 bg-[#161A18] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-zinc-700 cursor-pointer"
              >
                <span>{pill.label}</span>
                <X className="h-3 w-3 text-stone-300" />
              </button>
            ))}
            <button
              type="button"
              onClick={resetFilters}
              className="ml-1 text-xs font-bold text-[#00B86B] hover:underline cursor-pointer"
            >
              Vymazat vše
            </button>
          </div>
        )}

        {/* Offers Grid or Map */}
        {loading ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-[390px] animate-pulse bg-stone-100" />
            ))}
          </div>
        ) : error ? (
          <div className="bg-red-50 p-6 text-sm font-semibold text-red-800 ring-1 ring-red-200">
            {error}
          </div>
        ) : visibleOffers.length === 0 ? (
          <div className="bg-[#FAF9F6] p-10 text-center ring-1 ring-stone-200/80">
            <Sparkles className="mx-auto h-8 w-8 text-[#00B86B]" />
            <h3 className="mt-3 font-editorial text-xl font-semibold text-[#161A18]">
              {onlySaved
                ? 'Zatím nemáte uloženou žádnou nabídku'
                : 'Pro zvolený filtr teď žádný volný termín nemáme'}
            </h3>
            <p className="mt-2 text-sm text-zinc-600 max-w-md mx-auto">
              {onlySaved
                ? 'Kliknutím na srdíčko u libovolného pobytu si místo uložíte.'
                : 'Zkuste upravit filtry nebo si níže zapněte Hlídač volných termínů.'}
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-5 bg-[#00B86B] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#009E5B] cursor-pointer"
            >
              Zobrazit všechna místa
            </button>
          </div>
        ) : viewMode === 'map' ? (
          <RegionMapView
            offers={visibleOffers}
            onSelectOffer={openOfferDetail}
            onQuickView={(offer) => setQuickViewOffer(offer)}
          />
        ) : (
          <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3">
            {catalogOffers.map((offer) => (
              <OfferCard
                key={offer.id}
                offer={offer}
                onSelect={openOfferDetail}
                onQuickView={(o) => setQuickViewOffer(o)}
              />
            ))}
          </div>
        )}
      </section>

      {/* 4. Compact Inline Watchdog (no duplicate How-It-Works cards) */}
      <section className="border-t border-stone-200/80 bg-[#FAF9F6] py-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="border border-stone-200 bg-white p-6 sm:p-8">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-5">
                <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#161A18]">
                  Nově uvolněné pobyty rovnou do e-mailu
                </h2>
              </div>

              <div className="lg:col-span-7">
                {alertSuccess ? (
                  <div className="flex items-center gap-2.5 border border-emerald-200 bg-emerald-50 p-4 text-xs font-bold text-emerald-950">
                    <Check className="h-4 w-4 shrink-0 text-[#009E5B]" />
                    <span>{alertSuccess}</span>
                  </div>
                ) : (
                  <form
                    onSubmit={handleQuickAlertSubmit}
                    className="grid grid-cols-1 gap-2.5 sm:grid-cols-12"
                  >
                    <input
                      type="email"
                      required
                      value={alertEmail}
                      onChange={(e) => setAlertEmail(e.target.value)}
                      placeholder="vas@email.cz"
                      aria-label="Váš e-mail pro hlídač termínů"
                      className="sm:col-span-5 border border-stone-200 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#161A18] placeholder:text-zinc-400 focus:border-[#00B86B] focus:bg-white focus:outline-none"
                    />
                    <select
                      value={alertRegion}
                      onChange={(e) => setAlertRegion(e.target.value)}
                      aria-label="Vybrat kraj pro hlídač"
                      className="sm:col-span-4 border border-stone-200 bg-[#FAF9F6] px-3 py-2.5 text-sm text-[#161A18] focus:border-[#00B86B] focus:bg-white focus:outline-none"
                    >
                      <option value="">Celé Česko i Slovensko</option>
                      {REGIONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={alertSubmitting}
                      className="sm:col-span-3 bg-[#00B86B] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#009E5B] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                    >
                      {alertSubmitting ? 'Ukládám' : 'Zapnout hlídač'}
                    </button>
                  </form>
                )}
                {alertError && (
                  <p className="mt-2 text-xs font-semibold text-red-700">{alertError}</p>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Compact Owner iCal CTA Banner */}
      <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 overflow-hidden bg-[#161A18] text-white md:grid-cols-12 md:items-center">
          <div className="p-8 sm:p-10 md:col-span-7">
            <h2 className="font-editorial text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
              Prázdné noci v kalendáři vám můžou vydělávat samy
            </h2>
            <p className="mt-3 text-sm text-stone-300 leading-relaxed max-w-lg">
              Připojíte svůj kalendář z Bookingu nebo Airbnb a je hotovo. Víkendy a svátky si klidně
              necháte za plnou cenu. Prodávají se jen volná okna, která by jinak zůstala prázdná.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate('/pridat-termin')}
                className="inline-flex items-center gap-2 bg-[#00B86B] px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#009E5B] cursor-pointer"
              >
                Přidat objekt
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/pro-majitele')}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-200 transition-colors hover:text-white cursor-pointer"
              >
                Jak to funguje pro majitele
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="h-56 md:h-full md:col-span-5">
            <img
              src={OWNER_BANNER_IMAGE}
              alt="Horský penzion připravený pro hosty"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      <FilterDrawer
        open={filterDrawerOpen}
        onClose={() => setFilterDrawerOpen(false)}
        state={{
          regions: selectedRegions,
          propertyTypes: selectedPropertyTypes,
          amenities: selectedAmenities,
          moods: selectedMoods,
          capacity,
          nights,
          maxPrice,
          minDiscount,
          searchQuery,
        }}
        onChange={handleDrawerFilterChange}
        onReset={resetFilters}
        counts={counts}
        matchingCount={visibleOffers.length}
      />

      <OfferQuickViewModal
        offer={quickViewOffer}
        onClose={() => setQuickViewOffer(null)}
        onOpenDetail={openOfferDetail}
      />
    </main>
  );
}
