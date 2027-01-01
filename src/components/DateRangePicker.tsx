import { ArrowRight, Calendar, ChevronDown, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDaysIso,
  diffDaysIso,
  formatDayWithWeekday,
  getTodayIso,
  rangeHasBlockedNight,
} from '../shared/dates';
import { formatDateCz, formatNightsCz, type PublicOffer } from '../shared/types';
import { AvailabilityCalendar } from './AvailabilityCalendar';

interface DateRangePickerProps {
  dateFrom: string;
  dateTo: string;
  onChange: (nextFrom: string, nextTo: string) => void;
  onApply?: () => void;
  offers?: PublicOffer[];
  blockedDates?: string[];
  availableDates?: string[];
  minNights?: number;
  align?: 'center' | 'right';
}

function getUpcomingWeekend(
  todayIso: string,
  weekOffset: number,
  nights = 2
): { from: string; to: string } {
  const [y, m, d] = todayIso.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const daysToFri = (5 - dow + 7) % 7;
  const start = addDaysIso(todayIso, daysToFri + weekOffset * 7);
  return { from: start, to: addDaysIso(start, nights) };
}

function formatStaysCountCz(count: number): string {
  if (count === 1) return '1 pobyt';
  if (count >= 2 && count <= 4) return `${count} pobyty`;
  return `${count} pobytů`;
}

