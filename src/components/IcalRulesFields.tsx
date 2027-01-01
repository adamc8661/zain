import { formatDateCz, type UpcomingHoliday } from '../shared/types';

interface IcalRulesFieldsProps {
  autoPublish: boolean;
  onAutoPublishChange: (val: boolean) => void;
  excludeWeekends: boolean;
  onExcludeWeekendsChange: (val: boolean) => void;
  excludeHolidays: boolean;
  onExcludeHolidaysChange: (val: boolean) => void;
  autoDiscount: string;
  onAutoDiscountChange: (val: string) => void;
  autoHorizon?: string;
  onAutoHorizonChange?: (val: string) => void;
  upcomingHolidays?: UpcomingHoliday[];
  onSave?: () => void;
  saving?: boolean;
  showDiscountInFooter?: boolean;
}

export function IcalRulesFields({
  autoPublish,
  onAutoPublishChange,
  excludeWeekends,
  onExcludeWeekendsChange,
  excludeHolidays,
  onExcludeHolidaysChange,
  autoDiscount,
  onAutoDiscountChange,
  autoHorizon,
  onAutoHorizonChange,
  upcomingHolidays = [],
  onSave,
  saving = false,
  showDiscountInFooter = true,
}: IcalRulesFieldsProps) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="flex items-start gap-2.5 bg-[#FAF9F6] p-3 ring-1 ring-stone-200/80 text-xs text-[#161A18] cursor-pointer">
          <input
            type="checkbox"
            checked={autoPublish}
            onChange={(e) => onAutoPublishChange(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[#00B86B] shrink-0"
          />
          <span>
            <strong className="font-bold">Automaticky vkládat</strong>
            <span className="block text-[11px] text-zinc-500">Volné bloky od 2 nocí</span>
          </span>
        </label>

        <label className="flex items-start gap-2.5 bg-[#FAF9F6] p-3 ring-1 ring-stone-200/80 text-xs text-[#161A18] cursor-pointer">
          <input
            type="checkbox"
            checked={excludeWeekends}
            onChange={(e) => onExcludeWeekendsChange(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[#00B86B] shrink-0"
          />
          <span>
            <strong className="font-bold">Vyloučit víkendy</strong>
            <span className="block text-[11px] text-zinc-500">Páteční a sobotní noci</span>
          </span>
        </label>

        <label className="flex items-start gap-2.5 bg-[#FAF9F6] p-3 ring-1 ring-stone-200/80 text-xs text-[#161A18] cursor-pointer">
          <input
            type="checkbox"
            checked={excludeHolidays}
            onChange={(e) => onExcludeHolidaysChange(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[#00B86B] shrink-0"
          />
          <span>
            <strong className="font-bold">Vyloučit svátky</strong>
            <span className="block text-[11px] text-zinc-500">Státní svátky ČR/SR</span>
          </span>
        </label>
      </div>

      {(showDiscountInFooter || onAutoHorizonChange || onSave) && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {showDiscountInFooter && (
              <div>
                <label className="block text-[11px] font-bold text-zinc-500 mb-1">
                  Výchozí sleva
                </label>
                <select
                  value={autoDiscount}
                  onChange={(e) => onAutoDiscountChange(e.target.value)}
                  className="border border-stone-200 bg-white px-3 py-2 text-xs font-bold text-[#161A18] focus:border-[#00B86B] focus:outline-none"
                >
                  <option value="20">-20 %</option>
                  <option value="25">-25 %</option>
                  <option value="30">-30 %</option>
                  <option value="35">-35 %</option>
                </select>
              </div>
            )}

            {onAutoHorizonChange && autoHorizon !== undefined && (
              <div>
                <label className="block text-[11px] font-bold text-zinc-500 mb-1">
                  Horizont vkládání
                </label>
                <select
                  value={autoHorizon}
                  onChange={(e) => onAutoHorizonChange(e.target.value)}
                  className="border border-stone-200 bg-white px-3 py-2 text-xs font-bold text-[#161A18] focus:border-[#00B86B] focus:outline-none"
                >
                  <option value="14">14 dní dopředu</option>
                  <option value="21">21 dní dopředu</option>
                  <option value="30">30 dní dopředu</option>
                </select>
              </div>
            )}
          </div>

          {onSave && (
            <button
              type="button"
              disabled={saving}
              onClick={onSave}
              className="bg-[#00B86B] px-4 py-2 text-xs font-bold text-white hover:bg-[#009E5B] disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              {saving ? 'Ukládám a přepočítávám' : 'Uložit pravidla iCal'}
            </button>
          )}
        </div>
      )}

      {excludeHolidays && upcomingHolidays.length > 0 && (
        <div className="bg-amber-50/70 px-3.5 py-2.5 text-[11px] text-amber-950 ring-1 ring-amber-200/80">
          <strong className="font-bold">Nejbližší vyloučené svátky: </strong>
          {upcomingHolidays
            .slice(0, 4)
            .map((h) => `${formatDateCz(h.date)} (${h.name})`)
            .join(' • ')}
        </div>
      )}
    </div>
  );
}
