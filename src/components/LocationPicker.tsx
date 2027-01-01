import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { REGION_GROUPS } from '../shared/types';
import { BrandPin } from './BrandLogo';

interface LocationPickerProps {
  selectedRegions: string[];
  onChange: (regions: string[]) => void;
  regionCounts: Record<string, number>;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
}

export function LocationPicker({
  selectedRegions,
  onChange,
  regionCounts,
  searchQuery,
  onSearchQueryChange,
}: LocationPickerProps) {
  const [open, setOpen] = useState(false);
  const [filterText, setFilterText] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const toggleRegion = (reg: string) => {
    if (selectedRegions.includes(reg)) {
      onChange(selectedRegions.filter((r) => r !== reg));
    } else {
      onChange([...selectedRegions, reg]);
    }
  };

  const selectGroup = (groupRegions: readonly string[]) => {
    const allSelected = groupRegions.every((r) => selectedRegions.includes(r));
    if (allSelected) {
      onChange(selectedRegions.filter((r) => !groupRegions.includes(r)));
    } else {
      const merged = Array.from(new Set([...selectedRegions, ...groupRegions]));
      onChange(merged);
    }
  };

  const filteredGroups = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return REGION_GROUPS;
    return REGION_GROUPS.map((g) => ({
      ...g,
      regions: g.regions.filter((r) => r.toLowerCase().includes(q)),
    })).filter((g) => g.regions.length > 0);
  }, [filterText]);

  const summaryLabel = useMemo(() => {
    if (selectedRegions.length === 0 && !searchQuery) {
      return 'Česko a Slovensko';
    }
    if (selectedRegions.length === 1) {
      return selectedRegions[0];
    }
    if (selectedRegions.length > 1) {
      return `${selectedRegions[0]} +${selectedRegions.length - 1}`;
    }
    return `Hledání: ${searchQuery}`;
  }, [selectedRegions, searchQuery]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full text-left cursor-pointer focus:outline-none"
      >
        <span className="block text-[11px] font-semibold text-zinc-400">
          Lokalita nebo oblast
        </span>
        <div className="mt-0.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BrandPin className="h-4 w-3.5 text-[#00B86B]" />
            <span className="truncate text-sm font-bold text-[#161A18]">
              {summaryLabel}
            </span>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform ${
 open ? 'rotate-180 text-[#00B86B]' : ''
 }`}
          />
        </div>
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-4 w-[min(92vw,540px)] bg-white p-4 sm:p-5 text-left shadow-[0_24px_60px_rgba(22,26,24,0.22)] ring-1 ring-stone-200">
          {/* Search input for region or city */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={filterText || searchQuery}
              onChange={(e) => {
                setFilterText(e.target.value);
                onSearchQueryChange(e.target.value);
              }}
              placeholder="Hledat pohoří, region nebo obec (např. Lipno, Tatry, Kvilda)"
              className="w-full border border-stone-200 bg-[#FAF9F6] py-2.5 pl-9 pr-9 text-xs font-semibold text-[#161A18] placeholder:text-zinc-400 focus:border-[#00B86B] focus:bg-white focus:outline-none"
            />
            {(filterText || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setFilterText('');
                  onSearchQueryChange('');
                }}
                aria-label="Vymazat hledání"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:bg-stone-200 hover:text-[#161A18] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Macro group shortcuts */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-b border-stone-100 pb-3">
            <button
              type="button"
              onClick={() => {
                onChange([]);
                setFilterText('');
                onSearchQueryChange('');
              }}
              className={`px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
 selectedRegions.length === 0
 ? 'bg-[#161A18] text-white'
 : 'bg-stone-100 text-zinc-600 hover:bg-stone-200'
 }`}
            >
              Vše (ČR + SR)
            </button>
            {REGION_GROUPS.map((g) => {
              const allInGroup = g.regions.every((r) => selectedRegions.includes(r));
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => selectGroup(g.regions)}
                  className={`px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
 allInGroup
 ? 'bg-[#00B86B] text-white'
 : 'bg-stone-100 text-zinc-700 hover:bg-stone-200'
 }`}
                >
                  {g.label}
                </button>
              );
            })}
          </div>

          {/* Grouped multi-select regions */}
          <div className="mt-3 max-h-[300px] space-y-4 overflow-y-auto pr-1">
            {filteredGroups.map((group) => (
              <div key={group.id}>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-extrabold text-zinc-500">
                    {group.label}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {group.regions.map((reg) => {
                    const checked = selectedRegions.includes(reg);
                    const cnt = regionCounts[reg] || 0;
                    return (
                      <button
                        key={reg}
                        type="button"
                        onClick={() => toggleRegion(reg)}
                        className={`flex items-center justify-between gap-1.5 px-2.5 py-2 text-left text-xs transition-all cursor-pointer ${
 checked
 ? 'bg-[#00B86B]/12 font-bold text-[#009E5B] ring-1 ring-[#00B86B]'
 : cnt > 0
 ? 'bg-[#FAF9F6] font-semibold text-[#161A18] hover:bg-stone-100'
 : 'bg-white font-medium text-zinc-400 hover:bg-stone-50 hover:text-zinc-600'
 }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center border ${
 checked
 ? 'border-[#00B86B] bg-[#00B86B] text-white'
 : 'border-stone-300 bg-white'
 }`}
                          >
                            {checked && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                          </span>
                          <span className="truncate">{reg.replace(' (SK)', '')}</span>
                        </span>
                        {cnt > 0 && (
                          <span
                            className={`shrink-0 px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
 checked
 ? 'bg-[#00B86B] text-white'
 : 'bg-white text-[#161A18] ring-1 ring-stone-200'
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

          {/* Footer actions */}
          <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3">
            <button
              type="button"
              onClick={() => {
                onChange([]);
                setFilterText('');
                onSearchQueryChange('');
              }}
              className="text-xs font-semibold text-zinc-500 hover:text-[#161A18] cursor-pointer"
            >
              Vymazat výběr
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="bg-[#00B86B] px-4 py-2 text-xs font-bold text-white hover:bg-[#009E5B] cursor-pointer"
            >
              Použít lokality
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
