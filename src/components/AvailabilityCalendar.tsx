import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDaysIso,
  buildMonthGrid,
  diffDaysIso,
  getTodayIso,
  MONTHS_CZ,
  rangeHasBlockedNight,
  WEEKDAYS_MON_FIRST,
} from '../shared/dates';
import { formatDateCz } from '../shared/types';

interface AvailabilityCalendarProps {
  dateFrom: string;
  dateTo: string;
  onChange: (nextFrom: string, nextTo: string) => void;
  minNights?: number;
  blockedDates?: string[];
  availableDates?: string[];
  arrivalCountByDate?: ReadonlyMap<string, number>;
  hoverDate?: string;
  onHoverDateChange?: (iso: string) => void;
  focusTrigger?: number;
  months?: 1 | 2;
}

function formatStaysCountCz(count: number): string {
  if (count === 1) return '1 pobyt';
  if (count >= 2 && count <= 4) return `${count} pobyty`;
  return `${count} pobytů`;
}

export function AvailabilityCalendar({
  dateFrom,
  dateTo,
  onChange,
  minNights = 2,
  blockedDates = [],
  availableDates = [],
  arrivalCountByDate,
  hoverDate: externalHoverDate,
  onHoverDateChange,
  focusTrigger,
  months = 2,
}: AvailabilityCalendarProps) {
  const todayIso = useMemo(() => getTodayIso(), []);
  const [internalHoverDate, setInternalHoverDate] = useState('');
  const [inlineHint, setInlineHint] = useState('');
  const hoverDate = externalHoverDate !== undefined ? externalHoverDate : internalHoverDate;
  const setHoverDate = (val: string) => {
    if (onHoverDateChange) onHoverDateChange(val);
    else setInternalHoverDate(val);
  };

  const initialAnchor = dateFrom && dateFrom >= todayIso ? dateFrom : todayIso;
  const [viewYear, setViewYear] = useState(() => Number(initialAnchor.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(() => Number(initialAnchor.slice(5, 7)) - 1);

  const currentMonthIdx =
    Number(todayIso.slice(0, 4)) * 12 + (Number(todayIso.slice(5, 7)) - 1);
  const activeMonthIdx = viewYear * 12 + viewMonth;
  const canGoPrev = activeMonthIdx > currentMonthIdx;

  // Only jump viewed month when focusTrigger explicitly increments (e.g. offer loaded, reset, preset, popover open)
  // and only if the target month is not already visible — never jump mid-selection when clicking days!
  const prevFocusTriggerRef = useRef<number | undefined>(focusTrigger);
  useEffect(() => {
    if (focusTrigger === prevFocusTriggerRef.current) return;
    prevFocusTriggerRef.current = focusTrigger;
    const anchor = dateFrom && dateFrom >= todayIso ? dateFrom : todayIso;
    const targetYear = Number(anchor.slice(0, 4));
    const targetMonth = Number(anchor.slice(5, 7)) - 1;
    const targetIdx = targetYear * 12 + targetMonth;
    const visibleEndIdx = activeMonthIdx + (months - 1);
    if (targetIdx < activeMonthIdx || targetIdx > visibleEndIdx) {
      setViewYear(targetYear);
      setViewMonth(targetMonth);
    }
    setInlineHint('');
  }, [focusTrigger, dateFrom, todayIso, activeMonthIdx, months]);

  const blockedSet = useMemo(() => new Set(blockedDates), [blockedDates]);
  const availableSet = useMemo(() => new Set(availableDates), [availableDates]);
  const pickingEnd = Boolean(dateFrom && !dateTo);

  const canStartStayOn = (iso: string): boolean => {
    if (!iso || iso < todayIso || blockedSet.has(iso)) return false;
    return !rangeHasBlockedNight(iso, addDaysIso(iso, minNights), blockedSet);
  };

  const isValidRange = (start: string, end: string): boolean => {
    if (!start || !end) return false;
    const diff = diffDaysIso(start, end);
    if (diff < minNights) return false;
    return !rangeHasBlockedNight(start, end, blockedSet);
  };

  const shiftMonth = (delta: number) => {
    const nextIdx = activeMonthIdx + delta;
    if (nextIdx < currentMonthIdx) return;
    setViewYear(Math.floor(nextIdx / 12));
    setViewMonth(nextIdx % 12);
  };

  const secondMonthIdx = activeMonthIdx + 1;
  const secondYear = Math.floor(secondMonthIdx / 12);
  const secondMonth = secondMonthIdx % 12;

  const firstGrid = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const secondGrid = useMemo(
    () => buildMonthGrid(secondYear, secondMonth),
    [secondYear, secondMonth]
  );

  const previewEnd =
    pickingEnd && hoverDate && isValidRange(dateFrom, hoverDate) ? hoverDate : '';

  const handleDayClick = (iso: string) => {
    if (iso < todayIso) return;
    setInlineHint('');

    // Picking checkout date (start date already chosen, end date empty)
    if (pickingEnd) {
      // Clicking the same start date again deselects so user can freely pick another start
      if (iso === dateFrom) {
        onChange('', '');
        setHoverDate('');
        return;
      }

      // Clicking a valid checkout date (including morning checkout on first day of a blocked block)
      if (iso > dateFrom && isValidRange(dateFrom, iso)) {
        onChange(dateFrom, iso);
        setHoverDate('');
        return;
      }

      // Clicked too close to check-in (< minNights)
      if (iso > dateFrom && diffDaysIso(dateFrom, iso) < minNights) {
        if (blockedSet.has(iso)) return;
        const earliestCheckout = formatDateCz(addDaysIso(dateFrom, minNights));
        setInlineHint(
          `Minimální délka pobytu jsou ${minNights} noci, vyberte odjezd od ${earliestCheckout}.`
        );
        return;
      }

      // Clicked an earlier date OR a free date after a blocked block -> start a fresh range there
      if (blockedSet.has(iso)) return;
      if (!canStartStayOn(iso)) {
        setInlineHint(
          `V tento den nelze nastoupit, následující noc je obsazená (min. ${minNights} noci).`
        );
        return;
      }
      onChange(iso, '');
      setHoverDate('');
      return;
    }

    // Starting a new selection (no dates selected or full range already selected)
    if (blockedSet.has(iso)) return;
    if (!canStartStayOn(iso)) {
      setInlineHint(
        `V tento den nelze nastoupit, následující noc je obsazená (min. ${minNights} noci).`
      );
      return;
    }
    onChange(iso, '');
    setHoverDate('');
  };

  const cellHeightClass = months === 1 ? 'h-9' : 'h-10';

  const renderMonth = (
    year: number,
    monthIndex: number,
    cells: (string | null)[],
    position: 'left' | 'right' | 'single'
  ) => (
    <div>
      <div className="mb-2.5 flex items-center justify-between">
        {position === 'left' || position === 'single' ? (
          <button
            type="button"
            disabled={!canGoPrev}
            onClick={() => shiftMonth(-1)}
            aria-label="Předchozí měsíc"
            className="flex h-7 w-7 items-center justify-center border border-stone-200 text-[#161A18] transition-colors hover:border-[#161A18] disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        ) : (
          <div className="h-7 w-7" />
        )}

        <div className="text-[13px] font-extrabold text-[#161A18] tracking-tight">
          {MONTHS_CZ[monthIndex]} {year}
        </div>

        {position === 'right' || position === 'single' ? (
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Další měsíc"
            className="flex h-7 w-7 items-center justify-center border border-stone-200 text-[#161A18] transition-colors hover:border-[#161A18] cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Další měsíc"
            className="flex sm:hidden h-7 w-7 items-center justify-center border border-stone-200 text-[#161A18] transition-colors hover:border-[#161A18] cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-7 text-center text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
        {WEEKDAYS_MON_FIRST.map((wd) => (
          <div key={wd} className="py-1">
            {wd}
          </div>
        ))}
      </div>

      <div
        className="grid grid-cols-7 gap-y-1"
        onMouseLeave={() => {
          if (pickingEnd) setHoverDate('');
        }}
      >
        {cells.map((iso, idx) => {
          if (!iso) {
            return <div key={`empty-${year}-${monthIndex}-${idx}`} className={cellHeightClass} />;
          }

          const isPast = iso < todayIso;
          const isToday = iso === todayIso;
          const isStart = iso === dateFrom;
          const isEnd = iso === dateTo;
          const isPreviewEnd = Boolean(!dateTo && previewEnd && iso === previewEnd);
          const isBlockedNight = !isPast && blockedSet.has(iso);
          const isValidEndCandidate = Boolean(
            pickingEnd && iso > dateFrom && isValidRange(dateFrom, iso)
          );
          const isValidCheckoutOnBlockedDay = Boolean(isBlockedNight && isValidEndCandidate);
          const isTooShortForEnd = Boolean(
            pickingEnd && !isBlockedNight && iso > dateFrom && diffDaysIso(dateFrom, iso) < minNights
          );
          const isCheckoutOnlyGap = Boolean(
            !isPast && !isBlockedNight && !canStartStayOn(iso) && !isValidEndCandidate && !isStart && !isEnd
          );

          const effectiveEnd = dateTo || previewEnd;
          const isInRange = Boolean(
            dateFrom && effectiveEnd && iso > dateFrom && iso < effectiveEnd
          );
          const disabled = isPast || (isBlockedNight && !isValidCheckoutOnBlockedDay);
          const dayNum = Number(iso.slice(8, 10));
          const arrivals = arrivalCountByDate?.get(iso) || 0;
          const hasArrivals = !isPast && !isBlockedNight && arrivals > 0;
          const isAvailableOpenNight = !isPast && !isBlockedNight && availableSet.has(iso);
          const isSolidCap = isStart || isEnd || isPreviewEnd;

          return (
            <button
              key={iso}
              type="button"
              disabled={disabled}
              onClick={() => handleDayClick(iso)}
              onMouseEnter={() => {
                if (pickingEnd) {
                  setHoverDate(isValidEndCandidate ? iso : '');
                }
              }}
              title={
                isBlockedNight && !isValidCheckoutOnBlockedDay && !isEnd
                  ? 'Obsazeno v kalendáři (iCal)'
                  : isValidCheckoutOnBlockedDay
                    ? 'Možný den odjezdu dopoledne (do 10:00)'
                    : isTooShortForEnd
                      ? `Minimální délka pobytu jsou ${minNights} noci`
                      : isCheckoutOnlyGap
                        ? `Nelze nastoupit, následující noc je obsazená (min. ${minNights} noci)`
                        : isAvailableOpenNight
                          ? `Volná akční noc • ${formatDateCz(iso)}`
                          : hasArrivals
                            ? `${formatStaysCountCz(arrivals)} s nástupem ${formatDateCz(iso)}`
                            : undefined
              }
              className={`relative flex ${cellHeightClass} flex-col items-center justify-center text-[13px] tabular-nums transition-colors ${
                isStart || isEnd
                  ? 'bg-[#00B86B] font-extrabold text-white cursor-pointer'
                  : isPreviewEnd
                    ? 'bg-[#00B86B]/85 font-extrabold text-white cursor-pointer'
                    : isInRange
                      ? 'bg-emerald-50 font-bold text-[#009E5B] cursor-pointer'
                      : isValidCheckoutOnBlockedDay
                        ? 'border border-dashed border-[#00B86B]/70 bg-emerald-50/40 font-bold text-[#161A18] hover:bg-emerald-100/70 cursor-pointer'
                        : isBlockedNight
                          ? 'bg-stone-100/90 text-zinc-400 line-through cursor-not-allowed'
                          : isPast
                            ? 'text-zinc-300 cursor-not-allowed'
                            : isTooShortForEnd || isCheckoutOnlyGap
                              ? 'text-zinc-400 hover:bg-stone-50 cursor-pointer'
                              : isAvailableOpenNight
                                ? 'bg-emerald-50/45 font-bold text-[#161A18] hover:bg-emerald-100/70 hover:ring-1 hover:ring-inset hover:ring-[#00B86B] cursor-pointer'
                                : 'font-semibold text-[#161A18] hover:bg-stone-100 hover:ring-1 hover:ring-inset hover:ring-[#161A18] cursor-pointer'
              }`}
            >
              <span
                className={
                  isToday && !isSolidCap
                    ? 'underline decoration-[#00B86B] decoration-2 underline-offset-2'
                    : ''
                }
              >
                {dayNum}
              </span>
              {(hasArrivals || isAvailableOpenNight) && !isTooShortForEnd && !isCheckoutOnlyGap && (
                <span
                  aria-hidden="true"
                  className={`mt-0.5 h-1 w-1 ${isSolidCap ? 'bg-white' : 'bg-[#00B86B]'}`}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-2">
      {months === 1 ? (
        <div>{renderMonth(viewYear, viewMonth, firstGrid, 'single')}</div>
      ) : (
        <div className="grid grid-cols-1 gap-7 sm:grid-cols-2">
          {renderMonth(viewYear, viewMonth, firstGrid, 'left')}
          <div className="hidden sm:block">
            {renderMonth(secondYear, secondMonth, secondGrid, 'right')}
          </div>
        </div>
      )}

      {inlineHint && (
        <p className="border-l-2 border-amber-500 bg-amber-50/80 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900">
          {inlineHint}
        </p>
      )}
    </div>
  );
}
