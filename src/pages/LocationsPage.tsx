import { ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BrandPin } from '../components/BrandLogo';
import type { FacetCounts } from '../components/FilterDrawer';
import { MOOD_TAGS, REGION_GROUPS } from '../shared/types';

interface LocationsPageProps {
  onNavigate: (path: string) => void;
}

const EDITORIAL_MOODS = [
  {
    tag: 'Wellness a relax',
    title: 'Do sauny a vířivky',
    subtitle: 'Privátní vířivky, finské sauny a venkovní koupací sudy.',
    image: '/src/assets/images/offer_tatry_wellness_1797335785330.jpg',
  },
  {
    tag: 'Krb a atmosféra',
    title: 'Útulno u krbu',
    subtitle: 'Horské roubenky a chalupy se dřevem nachystaným u kamen.',
    image: '/src/assets/images/offer_beskydy_roubenka_1797335783090.jpg',
  },
  {
    tag: 'Romantika pro dva',
    title: 'Romantika ve dvou',
    subtitle: 'Vinné domky, boutique pokoje a klidná místa jen pro dospělé.',
    image: '/src/assets/images/offer_morava_vinarstvi_1797335786699.jpg',
  },
  {
    tag: 'Samota v přírodě',
    title: 'Na samotě u lesa',
    subtitle: 'Glamping, posedy a chalupy bez sousedů s výhledem do zeleně.',
    image: '/src/assets/images/offer_sumava_glamping_1797335783936.jpg',
  },
] as const;

export function LocationsPage({ onNavigate }: LocationsPageProps) {
  const [counts, setCounts] = useState<FacetCounts>({
    total: 0,
    moods: {},
    regions: {},
    property_types: {},
    amenities: {},
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/offers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { counts?: FacetCounts } | null) => {
        if (data?.counts) setCounts(data.counts);
      })
      .catch(() => {
        // Ignore non-critical error
      })
      .finally(() => setLoading(false));
  }, []);

  const openRegion = (region: string) => {
    onNavigate(`/?region=${encodeURIComponent(region)}`);
  };

  const openCountry = (regions: readonly string[]) => {
    onNavigate(`/?region=${encodeURIComponent(regions.join(','))}`);
  };

  const openMood = (mood: string) => {
    onNavigate(`/?mood=${encodeURIComponent(mood)}`);
  };

  return (
    <main className="bg-white">
      {/* Header */}
      <section className="border-b border-stone-200 bg-[#FAF9F6]">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <h1 className="font-editorial text-3xl sm:text-4xl font-bold tracking-tight text-[#161A18]">
                Lokality a typy pobytů
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-zinc-600 leading-relaxed">
                Vyberte si kraj v Česku nebo na Slovensku, případně styl pobytu, na který máte
                právě chuť. Po kliknutí okamžitě zobrazíme volné last minute termíny.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('/mapa')}
                className="inline-flex items-center gap-1.5 border border-stone-200 bg-white px-4 py-2.5 text-xs font-bold text-[#161A18] transition-colors hover:border-[#00B86B] cursor-pointer"
              >
                <BrandPin className="h-3.5 w-3 text-[#00B86B]" />
                Otevřít mapu
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="inline-flex items-center gap-1.5 bg-[#161A18] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#00B86B] cursor-pointer"
              >
                Všech {counts.total || ''} nabídek
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Regions Directory */}
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {REGION_GROUPS.map((group) => {
            const countryTotal = group.regions.reduce(
              (acc, reg) => acc + (counts.regions[reg] || 0),
              0
            );
            return (
              <div
                key={group.id}
                className={
                  group.country === 'CZ'
                    ? 'lg:col-span-7 border border-stone-200 bg-white p-6'
                    : 'lg:col-span-5 border border-stone-200 bg-white p-6'
                }
              >
                <div className="flex items-center justify-between border-b border-stone-200 pb-4">
                  <div>
                    <h2 className="font-editorial text-2xl font-semibold text-[#161A18]">
                      {group.label}
                    </h2>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {group.regions.length} krajů •{' '}
                      <strong className="text-[#161A18] tabular-nums">
                        {loading ? '…' : countryTotal}
                      </strong>{' '}
                      aktivních termínů
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCountry(group.regions)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#00B86B] hover:underline cursor-pointer"
                  >
                    Zobrazit vše
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {group.regions.map((reg) => {
                    const cnt = counts.regions[reg] || 0;
                    return (
                      <button
                        key={reg}
                        type="button"
                        onClick={() => openRegion(reg)}
                        className={`flex items-center justify-between border px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                          cnt > 0
                            ? 'border-stone-200 bg-[#FAF9F6] font-semibold text-[#161A18] hover:border-[#00B86B] hover:bg-emerald-50/40'
                            : 'border-stone-200/70 bg-white font-medium text-zinc-500 hover:border-stone-300 hover:text-[#161A18]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <BrandPin
                            className={`h-3.5 w-3 shrink-0 ${
                              cnt > 0 ? 'text-[#00B86B]' : 'text-zinc-300'
                            }`}
                          />
                          <span className="truncate">{reg}</span>
                        </span>
                        <span
                          className={`ml-2 shrink-0 px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                            cnt > 0
                              ? 'bg-emerald-50 text-[#009E5B]'
                              : 'bg-stone-100 text-zinc-400'
                          }`}
                        >
                          {cnt}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Editorial Mood Collections */}
      <section className="border-t border-stone-200 bg-[#FAF9F6] py-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#161A18]">
                Kam vyrazit tento týden
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {EDITORIAL_MOODS.map((card) => {
              const cnt = counts.moods[card.tag] || 0;
              return (
                <button
                  key={card.tag}
                  type="button"
                  onClick={() => openMood(card.tag)}
                  className="group relative flex flex-col overflow-hidden border border-stone-200 bg-white text-left transition-all hover:border-[#00B86B] cursor-pointer"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden">
                    <img
                      src={card.image}
                      alt={card.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    {cnt > 0 && (
                      <span className="absolute right-3 top-3 bg-[#161A18]/85 px-2.5 py-1 text-[11px] font-bold text-white tabular-nums">
                        {cnt} {cnt === 1 ? 'termín' : cnt >= 2 && cnt <= 4 ? 'termíny' : 'termínů'}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <h3 className="font-editorial text-lg font-semibold text-[#161A18] group-hover:text-[#00B86B] transition-colors">
                        {card.title}
                      </h3>
                      <p className="mt-1 text-xs text-zinc-600 leading-relaxed">{card.subtitle}</p>
                    </div>
                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#00B86B]">
                      Prohlédnout nabídky
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* All Mood Tags */}
          <div className="mt-8 border border-stone-200 bg-white p-5">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              Všechny styly pobytu
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {MOOD_TAGS.map((tag) => {
                const cnt = counts.moods[tag] || 0;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => openMood(tag)}
                    className="inline-flex items-center gap-2 border border-stone-200 bg-[#FAF9F6] px-3 py-2 text-xs font-semibold text-[#161A18] transition-colors hover:border-[#00B86B] hover:bg-emerald-50/40 cursor-pointer"
                  >
                    <span>{tag}</span>
                    <span className="bg-white px-1.5 py-0.5 text-[10px] font-bold text-[#009E5B] tabular-nums">
                      {cnt}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
