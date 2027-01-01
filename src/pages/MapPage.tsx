import { ArrowRight, Search, SlidersHorizontal, X, Zap } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DateRangePicker } from '../components/DateRangePicker';
import { CategoryIcon, type CategoryIconId } from '../components/MinimalIcons';
import { OfferQuickViewModal } from '../components/OfferQuickViewModal';
import { RegionMapView } from '../components/RegionMapView';
import { formatCzk, REGIONS, type PublicOffer } from '../shared/types';

interface MapPageProps {
  onNavigate: (path: string) => void;
}

const MAP_CATEGORIES: { id: CategoryIconId; label: string }[] = [
  { id: 'all', label: 'Vše' },
  { id: 'Hotely', label: 'Hotely' },
  { id: 'Penziony', label: 'Penziony' },
  { id: 'Apartmány', label: 'Apartmány' },
  { id: 'Chaty a chalupy', label: 'Chalupy' },
  { id: 'Roubenka', label: 'Roubenky' },
  { id: 'Glamping', label: 'Glamping' },
  { id: 'Vily a zámky', label: 'Vily a zámky' },
];

export function MapPage({ onNavigate }: MapPageProps) {
  const [offers, setOffers] = useState<PublicOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [category, setCategory] = useState<CategoryIconId>('all');
  const [region, setRegion] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [maxPrice, setMaxPrice] = useState(0);
  const [onlyInstant, setOnlyInstant] = useState(false);
  const [quickViewOffer, setQuickViewOffer] = useState<PublicOffer | null>(null);

  const loadOffers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (region) params.set('regions', region);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (dateFrom && dateTo) {
        params.set('date_from', dateFrom);
        params.set('date_to', dateTo);
      }
      if (maxPrice > 0) params.set('max_price', String(maxPrice));
      if (onlyInstant) params.set('booking_mode', 'instant');
      if (category !== 'all' && category !== 'featured') {
        params.set('property_types', category);
      }

      const res = await fetch(`/api/offers?${params.toString()}`);
      if (!res.ok) throw new Error('Nepodařilo se načíst mapu volných termínů.');
      const data = (await res.json()) as { offers: PublicOffer[] };
      setOffers(data.offers || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chyba při načítání mapy.');
    } finally {
      setLoading(false);
    }
  }, [category, region, searchQuery, dateFrom, dateTo, maxPrice, onlyInstant]);

  useEffect(() => {
    void loadOffers();
  }, [loadOffers]);

  const hasActiveFilters = Boolean(
    category !== 'all' ||
      region ||
      searchQuery.trim() ||
      dateFrom ||
      dateTo ||
      maxPrice > 0 ||
      onlyInstant
  );

  const cheapestOffer = useMemo(() => {
    if (offers.length === 0) return null;
    return [...offers].sort((a, b) => a.discount_price - b.discount_price)[0];
  }, [offers]);

  const openOfferDetail = (slug: string) => {
    if (dateFrom && dateTo) {
      onNavigate(`/detail/${slug}?od=${encodeURIComponent(dateFrom)}&do=${encodeURIComponent(dateTo)}`);
    } else {
      onNavigate(`/detail/${slug}`);
    }
  };

  const resetFilters = () => {
    setCategory('all');
    setRegion('');
    setSearchQuery('');
    setDateFrom('');
    setDateTo('');
    setMaxPrice(0);
    setOnlyInstant(false);
  };

  return (
    <main className="bg-white">
      {/* Page Header */}
      <section className="border-b border-stone-200 bg-[#FAF9F6]">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <h1 className="font-editorial text-3xl sm:text-4xl font-bold tracking-tight text-[#161A18]">
                Mapa volných last minute termínů
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-zinc-600 leading-relaxed">
                Kliknutím na špendlík zobrazíte název ubytování, adresu, cenu a last minute slevu.
                Všechny termíny jsou ověřené a připravené k rezervaci.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('/lokality')}
                className="inline-flex items-center gap-1.5 border border-stone-200 bg-white px-4 py-2.5 text-xs font-bold text-[#161A18] transition-colors hover:border-[#161A18] cursor-pointer"
              >
                Seznam krajů
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="inline-flex items-center gap-1.5 bg-[#161A18] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#00B86B] cursor-pointer"
              >
                Zobrazit katalog
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Filter Toolbar */}
          <div className="mt-6 border border-stone-200 bg-white p-3 sm:p-4">
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-center">
              <div className="relative lg:col-span-3">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Město, hory nebo název"
                  className="w-full border border-stone-200 bg-[#FAF9F6] py-2.5 pl-9 pr-3 text-xs font-medium text-[#161A18] placeholder:text-zinc-400 focus:border-[#00B86B] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="lg:col-span-4 border border-stone-200 bg-[#FAF9F6] px-3 py-1.5">
                <DateRangePicker
                  dateFrom={dateFrom}
                  dateTo={dateTo}
                  minNights={2}
                  offers={offers}
                  onChange={(nextFrom, nextTo) => {
                    setDateFrom(nextFrom);
                    setDateTo(nextTo);
                  }}
                />
              </div>

              <div className="lg:col-span-2">
                <select
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  aria-label="Vybrat kraj"
                  className="w-full border border-stone-200 bg-[#FAF9F6] px-3 py-2.5 text-xs font-medium text-[#161A18] focus:border-[#00B86B] focus:bg-white focus:outline-none"
                >
                  <option value="">Všechny kraje</option>
                  {REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-3 flex items-center gap-2">
                <select
                  value={maxPrice || ''}
                  onChange={(e) => setMaxPrice(Number(e.target.value) || 0)}
                  aria-label="Maximální cena"
                  className="min-w-0 flex-1 border border-stone-200 bg-[#FAF9F6] px-2.5 py-2.5 text-xs font-medium text-[#161A18] focus:border-[#00B86B] focus:bg-white focus:outline-none"
                >
                  <option value="">Bez limitu</option>
                  <option value="5000">Do 5 000 Kč</option>
                  <option value="8000">Do 8 000 Kč</option>
                  <option value="12000">Do 12 000 Kč</option>
                  <option value="20000">Do 20 000 Kč</option>
                </select>

                <button
                  type="button"
                  onClick={() => setOnlyInstant((v) => !v)}
                  title="Okamžitá rezervace"
                  className={`inline-flex shrink-0 items-center gap-1 border px-2.5 py-2.5 text-xs font-bold transition-colors cursor-pointer ${
                    onlyInstant
                      ? 'border-[#00B86B] bg-[#00B86B] text-white'
                      : 'border-stone-200 bg-white text-[#161A18] hover:border-[#161A18]'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Okamžitě</span>
                </button>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    title="Vymazat filtry"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-stone-200 text-zinc-500 hover:border-[#161A18] hover:text-[#161A18] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Category Strip */}
            <div className="mt-3 flex items-center gap-1.5 overflow-x-auto border-t border-stone-100 pt-3">
              <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400 shrink-0">
                <SlidersHorizontal className="h-3 w-3" />
                Typ:
              </span>
              {MAP_CATEGORIES.map((item) => {
                const active = category === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCategory(item.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'border-[#161A18] bg-[#161A18] text-white'
                        : 'border-stone-200 bg-white text-zinc-700 hover:border-[#00B86B] hover:text-[#161A18]'
                    }`}
                  >
                    <CategoryIcon id={item.id} active={active} />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Main Map Section */}
      <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-zinc-600">
            Zobrazeno na mapě:{' '}
            <strong className="text-[#161A18] tabular-nums">{offers.length}</strong>{' '}
            {offers.length === 1
              ? 'volný termín'
              : offers.length >= 2 && offers.length <= 4
                ? 'volné termíny'
                : 'volných termínů'}
            {cheapestOffer && (
              <span className="ml-3 text-zinc-500">
                Nejlevnější od{' '}
                <strong className="text-[#009E5B] tabular-nums">
                  {formatCzk(cheapestOffer.discount_price)}
                </strong>
              </span>
            )}
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-bold text-[#00B86B] hover:underline cursor-pointer"
            >
              Zrušit všechny filtry
            </button>
          )}
        </div>

        {error && (
          <div className="mb-6 border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-800">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex h-[520px] items-center justify-center border border-stone-200 bg-[#FAF9F6] text-xs font-semibold text-zinc-500">
            Načítám volné termíny do mapy
          </div>
        ) : (
          <RegionMapView
            offers={offers}
            onSelectOffer={openOfferDetail}
            onQuickView={(offer) => setQuickViewOffer(offer)}
          />
        )}

        {/* Quick Watchdog Prompt below map */}
        <div className="mt-8 flex flex-col gap-4 border border-stone-200 bg-[#FAF9F6] p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#161A18]">
              Nevidíte v mapě volný termín ve vaší oblíbené lokalitě?
            </h2>
            <p className="mt-1 text-xs text-zinc-600">
              Nastavte si hlídač pro konkrétní kraj a my vám pošleme upozornění ihned po přidání
              nového termínu.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/hlidac')}
            className="inline-flex shrink-0 items-center gap-2 bg-[#00B86B] px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#009E5B] cursor-pointer"
          >
            Nastavit hlídač termínů
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      <OfferQuickViewModal
        offer={quickViewOffer}
        onClose={() => setQuickViewOffer(null)}
        onOpenDetail={openOfferDetail}
      />
    </main>
  );
}
