import { Check, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect } from 'react';
import {
  AMENITIES,
  formatCzk,
  MOOD_TAGS,
  PROPERTY_TYPES,
  REGION_GROUPS,
} from '../shared/types';

export type NightsFilterValue = '' | '2' | '3' | '4+';

export interface FullFilterState {
  regions: string[];
  propertyTypes: string[];
  amenities: string[];
  moods: string[];
  capacity: string;
  nights: NightsFilterValue;
  maxPrice: number;
  minDiscount: number;
  searchQuery: string;
}

export interface FacetCounts {
  total: number;
  regions: Record<string, number>;
  moods: Record<string, number>;
  property_types: Record<string, number>;
  amenities: Record<string, number>;
}

interface FilterDrawerProps {
  open: boolean;
  onClose: () => void;
  state: FullFilterState;
  onChange: (next: Partial<FullFilterState>) => void;
  onReset: () => void;
  counts: FacetCounts;
  matchingCount: number;
}

function toggleInList(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export function FilterDrawer({
  open,
  onClose,
  state,
  onChange,
  onReset,
  counts,
  matchingCount,
}: FilterDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Filtry ubytování"
    >
      <div
        className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="h-4 w-4 text-[#00B86B]" />
            <h3 className="font-editorial text-xl font-semibold text-[#161A18]">
              Filtry a lokality
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Zavřít filtry"
            className="flex h-9 w-9 items-center justify-center bg-stone-100 text-[#161A18] hover:bg-stone-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* 1. Keyword Search */}
          <div>
            <label className="block text-xs font-extrabold text-[#161A18] mb-2">
              Hledání podle místa nebo názvu
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={state.searchQuery}
                onChange={(e) => onChange({ searchQuery: e.target.value })}
                placeholder="Např. Čeladná, Pálava, molo, koupací sud"
                className="w-full border border-stone-200 bg-[#FAF9F6] py-2.5 pl-9 pr-4 text-xs font-semibold text-[#161A18] placeholder:text-zinc-400 focus:border-[#00B86B] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* 2. Nights, Price, Discount & Capacity */}
          <div className="bg-[#FAF9F6] p-4 ring-1 ring-stone-200/80 space-y-4">
            <div>
              <span className="block text-xs font-extrabold text-[#161A18] mb-2">
                Počet nocí
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { val: '', label: 'Min. 2 noci' },
                    { val: '2', label: '2 noci' },
                    { val: '3', label: '3 noci' },
                    { val: '4+', label: '4 a více nocí' },
                  ] as const
                ).map((n) => (
                  <button
                    key={n.val || 'any'}
                    type="button"
                    onClick={() => onChange({ nights: n.val })}
                    className={`px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
 state.nights === n.val
 ? 'bg-[#00B86B] text-white'
 : 'bg-white text-zinc-700 ring-1 ring-stone-200 hover:ring-[#00B86B]'
 }`}
                  >
                    {n.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-stone-200/70">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-extrabold text-[#161A18]">
                  Maximální cena pobytu
                </span>
                <span className="text-xs font-extrabold text-[#00B86B] tabular-nums">
                  {state.maxPrice > 0 ? `Do ${formatCzk(state.maxPrice)}` : 'Bez omezení'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={25000}
                step={1000}
                value={state.maxPrice}
                onChange={(e) => onChange({ maxPrice: Number(e.target.value) })}
                aria-label="Maximální cena pobytu"
                className="w-full accent-[#00B86B] cursor-pointer"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[
                  { label: 'Vše', val: 0 },
                  { label: 'Do 8 000 Kč', val: 8000 },
                  { label: 'Do 10 000 Kč', val: 10000 },
                  { label: 'Do 15 000 Kč', val: 15000 },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => onChange({ maxPrice: opt.val })}
                    className={`px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
 state.maxPrice === opt.val
 ? 'bg-[#161A18] text-white'
 : 'bg-white text-zinc-700 ring-1 ring-stone-200 hover:ring-[#161A18]'
 }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-2 border-t border-stone-200/70">
              <div>
                <span className="block text-[11px] font-extrabold text-[#161A18] mb-1.5">
                  Minimální sleva
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: '20 %+', val: 0 },
                    { label: '25 %+', val: 25 },
                    { label: '30 %+', val: 30 },
                  ].map((d) => (
                    <button
                      key={d.val}
                      type="button"
                      onClick={() => onChange({ minDiscount: d.val })}
                      className={`px-2.5 py-1.5 text-xs font-bold tabular-nums cursor-pointer ${
 state.minDiscount === d.val
 ? 'bg-[#00B86B] text-white'
 : 'bg-white text-zinc-700 ring-1 ring-stone-200 hover:ring-[#00B86B]'
 }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[11px] font-extrabold text-[#161A18] mb-1.5">
                  Počet osob
                </span>
                <select
                  value={state.capacity}
                  onChange={(e) => onChange({ capacity: e.target.value })}
                  className="w-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-bold text-[#161A18] focus:border-[#00B86B] focus:outline-none"
                >
                  <option value="">Libovolný</option>
                  <option value="2">2 a více osob</option>
                  <option value="4">4 a více osob</option>
                  <option value="6">6 a více osob</option>
                  <option value="8">8 a více osob</option>
                </select>
              </div>
            </div>
          </div>

          {/* 3. Property Types */}
          <div>
            <h4 className="text-xs font-extrabold text-[#161A18] mb-2.5">
              Typ ubytování
            </h4>
            <div className="flex flex-wrap gap-2">
              {PROPERTY_TYPES.map((type) => {
                const active = state.propertyTypes.includes(type);
                const cnt = counts.property_types[type] || 0;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() =>
                      onChange({ propertyTypes: toggleInList(state.propertyTypes, type) })
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
 active
 ? 'bg-[#00B86B] text-white'
 : 'bg-white text-[#161A18] ring-1 ring-stone-200 hover:ring-[#00B86B]'
 }`}
                  >
                    {active && <Check className="h-3.5 w-3.5" />}
                    <span>{type}</span>
                    {cnt > 0 && (
                      <span
                        className={`text-[10px] font-bold tabular-nums ${
 active ? 'text-white/85' : 'text-zinc-400'
 }`}
                      >
                        ({cnt})
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Amenities & Wellness */}
          <div>
            <h4 className="text-xs font-extrabold text-[#161A18] mb-2.5">
              Vybavení a wellness
            </h4>
            <div className="grid grid-cols-2 gap-2">
              {AMENITIES.map((am) => {
                const active = state.amenities.includes(am);
                const cnt = counts.amenities[am] || 0;
                return (
                  <button
                    key={am}
                    type="button"
                    onClick={() =>
                      onChange({ amenities: toggleInList(state.amenities, am) })
                    }
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 text-left text-xs transition-all cursor-pointer ${
 active
 ? 'bg-[#00B86B]/12 font-bold text-[#009E5B] ring-1 ring-[#00B86B]'
 : 'bg-[#FAF9F6] font-semibold text-[#161A18] hover:bg-stone-100'
 }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center border ${
 active
 ? 'border-[#00B86B] bg-[#00B86B] text-white'
 : 'border-stone-300 bg-white'
 }`}
                      >
                        {active && <Check className="h-3 w-3 stroke-[3]" />}
                      </span>
                      <span className="truncate">{am}</span>
                    </span>
                    {cnt > 0 && (
                      <span className="text-[10px] font-bold text-zinc-400 tabular-nums">
                        {cnt}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Mood & Occasion */}
          <div>
            <h4 className="text-xs font-extrabold text-[#161A18] mb-2.5">
              Styl pobytu
            </h4>
            <div className="flex flex-wrap gap-2">
              {MOOD_TAGS.map((tag) => {
                const active = state.moods.includes(tag);
                const cnt = counts.moods[tag] || 0;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onChange({ moods: toggleInList(state.moods, tag) })}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
 active
 ? 'bg-[#161A18] text-white'
 : 'bg-white text-[#161A18] ring-1 ring-stone-200 hover:ring-[#161A18]'
 }`}
                  >
                    {active && <Check className="h-3.5 w-3.5 text-[#00B86B]" />}
                    <span>{tag}</span>
                    {cnt > 0 && (
                      <span
                        className={`text-[10px] font-bold tabular-nums ${
 active ? 'text-stone-300' : 'text-zinc-400'
 }`}
                      >
                        ({cnt})
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6. Grouped Locations */}
          <div className="space-y-4">
            <h4 className="text-xs font-extrabold text-[#161A18]">
              Lokality v Česku a na Slovensku
            </h4>
            {REGION_GROUPS.map((group) => (
              <div key={group.id}>
                <div className="mb-2 text-[11px] font-bold text-zinc-500">
                  {group.label}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {group.regions.map((reg) => {
                    const active = state.regions.includes(reg);
                    const cnt = counts.regions[reg] || 0;
                    return (
                      <button
                        key={reg}
                        type="button"
                        onClick={() =>
                          onChange({ regions: toggleInList(state.regions, reg) })
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
 active
 ? 'bg-[#00B86B] font-bold text-white'
 : cnt > 0
 ? 'bg-[#FAF9F6] font-semibold text-[#161A18] ring-1 ring-stone-200 hover:ring-[#00B86B]'
 : 'bg-white font-medium text-zinc-400 ring-1 ring-stone-200/70 hover:text-zinc-600'
 }`}
                      >
                        <span>{reg.replace(' (SK)', '')}</span>
                        {cnt > 0 && (
                          <span
                            className={`text-[10px] font-bold tabular-nums ${
 active ? 'text-white/90' : 'text-[#00B86B]'
 }`}
                          >
                            {cnt}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-stone-200 bg-white px-6 py-4">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 border border-stone-300 px-4 py-2.5 text-xs font-bold text-zinc-700 hover:border-[#161A18] hover:text-[#161A18] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Vymazat vše
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 bg-[#00B86B] px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#009E5B] tabular-nums cursor-pointer"
          >
            Zobrazit výsledky ({matchingCount})
          </button>
        </div>
      </div>
    </div>
  );
}