export function DateRangePicker({
  dateFrom,
  dateTo,
  onChange,
  onApply,
  offers = [],
  blockedDates = [],
  availableDates = [],
  minNights = 2,
  align = 'center',
}: DateRangePickerProps) {
  const todayIso = useMemo(() => getTodayIso(), []);
  const [open, setOpen] = useState(false);
  const [hoverDate, setHoverDate] = useState('');
  const [focusTick, setFocusTick] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const blockedSet = useMemo(() => new Set(blockedDates), [blockedDates]);
  const pickingEnd = Boolean(dateFrom && !dateTo);

  useEffect(() => {
    if (open) setFocusTick((t) => t + 1);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setHoverDate('');
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setHoverDate('');
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const arrivalCountByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of offers) {
      const key = o.date_from.slice(0, 10);
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, [offers]);

  const thisWeekend = useMemo(() => getUpcomingWeekend(todayIso, 0, 2), [todayIso]);
  const nextWeekend = useMemo(() => getUpcomingWeekend(todayIso, 1, 2), [todayIso]);
  const longWeekend = useMemo(() => getUpcomingWeekend(todayIso, 0, 3), [todayIso]);

  const previewEnd =
    pickingEnd &&
    hoverDate &&
    diffDaysIso(dateFrom, hoverDate) >= minNights &&
    !rangeHasBlockedNight(dateFrom, hoverDate, blockedSet)
      ? hoverDate
      : '';
  const displayEnd = dateTo || previewEnd;
  const activeNights =
    dateFrom && displayEnd ? Math.max(0, diffDaysIso(dateFrom, displayEnd)) : 0;

  const matchingOffersCount = useMemo(() => {
    if (offers.length === 0) return 0;
    return offers.filter((o) => {
      if (dateFrom && o.date_from < dateFrom) return false;
      if (displayEnd && o.date_to > displayEnd) return false;
      return true;
    }).length;
  }, [offers, dateFrom, displayEnd]);

  const applyPreset = (from: string, to: string) => {
    onChange(from, to);
    setHoverDate('');
    setFocusTick((t) => t + 1);
  };

  const isPresetActive = (from: string, to: string) => dateFrom === from && dateTo === to;

  return (
    <div ref={containerRef} className="relative">
      {/* Unified Single-Field Trigger */}
      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex-1 min-w-0 text-left cursor-pointer focus:outline-none"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-zinc-400">Nástup a odjezd</span>
            {activeNights >= minNights && (
              <span className="text-[11px] font-extrabold text-[#009E5B] tabular-nums">
                {formatNightsCz(activeNights)}
              </span>
            )}
          </div>

          <div className="mt-0.5 flex items-center gap-2 min-w-0">
            <Calendar className="h-4 w-4 shrink-0 text-[#00B86B]" />
            {dateFrom || dateTo ? (
              <div className="flex items-center gap-1.5 min-w-0 truncate text-sm font-bold tabular-nums">
                <span className={open && !pickingEnd ? 'text-[#00B86B]' : 'text-[#161A18]'}>
                  {dateFrom ? formatDayWithWeekday(dateFrom) : 'Nástup'}
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                <span
                  className={
                    dateTo
                      ? 'text-[#161A18]'
                      : open && pickingEnd
                        ? 'text-[#00B86B]'
                        : 'text-zinc-400 font-semibold'
                  }
                >
                  {dateTo ? formatDayWithWeekday(dateTo) : 'Vyberte odjezd'}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 min-w-0 truncate text-sm font-bold text-[#161A18]">
                <span>Nástup</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-300" />
                <span>Odjezd</span>
                <span className="hidden sm:inline text-xs font-medium text-zinc-400">
                  (min. {minNights} noci)
                </span>
              </div>
            )}
          </div>
        </button>

        <div className="flex items-center gap-0.5 shrink-0 pt-3">
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange('', '');
                setHoverDate('');
              }}
              aria-label="Vymazat vybraný termín"
              title="Vymazat termín"
              className="flex h-6 w-6 items-center justify-center text-zinc-400 hover:bg-stone-100 hover:text-[#161A18] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label="Otevřít kalendář"
            className="flex h-6 w-6 items-center justify-center text-zinc-400 hover:text-[#161A18] cursor-pointer"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform ${open ? 'rotate-180 text-[#00B86B]' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Popover Calendar */}
      {open && (
        <div
          className={`absolute top-full z-50 mt-4 w-[min(94vw,660px)] bg-white text-left shadow-[0_28px_70px_rgba(22,26,24,0.24)] ring-1 ring-stone-200 ${
            align === 'right' ? 'right-0' : 'left-0 sm:left-1/2 sm:-translate-x-1/2'
          }`}
        >
          {/* Interactive 2-Step Selection Header */}
          <div className="grid grid-cols-2 border-b border-stone-200 bg-[#FAF9F6]">
            <button
              type="button"
              onClick={() => {
                if (dateFrom && dateTo) onChange('', '');
              }}
              className={`px-4 py-3 text-left border-r border-stone-200 border-b-2 transition-colors cursor-pointer ${
                !pickingEnd
                  ? 'border-b-[#00B86B] bg-white'
                  : 'border-b-transparent hover:bg-white/70'
              }`}
            >
              <div className="text-[11px] font-bold text-zinc-400">1. Nástup</div>
              <div className="mt-0.5 text-sm font-extrabold text-[#161A18] tabular-nums">
                {dateFrom ? formatDayWithWeekday(dateFrom) : 'Vyberte v kalendáři'}
              </div>
            </button>

            <div
              className={`px-4 py-3 text-left border-b-2 transition-colors ${
                pickingEnd ? 'border-b-[#00B86B] bg-white' : 'border-b-transparent'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-zinc-400">
                  2. Odjezd (min. {minNights} noci)
                </span>
                {activeNights >= minNights && (
                  <span className="text-[11px] font-extrabold text-[#009E5B] tabular-nums">
                    {formatNightsCz(activeNights)}
                  </span>
                )}
              </div>
              <div
                className={`mt-0.5 text-sm font-extrabold tabular-nums ${
                  displayEnd ? 'text-[#161A18]' : 'text-zinc-400'
                }`}
              >
                {displayEnd
                  ? formatDayWithWeekday(displayEnd)
                  : dateFrom
                    ? `Od ${formatDateCz(addDaysIso(dateFrom, minNights))}`
                    : 'Vyberte po nástupu'}
              </div>
            </div>
          </div>

          {/* Quick Presets */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-stone-100 px-4 sm:px-5 py-3 bg-white">
            {[
              {
                label: 'Tento víkend',
                sub: `${formatDateCz(thisWeekend.from)} – ${formatDateCz(thisWeekend.to)}`,
                from: thisWeekend.from,
                to: thisWeekend.to,
              },
              {
                label: 'Příští víkend',
                sub: `${formatDateCz(nextWeekend.from)} – ${formatDateCz(nextWeekend.to)}`,
                from: nextWeekend.from,
                to: nextWeekend.to,
              },
              {
                label: '3 noci',
                sub: `${formatDateCz(longWeekend.from)} – ${formatDateCz(longWeekend.to)}`,
                from: longWeekend.from,
                to: longWeekend.to,
              },
            ].map((preset) => {
              const active = isPresetActive(preset.from, preset.to);
              const blockedPreset = rangeHasBlockedNight(preset.from, preset.to, blockedSet);
              return (
                <button
                  key={preset.label}
                  type="button"
                  disabled={blockedPreset}
                  onClick={() => applyPreset(preset.from, preset.to)}
                  title={blockedPreset ? 'V tomto termínu je objekt obsazený' : undefined}
                  className={`border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                    blockedPreset
                      ? 'border-stone-200 bg-stone-100 text-zinc-400 line-through cursor-not-allowed'
                      : active
                        ? 'border-[#00B86B] bg-[#00B86B] text-white cursor-pointer'
                        : 'border-stone-200 bg-[#FAF9F6] text-[#161A18] hover:border-[#00B86B] cursor-pointer'
                  }`}
                >
                  <span>{preset.label}</span>
                  <span
                    className={`ml-1.5 text-[11px] font-semibold tabular-nums ${
                      blockedPreset
                        ? 'text-zinc-400'
                        : active
                          ? 'text-white/90'
                          : 'text-zinc-500'
                    }`}
                  >
                    {preset.sub}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => applyPreset('', '')}
              className={`border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                !dateFrom && !dateTo
                  ? 'border-[#161A18] bg-[#161A18] text-white'
                  : 'border-stone-200 bg-white text-zinc-600 hover:border-[#161A18] hover:text-[#161A18]'
              }`}
            >
              Kdykoliv
            </button>
          </div>

          {/* Shared 2-Month Calendar Grid */}
          <div className="p-4 sm:p-5">
            <AvailabilityCalendar
              dateFrom={dateFrom}
              dateTo={dateTo}
              onChange={onChange}
              minNights={minNights}
              blockedDates={blockedDates}
              availableDates={availableDates}
              arrivalCountByDate={arrivalCountByDate}
              hoverDate={hoverDate}
              onHoverDateChange={setHoverDate}
              focusTrigger={focusTick}
            />
          </div>

          {/* Footer with Legend & Live Count CTA */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 bg-[#FAF9F6] px-4 sm:px-5 py-3">
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-500">
              {(offers.length > 0 || availableDates.length > 0) && (
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <span className="h-2 w-2 bg-[#00B86B]" />
                  {offers.length > 0 ? 'Volné termíny v katalogu' : 'Volné akční noci'}
                </span>
              )}
              {blockedSet.size > 0 && (
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <span className="inline-block h-2.5 w-2.5 border border-stone-300 bg-stone-200" />
                  Obsazeno v kalendáři
                </span>
              )}
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    onChange('', '');
                    setHoverDate('');
                  }}
                  className="font-bold text-zinc-600 hover:text-[#161A18] underline underline-offset-2 cursor-pointer"
                >
                  Vymazat
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setHoverDate('');
                onApply?.();
              }}
              className="bg-[#00B86B] px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#009E5B] cursor-pointer tabular-nums"
            >
              {offers.length > 0
                ? dateFrom && displayEnd && activeNights >= minNights
                  ? `Zobrazit pobyty • ${formatNightsCz(activeNights)}`
                  : `Zobrazit ${formatStaysCountCz(matchingOffersCount)}`
                : dateFrom && displayEnd && activeNights >= minNights
                  ? `Použít termín • ${formatNightsCz(activeNights)}`
                  : 'Použít termín'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
